import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdir, mkdtemp, readFile, rm, stat} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {pathToFileURL} from 'node:url';
import {join} from 'node:path';
import {backup, DatabaseSync} from 'node:sqlite';
import {seedNarutoCovers} from './naruto-collection.mjs';
import {checkedTransaction} from './schema.mjs';
import {retainVerifiedBackup} from './verified-backup.mjs';

const migration = await readFile(new URL('../drizzle/0012_naruto_catalog.sql', import.meta.url), 'utf8');
export async function importNarutoCatalog(catalog, media, filename, backupDirectory) {
  assert.equal(catalog.language.toLowerCase(), 'zh-cn');
  assert.equal(media.status, 'verified');
  assert.equal(media.bucket, 'one-last-dep-naruto-private');
  assert.equal(media.verification.objectsVerified, media.totals.plannedObjects);
  assert.equal(media.verification.publicAccessEnabled, false);
  assert.equal(catalog.cards.length, media.cards.length);
  assert.equal(catalog.cards.length, catalog.totals.sourceCardRecords);
  const objects = new Set(media.objects);
  assert.equal(objects.size, media.totals.plannedObjects);
  assert.equal(catalog.releases.length, catalog.totals.releaseGroups);

  const releases = new Map(catalog.releases.map(release => {
    const source = new URL(release.sourceUrl);
    assert.equal(source.origin, 'https://cardatlas.com.br');
    const id = source.pathname.split('/').at(-1);
    assert.match(id, /^[a-z\d-]+$/);
    return [release.code, {...release, id}];
  }));
  assert.equal(releases.size, catalog.releases.length);
  const printIds = new Set();
  const printsByCode = new Map();
  const prints = catalog.cards.map((card, index) => {
    const image = media.cards[index];
    assert.equal(card.code, image.code);
    assert.equal(card.finish, image.finish);
    assert.equal(card.firstRelease, image.release);
    const release = releases.get(card.firstRelease);
    assert(release);
    const sourceCode = card.sourceCardCode || card.code;
    const id = createHash('sha256')
      .update(JSON.stringify([sourceCode, card.code, card.finish, release.id]))
      .digest('hex').slice(0, 32);
    assert(!printIds.has(id), 'Duplicate print ' + card.code + ' ' + card.finish);
    printIds.add(id);
    const matches = printsByCode.get(card.code) ?? [];
    matches.push(id);
    printsByCode.set(card.code, matches);
    for (const key of [image.frontKey, image.backKey]) {
      assert(key === null || (objects.has(key) && /^photos\/naruto\/kayou-cn\/[a-f\d-]{36}\.webp$/.test(key)));
    }
    return {id, code: card.code, sourceCode, finish: card.finish, rarity: card.rarity, release: release.id,
      characters: JSON.stringify(card.characters ?? []), front: image.frontKey, back: image.backKey};
  });

  const promoMemberships = (catalog.linkedPromos ?? []).flatMap(({release, codes}) => {
    const {id: releaseId} = releases.get(release);
    return codes.map(code => {
      const matches = printsByCode.get(code);
      assert.equal(matches?.length, 1, 'Promo code must identify a single print: ' + code);
      return [releaseId, matches[0]];
    });
  });

  function initializeCatalog(db) {
    db.exec('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000');
    assert.equal(db.prepare('PRAGMA user_version').get().user_version, 10, 'Unexpected collector database format');
    return checkedTransaction(db, () => {
      if (!db.prepare("SELECT 1 FROM sqlite_schema WHERE type = 'table' AND name = 'naruto_prints'").get()) {
        db.exec(migration);
      }
      const saveRelease = db.prepare(`INSERT INTO naruto_releases VALUES (?, ?, ?, ?, ?)
        ON CONFLICT (id) DO UPDATE SET code = excluded.code, name = excluded.name,
        release_month = excluded.release_month, source_url = excluded.source_url`);
      const savePrint = db.prepare(`INSERT INTO naruto_prints VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT (id) DO UPDATE SET code = excluded.code, source_code = excluded.source_code,
        finish = excluded.finish, rarity = excluded.rarity, first_release_id = excluded.first_release_id,
        characters = excluded.characters, front_key = excluded.front_key, back_key = excluded.back_key`);
      const linkRelease = db.prepare('INSERT INTO naruto_release_prints VALUES (?, ?) ON CONFLICT DO NOTHING');
      for (const release of releases.values()) {
        saveRelease.run(release.id, release.code, release.name, release.releaseMonth ?? null, release.sourceUrl);
      }
      for (const print of prints) {
        savePrint.run(print.id, print.code, print.sourceCode, print.finish, print.rarity, print.release,
          print.characters, print.front, print.back);
        linkRelease.run(print.release, print.id);
      }
      for (const [release, id] of promoMemberships) linkRelease.run(release, id);
      if (db.prepare("SELECT 1 FROM sqlite_schema WHERE type = 'table' AND name = 'naruto_release_covers'").get()) {
        seedNarutoCovers(db);
      }
      const summary = db.prepare(`SELECT
        (SELECT count(*) FROM naruto_releases) AS releases,
        count(*) AS prints, count(DISTINCT code) AS codes,
        count(front_key) AS fronts, count(back_key) AS backs
        FROM naruto_prints`).get();
      assert.equal(summary.releases, releases.size);
      assert.equal(summary.prints, prints.length);
      assert.equal(summary.codes, catalog.totals.distinctPrintedCodes);
      assert.equal(summary.fronts, media.totals.frontReferences);
      assert.equal(summary.backs, media.totals.backReferences);
      assert.deepEqual(db.prepare('PRAGMA foreign_key_check(naruto_release_prints)').all(), []);
      return summary;
    });
  }

  assert((await stat(filename)).isFile(), 'Collector database file is missing');
  await mkdir(backupDirectory, {recursive: true, mode: 0o700});
  const scratch = await mkdtemp(join(tmpdir(), 'poki-naruto-check-'));
  const testFile = join(scratch, 'collector.sqlite');
  let backupStage;
  let db;
  try {
    backupStage = await mkdtemp(join(backupDirectory, '.collector-backup-'));
    const backupFile = join(backupStage, 'collector.sqlite');
    db = new DatabaseSync(filename, {timeout: 5000});
    assert.equal(db.prepare('PRAGMA user_version').get().user_version, 10, 'Unexpected collector database format');
    await backup(db, backupFile);
    const original = new DatabaseSync(backupFile, { readOnly: true });
    try {
      assert.equal(original.prepare('PRAGMA quick_check').get().quick_check, 'ok', 'Backup integrity check failed');
      await backup(original, testFile);
    } finally {
      original.close();
    }
    const candidate = new DatabaseSync(testFile);
    try {
      initializeCatalog(candidate);
      assert.equal(candidate.prepare('PRAGMA quick_check').get().quick_check, 'ok', 'Staged migration integrity check failed');
    } finally {
      candidate.close();
    }
    const retained = retainVerifiedBackup(filename, backupFile, backupDirectory);
    return {backupFile: retained, ...initializeCatalog(db)};
  } finally {
    db?.close();
    await Promise.all([
      rm(scratch, {recursive: true, force: true}),
      backupStage && rm(backupStage, {recursive: true, force: true}),
    ]);
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const [catalogPath, mediaPath] = process.argv.slice(2);
  const {COLLECTOR_DB_PATH: filename, COLLECTOR_BACKUP_DIRECTORY: backupDirectory} = process.env;
  if (!catalogPath || !mediaPath || !filename || !backupDirectory) {
    throw new Error('Use COLLECTOR_DB_PATH and COLLECTOR_BACKUP_DIRECTORY with the catalog and verified R2 manifest paths.');
  }
  const catalog = JSON.parse(await readFile(catalogPath, 'utf8'));
  const media = JSON.parse(await readFile(mediaPath, 'utf8'));
  console.log(JSON.stringify(await importNarutoCatalog(catalog, media, filename, backupDirectory)));
}

import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtempSync, readFileSync, readdirSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import worker from '../dist/server/index.js';
import {migrateCollectionShares} from './collection-shares.mjs';
import {openCollectorDatabase} from './database.mjs';
import {installLegacySchema} from './schema.mjs';

const staging = mkdtempSync(join(tmpdir(), 'collector-share-test-'));
const filename = join(staging, 'collector.sqlite');
const session = 'a'.repeat(64);
let db;

try {
  const setup = new DatabaseSync(filename);
  installLegacySchema(setup);
  setup.exec(readFileSync(new URL('../drizzle/0010_price_history_spans.sql', import.meta.url), 'utf8'));
  setup.exec(`
    PRAGMA user_version = 10;
    INSERT INTO collector_users (id, nickname, email, password_salt, password_hash)
    VALUES ('owner', 'Collector', 'private@example.test', 'fixture', 'fixture'),
      ('other', 'Other', 'other@example.test', 'fixture', 'fixture');
  `);
  setup.prepare('INSERT INTO collector_sessions VALUES (?, ?, ?)')
    .run(createHash('sha256').update(session).digest('hex'), 'owner', Date.now() + 60_000);
  const insert = setup.prepare('INSERT INTO collector_cards VALUES (?, ?, ?, ?, ?)');
  const card = (cardId, variant) => ({
    key: JSON.stringify(variant ? ['ja', 'M6a', cardId, variant.id] : ['ja', 'M6a', cardId]),
    lang: 'ja', set: 'M6a', cardId, variant, label: 'Test card', query: 'private query',
    thumbnail: 'https://private.example.test/scan', privateField: 'private text',
  });
  const variant = {id: 'foil', label: 'Foil', privateField: 'private variant text'};
  const owned = Array.from({length: 38}, (_, index) => card(String(index + 10), index === 0 ? variant : undefined));
  for (const value of owned) insert.run('owner', value.key, JSON.stringify(value), 2, 1);
  const favorite = card('80');
  insert.run('owner', favorite.key, JSON.stringify(favorite), 0, 1);
  insert.run('other', favorite.key, JSON.stringify(favorite), 9, 1);
  setup.close();

  await migrateCollectionShares(filename);
  await migrateCollectionShares(filename);
  const backups = readdirSync(staging).filter(name => name.startsWith('before-collection-shares-'));
  assert.equal(backups.length, 1);
  const original = new DatabaseSync(join(staging, backups[0], 'collector.sqlite'), {readOnly: true});
  assert.equal(original.prepare("SELECT name FROM sqlite_schema WHERE name = 'collector_collection_shares'").get(), undefined);
  assert.equal(original.prepare('SELECT COUNT(*) AS count FROM collector_cards').get().count, 40);
  original.close();

  db = openCollectorDatabase(filename);
  const request = (path, bearer, body) => worker.fetch(new Request('https://api.example.test/account/collection/' + path, {
    method: body ? 'POST' : 'GET',
    headers: {...(bearer && {Authorization: 'Bearer ' + bearer}), ...(body && {'Content-Type': 'application/json'})},
    body: body && JSON.stringify(body),
  }), {DB: db});
  assert.equal((await request('share')).status, 401);
  assert.equal((await request('export')).status, 401);
  assert.equal((await request('share/update', undefined, {enabled: true})).status, 401);
  assert.deepEqual(await (await request('share', session)).json(), {token: null});
  assert.equal((await request('public', session)).status, 404);

  const enable = () => request('share/update', session, {enabled: true}).then(response => response.json());
  const [{token}, again] = await Promise.all([enable(), enable()]);
  assert.match(token, /^[a-f0-9]{64}$/);
  assert.equal(again.token, token);
  assert.equal((await request('share', token)).status, 401);

  const response = await request('public', token);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  const first = await response.json();
  assert.equal(first.nickname, 'Collector');
  assert.equal(first.cards.length, 36);
  assert.deepEqual(first.cards[0], {card: {
    key: owned[0].key, lang: 'ja', set: 'M6a', cardId: '10', label: 'Test card',
    variant: {id: 'foil', label: 'Foil'},
  }, quantity: 2});
  const rest = await (await request('public?' + new URLSearchParams({after: first.next}), token)).json();
  assert.equal(rest.cards.length, 2);
  assert.equal(rest.next, null);
  const expected = [...first.cards, ...rest.cards];
  assert.deepEqual(expected.map(({card}) => card.key), owned.map(card => card.key));
  assert.deepEqual(await (await request('export', session)).json(), {cards: expected});

  assert.equal((await request('public', token, {enabled: false})).status, 405);
  await request('share/update', session, {enabled: false});
  assert.equal((await request('public', token)).status, 404);
  assert.notEqual((await enable()).token, token);
  console.log('Verified share migration, opt-in, pagination, private fields, revocation, and export.');
} finally {
  db?.close();
  rmSync(staging, {recursive: true, force: true});
}

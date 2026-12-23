import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtempSync, readdirSync, readFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import worker from '../dist/server/index.js';
import mediaWorker from '../worker/naruto-media-gateway.js';
import {migrateCollectionShares} from './collection-shares.mjs';
import {openCollectorDatabase} from './database.mjs';
import {migrateNarutoCollection} from './naruto-collection.mjs';
import {installLegacySchema} from './schema.mjs';

const staging = mkdtempSync(join(tmpdir(), 'collector-naruto-test-'));
const filename = join(staging, 'collector.sqlite');
const owner = 'a'.repeat(64);
const other = 'b'.repeat(64);
const printId = index => index.toString(16).padStart(32, '0');
const cover = 'photos/naruto/kayou-cn/products/t1w1-111111111111.webp';
const asset = 'photos/naruto/kayou-cn/11111111-2222-3333-4444-555555555555.webp';
let db;

try {
  const setup = new DatabaseSync(filename);
  installLegacySchema(setup);
  for (const migration of ['0010_price_history_spans', '0012_naruto_catalog']) {
    setup.exec(readFileSync(new URL('../drizzle/' + migration + '.sql', import.meta.url), 'utf8'));
  }
  setup.exec(`
    PRAGMA user_version = 10;
    INSERT INTO collector_users (id, nickname, email, password_salt, password_hash)
    VALUES ('owner', 'Owner', 'owner@example.test', 'test', 'test'),
      ('other', 'Other', 'other@example.test', 'test', 'test');
    INSERT INTO naruto_releases VALUES
      ('tier-1-wave-1', 'T1W1', 'First wave', '2020-01', 'https://example.test/wave'),
      ('promo', 'Promo', 'Promos', NULL, 'https://example.test/promo');
  `);
  const session = setup.prepare('INSERT INTO collector_sessions VALUES (?, ?, ?)');
  for (const [id, token] of [['owner', owner], ['other', other]]) {
    session.run(createHash('sha256').update(token).digest('hex'), id, Date.now() + 60_000);
  }
  const print = setup.prepare('INSERT INTO naruto_prints VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
  const member = setup.prepare('INSERT INTO naruto_release_prints VALUES (?, ?)');
  for (let index = 1; index <= 38; index++) {
    const code = 'NR-' + String(Math.max(1, index - 1)).padStart(3, '0');
    print.run(printId(index), code, code, index === 2 ? 'GOLD' : 'STD', 'SR', 'tier-1-wave-1',
      '["Naruto Uzumaki"]', asset, index === 2 ? asset : null);
    member.run('tier-1-wave-1', printId(index));
  }
  member.run('promo', printId(2));
  setup.close();

  await migrateCollectionShares(filename);
  await migrateNarutoCollection(filename);
  await migrateNarutoCollection(filename);
  assert.equal(readdirSync(staging).some(name => name.startsWith('before-')), false);
  const retained = new DatabaseSync(join(staging, 'collector-last-verified.sqlite'), {readOnly: true});
  try {
    const hasTable = name => retained.prepare("SELECT 1 FROM sqlite_schema WHERE type = 'table' AND name = ?").get(name);
    assert.ok(hasTable('collector_collection_shares'));
    assert.equal(hasTable('naruto_collection'), undefined);
    assert.equal(retained.prepare('PRAGMA integrity_check(1)').get().integrity_check, 'ok');
  } finally {
    retained.close();
  }
  db = openCollectorDatabase(filename);
  db.prepare("INSERT INTO naruto_release_covers VALUES ('tier-1-wave-1', ?, 'https://example.test/box')")
    .bind(cover).run();
  const environment = {
    DB: db, NARUTO_COLLECTOR_IDS: 'owner',
    NARUTO_MEDIA_ORIGIN: 'https://media.example.test', NARUTO_MEDIA_SECRET: 'fixture-media-secret',
  };
  const request = (path, bearer, body, overrides) => worker.fetch(new Request('https://api.example.test/account/naruto/' + path, {
    method: body ? 'POST' : 'GET',
    headers: {
      Origin: 'https://bloodfalka.github.io',
      ...(bearer && {Authorization: 'Bearer ' + bearer}), ...(body && {'Content-Type': 'application/json'}),
    },
    body: body && JSON.stringify(body),
  }), {...environment, ...overrides});
  const profile = (bearer, env) => request('profile', bearer, undefined, env).then(response => response.json());
  const authProfile = async bearer => (await (await worker.fetch(new Request('https://api.example.test/account/session', {
    headers: {Authorization: 'Bearer ' + bearer},
  }), environment)).json()).user;
  assert.equal((await authProfile(owner)).naruto, true);
  assert.equal((await authProfile(other)).naruto, undefined);
  assert.equal((await request('profile', other)).status, 403);
  assert.equal((await request('favorite', other, {id: printId(2), favorite: true})).status, 403);
  assert.equal((await request('favorite', owner, {id: printId(2), favorite: 1})).status, 400);
  assert.equal((await request('favorite', owner, {id: printId(90), favorite: true})).status, 404);
  assert.deepEqual(await profile(owner), {owned: 0, copies: 0, sets: 0, favorites: 0});
  const favorite = (value, id = printId(2)) => request('favorite', owner, {id, favorite: value})
    .then(response => response.json());
  assert.deepEqual(await favorite(true), {favorite: true});
  assert.deepEqual(await favorite(true), {favorite: true});
  assert.deepEqual(await profile(owner), {owned: 0, copies: 0, sets: 0, favorites: 1});
  const favorites = () => request('cards?view=favorites', owner).then(response => response.json());
  assert.deepEqual((await favorites()).cards.map(card => [card.id, card.favorite, card.quantity]), [[printId(2), true, 0]]);
  const anotherUser = {NARUTO_COLLECTOR_IDS: 'owner,other'};
  assert.deepEqual(await profile(other, anotherUser), {owned: 0, copies: 0, sets: 0, favorites: 0});
  assert.deepEqual((await (await request('cards?view=favorites', other, undefined, anotherUser)).json()).cards, []);
  assert.equal((await request('sets')).status, 401);
  assert.equal((await request('cards', other)).status, 403);
  assert.equal((await request('images?id=' + printId(2), other)).status, 403);
  assert.equal((await request('scan', other, {images: []})).status, 403);
  assert.equal((await request('scan', owner, {images: []})).status, 503);
  assert.equal((await request('scan', owner, {images: []}, {OPENAI_API_KEY: 'fixture'})).status, 400);
  assert.equal((await request('quantity', other, {id: printId(2), before: 0, quantity: 1})).status, 403);
  const signedPage = await request('cards?set=tier-1-wave-1&q=uzumaki', owner);
  assert.equal(signedPage.headers.get('Cache-Control'), 'no-store');
  assert.equal(signedPage.headers.get('Access-Control-Allow-Origin'), 'https://bloodfalka.github.io');
  const {cards, next} = await signedPage.json();
  const filtered = await (await request('cards?set=tier-1-wave-1&rarity=SR&finish=GOLD', owner)).json();
  assert.deepEqual(filtered.cards.map(card => card.id), [printId(2)]);
  const backed = await (await request('cards?back=1', owner)).json();
  assert.deepEqual(backed.cards.map(card => card.id), [printId(2)]);
  assert.equal((await request('cards?back=2', owner)).status, 400);
  const empty = await (await request('cards?set=tier-1-wave-1&rarity=UR', owner)).json();
  assert.deepEqual(empty.cards, []);
  assert.equal(cards.length, 36);
  assert.equal(cards[0].code, cards[1].code);
  assert.notEqual(cards[0].finish, cards[1].finish);
  assert.equal(cards[0].front, cards[1].front);
  const rest = await (await request('cards?set=tier-1-wave-1&after=' + next, owner)).json();
  assert.deepEqual(rest.cards.map(card => card.id), [printId(37), printId(38)]);
  assert.equal(rest.next, null);
  const promo = await (await request('cards?set=promo&view=missing', owner)).json();
  assert.equal(promo.cards[0].id, printId(2));

  const quantity = (before, value) => request('quantity', owner, {id: printId(2), before, quantity: value})
    .then(response => response.json());
  assert.deepEqual(await quantity(0, 1), {quantity: 1});
  assert.deepEqual(await quantity(0, 1), {quantity: 1, conflict: false});
  assert.deepEqual(await quantity(1, 2), {quantity: 2});
  assert.deepEqual(await quantity(1, 0), {quantity: 2, conflict: true});
  const stats = await (await request('sets', owner)).json();
  assert.equal(new URL(stats.sets[0].cover).pathname, '/' + cover);
  assert.equal(stats.sets[1].cover, null);
  assert.deepEqual(stats.sets[0].rarities, [{code: 'SR', total: 38}]);
  assert.deepEqual(stats.finishes, [{code: 'GOLD', total: 1}, {code: 'STD', total: 37}]);
  assert.deepEqual(stats.sets.map(set => [set.id, set.owned, set.total]), [['tier-1-wave-1', 1, 38], ['promo', 1, 1]]);
  assert.equal(stats.owned, 1);
  assert.equal(stats.copies, 2);
  assert.equal(stats.backs, 1);
  assert.deepEqual(stats.sets.map(set => set.backs), [1, 1]);
  assert.deepEqual(await profile(owner), {owned: 1, copies: 2, sets: 2, favorites: 1});
  const personal = await (await request('cards?view=owned', owner)).json();
  assert.deepEqual(personal.cards.map(card => [card.id, card.quantity]), [[printId(2), 2]]);
  const separate = await (await request('cards?view=owned', other, undefined, {NARUTO_COLLECTOR_IDS: 'owner,other'})).json();
  assert.deepEqual(separate.cards, []);
  assert.equal(db.prepare('SELECT count(*) AS total FROM collector_cards').first().total, 0);
  assert.deepEqual(await quantity(2, 1), {quantity: 1});
  assert.deepEqual(await quantity(1, 0), {quantity: 0});
  assert.deepEqual((await favorites()).cards.map(card => [card.id, card.favorite, card.quantity]), [[printId(2), true, 0]]);
  await quantity(0, 1);
  assert.deepEqual(await favorite(false), {favorite: false});
  assert.deepEqual(await favorite(false), {favorite: false});
  assert.deepEqual((await favorites()).cards, []);
  assert.deepEqual(await profile(owner), {owned: 1, copies: 1, sets: 2, favorites: 0});
  await quantity(1, 0);

  const originalFetch = globalThis.fetch;
  let providerCalls = 0;
  try {
    globalThis.fetch = async (url, options) => {
      providerCalls++;
      assert.equal(url, 'https://api.openai.com/v1/responses');
      const body = JSON.parse(options.body);
      assert.equal(body.text.format.name, 'naruto_printed_code');
      return Response.json({status: 'completed', output: [{type: 'message', content: [{
        type: 'output_text', text: JSON.stringify({cards: [{index: 0, code: 'NR-001', finish: 'unknown'}]}),
      }]}]});
    };
    const photo = {images: ['data:image/jpeg;base64,/9j/AAAA']};
    for (let attempt = 0; attempt < 2; attempt++) {
      const scanned = await (await request('scan', owner, photo, {OPENAI_API_KEY: 'fixture'})).json();
      assert.deepEqual(scanned.cards[0].candidates.map(card => card.id), [printId(1), printId(2)]);
      assert(scanned.cards[0].candidates.every(card => card.quantity === 0));
    }
    assert.equal(providerCalls, 1);
    assert.equal(db.prepare('SELECT count(*) AS total FROM naruto_collection').first().total, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }

  let r2Reads = 0;
  const mediaEnv = {...environment, NARUTO_MEDIA: {
    async get(name) {
      assert.equal(name, asset);
      r2Reads++;
      return {size: 1, body: 'x'};
    },
    async head(name) {
      assert.equal(name, asset);
      return {size: 1};
    },
  }};
  const signed = new URL(cards[1].back);
  const headersOnly = await mediaWorker.fetch(new Request(signed, {method: 'HEAD'}), mediaEnv);
  assert.equal(headersOnly.status, 200);
  assert.equal(headersOnly.body, null);
  const picture = await mediaWorker.fetch(new Request(signed), mediaEnv);
  assert.equal(picture.headers.get('Content-Type'), 'image/webp');
  assert.equal(await picture.text(), 'x');
  signed.pathname = signed.pathname.replace('11111111', '22222222');
  assert.equal((await mediaWorker.fetch(new Request(signed), mediaEnv)).status, 403);
  signed.search = '';
  assert.equal((await mediaWorker.fetch(new Request(signed), mediaEnv)).status, 403);
  assert.equal(r2Reads, 1);

  const silverBack = 'photos/naruto/kayou-cn/e1502ee7-fc7c-4d74-99a7-3f367f0be2b4.webp';
  const whiteBack = 'photos/naruto/kayou-cn/31d0b1cf-cdd7-4db4-9867-477a95427b39.webp';
  const updateBack = db.prepare('UPDATE naruto_prints SET code = ?, back_key = ? WHERE id = ?');
  updateBack.bind('NRZ09-SSR-001L3', silverBack, printId(2)).run();
  updateBack.bind('NRZ09-PU-001L4', whiteBack, printId(3)).run();
  const previews = await (await request('cards?set=promo', owner)).json();
  const silver = previews.cards.find(card => card.id === printId(2));
  assert.equal(new URL(previews.previewBack).pathname, '/' + silverBack);
  assert.equal(previews.previewBack, silver.back);
  assert.equal(previews.previewBackThumb, silver.backThumb);
  assert.equal(new URL(silver.backThumb).pathname, '/photos/naruto/kayou-cn/789edb33-5817-803f-586d-7817343a2cb6.webp');
  assert.equal(cards[0].backThumb, null);
  const refreshed = await (await request('images?id=' + printId(3), owner)).json();
  assert.equal(new URL(refreshed.back).pathname, '/' + whiteBack);
  assert.equal(new URL(refreshed.previewBack).pathname, '/' + silverBack);
  assert.equal((await (await request('cards?back=1', owner)).json()).cards.length, 2);
  updateBack.bind('NRZ09-SSR-001L3', null, printId(2)).run();
  const alternate = await (await request('cards?set=promo', owner)).json();
  assert.equal(new URL(alternate.previewBack).pathname, '/' + whiteBack);
  assert.equal(alternate.cards[0].back, null);
  console.log('Verified Naruto accounts, release covers, rarity and finish filters, cached scan candidates, isolated Favorites and copy counts, and R2 links.');
} finally {
  db?.close();
  rmSync(staging, {recursive: true, force: true});
}

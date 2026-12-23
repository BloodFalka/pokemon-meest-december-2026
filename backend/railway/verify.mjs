import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtempSync, readFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {openCollectorDatabase} from './database.mjs';
import {readTable, snapshotTables} from './schema.mjs';

const migration = readFileSync(new URL('../drizzle/0010_price_history_spans.sql', import.meta.url), 'utf8');

function verifyQuoteCorrections() {
  const staging = mkdtempSync(join(tmpdir(), 'collector-quote-test-'));
  const filename = join(staging, 'collector.sqlite');
  let db;
  try {
    const setup = new DatabaseSync(filename);
    setup.exec(`
      CREATE TABLE price_printings (
        id INTEGER PRIMARY KEY, source_set TEXT NOT NULL, source_card TEXT NOT NULL, variant TEXT NOT NULL
      );
      INSERT INTO price_printings VALUES (1, 'test-set', 'test-card', 'holo');
      PRAGMA user_version = 10;
    `);
    setup.exec(migration);
    setup.close();
    db = openCollectorDatabase(filename);
    const fixture = [[1, 3], [3, 3], [2, 3], [2, 4], [2, 3], [4, 3], [1, 2], [4, 5], [1, 2]];
    const daily = new Map();
    for (const [day, amount] of fixture) {
      const market = day % 2 ? 'cardmarket' : 'tcgplayer';
      const inputs = [
        ['test-set', 'test-card', 'holo', market, day, amount],
        ['test-set', 'test-card', 'holo', 'cardmarket', day, amount],
      ];
      db.batch([db.preparePriceSpans(JSON.stringify(inputs))]);
      for (const [, , , source, date, price] of inputs) daily.set(JSON.stringify([source, date]), price);
      const {results} = db.prepare('SELECT * FROM price_history_spans ORDER BY market_id, first_day').all();
      const recovered = new Map();
      for (const range of results) {
        for (let date = range.first_day; date <= range.last_day; date++) {
          const key = JSON.stringify([range.market_id ? 'tcgplayer' : 'cardmarket', date]);
          assert(!recovered.has(key));
          recovered.set(key, range.amount);
        }
      }
      assert.deepEqual(recovered, daily);
    }
    assert.equal(db.batch([db.preparePriceSpans(JSON.stringify([
      ['test-set', 'test-card', 'holo', 'cardmarket', 1, 2],
    ]))])[0].meta.changes, 0);
  } finally {
    db?.close();
    rmSync(staging, {recursive: true, force: true});
  }
}

function digest(db, table) {
  const hash = createHash('sha256');
  let count = 0;
  for (const row of readTable(db, table).iterate()) {
    hash.update(JSON.stringify(row));
    count++;
  }
  return hash.digest('hex') + ':' + count;
}

function legacyQueries(database) {
  function prepare(query) {
    const statement = database.prepare(query);
    return {bind: (...values) => ({all: () => ({results: statement.all(...values)})})};
  }
  return {prepare, batch: statements => statements.map(statement => statement.all())};
}

function equivalent(left, right) {
  if (typeof left === 'number' && typeof right === 'number') return Math.abs(left - right) < 1e-7;
  if (Array.isArray(left) && Array.isArray(right)) return left.length === right.length && left.every((value, i) => equivalent(value, right[i]));
  if (left && right && typeof left === 'object' && typeof right === 'object') {
    const keys = Object.keys(left).sort();
    return keys.join() === Object.keys(right).sort().join() && keys.every(key => equivalent(left[key], right[key]));
  }
  return Object.is(left, right);
}

async function verifyExistingCollections(legacyFilename, compactFilename) {
  const legacy = new DatabaseSync(legacyFilename, {readOnly: true});
  const next = new DatabaseSync(compactFilename, {readOnly: true});
  const target = openCollectorDatabase(compactFilename);
  try {
    for (const table of snapshotTables.filter(table => table !== 'price_history')) {
      assert.equal(digest(next, table), digest(legacy, table), 'Restored rows differ in ' + table);
    }
    console.log('Verified all 12 non-price tables.');
    const path = new URL('../dist/server/index.js', import.meta.url);
    const worker = readFileSync(path, 'utf8') + '\nexport {accountCollectionHistory};';
    const {accountCollectionHistory} = await import('data:text/javascript;base64,' + Buffer.from(worker).toString('base64'));
    let collections = 0;
    for (const {user_id} of legacy.prepare('SELECT DISTINCT user_id FROM collector_cards WHERE quantity > 0').iterate()) {
      const before = await accountCollectionHistory(legacyQueries(legacy), user_id);
      const after = await accountCollectionHistory(target, user_id);
      assert(equivalent(before, after), 'Collection values differ between the source and compact history');
      collections++;
    }
    console.log('Verified value history for', collections, 'nonempty collections.');
  } finally {
    target.close();
    next.close();
    legacy.close();
  }
}

verifyQuoteCorrections();
console.log('Verified consecutive prices, gaps, repeated quotes, historical corrections, and independent marketplaces.');
if (process.argv.length === 4) await verifyExistingCollections(process.argv[2], process.argv[3]);

await import('./verify-collection-shares.mjs');

const {narutoAdmin} = await import('./naruto-admin.mjs');
const narutoDatabase = new DatabaseSync(':memory:');
const originalImportToken = process.env.NARUTO_IMPORT_TOKEN;
process.env.NARUTO_IMPORT_TOKEN = 'naruto-verification-token';
try {
  const request = new Request('http://localhost/internal/naruto-catalog', {
    headers: {authorization: 'Bearer naruto-verification-token'},
  });
  const response = await narutoAdmin(request, '', async () => ({
    prepare: sql => ({first: () => narutoDatabase.prepare(sql).get()}),
  }));
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {imported: false});
  console.log('Verified private Naruto endpoint with asynchronous SQLite initialization.');
} finally {
  if (originalImportToken === undefined) delete process.env.NARUTO_IMPORT_TOKEN;
  else process.env.NARUTO_IMPORT_TOKEN = originalImportToken;
  narutoDatabase.close();
}

await import('./verify-naruto-collection.mjs');

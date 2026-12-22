import {createHash} from 'node:crypto';
import {chmodSync, closeSync, openSync, unlinkSync} from 'node:fs';
import {createInterface} from 'node:readline';
import {DatabaseSync} from 'node:sqlite';
import {checkedTransaction, installLegacySchema, readTable, snapshotTables, tableFields} from './schema.mjs';

const source = 'https://pokemon-meest-shared.abiboblf.chatgpt.site/internal/migration-snapshot';
const destination = process.argv[2];
if (!destination) throw new Error('Provide a new SQLite backup path');
console.log('Ready for the snapshot key on stdin.');
const reader = createInterface({input: process.stdin, terminal: false});
const [token] = (await reader[Symbol.asyncIterator]().next()).value?.trim().split(/\s+/) ?? [];
reader.close();
if (!/^[a-f0-9]{64}$/.test(token ?? '')) throw new Error('Invalid snapshot key');

async function fetchSnapshot(query) {
  const url = new URL(source);
  url.search = new URLSearchParams(query).toString();
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const response = await fetch(url, {headers: {Authorization: 'Bearer ' + token}, signal: AbortSignal.timeout(28_000)});
      if (response.ok) return await response.json();
      if (response.status < 500 && response.status !== 429) throw new Error('Snapshot HTTP ' + response.status);
    } catch (error) {
      if (/^Snapshot HTTP/.test(error.message) || attempt === 3) throw error;
    }
    await new Promise(resolve => setTimeout(resolve, 500 * (attempt + 1)));
  }
  throw new Error('Snapshot remained unavailable');
}

const opened = openSync(destination, 'wx', 0o600);
closeSync(opened);
chmodSync(destination, 0o600);
const database = new DatabaseSync(destination);
try {
  database.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  installLegacySchema(database);
  const triggers = database.prepare("SELECT name, sql FROM sqlite_schema WHERE type='trigger' AND tbl_name='collector_cards'").all();
  for (const {name} of triggers) database.exec('DROP TRIGGER ' + name);

  const initial = (await fetchSnapshot({})).counts;
  const results = {};
  const copy = async table => {
    const columns = tableFields(database, table).map(field => field.name);
    const placeholders = columns.map(() => '?').join(', ');
    const insert = database.prepare('INSERT INTO ' + table + ' (' + columns.join(', ') + ') VALUES (' + placeholders + ')');
    const copied = createHash('sha256');
    let count = 0;
    let after;
    do {
      const {rows, next} = await fetchSnapshot(after === undefined ? {table} : {table, after: JSON.stringify(after)});
      if (!Array.isArray(rows) || !(next === null || Array.isArray(next))) throw new Error('Incomplete page from ' + table);
      checkedTransaction(database, () => {
        for (const row of rows) {
          const values = columns.map(key => row[key]);
          if (values.includes(undefined)) throw new Error('Missing column in ' + table);
          insert.run(...values);
          copied.update(JSON.stringify(values));
          count++;
        }
      });
      after = next ?? undefined;
    } while (after !== undefined);
    const restored = createHash('sha256');
    for (const row of readTable(database, table).iterate()) restored.update(JSON.stringify(columns.map(key => row[key])));
    const digest = copied.digest('hex');
    if (digest !== restored.digest('hex')) throw new Error('Restored rows differ from the source for ' + table);
    results[table] = count;
    console.log(table, count);
  };

  await copy('collector_users');
  await copy('price_printings');
  const rest = snapshotTables.filter(table => table !== 'collector_users' && table !== 'price_printings');
  for (let index = 0; index < rest.length; index += 3) await Promise.all(rest.slice(index, index + 3).map(copy));
  for (const {sql} of triggers) database.exec(sql);
  const final = (await fetchSnapshot({})).counts;
  for (const table of snapshotTables) {
    if (initial[table] !== results[table] || final[table] !== results[table]) {
      throw new Error('Source changed while copying ' + table);
    }
  }
  if (database.prepare('PRAGMA integrity_check').get().integrity_check !== 'ok' || database.prepare('PRAGMA foreign_key_check').get()) {
    throw new Error('Backup integrity check failed');
  }
  database.exec("INSERT INTO catalog_search_terms(catalog_search_terms, rank) VALUES('integrity-check', 1)");
  database.exec('PRAGMA wal_checkpoint(TRUNCATE)');
  console.log('Verified source rows, SQLite constraints, and full-text search index.');
} catch (error) {
  database.close();
  unlinkSync(destination);
  throw error;
}
database.close();

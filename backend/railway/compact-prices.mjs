import {openSync, closeSync, unlinkSync, readFileSync} from 'node:fs';
import {backup, DatabaseSync} from 'node:sqlite';
import {checkedTransaction} from './schema.mjs';

const [source, destination] = process.argv.slice(2);
if (!source || !destination) throw new Error('Provide a verified source backup and a new destination path');
const target = openSync(destination, 'wx', 0o600);
closeSync(target);
const original = new DatabaseSync(source, {readOnly: true});
let database;

try {
  await backup(original, destination);
  database = new DatabaseSync(destination);
  database.exec('PRAGMA foreign_keys = ON');
  const migration = readFileSync(new URL('../drizzle/0010_price_history_spans.sql', import.meta.url), 'utf8');
  const sourceHistory = original.prepare(`
    SELECT printing_id, (market = 'tcgplayer') AS market_id, day, amount
    FROM price_history ORDER BY printing_id, market, day
  `);
  let days = 0;
  let spans = 0;
  checkedTransaction(database, () => {
    database.exec(migration);
    const insert = database.prepare('INSERT INTO price_history_spans VALUES (?, ?, ?, ?, ?)');
    let span;
    const record = () => {
      if (!span) return;
      insert.run(span.printing_id, span.market_id, span.first_day, span.last_day, span.amount);
      spans++;
    };
    for (const row of sourceHistory.iterate()) {
      days++;
      if (span && span.printing_id === row.printing_id && span.market_id === row.market_id
        && span.last_day + 1 === row.day && span.amount === row.amount) {
        span.last_day = row.day;
      } else {
        record();
        span = {...row, first_day: row.day, last_day: row.day};
      }
    }
    record();

    const legacy = sourceHistory.iterate();
    const reconstructed = database.prepare('SELECT * FROM price_history_spans ORDER BY printing_id, market_id, first_day');
    for (const range of reconstructed.iterate()) {
      for (let day = range.first_day; day <= range.last_day; day++) {
        const row = legacy.next().value;
        if (!row || row.printing_id !== range.printing_id || row.market_id !== range.market_id
          || row.day !== day || row.amount !== range.amount) throw new Error('Compressed price history differs from the source');
      }
    }
    if (!legacy.next().done) throw new Error('Compressed price history omits observations');
    database.exec('DROP TABLE price_history; PRAGMA user_version = 10');
  });
  database.exec('VACUUM; PRAGMA wal_checkpoint(TRUNCATE)');
  if (database.prepare('PRAGMA integrity_check').get().integrity_check !== 'ok' || database.prepare('PRAGMA foreign_key_check').get()) {
    throw new Error('Compressed database integrity check failed');
  }
  console.log('Verified all original price points:', days, 'represented by', spans, 'intervals.');
} catch (error) {
  database?.close();
  unlinkSync(destination);
  throw error;
} finally {
  original.close();
}
database.close();

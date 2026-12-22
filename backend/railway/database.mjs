import {DatabaseSync} from 'node:sqlite';
import {checkedTransaction} from './schema.mjs';

function priceWriter(database) {
  const previous = database.prepare(`
    SELECT first_day, last_day, amount FROM price_history_spans
    WHERE printing_id = ? AND market_id = ? AND first_day < ? ORDER BY first_day DESC LIMIT 1
  `);
  const following = database.prepare(`
    SELECT first_day, last_day, amount FROM price_history_spans
    WHERE printing_id = ? AND market_id = ? AND first_day BETWEEN ? AND ? ORDER BY first_day
  `);
  const remove = database.prepare('DELETE FROM price_history_spans WHERE printing_id = ? AND market_id = ? AND first_day = ?');
  const save = database.prepare(`
    INSERT INTO price_history_spans VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(printing_id, market_id, first_day) DO UPDATE SET last_day = excluded.last_day, amount = excluded.amount
  `);
  return ({printing_id, market_id, day, amount}) => {
    const prefix = [printing_id, market_id];
    const earlier = previous.get(...prefix, day);
    const old = following.all(...prefix, day, day + 1);
    if (earlier?.last_day >= day - 1) old.unshift(earlier);
    if (old.some(range => range.first_day <= day && range.last_day >= day && range.amount === amount)) return 0;

    const parts = [{first_day: day, last_day: day, amount}];
    for (const range of old) {
      if (range.first_day < day) parts.push({...range, last_day: Math.min(range.last_day, day - 1)});
      if (range.last_day > day) parts.push({...range, first_day: Math.max(range.first_day, day + 1)});
    }
    const merged = [];
    for (const part of parts.sort((left, right) => left.first_day - right.first_day)) {
      const tail = merged.at(-1);
      if (tail?.amount === part.amount && tail.last_day + 1 === part.first_day) tail.last_day = part.last_day;
      else merged.push(part);
    }
    for (const range of old) {
      if (!merged.some(next => next.first_day === range.first_day)) remove.run(...prefix, range.first_day);
    }
    for (const range of merged) {
      if (!old.some(before => before.first_day === range.first_day && before.last_day === range.last_day && before.amount === range.amount)) {
        save.run(...prefix, range.first_day, range.last_day, range.amount);
      }
    }
    return 1;
  };
}

export function openCollectorDatabase(filename) {
  const database = new DatabaseSync(filename);
  if (database.prepare('PRAGMA user_version').get().user_version !== 10) {
    database.close();
    throw new Error('The Railway volume needs a verified collector database');
  }
  database.exec('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000');

  const pageCount = database.prepare('PRAGMA page_count');
  const pageSize = database.prepare('PRAGMA page_size').get().page_size;
  const putPrice = priceWriter(database);
  const priceRows = database.prepare(`
    SELECT p.id AS printing_id, json_extract(q.value, '$[3]') = 'tcgplayer' AS market_id,
      json_extract(q.value, '$[4]') AS day, json_extract(q.value, '$[5]') AS amount
    FROM json_each(?) AS q
    JOIN price_printings AS p ON (p.source_set, p.source_card, p.variant) =
      (json_extract(q.value, '$[0]'), json_extract(q.value, '$[1]'), json_extract(q.value, '$[2]'))
    ORDER BY q.key
  `);
  const meta = (changes = 0) => ({changes, size_after: pageCount.get().page_count * pageSize});

  function prepare(sql) {
    const statement = database.prepare(sql);
    function bound(values) {
      return {
        bind: (...parameters) => bound(parameters),
        first: () => statement.get(...values) ?? null,
        all: () => ({results: statement.all(...values), meta: meta()}),
        run: () => ({results: [], meta: meta(Number(statement.run(...values).changes))}),
        execute: () => statement.columns().length
          ? {results: statement.all(...values), meta: meta()}
          : {results: [], meta: meta(Number(statement.run(...values).changes))},
      };
    }
    return bound([]);
  }
  return {
    compactPrices: true,
    prepare,
    preparePriceSpans: (values) => ({
      execute() {
        let changes = 0;
        for (const price of priceRows.iterate(values)) changes += putPrice(price);
        return {results: [], meta: meta(changes)};
      },
    }),
    batch: (statements) => checkedTransaction(database, () => statements.map(statement => statement.execute())),
    close: () => database.close(),
  };
}

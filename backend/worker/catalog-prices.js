// Source IDs identify a printing even if multiple local checklists contain it.
// Store a quote on the marketplace's reported date. A missing quote never
// erases a historical record. Cardmarket uses EUR and TCGplayer uses USD.
function catalogPriceRows(cards) {
  const rows = [];
  for (const card of cards) {
    const ref = card.cardCorpus;
    if (typeof ref?.set !== 'string' || !ref.set || typeof ref.card !== 'string' || !ref.card || !Array.isArray(card.variants)) continue;
    for (const variant of card.variants) {
      if (typeof variant?.id !== 'string' || !variant.id || !Array.isArray(variant.prices)) continue;
      for (const quote of variant.prices) {
        const currency = quote?.market === 'cardmarket' ? 'EUR' : quote?.market === 'tcgplayer' ? 'USD' : undefined;
        if (!currency || quote.currency !== currency || !Number.isFinite(quote.amount) || quote.amount < 0
          || typeof quote.day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(quote.day)) continue;
        const date = new Date(quote.day + 'T00:00:00Z');
        const day = date.getTime() / 86_400_000;
        if (!Number.isInteger(day) || day < 0 || date.toISOString().slice(0, 10) !== quote.day) continue;
        rows.push([ref.set, ref.card, variant.id, quote.market, day, quote.amount]);
      }
    }
  }
  return rows;
}

function prepareCatalogPrices(db, cards) {
  const rows = catalogPriceRows(cards);
  if (!rows.length) return [];
  const values = JSON.stringify(rows);
  const printings = db.prepare(`
    INSERT INTO price_printings (source_set, source_card, variant)
    SELECT DISTINCT json_extract(value, '$[0]'), json_extract(value, '$[1]'), json_extract(value, '$[2]')
    FROM json_each(?)
    WHERE true
    ON CONFLICT (source_set, source_card, variant) DO NOTHING
  `).bind(values);
  if (db.compactPrices) return [printings, db.preparePriceSpans(values)];
  const history = db.prepare(`
    INSERT INTO price_history (printing_id, market, day, amount)
    SELECT p.id, json_extract(q.value, '$[3]'), json_extract(q.value, '$[4]'), json_extract(q.value, '$[5]')
    FROM json_each(?) AS q
    JOIN price_printings AS p
      ON p.source_set = json_extract(q.value, '$[0]')
      AND p.source_card = json_extract(q.value, '$[1]')
      AND p.variant = json_extract(q.value, '$[2]')
    WHERE true
    ON CONFLICT (printing_id, market, day) DO UPDATE SET amount = excluded.amount
    WHERE price_history.amount <> excluded.amount
  `).bind(values);
  return [printings, history];
}

async function publicPriceHistory(url, db) {
  const identifiers = ['set', 'card', 'variant'].map(key => url.searchParams.get(key));
  if (identifiers.some(value => !value || value.length > 240 || /[\p{Cc}]/u.test(value))) {
    return catalogPublic('{"error":"invalid_printing"}', 400);
  }
  const columns = db.compactPrices ? "CASE market_id WHEN 1 THEN 'tcgplayer' ELSE 'cardmarket' END AS market, first_day, last_day"
    : 'market, day AS first_day, day AS last_day';
  const table = db.compactPrices ? 'price_history_spans' : 'price_history';
  const {results} = await db.prepare(`
    SELECT ${columns}, amount
    FROM price_printings JOIN ${table} ON ${table}.printing_id = price_printings.id
    WHERE (source_set, source_card, variant) = (?, ?, ?)
    ORDER BY market, first_day
  `).bind(...identifiers).all();
  const history = {};
  for (const {market, first_day: start, last_day: end, amount} of results) {
    const points = history[market] ??= [];
    for (let day = start; day <= end; day++) points.push([day, amount]);
  }
  return catalogPublic(JSON.stringify(history), 200, 300);
}

async function publicPriceBaselines(url, db) {
  let keys;
  try {
    keys = url.searchParams.getAll('id').map(key => JSON.parse(key));
    if (!keys.length || keys.length > 24 || keys.some(key => !Array.isArray(key) || key.length !== 4
      || key.slice(0, 3).some(value => typeof value !== 'string' || !value || value.length > 240 || /[\p{Cc}]/u.test(value))
      || !['cardmarket', 'tcgplayer'].includes(key[3]))) {
      throw new Error('Invalid printing key');
    }
  } catch {
    return catalogPublic('{"error":"invalid_printings"}', 400);
  }

  const cutoff = new Date();
  cutoff.setUTCHours(0, 0, 0, 0);
  const day = cutoff.getUTCDate();
  cutoff.setUTCDate(1);
  cutoff.setUTCMonth(cutoff.getUTCMonth() - 1);
  const lastDay = new Date(Date.UTC(cutoff.getUTCFullYear(), cutoff.getUTCMonth() + 1, 0)).getUTCDate();
  cutoff.setUTCDate(Math.min(day, lastDay));
  const baseline = cutoff.getTime() / 86_400_000;
  const table = db.compactPrices ? 'price_history_spans' : 'price_history';
  const dayColumn = db.compactPrices ? 'first_day' : 'day';
  const count = db.compactPrices ? 'SUM(last_day - first_day + 1)' : 'COUNT(*)';
  const marketMatch = market => db.compactPrices ? 'market_id = (' + market + " = 'tcgplayer')" : 'market = ' + market;
  const {results} = await db.prepare(`
    WITH baselines AS MATERIALIZED (
      SELECT ids.value AS id, printing.id AS printing, ids.value ->> 3 AS market, (
        SELECT amount FROM ${table}
        WHERE printing_id = printing.id AND ${marketMatch('(ids.value ->> 3)')} AND ${dayColumn} <= ?
        ORDER BY ${dayColumn} DESC LIMIT 1
      ) AS previous
      FROM json_each(?) AS ids
      JOIN price_printings AS printing ON (source_set, source_card, variant) =
        (ids.value ->> 0, ids.value ->> 1, ids.value ->> 2)
    )
    SELECT id, previous, CASE WHEN previous IS NULL OR previous <= 0 THEN (
      SELECT MAX(amount) FROM ${table}
      WHERE printing_id = baselines.printing AND ${marketMatch('baselines.market')}
      HAVING ${count} >= 2
    ) END AS peak
    FROM baselines
  `).bind(baseline, JSON.stringify(keys)).all();

  return catalogPublic(JSON.stringify({baseline, amounts: Object.fromEntries(results.map(
    ({id, previous, peak}) => [id, {previous, peak}],
  ))}), 200, 300);
}

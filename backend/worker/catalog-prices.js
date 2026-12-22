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
  const {results} = await db.prepare(`
    SELECT market, day, amount
    FROM price_printings JOIN price_history ON price_history.printing_id = price_printings.id
    WHERE (source_set, source_card, variant) = (?, ?, ?)
    ORDER BY market, day
  `).bind(...identifiers).all();
  const history = {};
  for (const {market, day, amount} of results) {
    (history[market] ??= []).push([day, amount]);
  }
  return catalogPublic(JSON.stringify(history), 200, 300);
}

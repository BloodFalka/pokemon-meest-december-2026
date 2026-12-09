async function publicExchangeRates(db) {
  const row = await db.prepare('SELECT day, usd, jpy, eur FROM exchange_rates WHERE id = 1').first();
  if (!row) return catalogPublic('{"error":"rates_unavailable"}', 503);
  return catalogPublic(JSON.stringify({
    day: row.day, rates: {USD: row.usd, JPY: row.jpy, EUR: row.eur, UAH: 1},
  }), 200, 300);
}

async function saveExchangeRates(db, body) {
  const {day, rates} = body ?? {};
  const values = [rates?.USD, rates?.JPY, rates?.EUR];
  const date = typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day) && new Date(day);
  if (!date || !Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== day
    || !values.every(rate => Number.isFinite(rate) && rate > 0)) {
    return Response.json({error: 'invalid_exchange_rates'}, {status: 400});
  }
  const {meta} = await db.prepare(
    'INSERT INTO exchange_rates (id, day, usd, jpy, eur) VALUES (1, ?, ?, ?, ?) '
    + 'ON CONFLICT (id) DO UPDATE SET day = excluded.day, usd = excluded.usd, jpy = excluded.jpy, eur = excluded.eur '
    + 'WHERE excluded.day >= exchange_rates.day AND (exchange_rates.day, exchange_rates.usd, exchange_rates.jpy, exchange_rates.eur) '
    + 'IS NOT (excluded.day, excluded.usd, excluded.jpy, excluded.eur)'
  ).bind(day, ...values).run();
  return Response.json({day, stored: meta.changes === 1});
}

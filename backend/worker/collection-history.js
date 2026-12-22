// Value the copies held today using each printing's latest available quote on each past day.
async function accountCollectionHistory(db, userId) {
  const end = Math.floor(Date.now() / 86_400_000);
  const start = end - 366;
  const {results} = await db.prepare(`
    WITH owned AS MATERIALIZED (
      SELECT
        indexed.language, indexed.card_id, saved.card_key, saved.quantity,
        saved.card ->> '$.variant.id' AS saved_variant,
        catalog.payload -> ('$.cards[' || indexed.position || ']') AS card
      FROM collector_cards AS saved
      JOIN catalog_search_cards AS indexed
        ON (indexed.language, indexed.set_id, indexed.card_id) =
          (saved.card ->> 'lang', saved.card ->> 'set', saved.card ->> 'cardId')
      JOIN catalog ON (catalog.language, catalog.set_id) = (indexed.language, indexed.set_id)
      WHERE saved.user_id = ? AND saved.quantity > 0
    ), variants AS MATERIALIZED (
      SELECT language, card_key, quantity, card, COALESCE((
        SELECT value FROM json_each(owned.card, '$.variants')
        WHERE value ->> 'id' = COALESCE(saved_variant, owned.card ->> 'defaultVariant')
        LIMIT 1
      ), CASE WHEN saved_variant IS NULL THEN card -> '$.variants[0]' END) AS variant
      FROM owned WHERE card ->> 'id' = card_id
    ), markets AS (
      SELECT printing.id AS printing, variants.quantity, COALESCE(
        MAX(quote.value ->> 'market') FILTER (
          WHERE quote.value ->> 'market' = CASE variants.language WHEN 'en' THEN 'tcgplayer' ELSE 'cardmarket' END
        ), MIN(quote.value ->> 'market')
      ) AS market
      FROM variants
      JOIN price_printings AS printing ON (printing.source_set, printing.source_card, printing.variant) =
        (card ->> '$.cardCorpus.set', card ->> '$.cardCorpus.card', variants.variant ->> 'id')
      JOIN json_each(variants.variant, '$.prices') AS quote
      WHERE (quote.value ->> 'market', quote.value ->> 'currency') IN (('cardmarket', 'EUR'), ('tcgplayer', 'USD'))
        AND typeof(quote.value ->> 'amount') IN ('real', 'integer') AND quote.value ->> 'amount' >= 0
      GROUP BY variants.card_key, printing.id, variants.quantity
    ), holdings AS MATERIALIZED (
      SELECT printing, market, SUM(quantity) AS quantity
      FROM markets GROUP BY printing, market
    ), observations AS (
      SELECT holding.printing, holding.market, holding.quantity, history.day, history.amount
      FROM holdings AS holding
      JOIN price_history AS history ON (history.printing_id, history.market, history.day) =
        (holding.printing, holding.market, (
          SELECT day FROM price_history
          WHERE printing_id = holding.printing AND market = holding.market AND day < ?
          ORDER BY day DESC LIMIT 1
        ))
      UNION ALL
      SELECT holding.printing, holding.market, holding.quantity, history.day, history.amount
      FROM holdings AS holding
      JOIN price_history AS history ON (history.printing_id, history.market) = (holding.printing, holding.market)
        AND history.day BETWEEN ? AND ?
    ), changes AS (
      SELECT MAX(day, ?) AS day, market, quantity, amount,
        LAG(amount) OVER (PARTITION BY printing, market ORDER BY day) AS previous
      FROM observations
    )
    SELECT day,
      SUM(CASE WHEN market = 'tcgplayer' THEN (amount - COALESCE(previous, 0)) * quantity ELSE 0 END) AS usd,
      SUM(CASE WHEN market = 'cardmarket' THEN (amount - COALESCE(previous, 0)) * quantity ELSE 0 END) AS eur,
      SUM(CASE WHEN previous IS NULL THEN quantity ELSE 0 END) AS copies
    FROM changes GROUP BY day ORDER BY day
  `).bind(userId, start, start, end, start).all();

  // Prices carry forward until a newer observation. Keep coverage for each point
  // so prices appearing for the first time are distinguishable from market movement.
  const points = [];
  let usd = 0;
  let eur = 0;
  let copies = 0;
  let next = 0;
  for (let day = results[0]?.day ?? end + 1; day <= end; day++) {
    const change = results[next];
    if (change?.day === day) {
      usd += change.usd;
      eur += change.eur;
      copies += change.copies;
      next++;
    }
    points.push([day, Math.max(0, usd), Math.max(0, eur), copies]);
  }
  return {points};
}

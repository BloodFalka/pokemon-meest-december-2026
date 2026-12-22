// Value each day's closing inventory. The journal lets us reconstruct the
// starting balance from today's holdings, including cards since removed.
async function accountCollectionHistory(db, userId) {
  const end = Math.floor(Date.now() / 86_400_000);
  const start = end - 366;
  const initialQuote = db.compactPrices ? `
    SELECT amount FROM price_history_spans
    WHERE printing_id = instruments.printing AND market_id = (instruments.market = 'tcgplayer')
      AND first_day < (SELECT start_day FROM bounds) ORDER BY first_day DESC LIMIT 1
  ` : `
    SELECT amount FROM price_history
    WHERE printing_id = instruments.printing AND market = instruments.market
      AND day < (SELECT start_day FROM bounds) ORDER BY day DESC LIMIT 1
  `;
  const quotes = db.compactPrices ? `
    SELECT instruments.printing, instruments.market, MAX(history.first_day, bounds.start_day),
      MIN(history.last_day, bounds.end_day), history.amount
    FROM instruments CROSS JOIN bounds JOIN price_history_spans AS history
      ON history.printing_id = instruments.printing AND history.market_id = (instruments.market = 'tcgplayer')
    WHERE history.last_day >= bounds.start_day AND history.first_day <= bounds.end_day
    UNION ALL
    SELECT printing, market, day + 1, until, amount FROM quotes WHERE day < until
  ` : `
    SELECT instruments.printing, instruments.market, history.day, history.day, history.amount
    FROM instruments JOIN price_history AS history
      ON (history.printing_id, history.market) = (instruments.printing, instruments.market)
    WHERE history.day BETWEEN (SELECT start_day FROM bounds) AND (SELECT end_day FROM bounds)
  `;
  const [valuations, movements, inventory] = await db.batch([
    db.prepare(`
      WITH RECURSIVE bounds AS (SELECT ? AS user_id, ? AS start_day, ? AS end_day),
      current_cards AS MATERIALIZED (
        SELECT card_key, card, quantity FROM collector_cards
        WHERE user_id = (SELECT user_id FROM bounds) AND quantity > 0
      ), events AS MATERIALIZED (
        SELECT card_key, card, changed_at / 86400 AS day, delta
        FROM collector_collection_events
        WHERE user_id = (SELECT user_id FROM bounds) AND changed_at >= (SELECT start_day * 86400 FROM bounds)
      ), cards AS (
        SELECT card_key, card, quantity FROM current_cards
        UNION ALL
        SELECT card_key, MAX(card), 0 FROM events
        WHERE card_key NOT IN (SELECT card_key FROM current_cards)
        GROUP BY card_key
      ), indexed_cards AS (
        SELECT indexed.language, indexed.card_id, saved.card_key, saved.quantity,
          saved.card ->> '$.variant.id' AS saved_variant,
          catalog.payload -> ('$.cards[' || indexed.position || ']') AS card
        FROM cards AS saved
        JOIN catalog_search_cards AS indexed
          ON (indexed.language, indexed.set_id, indexed.card_id) =
            (saved.card ->> 'lang', saved.card ->> 'set', saved.card ->> 'cardId')
        JOIN catalog ON (catalog.language, catalog.set_id) = (indexed.language, indexed.set_id)
      ), variants AS MATERIALIZED (
        SELECT language, card_key, quantity, card, COALESCE((
          SELECT value FROM json_each(indexed_cards.card, '$.variants')
          WHERE value ->> 'id' = COALESCE(saved_variant, indexed_cards.card ->> 'defaultVariant')
          LIMIT 1
        ), CASE WHEN saved_variant IS NULL THEN card -> '$.variants[0]' END) AS variant
        FROM indexed_cards WHERE card ->> 'id' = card_id
      ), holdings AS MATERIALIZED (
        SELECT variants.card_key, printing.id AS printing, variants.quantity, COALESCE(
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
      ), event_totals AS (
        SELECT card_key, SUM(delta) AS delta FROM events GROUP BY card_key
      ), instruments AS (
        SELECT holding.printing, holding.market, SUM(holding.quantity - COALESCE(event_totals.delta, 0)) AS opening
        FROM holdings AS holding LEFT JOIN event_totals USING (card_key)
        GROUP BY holding.printing, holding.market
      ), quotes(printing, market, day, until, amount) AS (${quotes}), changes AS (
        SELECT printing, market, (SELECT start_day - 1 FROM bounds) AS day, opening AS delta, (${initialQuote}) AS quote
        FROM instruments
        UNION ALL
        SELECT holding.printing, holding.market, events.day, events.delta, NULL
        FROM holdings AS holding JOIN events USING (card_key)
        WHERE events.day <= (SELECT end_day FROM bounds)
        UNION ALL
        SELECT printing, market, day, 0, amount FROM quotes
      ), daily AS MATERIALIZED (
        SELECT printing, market, day, SUM(delta) AS delta, MAX(quote) AS quote FROM changes GROUP BY printing, market, day
      ), balances AS (
        SELECT printing, market, day, SUM(delta) OVER days AS quantity,
          MAX(CASE WHEN quote IS NOT NULL THEN day END) OVER days AS quote_day
        FROM daily
        WINDOW days AS (PARTITION BY printing, market ORDER BY day ROWS UNBOUNDED PRECEDING)
      ), priced AS (
        SELECT balance.printing, balance.market, balance.day, balance.quantity, quoted.quote AS price
        FROM balances AS balance
        LEFT JOIN daily AS quoted ON (quoted.printing, quoted.market, quoted.day) = (balance.printing, balance.market, balance.quote_day)
      ), changes_from_previous AS (
        SELECT *, LAG(quantity, 1, 0) OVER days AS previous_quantity, LAG(price) OVER days AS previous_price
        FROM priced WINDOW days AS (PARTITION BY printing, market ORDER BY day)
      ), effects AS (
        SELECT day, market,
          COALESCE(price, 0) * quantity - COALESCE(previous_price, 0) * previous_quantity AS value_change,
          (CASE WHEN price IS NOT NULL THEN quantity ELSE 0 END)
            - (CASE WHEN previous_price IS NOT NULL THEN previous_quantity ELSE 0 END) AS priced_copies,
          COALESCE(price, 0) * (quantity - previous_quantity) AS inventory_value,
          CASE WHEN previous_price IS NOT NULL THEN (price - previous_price) * previous_quantity ELSE 0 END AS market_value,
          CASE WHEN previous_price IS NULL THEN COALESCE(price, 0) * previous_quantity ELSE 0 END AS new_quote_value
        FROM changes_from_previous
      )
      SELECT day,
        COALESCE(SUM(value_change) FILTER (WHERE market = 'tcgplayer'), 0) AS usd,
        COALESCE(SUM(value_change) FILTER (WHERE market = 'cardmarket'), 0) AS eur,
        SUM(priced_copies) AS copies,
        COALESCE(SUM(inventory_value) FILTER (WHERE market = 'tcgplayer'), 0) AS inventory_usd,
        COALESCE(SUM(inventory_value) FILTER (WHERE market = 'cardmarket'), 0) AS inventory_eur,
        COALESCE(SUM(market_value) FILTER (WHERE market = 'tcgplayer'), 0) AS market_usd,
        COALESCE(SUM(market_value) FILTER (WHERE market = 'cardmarket'), 0) AS market_eur,
        COALESCE(SUM(new_quote_value) FILTER (WHERE market = 'tcgplayer'), 0) AS new_quotes_usd,
        COALESCE(SUM(new_quote_value) FILTER (WHERE market = 'cardmarket'), 0) AS new_quotes_eur
      FROM effects GROUP BY day ORDER BY day
    `).bind(userId, start, end),
    db.prepare(`
      SELECT changed_at / 86400 AS day,
        SUM(MAX(delta, 0)) AS added, SUM(MAX(-delta, 0)) AS removed
      FROM collector_collection_events WHERE user_id = ? AND changed_at >= ?
      GROUP BY day ORDER BY day
    `).bind(userId, start * 86400),
    db.prepare(`
      SELECT COALESCE((SELECT SUM(quantity) FROM collector_cards WHERE user_id = ?), 0) AS copies,
        (SELECT MIN(changed_at) / 86400 FROM collector_collection_events WHERE user_id = ?) AS tracked_from
    `).bind(userId, userId),
  ]);

  const [current] = inventory.results;
  const events = movements.results.filter(event => event.day <= end);
  let holdings = current.copies - movements.results.reduce((net, event) => net + event.added - event.removed, 0);
  let usd = 0;
  let eur = 0;
  let pricedCopies = 0;
  let valuationIndex = 0;
  let eventIndex = 0;
  const points = [];
  const effects = [];
  for (let day = start - 1; day <= end; day++) {
    const change = valuations.results[valuationIndex];
    if (change?.day === day) {
      usd += change.usd;
      eur += change.eur;
      pricedCopies += change.copies;
      valuationIndex++;
      if (day >= start && (change.inventory_usd || change.inventory_eur || change.market_usd || change.market_eur
        || change.new_quotes_usd || change.new_quotes_eur)) {
        effects.push({
          day,
          inventory: [change.inventory_usd, change.inventory_eur],
          market: [change.market_usd, change.market_eur],
          newQuotes: [change.new_quotes_usd, change.new_quotes_eur],
        });
      }
    }
    const event = events[eventIndex];
    if (event?.day === day) {
      holdings += event.added - event.removed;
      eventIndex++;
    }
    if (day >= start && (pricedCopies > 0 || points.length > 0)) {
      points.push([day, Math.max(0, usd), Math.max(0, eur), pricedCopies, holdings]);
    }
  }
  return {points, events, effects, trackedFrom: current.tracked_from};
}

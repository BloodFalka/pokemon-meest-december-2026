const catalogCardPageSize = 36;
const catalogCardIndexVersion = 2;
const missingSearchRarity = 'Без даних';
const catalogRarityNames = new Map([
  ['c', 'C'], ['common', 'C'], ['u', 'U'], ['uncommon', 'U'], ['r', 'R'], ['rare', 'R'],
  ['rr', 'RR'], ['double rare', 'RR'], ['ar', 'AR'], ['art rare', 'AR'],
  ['sr', 'SR'], ['super rare', 'SR'], ['sar', 'SAR'], ['special art rare', 'SAR'],
  ['chr', 'CHR'], ['character rare', 'CHR'], ['promo', 'Промо'],
  ['black star promo', 'Промо'], ['basic energy', 'Базова енергія'],
]);
// Mix the title, the card number in the catalog ID, and rarity into a stable order.
const catalogCardShuffle = `(
  length(title) * 2246822519
  + coalesce(unicode(substr(title, 1, 1)), 0) * 3266489917
  + coalesce(unicode(substr(title, (length(title) + 1) / 2, 1)), 0) * 668265263
  + coalesce(unicode(substr(title, -1)), 0) * 374761393
  + CAST(substr(card_id, length(set_id) + 2) AS INTEGER) * 2654435761
  + coalesce(unicode(substr(card_id, -1)), 0) * 1597334677
  + coalesce(unicode(substr(set_id, -1)), 0) * 3812015801
  + coalesce(unicode(substr(language, 2, 1)), 0) * 122949829
  + rarity_rank * 1274126177
) & 4294967295`;

const catalogSearchOrders = new Map([
  ['best', 'relevance, shuffle_order'],
  ['new', "release_date = '', release_date DESC, title"],
  ['old', "release_date = '', release_date ASC, title"],
  ['usd-asc', 'price_usd IS NULL, price_usd ASC, title'],
  ['usd-desc', 'price_usd IS NULL, price_usd DESC, title'],
  ['eur-asc', 'price_eur IS NULL, price_eur ASC, title'],
  ['eur-desc', 'price_eur IS NULL, price_eur DESC, title'],
]);

const catalogueRarityTiers = [
  ['ar', 'art rare', 'ir', 'illustration rare', 'chr', 'character rare', 'trainer gallery rare holo',
    'trainer gallery rare', 'radiant rare', 'shiny rare', 'shining rare', 'classic collection'],
  ['sr', 'super rare', 'full art', 'csr', 'character super rare', 'ssr', 'shiny super rare',
    'shiny ultra rare', 'triple rare', 'fur', 'futuristic rare', 'pikachu rare', 'rgb rare', 'prism star rare'],
  ['ur', 'ultra rare', 'rare ultra', 'rare rainbow', 'rainbow rare', 'rare shiny gx', 'rare holo star',
    'secret rare', 'rare secret', 'gold rare'],
  ['sar', 'special art rare', 'sir', 'special illustration rare', 'ma', 'mar', 'mega attack rare',
    'alternate art', 'alternate art rare', 'bwr', 'black white rare'],
  ['hr', 'hyper rare', 'mega hyper rare', 'mur', 'mega ultra rare', 'golden rare', 'god rare', 'gdr'],
];
const catalogRarityRank = new Map(catalogueRarityTiers.flatMap((tier, index) => tier.map(rarity => [rarity, index + 1])));

function normalizeCardSearch(value) {
  return typeof value === 'string'
    ? value.normalize('NFKC').toLowerCase().normalize('NFD').replace(/(\p{Script=Latin})\p{Mark}+/gu, '$1')
      .normalize('NFC').trim().replace(/\s+/gu, ' ')
    : '';
}

function searchRarityRank(rarity) {
  const value = normalizeCardSearch(rarity);
  const match = /^(.*?)\s*\(([a-z]+)\)$/.exec(value);
  return catalogRarityRank.get(value) ?? catalogRarityRank.get(match?.[2]) ?? catalogRarityRank.get(match?.[1]) ?? 0;
}

function cardSearchRarity(rarity) {
  const label = typeof rarity === 'string' ? rarity.trim().normalize('NFKC').replace(/\s+/gu, ' ') : '';
  const key = normalizeCardSearch(label);
  if (!key || /^(unknown|none|unmarked|n\/a)$/.test(key)) return missingSearchRarity;
  const code = /\(([A-Z]{1,6})\)$/.exec(label)?.[1];
  return code ?? catalogRarityNames.get(key) ?? (label.length <= 80 ? label : missingSearchRarity);
}

function catalogSearchQuote(card, market, currency) {
  if (!Array.isArray(card.variants)) return null;
  const variant = card.variants.find(item => item?.id === card.defaultVariant) ?? card.variants[0];
  const quote = Array.isArray(variant?.prices) && variant.prices.find(item => item?.market === market
    && item.currency === currency && Number.isFinite(item.amount) && item.amount >= 0);
  return quote ? quote.amount : null;
}

function catalogCardIndexRows(set) {
  const releaseDate = typeof set.releaseDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(set.releaseDate) ? set.releaseDate : '';
  const rows = new Map();
  for (const [position, card] of set.cards.entries()) {
    const original = normalizeCardSearch(card.name);
    const title = normalizeCardSearch(card.englishName) || original;
    const number = String(card.localId);
    const searchTerms = new Set([title, original, normalizeCardSearch(card.id), normalizeCardSearch(number),
      normalizeCardSearch('#' + number), number.replace(/^0+(?=\d+$)/, ''), normalizeCardSearch(card.printedNumber),
      normalizeCardSearch(set.id), normalizeCardSearch(set.name), normalizeCardSearch(set.englishName),
      normalizeCardSearch(set.originalName), normalizeCardSearch(card.rarity)]);
    rows.set(card.id, [card.id, position, title, original, [...searchTerms].filter(Boolean).join(' '),
      searchRarityRank(card.rarity), releaseDate, catalogSearchQuote(card, 'tcgplayer', 'USD'), catalogSearchQuote(card, 'cardmarket', 'EUR'), cardSearchRarity(card.rarity)]);
  }
  return [...rows.values()];
}

function prepareCardIndex(db, language, set, updatedAt = null) {
  const rows = catalogCardIndexRows(set);
  const source = `
    SELECT 1 FROM catalog WHERE language = ? AND set_id = ? AND cards_indexed < ${catalogCardIndexVersion}
    AND (? IS NULL OR updated_at = ?)
  `;
  return [
    db.prepare(`
      DELETE FROM catalog_search_cards WHERE language = ? AND set_id = ?
      AND EXISTS (${source})
      AND card_id NOT IN (SELECT value FROM json_each(?))
    `).bind(language, set.id, language, set.id, updatedAt, updatedAt, JSON.stringify(rows.map(row => row[0]))),
    db.prepare(`
      INSERT INTO catalog_search_cards (language, set_id, card_id, position, title, original, terms,
        rarity_rank, release_date, price_usd, price_eur, rarity)
      SELECT ?, ?, value ->> 0, value ->> 1, value ->> 2, value ->> 3, value ->> 4,
        value ->> 5, value ->> 6, value ->> 7, value ->> 8, value ->> 9
      FROM json_each(?) WHERE EXISTS (${source})
      ON CONFLICT (language, set_id, card_id) DO UPDATE SET
        position = excluded.position, title = excluded.title, original = excluded.original, terms = excluded.terms,
        rarity_rank = excluded.rarity_rank, release_date = excluded.release_date,
        price_usd = excluded.price_usd, price_eur = excluded.price_eur, rarity = excluded.rarity
      WHERE (position, title, original, terms, rarity_rank, release_date, price_usd, price_eur, rarity)
        IS NOT (excluded.position, excluded.title, excluded.original, excluded.terms, excluded.rarity_rank,
          excluded.release_date, excluded.price_usd, excluded.price_eur, excluded.rarity)
    `).bind(language, set.id, JSON.stringify(rows), language, set.id, updatedAt, updatedAt),
    db.prepare(`
      UPDATE catalog SET cards_indexed = ${catalogCardIndexVersion} WHERE language = ? AND set_id = ? AND cards_indexed < ${catalogCardIndexVersion}
      AND (? IS NULL OR updated_at = ?)
    `).bind(language, set.id, updatedAt, updatedAt),
  ];
}

async function reindexCatalogCards(db) {
  const {results} = await db.prepare(`
    SELECT language, set_id, payload, updated_at FROM catalog
    WHERE cards_indexed < ${catalogCardIndexVersion} AND set_id <> '' ORDER BY language, set_id LIMIT 8
  `).all();
  if (results.length) await db.batch(results.flatMap(row =>
    prepareCardIndex(db, row.language, {...JSON.parse(row.payload), id: row.set_id}, row.updated_at)));
  return Response.json({processed: results.length});
}

function cardSearchPrice(value) {
  if (value === null) return undefined;
  return /^\d{1,8}(?:\.\d{1,4})?$/.test(value) ? Number(value) : NaN;
}

async function searchCatalogCards(url, db, reply, userId) {
  const rawQuery = url.searchParams.get('q') ?? '';
  const language = url.searchParams.get('lang') ?? '';
  const sort = url.searchParams.get('sort') ?? 'best';
  const offset = Number(url.searchParams.get('offset') ?? 0);
  const order = catalogSearchOrders.get(sort);
  const rarities = [...new Set(url.searchParams.getAll('rarity'))];
  const market = url.searchParams.get('market') ?? 'usd';
  const minPrice = cardSearchPrice(url.searchParams.get('min'));
  const maxPrice = cardSearchPrice(url.searchParams.get('max'));
  const withCounts = url.searchParams.get('counts') === '1';
  const withFacets = offset === 0 && url.searchParams.get('facets') === '1';
  const collection = url.searchParams.get('collection') ?? 'all';
  const favorites = url.searchParams.get('favorites') ?? '0';
  const personal = collection !== 'all' || favorites === '1';
  if (rawQuery.length > 100 || (language && !catalogLanguages.has(language)) || !order
    || rarities.length > 128 || rarities.some(rarity => !rarity || rarity.length > 80)
    || !['usd', 'eur'].includes(market) || Number.isNaN(minPrice) || Number.isNaN(maxPrice)
    || (minPrice !== undefined && maxPrice !== undefined && minPrice > maxPrice)
    || !['all', 'owned', 'missing'].includes(collection) || !['0', '1'].includes(favorites)
    || !Number.isSafeInteger(offset) || offset < 0 || offset > 500_000) return reply(400, {error: 'invalid_search'});
  if (personal && !userId) return reply(401, {error: 'unauthorized'});

  const query = normalizeCardSearch(rawQuery);
  const featuredYear = query || personal ? null : catalogFeaturedYear();
  const words = query.split(' ').filter(Boolean);
  const indexedWords = words.filter(word => [...word].length >= 3);
  const shortWords = words.filter(word => [...word].length < 3);
  const match = indexedWords.map(word => '"' + word.replaceAll('"', '""') + '"').join(' AND ');
  const conditions = [];
  const bindings = [];
  if (language) {
    conditions.push('language = ?');
    bindings.push(language);
  }
  if (match) {
    conditions.push('uid IN (SELECT rowid FROM catalog_search_terms WHERE catalog_search_terms MATCH ?)');
    bindings.push(match);
  }
  for (const word of shortWords) {
    conditions.push('instr(terms, ?) > 0');
    bindings.push(word);
  }

  const accountCards = `
    FROM collector_cards AS saved
    JOIN catalog_search_cards AS indexed
      ON indexed.language = json_extract(saved.card_key, '$[0]')
      AND indexed.set_id = json_extract(saved.card_key, '$[1]')
      AND indexed.card_id = json_extract(saved.card_key, '$[2]')
    WHERE saved.user_id = ?`;
  const priceColumn = market === 'eur' ? 'price_eur' : 'price_usd';
  const price = [];
  const priceBindings = [];
  if (minPrice !== undefined) {
    price.push(priceColumn + ' >= ?');
    priceBindings.push(minPrice);
  }
  if (maxPrice !== undefined) {
    price.push(priceColumn + ' <= ?');
    priceBindings.push(maxPrice);
  }
  const selectedRarities = rarities.length ? ['rarity IN (SELECT value FROM json_each(?))'] : [];
  const rarityBindings = rarities.length ? [JSON.stringify(rarities)] : [];
  const where = (parts) => parts.join(' AND ') || 'true';
  const maxAge = query ? 30 : 120;

  if (withCounts) {
    // Each scope counts the results it would show with the other filters applied.
    const allYear = query || favorites === '1' ? null : featuredYear ?? catalogFeaturedYear();
    const featured = allYear ? ['release_date >= ? AND release_date < ?'] : [];
    if (allYear && !rarities.length) featured.push('rarity_rank > 0');
    const featuredBindings = allYear ? catalogYearRange(allYear) : [];
    const common = [...conditions, ...selectedRarities, ...price];
    const commonBindings = [...bindings, ...rarityBindings, ...priceBindings];

    if (!userId) {
      const count = await db.prepare(`
        SELECT count(*) AS \"all\" FROM catalog_search_cards WHERE ${where([...common, ...featured])}
      `).bind(...commonBindings, ...featuredBindings).first();
      return reply(200, {counts: count}, maxAge);
    }

    const owned = 'coalesce(membership.owned, 0) = 1';
    const missing = 'coalesce(membership.owned, 0) = 0';
    const favorite = 'membership.favorite = 1';
    const favoriteFilter = favorites === '1' ? [favorite] : [];
    const favoriteScope = collection === 'all' ? [] : [collection === 'owned' ? owned : missing];
    const counts = await db.prepare(`
      WITH membership AS (
        SELECT indexed.uid, max(saved.quantity > 0) AS owned, max(saved.favorite = 1) AS favorite
        ${accountCards}
        GROUP BY indexed.uid
      )
      SELECT
        count(*) FILTER (WHERE ${where([...featured, ...favoriteFilter])}) AS \"all\",
        count(*) FILTER (WHERE ${where([owned, ...favoriteFilter])}) AS owned,
        count(*) FILTER (WHERE ${where([missing, ...favoriteFilter])}) AS missing,
        count(*) FILTER (WHERE ${where([favorite, ...favoriteScope])}) AS favorites
      FROM catalog_search_cards LEFT JOIN membership USING (uid)
      WHERE ${where(common)}
    `).bind(userId, ...featuredBindings, ...commonBindings).first();
    return reply(200, {counts});
  }

  if (featuredYear) {
    conditions.push('release_date >= ? AND release_date < ?');
    bindings.push(...catalogYearRange(featuredYear));
  }
  if (collection !== 'all') {
    conditions.push(`uid ${collection === 'missing' ? 'NOT IN' : 'IN'} (SELECT indexed.uid ${accountCards} AND saved.quantity > 0)`);
    bindings.push(userId);
  }
  if (favorites === '1') {
    conditions.push(`uid IN (SELECT indexed.uid ${accountCards} AND saved.favorite = 1)`);
    bindings.push(userId);
  }
  const rarity = !rarities.length && featuredYear ? ['rarity_rank > 0'] : selectedRarities;
  const ordering = order + (sort === 'best' ? ', language, set_id, card_id' : ', language, set_id, position, card_id');
  const shuffle = sort === 'best' ? catalogCardShuffle + ' AS shuffle_order,' : '';
  const pageQuery = db.prepare(`
    WITH search_input(query) AS (VALUES (?)), matches AS (
      SELECT language, set_id, card_id, position, title, release_date, price_usd, price_eur,
        ${shuffle}
        CASE WHEN title = query OR original = query OR lower(card_id) = query THEN 0
             WHEN instr(title, query) = 1 OR instr(original, query) = 1 THEN 1 ELSE 2 END AS relevance,
        count(*) OVER () AS total
      FROM catalog_search_cards CROSS JOIN search_input
      WHERE ${where([...conditions, ...rarity, ...price])}
      ORDER BY ${ordering}
      LIMIT ? OFFSET ?
    )
    SELECT matches.*, json_extract(catalog.payload, '$.name') AS set_name,
      json_extract(catalog.payload, '$.englishName') AS set_english_name,
      json_extract(catalog.payload, '$.cards[' || matches.position || ']') AS card
    FROM matches JOIN catalog USING (language, set_id)
    ORDER BY ${ordering}
  `).bind(query, ...bindings, ...rarityBindings, ...priceBindings, catalogCardPageSize, offset);

  const queries = [pageQuery];
  if (withFacets) {
    queries.push(db.prepare(`
      SELECT rarity, count(*) FILTER (WHERE ${where(price)}) AS count
      FROM catalog_search_cards WHERE ${where(conditions)}
      GROUP BY rarity
      ORDER BY rarity = '', rarity = '${missingSearchRarity}', rarity COLLATE NOCASE
    `).bind(...priceBindings, ...bindings));
    queries.push(db.prepare(`
      SELECT min(price_usd) AS usdMin, max(price_usd) AS usdMax,
        min(price_eur) AS eurMin, max(price_eur) AS eurMax
      FROM catalog_search_cards WHERE ${where([...conditions, ...rarity])}
    `).bind(...bindings, ...rarityBindings));
  }

  const [page, rarityFacets, priceFacets] = withFacets ? await db.batch(queries) : [await pageQuery.all()];
  const {results} = page;
  const bounds = priceFacets?.results[0];
  const facets = bounds && {
    rarities: rarityFacets.results.filter(row => row.rarity).map(row => ({value: row.rarity, count: row.count})),
    price: {
      usd: bounds.usdMin === null ? null : {min: bounds.usdMin, max: bounds.usdMax},
      eur: bounds.eurMin === null ? null : {min: bounds.eurMin, max: bounds.eurMax},
    },
  };

  const items = results.map(row => ({
    set: {id: row.set_id, lang: row.language, name: row.set_name, englishName: row.set_english_name, releaseDate: row.release_date},
    card: JSON.parse(row.card),
  }));
  const total = results[0]?.total ?? 0;
  return reply(200, {items, total, featuredYear, facets,
    nextOffset: offset + items.length < total ? offset + items.length : null}, maxAge);
}

function catalogFeaturedYear() {
  return Number(new Intl.DateTimeFormat('en', {year: 'numeric', timeZone: 'Europe/Kyiv'}).format(new Date()));
}

function catalogYearRange(year) {
  return [year + '-01-01', (year + 1) + '-01-01'];
}

async function lookupCatalogCards(url, db) {
  let keys;
  try {
    keys = url.searchParams.getAll('id').map(key => JSON.parse(key));
    if (!keys.length || keys.length > 24 || keys.some(key => !Array.isArray(key) || key.length !== 3
      || !catalogLanguages.has(key[0]) || typeof key[1] !== 'string' || !setIdPattern.test(key[1])
      || typeof key[2] !== 'string' || !key[2] || key[2].length > 160 || /[\p{Cc}]/u.test(key[2]))) {
      throw new Error('Invalid card key');
    }
  } catch {
    return catalogPublic('{"error":"invalid_cards"}', 400);
  }

  const {results} = await db.prepare(`
    SELECT indexed.language, indexed.set_id, indexed.card_id, indexed.release_date,
      json_extract(catalog.payload, '$.name') AS set_name,
      json_extract(catalog.payload, '$.englishName') AS set_english_name,
      json_extract(catalog.payload, '$.cards[' || indexed.position || ']') AS card
    FROM json_each(?) AS ids
    JOIN catalog_search_cards AS indexed
      ON (indexed.language, indexed.set_id, indexed.card_id) = (ids.value ->> 0, ids.value ->> 1, ids.value ->> 2)
    JOIN catalog USING (language, set_id)
  `).bind(JSON.stringify(keys)).all();
  const items = results.flatMap(row => {
    const card = JSON.parse(row.card);
    return card?.id === row.card_id ? [{
      set: {id: row.set_id, lang: row.language, name: row.set_name, englishName: row.set_english_name, releaseDate: row.release_date},
      card,
    }] : [];
  });
  return catalogPublic(JSON.stringify({items}), 200, 300);
}

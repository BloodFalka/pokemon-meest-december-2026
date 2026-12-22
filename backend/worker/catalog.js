const catalogLanguages = new Set(['ja', 'en', 'zh-cn', 'zh-tw', 'ko']);
const catalogRoute = /^\/catalog\/(ja|en|zh-cn|zh-tw|ko)\/sets(?:\/([^/]+))?$/;
const setIdPattern = /^[a-z\d][a-z\d_+.-]{0,63}$/i;

function validCatalogSummary(set) {
  return typeof set?.id === 'string' && setIdPattern.test(set.id)
    && typeof set.name === 'string' && set.name.length > 0;
}

function validCatalogDetail(set) {
  return validCatalogSummary(set) && Array.isArray(set.cards)
    && set.cards.every(card => typeof card?.id === 'string' && typeof card.name === 'string'
      && (typeof card.localId === 'string' || typeof card.localId === 'number'));
}

async function saveCatalog(db, body) {
  const {language, index, sets} = body ?? {};
  if (!catalogLanguages.has(language) || (index === undefined && sets === undefined)
    || (index !== undefined && (!Array.isArray(index) || !index.length || !index.every(validCatalogSummary)))
    || (sets !== undefined && (!Array.isArray(sets) || sets.length > 12 || !sets.every(validCatalogDetail)))) {
    return Response.json({error: 'invalid_catalog'}, {status: 400});
  }

  // A failed upload leaves the previous data available for that language.
  const now = Date.now();
  const rows = (sets ?? []).map(set => [set.id, JSON.stringify(set)]);
  if (index !== undefined) rows.push(['', JSON.stringify(index)]);
  if (!rows.length) {
    const {meta} = await db.prepare('SELECT 1').run();
    return Response.json({stored: 0, priceWrites: 0, databaseBytes: meta.size_after});
  }
  const statement = db.prepare(
    'INSERT INTO catalog (language, set_id, payload, updated_at) VALUES (?, ?, ?, ?) '
    + 'ON CONFLICT (language, set_id) DO UPDATE SET payload = excluded.payload, updated_at = excluded.updated_at, cards_indexed = 0 '
    + 'WHERE catalog.payload <> excluded.payload'
  );
  const prices = (sets ?? []).flatMap(set => prepareCatalogPrices(db, set.cards));
  const search = (sets ?? []).flatMap(set => prepareCardIndex(db, language, set));
  const result = await db.batch([...rows.map(([id, payload]) => statement.bind(language, id, payload, now)), ...prices, ...search]);
  const priceWrites = result.slice(rows.length, rows.length + prices.length).reduce((sum, entry, index) => sum + (index % 2 ? entry.meta.changes : 0), 0);
  return Response.json({stored: rows.length, priceWrites, databaseBytes: result.at(-1).meta.size_after});
}

async function publicCatalog(request, url, db) {
  if (request.method !== 'GET') return catalogPublic('{"error":"method_not_allowed"}', 405);
  if (url.pathname === '/catalog/rates') return publicExchangeRates(db);
  if (url.pathname === '/catalog/quotes/baselines') return publicPriceBaselines(url, db);
  if (url.pathname === '/catalog/quotes/history') return publicPriceHistory(url, db);
  if (url.pathname === '/catalog/cards/lookup') return lookupCatalogCards(url, db);
  if (url.pathname === '/catalog/cards') {
    return searchCatalogCards(url, db, (status, body, maxAge) => catalogPublic(JSON.stringify(body), status, maxAge));
  }
  const match = catalogRoute.exec(url.pathname);
  if (!match) return catalogPublic('{"error":"not_found"}', 404);

  let id;
  try {
    id = match[2] ? decodeURIComponent(match[2]) : '';
  } catch {
    return catalogPublic('{"error":"invalid_set"}', 400);
  }
  if (id && !setIdPattern.test(id)) return catalogPublic('{"error":"invalid_set"}', 400);
  const row = await db.prepare('SELECT payload FROM catalog WHERE language = ? AND set_id = ?').bind(match[1], id).first();
  return row ? catalogPublic(row.payload, 200, 300) : catalogPublic('{"error":"not_found"}', 404);
}

async function catalogRequest(request, url, env) {
  try {
    if (url.pathname.startsWith('/media/')) {
      return env.CATALOG_MEDIA ? await publicMedia(request, url, env.CATALOG_MEDIA)
        : catalogPublic('{"error":"storage_unavailable"}', 503);
    }
    if (['/catalog/import', '/catalog/rates/import', '/catalog/cards/reindex', '/catalog/media/upload', '/catalog/media/inventory'].includes(url.pathname)) {
      if (request.method !== 'POST') return Response.json({error: 'method_not_allowed'}, {status: 405});
      if (!await catalogWriter(request)) return Response.json({error: 'unauthorized'}, {status: 401});
      if (url.pathname === '/catalog/cards/reindex') {
        return env.DB ? await reindexCatalogCards(env.DB)
          : Response.json({error: 'database_unavailable'}, {status: 503});
      }
      const body = await catalogBody(request);
      if (url.pathname === '/catalog/rates/import') {
        return env.DB ? await saveExchangeRates(env.DB, body)
          : Response.json({error: 'database_unavailable'}, {status: 503});
      }
      if (url.pathname === '/catalog/import') {
        return env.DB ? await saveCatalog(env.DB, body)
          : Response.json({error: 'database_unavailable'}, {status: 503});
      }
      if (!env.CATALOG_MEDIA) return Response.json({error: 'storage_unavailable'}, {status: 503});
      return url.pathname === '/catalog/media/upload' ? await uploadCatalogMedia(env.CATALOG_MEDIA, body)
        : await mediaInventory(env.CATALOG_MEDIA, body);
    }
    return env.DB ? await publicCatalog(request, url, env.DB) : catalogPublic('{"error":"database_unavailable"}', 503);
  } catch (error) {
    console.error('Catalog request failed', error.message);
    return catalogPublic('{"error":"catalog_unavailable"}', 503);
  }
}

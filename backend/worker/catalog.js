const catalogLanguages = new Set(['ja', 'en', 'zh-cn', 'zh-tw', 'ko']);
const catalogRoute = /^\/catalog\/(ja|en|zh-cn|zh-tw|ko)\/sets(?:\/([^/]+))?$/;
const setIdPattern = /^[a-z\d][a-z\d_+.-]{0,63}$/i;
const mediaKeyPattern = /^tcgdex\/(ja|en|zh-cn|zh-tw|ko)\/(?:[a-z\d_+.%@-]+\/){0,8}[a-z\d_+.%@-]+\.webp$/i;
const maxImageBytes = 5 * 1024 * 1024;
const maxCatalogBody = 8 * 1024 * 1024;
const mediaNotFoundBackoff = 7 * 86_400_000;

function validMediaKey(key) {
  if (typeof key !== 'string' || key.length > 230 || !mediaKeyPattern.test(key)) return false;
  return key.split('/').every(part => part !== '.' && part !== '..' && !/%(?:2f|5c|2e|25|00)/i.test(part));
}

function catalogPublic(body, status = 200, maxAge = 0, type = 'application/json; charset=utf-8') {
  return new Response(body, {status, headers: {
    'Access-Control-Allow-Origin': '*',
    'Cache-Control': maxAge ? 'public, max-age=' + maxAge : 'no-store',
    'Content-Type': type,
    'X-Content-Type-Options': 'nosniff',
  }});
}

async function boundedBytes(response, limit) {
  if (!response.body || Number(response.headers.get('content-length')) > limit) return null;
  const reader = response.body.getReader();
  const parts = [];
  let size = 0;
  while (true) {
    const {done, value} = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      return null;
    }
    parts.push(value);
  }
  const result = new Uint8Array(size);
  let offset = 0;
  for (const part of parts) {
    result.set(part, offset);
    offset += part.byteLength;
  }
  return result;
}

async function catalogBody(request) {
  if (!request.headers.get('content-type')?.startsWith('application/json')) return null;
  try {
    const bytes = await boundedBytes(request, maxCatalogBody);
    return bytes && JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return null;
  }
}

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
  if (url.pathname === '/catalog/cards') return publicCardSearch(request, url, db);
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

async function mediaInventory(bucket, body) {
  const {cursor, missing = false} = body ?? {};
  if ((cursor !== undefined && (typeof cursor !== 'string' || cursor.length > 8192)) || typeof missing !== 'boolean') {
    return Response.json({error: 'invalid_cursor'}, {status: 400});
  }
  const prefix = missing ? 'missing/tcgdex/' : 'tcgdex/';
  const page = await bucket.list({prefix, cursor, limit: 1000});
  const cutoff = Date.now() - mediaNotFoundBackoff;
  return Response.json({
    items: page.objects.filter(object => !missing || Number(object.uploaded) > cutoff)
      .map(object => ({key: missing ? object.key.slice(8) : object.key, size: object.size})),
    cursor: page.truncated ? page.cursor : null,
  });
}

function decodeCatalogImage(encoded) {
  if (typeof encoded !== 'string' || encoded.length > Math.ceil(maxImageBytes / 3) * 4) return null;
  try {
    const bytes = Uint8Array.from(atob(encoded), character => character.charCodeAt(0));
    if (bytes.length < 12 || bytes.length > maxImageBytes) return null;
    const decoder = new TextDecoder();
    return decoder.decode(bytes.subarray(0, 4)) === 'RIFF' && decoder.decode(bytes.subarray(8, 12)) === 'WEBP'
      ? bytes : null;
  } catch {
    return null;
  }
}

async function uploadCatalogMedia(bucket, body) {
  const {images} = body ?? {};
  if (!Array.isArray(images) || !images.length || images.length > 24 || !images.every(image => validMediaKey(image?.key))) {
    return Response.json({error: 'invalid_media'}, {status: 400});
  }
  const files = images.map(image => ({...image, bytes: image.missing === true ? null : decodeCatalogImage(image.data)}));
  if (files.some(file => file.missing !== true && !file.bytes)) {
    return Response.json({error: 'invalid_image_data'}, {status: 400});
  }
  await bucketWrites(bucket, files);
  return Response.json({saved: files.filter(file => file.bytes).length, missing: files.filter(file => file.missing === true).length});
}

async function bucketWrites(bucket, files) {
  // Limit concurrent puts to the Worker's outbound connection budget.
  for (let index = 0; index < files.length; index += 4) {
    await Promise.all(files.slice(index, index + 4).map(({key, bytes}) => bytes
      ? bucket.put(key, bytes, {httpMetadata: {contentType: 'image/webp', cacheControl: 'public, max-age=86400'}})
      : bucket.put('missing/' + key, '')));
  }
}

async function publicMedia(request, url, bucket) {
  const key = url.pathname.slice('/media/'.length);
  if (!validMediaKey(key)) return catalogPublic('{"error":"not_found"}', 404);
  if (!['GET', 'HEAD'].includes(request.method)) return catalogPublic('{"error":"method_not_allowed"}', 405);
  const object = request.method === 'HEAD' ? await bucket.head(key) : await bucket.get(key);
  if (!object) return catalogPublic('{"error":"not_found"}', 404);

  const headers = new Headers({
    'Cache-Control': 'public, max-age=86400', 'Content-Type': 'image/webp',
    'Access-Control-Allow-Origin': '*', 'X-Content-Type-Options': 'nosniff',
    'Content-Length': String(object.size), ETag: object.httpEtag,
  });
  if (request.headers.get('if-none-match') === object.httpEtag) {
    headers.delete('Content-Length');
    await object.body?.cancel();
    return new Response(null, {status: 304, headers});
  }
  return new Response(object.body ?? null, {headers});
}

async function catalogRequest(request, url, env) {
  try {
    if (url.pathname.startsWith('/media/')) {
      return env.CATALOG_MEDIA ? await publicMedia(request, url, env.CATALOG_MEDIA)
        : catalogPublic('{"error":"storage_unavailable"}', 503);
    }
    if (['/catalog/import', '/catalog/cards/reindex', '/catalog/media/upload', '/catalog/media/inventory'].includes(url.pathname)) {
      if (request.method !== 'POST') return Response.json({error: 'method_not_allowed'}, {status: 405});
      if (!await catalogWriter(request)) return Response.json({error: 'unauthorized'}, {status: 401});
      if (url.pathname === '/catalog/cards/reindex') {
        return env.DB ? await reindexCatalogCards(env.DB)
          : Response.json({error: 'database_unavailable'}, {status: 503});
      }
      const body = await catalogBody(request);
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

const mediaKeyPattern = /^tcgdex\/(ja|en|zh-cn|zh-tw|ko)\/(?:[a-z\d_+.%@-]+\/){0,8}[a-z\d_+.%@-]+\.webp$/i;
const collectionPhotoPattern = /^photos\/(?:[a-z\d_-]+\/)*[a-z\d_.-]+\.webp$/i;
const cardCorpusMediaPattern = /^cardcorpus\/s1\/(?:240|480|960)\/[a-f\d]{32}\.avif$/;
const maxImageBytes = 5 * 1024 * 1024;
const mediaNotFoundBackoff = 7 * 86_400_000;

function validMediaKey(key, collectionPhotos) {
  if (typeof key !== 'string' || key.length > 230
    || !(mediaKeyPattern.test(key) || (collectionPhotos && collectionPhotoPattern.test(key)))) return false;
  return key.split('/').every(part => part !== '.' && part !== '..' && !/%(?:2f|5c|2e|25|00)/i.test(part));
}

async function mediaInventory(bucket, body, collectionPhotos = false) {
  const {cursor, missing = false, photos = false, cardCorpus = false} = body ?? {};
  if ((cursor !== undefined && (typeof cursor !== 'string' || cursor.length > 8192)) || typeof missing !== 'boolean'
    || typeof photos !== 'boolean' || typeof cardCorpus !== 'boolean'
    || (photos && (!collectionPhotos || missing || cardCorpus)) || (cardCorpus && (!collectionPhotos || missing))) {
    return Response.json({error: 'invalid_cursor'}, {status: 400});
  }
  const prefix = photos ? 'photos/' : cardCorpus ? 'cardcorpus/' : missing ? 'missing/tcgdex/' : 'tcgdex/';
  const page = await bucket.list({prefix, cursor, limit: 1000});
  const cutoff = Date.now() - mediaNotFoundBackoff;
  return Response.json({
    items: page.objects.filter(object => !missing || Number(object.uploaded) > cutoff)
      .map(object => ({key: missing ? object.key.slice(8) : object.key, size: object.size, etag: object.etag})),
    cursor: page.truncated ? page.cursor : null,
  });
}

function decodeCatalogImage(encoded) {
  if (typeof encoded !== 'string' || encoded.length > Math.ceil(maxImageBytes / 3) * 4) return null;
  try {
    const bytes = Uint8Array.fromBase64 ? Uint8Array.fromBase64(encoded)
      : Uint8Array.from(atob(encoded), character => character.charCodeAt(0));
    if (bytes.length < 12 || bytes.length > maxImageBytes) return null;
    const decoder = new TextDecoder();
    return decoder.decode(bytes.subarray(0, 4)) === 'RIFF' && decoder.decode(bytes.subarray(8, 12)) === 'WEBP'
      ? bytes : null;
  } catch {
    return null;
  }
}

async function uploadCatalogMedia(bucket, body, collectionPhotos = false) {
  const {images} = body ?? {};
  if (!Array.isArray(images) || !images.length || images.length > 24 || !images.every(image =>
    validMediaKey(image?.key, collectionPhotos)
    && (image.md5 === undefined || (typeof image.md5 === 'string' && /^[a-f\d]{32}$/.test(image.md5)))
    && !(image.missing === true && image.key.startsWith('photos/')))) {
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
    await Promise.all(files.slice(index, index + 4).map(({key, bytes, md5}) => bytes
      ? bucket.put(key, bytes, {md5, httpMetadata: {contentType: 'image/webp', cacheControl: 'public, max-age=86400'}})
      : bucket.put('missing/' + key, '')));
  }
}

async function publicMedia(request, url, bucket, collectionPhotos = false) {
  const key = url.pathname.slice('/media/'.length);
  const cardCorpus = collectionPhotos && cardCorpusMediaPattern.test(key);
  if (!cardCorpus && !validMediaKey(key, collectionPhotos)) return catalogPublic('{"error":"not_found"}', 404);
  if (!['GET', 'HEAD'].includes(request.method)) return catalogPublic('{"error":"method_not_allowed"}', 405);
  const object = request.method === 'HEAD' ? await bucket.head(key) : await bucket.get(key);
  if (!object && cardCorpus && request.method === 'GET') return cacheCardCorpusImage(bucket, key);
  if (!object) return catalogPublic('{"error":"not_found"}', 404);

  return mediaResponse(request, object, cardCorpus ? 'image/avif' : 'image/webp');
}

const immutableArtwork = 'public, max-age=31536000, immutable';

async function cacheCardCorpusImage(bucket, key) {
  const url = 'https://img.cardcorpus.com/' + key.slice('cardcorpus/'.length);
  try {
    const upstream = await fetch(url, {redirect: 'manual', signal: AbortSignal.timeout(6500)});
    if (!upstream.ok || upstream.headers.get('content-type') !== 'image/avif'
      || Number(upstream.headers.get('content-length')) > maxImageBytes) {
      await upstream.body?.cancel();
      if (upstream.status !== 404) console.warn('CardCorpus artwork response', upstream.status, upstream.headers.get('content-type'));
      return catalogPublic('{"error":"image_unavailable"}', upstream.status === 404 ? 404 : 502);
    }
    const bytes = await upstream.arrayBuffer();
    if (bytes.byteLength < 12 || bytes.byteLength > maxImageBytes) return catalogPublic('{"error":"invalid_image_data"}', 502);
    const object = await bucket.put(key, bytes, {
      onlyIf: new Headers({'If-None-Match': '*'}),
      httpMetadata: {contentType: 'image/avif', cacheControl: immutableArtwork},
    });
    const headers = {'Content-Type': 'image/avif', 'Content-Length': String(bytes.byteLength),
      'Cache-Control': immutableArtwork, 'X-Content-Type-Options': 'nosniff', 'Access-Control-Allow-Origin': '*'};
    if (object) headers.ETag = object.httpEtag;
    return new Response(bytes, {headers});
  } catch (error) {
    console.warn('CardCorpus artwork cache failed', error.name, error.message);
    return catalogPublic('{"error":"image_unavailable"}', 502);
  }
}

async function mediaResponse(request, object, contentType) {
  const headers = new Headers({
    'Cache-Control': contentType === 'image/avif' ? immutableArtwork : 'public, max-age=86400', 'Content-Type': contentType,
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

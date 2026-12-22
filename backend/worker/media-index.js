const collectorOrigin = 'https://pokemon-meest-shared.abiboblf.chatgpt.site';
const publicCollectorRoute = /^\/catalog\/(?:cards(?:\/lookup)?|rates|quotes\/(?:history|baselines)|(?:ja|en|zh-cn|zh-tw|ko)\/sets(?:\/[^/]+)?)$/;
const privateCollectorRoute = /^\/(?:account\/[a-z/]+|distribution)$/;
const collectorWebOrigins = new Set([
  'https://bloodfalka.github.io',
  'https://pokemon-meest-december-2026.abiboblf.chatgpt.site',
]);

async function forwardCollectorRequest(request, url, relayKey, upstreamOrigin) {
  const path = url.pathname.slice('/api'.length);
  const isPublic = publicCollectorRoute.test(path);
  const isPrivate = privateCollectorRoute.test(path);
  if (!isPublic && !isPrivate) return new Response(null, {status: 404});

  const headers = new Headers();
  const responseHeaders = new Headers({'Cache-Control': 'no-store'});
  const origin = request.headers.get('Origin');
  if (isPrivate) responseHeaders.set('Vary', 'Origin, Authorization');
  if (isPrivate && origin && !collectorWebOrigins.has(origin)) return new Response(null, {status: 403, headers: responseHeaders});
  if (isPublic) responseHeaders.set('Access-Control-Allow-Origin', '*');
  else if (origin) responseHeaders.set('Access-Control-Allow-Origin', origin);
  if (!(isPublic ? ['GET'] : ['GET', 'POST', 'OPTIONS']).includes(request.method)) {
    return new Response(null, {status: 405, headers: responseHeaders});
  }

  const upstream = new URL(upstreamOrigin || collectorOrigin);
  upstream.pathname = path;
  upstream.search = url.search;
  for (const name of isPublic ? ['Origin'] : [
    'Origin', 'Authorization', 'Content-Type', 'Access-Control-Request-Method', 'Access-Control-Request-Headers',
  ]) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }
  if (isPrivate && request.method === 'POST') {
    if (!relayKey) return Response.json({error: 'api_unavailable'}, {status: 503, headers: responseHeaders});
    headers.set('X-Poki-Relay-Key', relayKey);
    headers.set('X-Poki-Client-IP', request.headers.get('CF-Connecting-IP') ?? 'unknown');
  }
  try {
    const response = await fetch(upstream, {
      method: request.method, headers, body: request.method === 'POST' ? request.body : null,
      redirect: 'manual', signal: AbortSignal.timeout(request.method === 'POST' ? 58_000 : 12_000),
    });
    if (response.status >= 300 && response.status < 400) {
      return Response.json({error: 'api_unavailable'}, {status: 502, headers: responseHeaders});
    }
    return response;
  } catch {
    return Response.json({error: 'api_unavailable'}, {status: 502, headers: responseHeaders});
  }
}

export default {
  async fetch(request, {CATALOG_MEDIA: bucket, COLLECTOR_RELAY_KEY: relayKey, COLLECTOR_UPSTREAM_ORIGIN: upstreamOrigin}) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/media/')) return publicMedia(request, url, bucket, true);
    if (url.pathname.startsWith('/api/')) return forwardCollectorRequest(request, url, relayKey, upstreamOrigin);

    const inventory = url.pathname === '/catalog/media/inventory';
    if (!inventory && url.pathname !== '/catalog/media/upload') return new Response(null, {status: 404});
    if (request.method !== 'POST') return Response.json({error: 'method_not_allowed'}, {status: 405});
    if (!await catalogWriter(request)) return Response.json({error: 'unauthorized'}, {status: 401});
    const body = await catalogBody(request);
    if (!body) return Response.json({error: 'invalid_media'}, {status: 400});
    return inventory ? mediaInventory(bucket, body, true) : uploadCatalogMedia(bucket, body, true);
  },
};

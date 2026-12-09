export default {
  async fetch(request, {CATALOG_MEDIA: bucket}) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/media/')) return publicMedia(request, url, bucket, true);

    const inventory = url.pathname === '/catalog/media/inventory';
    if (!inventory && url.pathname !== '/catalog/media/upload') return new Response(null, {status: 404});
    if (request.method !== 'POST') return Response.json({error: 'method_not_allowed'}, {status: 405});
    if (!await catalogWriter(request)) return Response.json({error: 'unauthorized'}, {status: 401});
    const body = await catalogBody(request);
    if (!body) return Response.json({error: 'invalid_media'}, {status: 400});
    return inventory ? mediaInventory(bucket, body, true) : uploadCatalogMedia(bucket, body, true);
  },
};

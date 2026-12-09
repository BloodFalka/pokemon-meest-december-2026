const maxCatalogBody = 8 * 1024 * 1024;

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

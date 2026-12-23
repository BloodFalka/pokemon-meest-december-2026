import {narutoImageLifetime, narutoImagePath, narutoMediaKey, narutoMediaPayload} from './naruto-media-signatures.js';

export default {
  async fetch(request, env) {
    const {pathname, searchParams} = new URL(request.url);
    if (!['GET', 'HEAD'].includes(request.method) || !narutoImagePath.test(pathname)) {
      return new Response(null, {status: 404});
    }
    const expires = searchParams.get('expires') ?? '';
    const signature = searchParams.get('sig') ?? '';
    const remaining = Number(expires) - Math.floor(Date.now() / 1000);
    if (!env.NARUTO_MEDIA_SECRET || !/^\d{10}$/.test(expires) || remaining <= 0 || remaining > narutoImageLifetime
      || !/^[a-f\d]{64}$/.test(signature)) {
      return new Response(null, {status: 403});
    }
    const key = await narutoMediaKey(env.NARUTO_MEDIA_SECRET, 'verify');
    const bytes = Uint8Array.from(signature.match(/../g), byte => Number.parseInt(byte, 16));
    if (!await crypto.subtle.verify('HMAC', key, bytes, narutoMediaPayload(pathname, expires))) {
      return new Response(null, {status: 403});
    }
    const name = pathname.slice(1);
    const object = await (request.method === 'HEAD' ? env.NARUTO_MEDIA.head(name) : env.NARUTO_MEDIA.get(name));
    if (!object) return new Response(null, {status: 404});
    return new Response(object.body ?? null, {headers: {
      'Content-Type': 'image/webp',
      'Content-Length': String(object.size),
      'Cache-Control': 'private, max-age=' + remaining,
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
    }});
  },
};

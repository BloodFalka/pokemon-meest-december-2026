import {existsSync} from 'node:fs';
import {createServer} from 'node:http';
import {isIP} from 'node:net';
import {join} from 'node:path';
import {Readable} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {createGzip} from 'node:zlib';
import worker from '../dist/server/index.js';
import {migrateCollectionShares} from './collection-shares.mjs';
import {openCollectorDatabase} from './database.mjs';
import {narutoAdmin} from './naruto-admin.mjs';
import {migrateNarutoCollection} from './naruto-collection.mjs';

const filename = process.env.COLLECTOR_DB_PATH || join(process.env.RAILWAY_VOLUME_MOUNT_PATH || '/data', 'collector.sqlite');
const railwayDomain = process.env.RAILWAY_PUBLIC_DOMAIN;
const origin = railwayDomain ? 'https://' + railwayDomain : 'http://localhost';
const mediaOrigin = 'https://one-last-dep-media.poki-collector.workers.dev';
const cardCorpusOrigin = 'https://img.cardcorpus.com';
const cardCorpusImage = /^\/s1\/(?:240|480|960)\/[a-f\d]{32}\.avif$/;
let databasePromise;

function currentDatabase() {
  if (!databasePromise && existsSync(filename)) {
    databasePromise = migrateCollectionShares(filename)
      .then(() => migrateNarutoCollection(filename))
      .then(() => openCollectorDatabase(filename));
  }
  return databasePromise;
}

async function proxyCardCorpusImage(request, path) {
  if (!cardCorpusImage.test(path)) return new Response(null, {status: 404});
  const headers = new Headers();
  for (const name of ['if-none-match', 'if-modified-since']) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }
  const mirrored = await fetch(mediaOrigin + '/media/cardcorpus' + path, {
    method: request.method, headers, redirect: 'error',
    signal: AbortSignal.any([request.signal, AbortSignal.timeout(8500)]),
  }).catch(() => null);
  if (mirrored?.status === 304 || (mirrored?.ok && mirrored.headers.get('content-type') === 'image/avif')) {
    return mirrored;
  }
  await mirrored?.body?.cancel();
  const upstream = await fetch(cardCorpusOrigin + path, {
    method: request.method, headers, redirect: 'error',
    signal: AbortSignal.any([request.signal, AbortSignal.timeout(8000)]),
  });
  const responseHeaders = new Headers({'X-Content-Type-Options': 'nosniff'});
  if (upstream.status === 304 || (upstream.ok && upstream.headers.get('content-type') === 'image/avif')) {
    for (const name of ['cache-control', 'content-type', 'etag', 'last-modified']) {
      const value = upstream.headers.get(name);
      if (value) responseHeaders.set(name, value);
    }
    return new Response(upstream.body, {status: upstream.status, headers: responseHeaders});
  }
  await upstream.body?.cancel();
  return new Response(null, {status: upstream.status === 404 ? 404 : 502});
}

async function respond(request) {
  const {pathname, search} = new URL(request.url);
  if (pathname === '/internal/naruto-catalog') return narutoAdmin(request, filename, currentDatabase);
  if (pathname === '/healthz') {
    const ready = Boolean(await currentDatabase() && process.env.COLLECTOR_AUTH_PEPPER);
    return Response.json({ready}, {status: ready ? 200 : 503, headers: {'Cache-Control': 'no-store'}});
  }
  if (pathname.startsWith('/media/') && ['GET', 'HEAD'].includes(request.method)) {
    if (pathname.startsWith('/media/cardcorpus/')) {
      return proxyCardCorpusImage(request, pathname.slice('/media/cardcorpus'.length));
    }
    return fetch(mediaOrigin + pathname + search, {
      method: request.method, signal: request.signal, redirect: 'manual',
    });
  }
  return worker.fetch(request, {...process.env, DB: await currentDatabase()});
}

const server = createServer(async (incoming, outgoing) => {
  const controller = new AbortController();
  outgoing.on('close', () => { if (!outgoing.writableFinished) controller.abort(); });
  try {
    if (!incoming.url?.startsWith('/') || incoming.url.startsWith('//')) {
      outgoing.writeHead(400).end();
      return;
    }
    const headers = new Headers(incoming.headers);
    const client = railwayDomain ? headers.get('x-real-ip') : incoming.socket.remoteAddress;
    headers.set('cf-connecting-ip', client && isIP(client) ? client : 'unknown');
    const method = incoming.method;
    const body = method === 'GET' || method === 'HEAD' ? undefined : Readable.toWeb(incoming);
    const request = new Request(origin + incoming.url, {
      method, headers, body, signal: controller.signal, ...(body && {duplex: 'half'}),
    });
    const response = await respond(request);
    const outgoingHeaders = new Headers(response.headers);
    // Fetch can decode an upstream media response. Let Node determine its framing.
    outgoingHeaders.delete('transfer-encoding');
    if (outgoingHeaders.has('content-encoding')) {
      outgoingHeaders.delete('content-encoding');
      outgoingHeaders.delete('content-length');
    }
    const compressible = response.body && method !== 'HEAD' && outgoingHeaders.get('content-type')?.includes('application/json');
    const compress = compressible && (headers.get('accept-encoding') ?? '').split(',').some(encoding => {
      const [name, ...params] = encoding.trim().toLowerCase().split(';');
      return name === 'gzip' && !params.some(param => /^\s*q=0(?:\.0+)?\s*$/.test(param));
    });
    if (compressible) outgoingHeaders.append('vary', 'Accept-Encoding');
    if (compress) {
      outgoingHeaders.set('content-encoding', 'gzip');
      outgoingHeaders.delete('content-length');
    }
    outgoing.writeHead(response.status, Object.fromEntries(outgoingHeaders));
    if (compress) await pipeline(Readable.fromWeb(response.body), createGzip({level: 1}), outgoing);
    else if (response.body && method !== 'HEAD') await pipeline(Readable.fromWeb(response.body), outgoing);
    else outgoing.end();
  } catch (error) {
    if (controller.signal.aborted || outgoing.destroyed) return;
    console.error('Request failed', error.name, error.code ?? '');
    if (!outgoing.headersSent) outgoing.writeHead(503, {'Content-Type': 'application/json', 'Cache-Control': 'no-store'});
    outgoing.end('{"error":"api_unavailable"}');
  }
});

await currentDatabase();
server.listen(Number(process.env.PORT || 8080), '0.0.0.0');
process.on('SIGTERM', () => server.close(() => { void databasePromise?.then(database => database.close(), () => {}); }));

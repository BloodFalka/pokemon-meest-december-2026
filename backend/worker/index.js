import { limits } from './limits.js';

const origins = new Set([
  'https://bloodfalka.github.io',
  'https://pokemon-meest-december-2026.abiboblf.chatgpt.site',
]);
const owners = new Set(['max', 'anton']);
const maxBodyBytes = 32768;

function authorized(request, secret) {
  const given = request.headers.get('authorization') ?? '';
  const expected = 'Bearer ' + secret;
  if (!secret || given.length !== expected.length) return false;
  let difference = 0;
  for (let i = 0; i < expected.length; i++) {
    difference |= given.charCodeAt(i) ^ expected.charCodeAt(i);
  }
  return difference === 0;
}

async function readBoard(db) {
  const row = await db.prepare('SELECT revision, assignments FROM distribution WHERE id = 1').first();
  return row
    ? {revision: row.revision, assignments: JSON.parse(row.assignments)}
    : {revision: 0, assignments: {}};
}

function validCopies(copies, limit) {
  return Array.isArray(copies) && copies.length === 2
    && copies.every((qty) => Number.isInteger(qty) && qty >= 0 && qty <= limit)
    && copies[0] + copies[1] <= limit;
}

async function readBody(request, maxBytes = maxBodyBytes) {
  if (!request.body || !request.headers.get('content-type')?.startsWith('application/json')) return null;
  if (Number(request.headers.get('content-length')) > maxBytes) return null;
  const reader = request.body.getReader();
  const buffer = new Uint8Array(maxBytes);
  let length = 0;
  while (true) {
    const {value, done} = await reader.read();
    if (done) break;
    if (length + value.length > maxBytes) {
      await reader.cancel();
      return null;
    }
    buffer.set(value, length);
    length += value.length;
  }
  try {
    return JSON.parse(new TextDecoder().decode(buffer.subarray(0, length)));
  } catch {
    return null;
  }
}

async function writeBoard(db, action, reply) {
  const isImport = action?.type === 'import';
  const isSet = action?.type === 'assign-set';
  const {key, person, delta, before} = action ?? {};
  const incoming = isImport && action.assignments && typeof action.assignments === 'object'
    && !Array.isArray(action.assignments) ? Object.entries(action.assignments) : [];
  if (isImport) {
    if (!incoming.length || !incoming.every(([id, copies]) =>
      Object.hasOwn(limits, id) && validCopies(copies, limits[id]))) return reply(400, {error: 'invalid_import'});
  } else if (isSet) {
    if (!owners.has(person) || !Array.isArray(before) || !before.length
      || !before.every((item) => Array.isArray(item) && item.length === 2
        && Object.hasOwn(limits, item[0]) && validCopies(item[1], limits[item[0]]))) {
      return reply(400, {error: 'invalid_set'});
    }
  } else if (action?.type !== 'change' || !Object.hasOwn(limits, key) || !owners.has(person)
    || ![1,-1].includes(delta) || !validCopies(before, limits[key])) {
    return reply(400, {error: 'invalid_change'});
  }

  for (let attempt = 0; attempt < 5; attempt++) {
    const board = await readBoard(db);
    const assignments = {...board.assignments};
    let skipped = 0;
    if (isImport) {
      for (const [id, copies] of incoming) {
        if (assignments[id]) skipped++;
        else if (copies.some(Boolean)) assignments[id] = copies;
      }
      if (incoming.length === skipped) return reply(200, {...board, skipped});
    } else if (isSet) {
      const matches = before.every(([id, [max, anton]]) => {
        const current = assignments[id] ?? [0,0];
        return current[0] === max && current[1] === anton;
      });
      if (!matches) return reply(409, board);
      for (const [id, [max, anton]] of before) {
        const keepMax = action.remainingOnly === true ? max : 0;
        const keepAnton = action.remainingOnly === true ? anton : 0;
        assignments[id] = person === 'max' ? [limits[id]-keepAnton,keepAnton] : [keepMax,limits[id]-keepMax];
      }
    } else {
      const current = assignments[key] ?? [0,0];
      if (current[0] !== before[0] || current[1] !== before[1]) return reply(409, board);
      const next = [...current];
      next[person === 'max' ? 0 : 1] += delta;
      if (!validCopies(next, limits[key])) return reply(409, board);
      if (next.some(Boolean)) assignments[key] = next;
      else delete assignments[key];
    }

    const revision = board.revision + 1;
    const saved = await db.prepare(
      'INSERT INTO distribution (id, revision, assignments) VALUES (1, ?, ?) '
      + 'ON CONFLICT (id) DO UPDATE SET revision = excluded.revision, assignments = excluded.assignments '
      + 'WHERE distribution.revision = ?'
    ).bind(revision, JSON.stringify(assignments), board.revision).run();
    if (saved.meta.changes === 1) return reply(200, {revision, assignments, skipped});
  }
  return reply(409, await readBoard(db));
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/internal/migration-snapshot') return migrationSnapshot(request, url, env);
    if (env.COLLECTOR_WRITES_PAUSED === '1' && request.method === 'POST') {
      const origin = request.headers.get('origin');
      const headers = {'Cache-Control': 'no-store', 'Retry-After': '60'};
      if (origin && origins.has(origin)) headers['Access-Control-Allow-Origin'] = origin;
      return Response.json({error: 'migration_in_progress'}, {status: 503, headers});
    }
    if (url.pathname.startsWith('/catalog/') || url.pathname.startsWith('/media/')) {
      return catalogRequest(request, url, env);
    }
    if (url.pathname.startsWith('/account/')) return accountRequest(request, url, env);
    if (url.pathname !== '/distribution') return new Response('Pokémon · спільний розподіл', {
      headers: {'Content-Type': 'text/plain; charset=utf-8'},
    });
    const origin = request.headers.get('origin');
    const headers = {
      'Cache-Control': 'no-store',
      'Content-Type': 'application/json; charset=utf-8',
      'Vary': 'Origin, Authorization',
    };
    if (origin && !origins.has(origin)) return new Response(null, {status: 403, headers});
    if (origin) headers['Access-Control-Allow-Origin'] = origin;
    if (request.method === 'OPTIONS') {
      return new Response(null, {status: 204, headers: {
        ...headers,
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Authorization, Content-Type',
        'Access-Control-Max-Age': '86400',
      }});
    }
    const reply = (status, body) => Response.json(body, {status, headers});
    const editable = authorized(request, env.DISTRIBUTION_KEY);
    if (request.method === 'POST' && !editable) return reply(401, {error: 'unauthorized'});
    if (!env.DB) return reply(503, {error: 'database_unavailable'});
    try {
      if (request.method === 'GET') return reply(200, {...await readBoard(env.DB), editable});
      if (request.method === 'POST') return await writeBoard(env.DB, await readBody(request), reply);
      return reply(405, {error: 'method_not_allowed'});
    } catch (error) {
      console.error('Distribution database request failed', error.message);
      return reply(503, {error: 'database_unavailable'});
    }
  },
};

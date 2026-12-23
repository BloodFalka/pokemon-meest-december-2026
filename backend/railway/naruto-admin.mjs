import {timingSafeEqual} from 'node:crypto';
import {dirname, join} from 'node:path';
import {importNarutoCatalog} from './import-naruto.mjs';

const maxRequest = 6 * 1024 * 1024;
let importing = false;

function allowed(request) {
  const token = process.env.NARUTO_IMPORT_TOKEN;
  const authorization = request.headers.get('authorization') ?? '';
  if (!token || authorization.length !== token.length + 7) return false;
  const expected = Buffer.from('Bearer ' + token);
  const provided = Buffer.from(authorization);
  return provided.length === expected.length && timingSafeEqual(provided, expected);
}

async function readImport(request) {
  if (!request.body || !request.headers.get('content-type')?.startsWith('application/json')
    || Number(request.headers.get('content-length')) > maxRequest) return null;
  const reader = request.body.getReader();
  const chunks = [];
  let size = 0;
  while (true) {
    const {done, value} = await reader.read();
    if (done) break;
    size += value.length;
    if (size > maxRequest) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  try {
    return JSON.parse(Buffer.concat(chunks, size).toString('utf8'));
  } catch {
    return null;
  }
}

export async function narutoAdmin(request, filename, db) {
  const reply = (data, status = 200) => Response.json(data, {status, headers: {'Cache-Control': 'no-store'}});
  if (!allowed(request)) return reply({error: 'unauthorized'}, 401);
  const database = await db();
  if (!database) return reply({error: 'database_unavailable'}, 503);
  if (request.method === 'GET') {
    const exists = database.prepare("SELECT 1 FROM sqlite_schema WHERE type = 'table' AND name = 'naruto_prints'").first();
    if (!exists) return reply({imported: false});
    const counts = database.prepare(`SELECT
      (SELECT count(*) FROM naruto_releases) AS releases,
      (SELECT count(*) FROM naruto_release_prints) AS memberships,
      count(*) AS prints, count(DISTINCT code) AS codes,
      count(front_key) AS fronts, count(back_key) AS backs
      FROM naruto_prints`).first();
    return reply(counts.prints ? {imported: true, ...counts} : {imported: false});
  }
  if (request.method !== 'POST') return reply({error: 'method_not_allowed'}, 405);
  if (importing) return reply({error: 'import_in_progress'}, 409);
  importing = true;
  try {
    const payload = await readImport(request);
    if (!payload?.catalog || !payload?.media) return reply({error: 'invalid_import'}, 400);
    const result = await importNarutoCatalog(payload.catalog, payload.media, filename, join(dirname(filename), 'naruto-backups'));
    return reply(result);
  } catch (error) {
    if (error.name === 'AssertionError' || error instanceof TypeError) {
      return reply({error: 'invalid_import'}, 400);
    }
    console.error('Naruto import failed', error.code ?? error.name);
    return reply({error: 'import_failed'}, 500);
  } finally {
    importing = false;
  }
}

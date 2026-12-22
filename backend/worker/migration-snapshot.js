// Only enabled on the source while copying to the replacement API.
const snapshotKeys = new Map([
  ['catalog', ['language', 'set_id']],
  ['catalog_search_cards', ['uid']],
  ['collector_auth_limits', ['bucket']],
  ['collector_cards', ['user_id', 'card_key']],
  ['collector_collection_events', ['id']],
  ['collector_scan_batches', ['user_id', 'batch_id']],
  ['collector_scan_cache', ['user_id', 'cache_key']],
  ['collector_sessions', ['token_hash']],
  ['collector_users', ['id']],
  ['distribution', ['id']],
  ['exchange_rates', ['id']],
  ['price_history', ['printing_id', 'market', 'day']],
  ['price_printings', ['id']],
]);

async function migrationSnapshot(request, url, env) {
  const headers = {'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff'};
  const reply = (status, body) => Response.json(body, {status, headers});
  if (request.method !== 'GET' || !authorized(request, env.COLLECTOR_SNAPSHOT_KEY)) return reply(404, {error: 'not_found'});
  if (!env.DB) return reply(503, {error: 'database_unavailable'});

  const name = url.searchParams.get('table');
  if (name === null) {
    const tables = [...snapshotKeys.keys()];
    const results = await env.DB.batch(tables.map(table => env.DB.prepare('SELECT COUNT(*) AS count FROM ' + table)));
    return reply(200, {counts: Object.fromEntries(tables.map((table, index) => [table, results[index].results[0].count]))});
  }
  const columns = snapshotKeys.get(name);
  if (!columns) return reply(404, {error: 'not_found'});
  const cursor = url.searchParams.get('after');
  let values = [];
  if (cursor !== null) {
    try { values = JSON.parse(cursor); } catch { return reply(400, {error: 'invalid_cursor'}); }
    if (!Array.isArray(values) || values.length !== columns.length || values.some(value => (
      !(typeof value === 'string' && value.length <= 1000) && !Number.isSafeInteger(value)
    ))) return reply(400, {error: 'invalid_cursor'});
  }
  const keys = columns.join(', ');
  const where = cursor === null ? '' : ' WHERE (' + keys + ') > (' + columns.map(() => '?').join(', ') + ')';
  const limit = name === 'price_history' ? 12_000 : name === 'catalog' ? 12 : 700;
  const {results} = await env.DB.prepare('SELECT * FROM ' + name + where + ' ORDER BY ' + keys + ' LIMIT ?')
    .bind(...values, limit).all();
  return reply(200, {
    rows: results,
    next: results.length === limit ? columns.map(key => results.at(-1)[key]) : null,
  });
}

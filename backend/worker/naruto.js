const narutoPrintId = /^[a-f\d]{32}$/;
const narutoPageSize = 36;

async function narutoImageLinks(env) {
  if (!env.NARUTO_MEDIA_SECRET || !env.NARUTO_MEDIA_ORIGIN) return async () => null;
  const key = await narutoMediaKey(env.NARUTO_MEDIA_SECRET, 'sign');
  const expires = Math.floor(Date.now() / 60000) * 60 + narutoImageLifetime;
  const links = new Map();
  return asset => {
    const path = '/' + asset;
    if (!narutoImagePath.test(path)) return null;
    if (!links.has(path)) {
      const signed = crypto.subtle.sign('HMAC', key, narutoMediaPayload(path, expires)).then(signature =>
        env.NARUTO_MEDIA_ORIGIN + path + '?expires=' + expires + '&sig=' + accountHex(signature));
      links.set(path, signed);
    }
    return links.get(path);
  };
}

function narutoSets(db, userId) {
  const {results: sets} = db.prepare(`
    SELECT r.id, r.code, r.name, r.release_month AS month, count(rp.print_id) AS total, count(c.print_id) AS owned
    FROM naruto_releases r
    LEFT JOIN naruto_release_prints rp ON rp.release_id = r.id
    LEFT JOIN naruto_collection c ON c.print_id = rp.print_id AND c.user_id = ?
    GROUP BY r.id ORDER BY r.release_month DESC NULLS LAST, r.code, r.id
  `).bind(userId).all();
  const counts = db.prepare(`
    SELECT (SELECT count(*) FROM naruto_prints) AS total,
      count(*) AS owned, coalesce(sum(quantity), 0) AS copies
    FROM naruto_collection WHERE user_id = ?
  `).bind(userId).first();
  return {sets, ...counts};
}

async function narutoCards(db, userId, params, env, reply) {
  const set = params.get('set') ?? '';
  const after = params.get('after') ?? '';
  const view = params.get('view') ?? 'all';
  const query = (params.get('q') ?? '').trim().slice(0, 100).toLowerCase();
  if ((set && !/^[a-z\d-]{1,80}$/.test(set)) || (after && !narutoPrintId.test(after))
    || !['all', 'owned', 'missing'].includes(view)) return reply(400, {error: 'invalid_naruto_filters'});

  const where = [];
  const values = [userId];
  if (set) {
    where.push('EXISTS (SELECT 1 FROM naruto_release_prints WHERE release_id = ? AND print_id = p.id)');
    values.push(set);
  }
  if (view === 'owned') where.push('c.quantity IS NOT NULL');
  if (view === 'missing') where.push('c.quantity IS NULL');
  for (const term of query.split(/\s+/).filter(Boolean)) {
    where.push(`(instr(lower(p.code), ?) OR instr(lower(p.source_code), ?) OR instr(lower(p.characters), ?)
      OR instr(lower(p.rarity), ?))`);
    values.push(term, term, term, term);
  }
  if (after) {
    where.push('(p.code, p.id) > (SELECT code, id FROM naruto_prints WHERE id = ?)');
    values.push(after);
  }
  const {results} = db.prepare(`
    SELECT p.id, p.code, p.finish, p.rarity, p.characters, p.front_key, p.back_key,
      r.code AS releaseCode, coalesce(c.quantity, 0) AS quantity
    FROM naruto_prints p
    JOIN naruto_releases r ON r.id = p.first_release_id
    LEFT JOIN naruto_collection c ON c.print_id = p.id AND c.user_id = ?
    ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
    ORDER BY p.code, p.id LIMIT ?
  `).bind(...values, narutoPageSize + 1).all();
  const image = await narutoImageLinks(env);
  const cards = await Promise.all(results.slice(0, narutoPageSize).map(async ({front_key, back_key, ...card}) =>
    ({...card, characters: JSON.parse(card.characters), front: await image(front_key), back: await image(back_key)})));
  return reply(200, {cards, next: results.length > narutoPageSize ? cards.at(-1).id : null});
}

function narutoWriteQuantity(db, userId, body, reply) {
  const {id, before, quantity} = body ?? {};
  const valid = value => Number.isInteger(value) && value >= 0 && value <= 999;
  if (typeof id !== 'string' || !narutoPrintId.test(id) || !valid(before) || !valid(quantity)
    || Math.abs(quantity - before) !== 1) return reply(400, {error: 'invalid_naruto_quantity'});
  if (!db.prepare('SELECT 1 FROM naruto_prints WHERE id = ?').bind(id).first()) return reply(404, {error: 'not_found'});
  const change = quantity === 0
    ? db.prepare('DELETE FROM naruto_collection WHERE user_id = ? AND print_id = ? AND quantity = ?')
      .bind(userId, id, before)
    : before === 0
      ? db.prepare('INSERT INTO naruto_collection (user_id, print_id, quantity) VALUES (?, ?, ?) ON CONFLICT DO NOTHING')
        .bind(userId, id, quantity)
      : db.prepare('UPDATE naruto_collection SET quantity = ? WHERE user_id = ? AND print_id = ? AND quantity = ?')
        .bind(quantity, userId, id, before);
  if (change.run().meta.changes) return reply(200, {quantity});
  const current = db.prepare('SELECT quantity FROM naruto_collection WHERE user_id = ? AND print_id = ?')
    .bind(userId, id).first()?.quantity ?? 0;
  return reply(200, {quantity: current, conflict: current !== quantity});
}

async function narutoAccountRequest(request, url, env, userId, reply) {
  if (!env.NARUTO_COLLECTOR_IDS?.split(',').map(id => id.trim()).includes(userId)) {
    return reply(403, {error: 'naruto_private'});
  }
  const db = env.DB;
  if (url.pathname === '/account/naruto/sets') return reply(200, narutoSets(db, userId));
  if (url.pathname === '/account/naruto/cards') return narutoCards(db, userId, url.searchParams, env, reply);
  if (url.pathname === '/account/naruto/images') {
    const id = url.searchParams.get('id') ?? '';
    const card = narutoPrintId.test(id) && db.prepare('SELECT front_key, back_key FROM naruto_prints WHERE id = ?').bind(id).first();
    if (!card) return reply(404, {error: 'not_found'});
    const image = await narutoImageLinks(env);
    return reply(200, {front: await image(card.front_key), back: await image(card.back_key)});
  }
  return narutoWriteQuantity(db, userId, await readBody(request), reply);
}

const narutoPrintId = /^[a-f\d]{32}$/;
const narutoPageSize = 36;
const narutoAccess = (env, userId) => Boolean(env.NARUTO_COLLECTOR_IDS?.split(',').some(id => id.trim() === userId));

function narutoProfile(db, userId) {
  return db.prepare(`
    SELECT count(*) AS owned, coalesce(sum(quantity), 0) AS copies,
      (SELECT count(DISTINCT rp.release_id) FROM naruto_collection owned
        JOIN naruto_release_prints rp ON rp.print_id = owned.print_id WHERE owned.user_id = ?) AS sets,
      (SELECT count(*) FROM naruto_favorites WHERE user_id = ?) AS favorites
    FROM naruto_collection WHERE user_id = ?
  `).bind(userId, userId, userId).first();
}

function narutoWriteFavorite(db, userId, body, reply) {
  const {id, favorite} = body ?? {};
  if (typeof id !== 'string' || !narutoPrintId.test(id) || typeof favorite !== 'boolean') {
    return reply(400, {error: 'invalid_naruto_favorite'});
  }
  if (!db.prepare('SELECT 1 FROM naruto_prints WHERE id = ?').bind(id).first()) return reply(404, {error: 'not_found'});
  const change = favorite
    ? 'INSERT INTO naruto_favorites (user_id, print_id) VALUES (?, ?) ON CONFLICT DO NOTHING'
    : 'DELETE FROM naruto_favorites WHERE user_id = ? AND print_id = ?';
  db.prepare(change).bind(userId, id).run();
  return reply(200, {favorite});
}


// Verified WebP thumbnails (176 px maximum), keyed by the original R2 filename.
const narutoBackThumbs = new Map([
  ['e220f11c-9fcc-4be5-8dee-0b79610fb7f7.webp', 'd76d05c2-7f44-c9d0-d544-d42b54ea9d26.webp'],
  ['a3e61fdd-9748-47c4-9770-36530b266e83.webp', 'daff005e-519b-8580-9b66-25b13991d1a0.webp'],
  ['83fcb266-1b22-4f01-a16f-74f59a922afd.webp', 'eff86ea2-b051-ea7f-ca37-d6291f57b152.webp'],
  ['3ab58e5f-03f0-42b3-ab84-05e2df4638a1.webp', '45434398-6d81-6ef2-09a6-e605bdb26f7a.webp'],
  ['81b514a7-79bb-4820-9319-707344054254.webp', 'ed8e6237-264e-c51e-74df-0f4d06402664.webp'],
  ['70adeac6-68ba-4446-aca8-9fdda958c70d.webp', 'e9397faa-7ebc-77cd-82cb-4ea186675ecc.webp'],
  ['31d0b1cf-cdd7-4db4-9867-477a95427b39.webp', '04d1ad10-041a-876c-1aca-363c781d814a.webp'],
  ['07f345b7-4eba-4545-8a7a-d2e3f2e92f87.webp', '35e42e03-fbcd-f771-0677-bc38a5957ee8.webp'],
  ['2dc1e4e9-5241-43a7-96ad-f444237b68f2.webp', '4bcfc4b0-a5d2-2a19-3b4b-397cfd47c08b.webp'],
  ['218232d6-a005-4e27-a4ad-5abb5cbce738.webp', '77099f6a-3ab0-49e2-4705-627004115ab3.webp'],
  ['e1502ee7-fc7c-4d74-99a7-3f367f0be2b4.webp', '789edb33-5817-803f-586d-7817343a2cb6.webp'],
  ['17fcfba1-d71b-482b-9ff5-022ccfda060e.webp', '0549a8be-37aa-8de2-c083-b44dce1912ad.webp'],
  ['80574430-cb58-43b4-be5d-a2051f832090.webp', 'a23537aa-77a3-dd47-eeed-67fef8fe6469.webp'],
  ['da0d9b4f-511b-47f4-897b-49a97519897e.webp', '19074969-e3e7-a79c-7750-20d8ab23174d.webp'],
  ['44e453ae-d18a-4e15-bb99-9a4c0a3a8914.webp', '507f3146-c49e-6926-0981-280577b2aacb.webp'],
  ['2f57dd1a-3e83-4b65-a660-ea38f34b2d65.webp', '33505585-1cf8-5efe-b605-793245937f95.webp'],
  ['52972ae3-1a9b-4a34-9caa-65f62bb37168.webp', '0f931d5d-d5ef-1b04-1214-ed60d401c91e.webp'],
  ['53e3f4dd-956e-4202-8342-565c57f047cd.webp', '64e17815-e96f-30c0-19b3-92858d2fcaa0.webp'],
  ['8730d342-e6b1-4240-8ac7-d6158115c622.webp', 'bec5cd08-960a-e952-f68f-5a024200fb28.webp'],
]);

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

function narutoBackThumb(image, key) {
  const name = narutoBackThumbs.get(key?.split('/').at(-1));
  return name ? image('photos/naruto/kayou-cn/' + name) : null;
}

async function narutoPreviewBack(db, image) {
  // Use a flat, edge-cropped scan. Prefer the silver T4W9 back with the color logo.
  const sample = db.prepare(`SELECT back_key FROM naruto_prints
    WHERE code IN ('NRZ09-SSR-001L3', 'NRZ09-PU-001L4') AND back_key IS NOT NULL
    ORDER BY code = 'NRZ09-SSR-001L3' DESC, id LIMIT 1`).first();
  const key = sample?.back_key;
  return {previewBack: await image(key), previewBackThumb: await narutoBackThumb(image, key)};
}

async function narutoSets(db, userId, env) {
  const {results: sets} = db.prepare(`
    SELECT r.id, r.code, r.name, r.release_month AS month, count(rp.print_id) AS total, count(c.print_id) AS owned, count(p.back_key) AS backs, cover.object_key
    FROM naruto_releases r
    LEFT JOIN naruto_release_covers cover ON cover.release_id = r.id
    LEFT JOIN naruto_release_prints rp ON rp.release_id = r.id
    LEFT JOIN naruto_prints p ON p.id = rp.print_id
    LEFT JOIN naruto_collection c ON c.print_id = rp.print_id AND c.user_id = ?
    GROUP BY r.id ORDER BY r.release_month DESC NULLS LAST, r.code, r.id
  `).bind(userId).all();
  const {results: releaseRarities} = db.prepare(`
    SELECT rp.release_id, p.rarity AS code, count(*) AS total
    FROM naruto_release_prints rp JOIN naruto_prints p ON p.id = rp.print_id
    GROUP BY rp.release_id, p.rarity
  `).all();
  const byRelease = new Map();
  for (const {release_id, ...facet} of releaseRarities) {
    const values = byRelease.get(release_id);
    if (values) values.push(facet);
    else byRelease.set(release_id, [facet]);
  }
  const {results: rarities} = db.prepare('SELECT rarity AS code, count(*) AS total FROM naruto_prints GROUP BY rarity').all();
  const {results: finishes} = db.prepare('SELECT finish AS code, count(*) AS total FROM naruto_prints GROUP BY finish').all();
  const counts = db.prepare(`
    SELECT (SELECT count(*) FROM naruto_prints) AS total,
      (SELECT count(back_key) FROM naruto_prints) AS backs, count(*) AS owned, coalesce(sum(quantity), 0) AS copies
    FROM naruto_collection WHERE user_id = ?
  `).bind(userId).first();
  const image = await narutoImageLinks(env);
  const releases = await Promise.all(sets.map(async ({object_key, ...set}) =>
    ({...set, rarities: byRelease.get(set.id) ?? [], cover: await image(object_key)})));
  return {sets: releases, rarities, finishes, ...counts};
}

async function narutoCards(db, userId, params, env, reply) {
  const set = params.get('set') ?? '';
  const after = params.get('after') ?? '';
  const view = params.get('view') ?? 'all';
  const rarity = params.get('rarity') ?? '';
  const finish = params.get('finish') ?? '';
  const back = params.get('back') ?? '';
  const query = (params.get('q') ?? '').trim().slice(0, 100).toLowerCase();
  if ((set && !/^[a-z\d-]{1,80}$/.test(set)) || (after && !narutoPrintId.test(after))
    || (back && back !== '1') || rarity.length > 24 || finish.length > 24 || !['all', 'owned', 'missing', 'favorites'].includes(view)) return reply(400, {error: 'invalid_naruto_filters'});

  const where = [];
  const values = [userId, userId];
  if (set) {
    where.push('EXISTS (SELECT 1 FROM naruto_release_prints WHERE release_id = ? AND print_id = p.id)');
    values.push(set);
  }
  if (rarity) {
    where.push('p.rarity = ?');
    values.push(rarity);
  }
  if (finish) {
    where.push('p.finish = ?');
    values.push(finish);
  }
  if (back) where.push('p.back_key IS NOT NULL');
  if (view === 'owned') where.push('c.quantity IS NOT NULL');
  if (view === 'missing') where.push('c.quantity IS NULL');
  if (view === 'favorites') where.push('f.print_id IS NOT NULL');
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
      r.code AS releaseCode, coalesce(c.quantity, 0) AS quantity, f.print_id IS NOT NULL AS favorite
    FROM naruto_prints p
    JOIN naruto_releases r ON r.id = p.first_release_id
    LEFT JOIN naruto_collection c ON c.print_id = p.id AND c.user_id = ?
    LEFT JOIN naruto_favorites f ON f.print_id = p.id AND f.user_id = ?
    ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
    ORDER BY p.code, p.id LIMIT ?
  `).bind(...values, narutoPageSize + 1).all();
  const image = await narutoImageLinks(env);
  const cards = await Promise.all(results.slice(0, narutoPageSize).map(async ({front_key, back_key, favorite, ...card}) =>
    ({...card, favorite: Boolean(favorite), characters: JSON.parse(card.characters), front: await image(front_key),
      back: await image(back_key), backThumb: await narutoBackThumb(image, back_key)})));
  return reply(200, {cards, ...await narutoPreviewBack(db, image), next: results.length > narutoPageSize ? cards.at(-1).id : null});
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
  if (!narutoAccess(env, userId)) {
    return reply(403, {error: 'naruto_private'});
  }
  const db = env.DB;
  if (url.pathname === '/account/naruto/profile') return reply(200, narutoProfile(db, userId));
  if (url.pathname === '/account/naruto/favorite') return narutoWriteFavorite(db, userId, await readBody(request), reply);
  if (url.pathname === '/account/naruto/sets') return reply(200, await narutoSets(db, userId, env));
  if (url.pathname === '/account/naruto/cards') return narutoCards(db, userId, url.searchParams, env, reply);
  if (url.pathname === '/account/naruto/images') {
    const id = url.searchParams.get('id') ?? '';
    const card = narutoPrintId.test(id) && db.prepare('SELECT front_key, back_key FROM naruto_prints WHERE id = ?').bind(id).first();
    if (!card) return reply(404, {error: 'not_found'});
    const image = await narutoImageLinks(env);
    return reply(200, {front: await image(card.front_key), back: await image(card.back_key),
      backThumb: await narutoBackThumb(image, card.back_key), ...await narutoPreviewBack(db, image)});
  }
  if (url.pathname === '/account/naruto/scan') return scanNarutoCards(request, env, userId, reply);
  return narutoWriteQuantity(db, userId, await readBody(request), reply);
}

const narutoScanCard = {
  type: 'object',
  additionalProperties: false,
  required: ['index', 'code', 'finish'],
  properties: {
    index: {type: 'integer'},
    code: {type: 'string'},
    finish: {type: 'string', enum: ['GOLD', 'SILVER', 'LEN', 'NONFOIL', '+', '-', 'unknown']},
  },
};
const narutoScanPrompt = 'Read the exact printed card codes on the face of Chinese Kayou Naruto cards, one separately indexed card per image. '
  + 'Look carefully at the tiny footer or the side on landscape cards. Copy each complete printed code, including the NR prefix, rarity, '
  + 'leading zeroes, any diamond mark ◇ and trailing L or YL level, e.g. NR-SSR-021, NRB08-AR-005L4, NRZ09-◇SP-001L5, NRCC-◇QR-001 or NRH-H01. '
  + 'Do not infer a code from the illustration, the subject or the rarity badge. Use an empty code if the number or prefix cannot be read. '
  + 'Return a finish only if physically evident. Normal foil, scan glare or an illustration with gold or silver colors is not sufficient. '
  + 'Return one record for every supplied index in the same order.';

const scanNarutoCode = value => String(value ?? '').normalize('NFKC').toUpperCase().replace(/[♦◈♢]/g, '◇')
  .replace(/[^A-Z0-9◇+]/g, '');

async function scanNarutoCards(request, env, userId, reply) {
  if (!env.OPENAI_API_KEY) return reply(503, {error: 'scan_unavailable'});
  const body = await readBody(request, 1_600_000);
  const images = body?.images;
  if (!Array.isArray(images) || images.length < 1 || images.length > scanReadLimit
    || !images.every(image => scanJpeg(image, 250_000))) return reply(400, {error: 'invalid_scan_photo'});
  const db = env.DB;
  try {
    const readings = await scanCachedVision(db, userId, scanIdentityModel, 'naruto-code-v1', images, async uncached => {
      await requireScanAllowance(request, env, userId);
      const result = await scanVision(env.OPENAI_API_KEY, scanIdentityModel, 'naruto_printed_code',
        uncached.map((image, index) => ({image, index, detail: 'original'})), narutoScanPrompt,
        {type: 'object', additionalProperties: false, required: ['cards'], properties: {cards: {type: 'array', items: narutoScanCard}}}, 1100);
      if (!Array.isArray(result?.cards)) return null;
      const byIndex = new Map(result.cards.map(card => [card.index, card]));
      return uncached.map((_, index) => byIndex.get(index) ?? {code: '', finish: 'unknown'});
    });
    if (!readings) return reply(502, {error: 'scan_failed'});
    const {results} = db.prepare(`
      SELECT p.id, p.code, p.source_code, p.finish, p.rarity, p.characters, p.front_key,
        r.code AS releaseCode, coalesce(c.quantity, 0) AS quantity
      FROM naruto_prints p JOIN naruto_releases r ON r.id = p.first_release_id
      LEFT JOIN naruto_collection c ON c.print_id = p.id AND c.user_id = ?
      ORDER BY p.code, p.id
    `).bind(userId).all();
    const image = await narutoImageLinks(env);
    const cards = await Promise.all(readings.map(async reading => {
      const code = scanNarutoCode(reading.code);
      const eligible = /^(?:NR|HAE)[A-Z0-9◇+-]{3,34}$/.test(code) ? results.filter(card =>
        [card.code, card.source_code].map(scanNarutoCode).some(value =>
          value === code || (!code.includes('◇') && value.replaceAll('◇', '') === code))) : [];
      eligible.sort((a, b) =>
        Number(b.finish === reading.finish) - Number(a.finish === reading.finish)
        || Number(scanNarutoCode(b.code) === code) - Number(scanNarutoCode(a.code) === code));
      const candidates = await Promise.all(eligible.slice(0, 12).map(async ({source_code, front_key, ...card}) =>
        ({...card, characters: JSON.parse(card.characters), front: await image(front_key)})));
      return {code: String(reading.code ?? '').slice(0, 45), candidates};
    }));
    return reply(200, {cards});
  } catch (error) {
    if (error instanceof ScanRateLimit) return reply(429, {error: 'rate_limited'});
    console.warn('Naruto scan failed', error.name);
    return reply(502, {error: 'scan_failed'});
  }
}

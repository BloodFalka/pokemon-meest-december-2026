const accountEncoder = new TextEncoder();
const accountSessionLifetime = 30 * 86_400_000;
const accountRateWindow = 15 * 60_000;
const accountCurrencies = ['USD', 'JPY', 'EUR', 'UAH'];
// Keep this order fixed so accounts with no choice retain their assigned Pokémon.
const accountAvatars = [
  'pikachu', 'eevee', 'umbreon', 'gengar', 'charizard', 'mewtwo',
  'rayquaza', 'lugia', 'greninja', 'lucario', 'psyduck', 'jigglypuff',
];
const accountRoutes = new Map([
  ['/account/register', 'POST'], ['/account/login', 'POST'], ['/account/logout', 'POST'],
  ['/account/session', 'GET'], ['/account/avatar', 'POST'], ['/account/currency', 'POST'],
  ['/account/cards', 'GET'], ['/account/collection/history', 'GET'], ['/account/collection', 'POST'], ['/account/favorites', 'POST'],
  ['/account/collection/share', 'GET'], ['/account/collection/share/update', 'POST'],
  ['/account/naruto/sets', 'GET'], ['/account/naruto/cards', 'GET'], ['/account/naruto/images', 'GET'],
  ['/account/naruto/quantity', 'POST'], ['/account/naruto/scan', 'POST'],
  ['/account/naruto/profile', 'GET'], ['/account/naruto/favorite', 'POST'],
  ['/account/collection/public', 'GET'], ['/account/collection/export', 'GET'],
  ['/account/scan/detect', 'POST'], ['/account/scan/read', 'POST'], ['/account/scan/compare', 'POST'], ['/account/scan/collection', 'POST'],
]);

const accountHex = bytes => Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, '0')).join('');
const accountBytes = hex => Uint8Array.from(hex.match(/../g), byte => Number.parseInt(byte, 16));
const accountRandom = size => accountHex(crypto.getRandomValues(new Uint8Array(size)));
const accountTokenHash = async token => accountHex(await crypto.subtle.digest('SHA-256', accountEncoder.encode(token)));

async function accountHmac(pepper, value) {
  const key = await crypto.subtle.importKey('raw', accountEncoder.encode(pepper), {name: 'HMAC', hash: 'SHA-256'}, false, ['sign']);
  return crypto.subtle.sign('HMAC', key, accountEncoder.encode(value));
}

async function accountPasswordHash(password, salt, pepper) {
  const secret = await accountHmac(pepper, 'password:' + password);
  const key = await crypto.subtle.importKey('raw', secret, 'PBKDF2', false, ['deriveBits']);
  // The hosted Workers runtime caps PBKDF2 at 100,000 iterations. The HMAC key is stored outside D1.
  return accountHex(await crypto.subtle.deriveBits({
    name: 'PBKDF2', salt: accountBytes(salt), iterations: 100_000, hash: 'SHA-256',
  }, key, 256));
}

function accountEqual(left, right) {
  let difference = 0;
  for (let index = 0; index < left.length; index++) difference |= left.charCodeAt(index) ^ right.charCodeAt(index);
  return difference === 0;
}

function accountClientAddress(request, env) {
  const key = request.headers.get('X-Poki-Relay-Key') ?? '';
  const secret = env.COLLECTOR_RELAY_KEY;
  if (secret && key.length === secret.length && accountEqual(key, secret)) {
    return request.headers.get('X-Poki-Client-IP') ?? 'unknown';
  }
  return request.headers.get('CF-Connecting-IP') ?? 'unknown';
}

function accountProfile({id, email, nickname, avatar, currency = null}, env) {
  // Account IDs are random UUIDs. A stable choice covers both existing and new accounts.
  let seed = 0;
  for (const char of id) seed = (31 * seed + char.charCodeAt(0)) >>> 0;
  return {id, email, nickname, ...(narutoAccess(env, id) && {naruto: true}), currency, avatar: accountAvatars.includes(avatar) ? avatar : accountAvatars[seed % accountAvatars.length]};
}

async function accountAllowed(db, bucket, now, maximum) {
  const row = await db.prepare(`
    INSERT INTO collector_auth_limits (bucket, expires_at, attempts) VALUES (?, ?, 1)
    ON CONFLICT (bucket) DO UPDATE SET
      attempts = CASE WHEN expires_at <= ? THEN 1 ELSE attempts + 1 END,
      expires_at = CASE WHEN expires_at <= ? THEN excluded.expires_at ELSE expires_at END
    WHERE expires_at <= ? OR attempts < ?
    RETURNING attempts
  `).bind(bucket, now + accountRateWindow, now, now, now, maximum).first();
  return Boolean(row);
}

async function accountAuth(request, env, body, registering, reply) {
  const {DB: db, COLLECTOR_AUTH_PEPPER: pepper} = env;
  if (!pepper) return reply(503, {error: 'account_unavailable'});
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
  const nickname = typeof body?.nickname === 'string' ? body.nickname.trim().normalize('NFC') : '';
  const password = body?.password;
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return reply(400, {error: 'invalid_email'});
  if (typeof password !== 'string' || password.length > 128 || !password.length) return reply(400, {error: 'invalid_password'});
  if (registering) {
    if (nickname.length < 2 || nickname.length > 32 || /[\p{Cc}\p{Cf}]/u.test(nickname)) return reply(400, {error: 'invalid_nickname'});
    if (password.length < 8 || !/\p{Ll}/u.test(password) || !/\p{Lu}/u.test(password)
      || !/\p{Nd}/u.test(password) || !/[\p{P}\p{S}]/u.test(password)) {
      return reply(400, {error: 'weak_password'});
    }
    if (password !== body.confirmation) return reply(400, {error: 'password_mismatch'});
  }

  const now = Date.now();
  const address = accountClientAddress(request, env);
  const bucket = accountHex(await accountHmac(pepper, (registering ? 'register:' : 'login:') + address));
  await db.batch([
    db.prepare('DELETE FROM collector_auth_limits WHERE bucket IN (SELECT bucket FROM collector_auth_limits WHERE expires_at <= ? LIMIT 50)').bind(now),
    db.prepare('DELETE FROM collector_sessions WHERE token_hash IN (SELECT token_hash FROM collector_sessions WHERE expires_at <= ? LIMIT 50)').bind(now),
  ]);
  if (!await accountAllowed(db, bucket, now, registering ? 8 : 30)) return reply(429, {error: 'rate_limited'});
  const token = accountRandom(32);
  const tokenHash = await accountTokenHash(token);
  let user;
  if (registering) {
    const id = crypto.randomUUID();
    const salt = accountRandom(16);
    const hash = await accountPasswordHash(password, salt, pepper);
    const [created] = await db.batch([
      db.prepare(`
        INSERT INTO collector_users (id, nickname, email, password_salt, password_hash)
        VALUES (?, ?, ?, ?, ?) ON CONFLICT (email) DO NOTHING RETURNING id, nickname, email
      `).bind(id, nickname, email, salt, hash),
      db.prepare(`
        INSERT INTO collector_sessions (token_hash, user_id, expires_at)
        SELECT ?, id, ? FROM collector_users WHERE id = ?
      `).bind(tokenHash, now + accountSessionLifetime, id),
    ]);
    user = created.results[0];
    if (!user) return reply(409, {error: 'email_in_use'});
  } else {
    user = await db.prepare('SELECT id, nickname, email, avatar, currency, password_salt, password_hash FROM collector_users WHERE email = ?').bind(email).first();
    const hash = await accountPasswordHash(password, user?.password_salt ?? '0'.repeat(32), pepper);
    if (!accountEqual(hash, user?.password_hash ?? '0'.repeat(64)) || !user) return reply(401, {error: 'invalid_credentials'});
    await db.prepare('INSERT INTO collector_sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)')
      .bind(tokenHash, user.id, now + accountSessionLifetime).run();
  }
  return reply(registering ? 201 : 200, {token, user: accountProfile(user, env)});
}

function accountCard(candidate) {
  if (!candidate || typeof candidate !== 'object') return null;
  const {lang, set, cardId, label, query, thumbnail, variant} = candidate;
  const validText = (value, length) => typeof value === 'string' && value.length > 0
    && value.length <= length && !/[\p{Cc}]/u.test(value);
  if (!catalogLanguages.has(lang) || typeof set !== 'string' || !setIdPattern.test(set)
    || !validText(cardId, 160) || !validText(label, 256) || !validText(query, 256)
    || (variant !== undefined && (!validText(variant?.id, 128) || !validText(variant?.label, 128)))) return null;
  const key = JSON.stringify(variant ? [lang, set, cardId, variant.id] : [lang, set, cardId]);
  const thumb = validText(thumbnail, 1024) && (/^https:\/\//i.test(thumbnail) || /^\.\/photos\/[\w/.-]+\.webp$/i.test(thumbnail))
    ? thumbnail : undefined;
  return {key, lang, set, cardId, label, query, thumbnail: thumb, variant: variant && {id: variant.id, label: variant.label}};
}

async function accountWriteCard(db, id, path, body, reply) {
  const card = accountCard(body?.card);
  const editingFavorite = path === '/account/favorites';
  if (!card || (editingFavorite ? typeof body.favorite !== 'boolean' : ![1, -1].includes(body.delta))) {
    return reply(400, {error: 'invalid_card'});
  }
  const change = editingFavorite
    ? db.prepare(`
        INSERT INTO collector_cards (user_id, card_key, card, favorite) VALUES (?, ?, ?, ?)
        ON CONFLICT (user_id, card_key) DO UPDATE SET card = excluded.card, favorite = excluded.favorite
      `).bind(id, card.key, JSON.stringify(card), Number(body.favorite))
    : db.prepare(`
        INSERT INTO collector_cards (user_id, card_key, card, quantity) VALUES (?, ?, ?, MAX(0, ?))
        ON CONFLICT (user_id, card_key) DO UPDATE SET card = excluded.card,
          quantity = MAX(0, MIN(9999, quantity + ?))
        RETURNING quantity
      `).bind(id, card.key, JSON.stringify(card), body.delta, body.delta);
  const [result] = await db.batch([
    change,
    db.prepare('DELETE FROM collector_cards WHERE user_id = ? AND card_key = ? AND quantity = 0 AND favorite = 0').bind(id, card.key),
  ]);
  return reply(200, editingFavorite ? {card, favorite: body.favorite} : {card, quantity: result.results[0].quantity});
}

function collectionEntry(row) {
  const {lang, set, cardId, label, variant} = JSON.parse(row.card);
  const card = {key: row.card_key, lang, set, cardId, label};
  if (variant) card.variant = {id: variant.id, label: variant.label};
  return {card, quantity: row.quantity};
}

async function collectionExport(db, userId, reply) {
  const {results} = await db.prepare(`
    SELECT card_key, card, quantity FROM collector_cards
    WHERE user_id = ? AND quantity > 0 ORDER BY card_key
  `).bind(userId).all();
  return reply(200, {cards: results.map(collectionEntry)});
}

async function collectionShare(db, userId, enabled, reply) {
  if (enabled === false) {
    await db.prepare('DELETE FROM collector_collection_shares WHERE user_id = ?').bind(userId).run();
    return reply(200, {token: null});
  }
  if (enabled === true) {
    const [_, {results}] = await db.batch([
      db.prepare(`
        INSERT INTO collector_collection_shares (user_id, token) VALUES (?, ?)
        ON CONFLICT (user_id) DO NOTHING
      `).bind(userId, accountRandom(32)),
      db.prepare('SELECT token FROM collector_collection_shares WHERE user_id = ?').bind(userId),
    ]);
    return reply(200, results[0]);
  }
  const share = await db.prepare('SELECT token FROM collector_collection_shares WHERE user_id = ?').bind(userId).first();
  return reply(200, share ?? {token: null});
}

async function publicCollection(db, token, after, reply) {
  if (!token) return reply(404, {error: 'collection_unavailable'});
  if (after.length > 1024) return reply(400, {error: 'invalid_cursor'});
  const limit = 36;
  const {results} = await db.prepare(`
    SELECT u.nickname, c.card_key, c.card, c.quantity FROM collector_collection_shares s
    JOIN collector_users u ON u.id = s.user_id
    LEFT JOIN collector_cards c ON c.user_id = u.id AND c.quantity > 0 AND c.card_key > ?
    WHERE s.token = ? ORDER BY c.card_key LIMIT ?
  `).bind(after, token, limit + 1).all();
  if (!results.length) return reply(404, {error: 'collection_unavailable'});
  return reply(200, {
    nickname: results[0].nickname,
    cards: results[0].card_key === null ? [] : results.slice(0, limit).map(collectionEntry),
    next: results.length > limit ? results[limit - 1].card_key : null,
  });
}

async function accountRequest(request, url, env) {
  const origin = request.headers.get('origin');
  const headers = {
    'Cache-Control': 'no-store',
    'Vary': 'Origin, Authorization',
    'X-Content-Type-Options': 'nosniff',
  };
  if (origin && origin !== url.origin && !origins.has(origin)) return new Response(null, {status: 403, headers});
  if (origin) headers['Access-Control-Allow-Origin'] = origin;
  const reply = (status, body) => Response.json(body, {status, headers});
  const method = accountRoutes.get(url.pathname);
  if (!method) return reply(404, {error: 'not_found'});
  if (request.method === 'OPTIONS') return new Response(null, {status: 204, headers: {
    ...headers, 'Access-Control-Allow-Methods': method + ', OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Max-Age': '86400',
  }});
  if (request.method !== method) return reply(405, {error: 'method_not_allowed'});
  const db = env.DB;
  if (!db) return reply(503, {error: 'account_unavailable'});

  try {
    if (url.pathname === '/account/register' || url.pathname === '/account/login') {
      const body = await readBody(request);
      return await accountAuth(request, env, body, url.pathname === '/account/register', reply);
    }
    const token = /^Bearer ([a-f0-9]{64})$/.exec(request.headers.get('authorization') ?? '')?.[1];
    if (url.pathname === '/account/collection/public') {
      return await publicCollection(db, token, url.searchParams.get('after') ?? '', reply);
    }
    if (!token) return reply(401, {error: 'unauthorized'});
    const hash = await accountTokenHash(token);
    if (url.pathname === '/account/logout') {
      await db.prepare('DELETE FROM collector_sessions WHERE token_hash = ?').bind(hash).run();
      return reply(200, {});
    }
    const user = await db.prepare(`
      SELECT u.id, u.nickname, u.email, u.avatar, u.currency FROM collector_sessions s
      JOIN collector_users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?
    `).bind(hash, Date.now()).first();
    if (!user) return reply(401, {error: 'unauthorized'});
    if (url.pathname.startsWith('/account/naruto/')) return await narutoAccountRequest(request, url, env, user.id, reply);
    if (url.pathname === '/account/avatar') {
      const body = await readBody(request);
      if (!accountAvatars.includes(body?.avatar)) return reply(400, {error: 'invalid_avatar'});
      const updated = await db.prepare('UPDATE collector_users SET avatar = ? WHERE id = ? RETURNING avatar')
        .bind(body.avatar, user.id).first();
      return reply(200, {user: accountProfile({...user, avatar: updated.avatar}, env)});
    }
    if (url.pathname === '/account/currency') {
      const body = await readBody(request);
      if (!accountCurrencies.includes(body?.currency)
        || (body.initialize !== undefined && typeof body.initialize !== 'boolean')) return reply(400, {error: 'invalid_currency'});
      const updated = await db.prepare(`
        UPDATE collector_users SET currency = CASE WHEN ? THEN COALESCE(currency, ?) ELSE ? END
        WHERE id = ? RETURNING currency
      `).bind(body.initialize ? 1 : 0, body.currency, body.currency, user.id).first();
      return reply(200, updated);
    }
    if (url.pathname === '/account/collection/share') return await collectionShare(db, user.id, undefined, reply);
    if (url.pathname === '/account/collection/share/update') {
      const body = await readBody(request);
      if (typeof body?.enabled !== 'boolean') return reply(400, {error: 'invalid_share_setting'});
      return await collectionShare(db, user.id, body.enabled, reply);
    }
    if (url.pathname === '/account/collection/export') return await collectionExport(db, user.id, reply);
    if (url.pathname === '/account/collection/history') return reply(200, await accountCollectionHistory(db, user.id));
    if (url.pathname === '/account/cards') return await searchCatalogCards(url, db, reply, user.id);
    if (url.pathname === '/account/scan/collection') return await scanBatchCollection(db, user.id, await readBody(request), reply);
    if (url.pathname.startsWith('/account/scan/')) return await scanPhotoRequest(request, url.pathname, env, user.id, reply);
    if (url.pathname !== '/account/session') return await accountWriteCard(db, user.id, url.pathname, await readBody(request), reply);
    const {results} = await db.prepare('SELECT card, quantity, favorite FROM collector_cards WHERE user_id = ?').bind(user.id).all();
    const cards = results.map(row => ({card: JSON.parse(row.card), quantity: row.quantity, favorite: Boolean(row.favorite)}));
    return reply(200, {user: accountProfile(user, env), cards});
  } catch (error) {
    console.error('Collector account request failed', url.pathname, error.name);
    return reply(503, {error: 'account_unavailable'});
  }
}

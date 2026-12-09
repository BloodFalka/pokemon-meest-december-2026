const oidcIssuer = 'https://token.actions.githubusercontent.com';
const catalogAudience = 'pokemon-meest-shared:catalog-import';
const catalogWorkflow = 'BloodFalka/pokemon-meest-december-2026/.github/workflows/catalog.yml@refs/heads/main';
const githubRepositoryId = '1488385422';
const signingKeys = new Map();
let expiresAt = 0;

function fromBase64Url(value) {
  return Uint8Array.from(atob(value.replaceAll('-', '+').replaceAll('_', '/')), byte => byte.charCodeAt(0));
}

async function githubSigningKey(id, now) {
  if (now >= expiresAt || !signingKeys.has(id)) {
    const response = await fetch(oidcIssuer + '/.well-known/jwks', {signal: AbortSignal.timeout(5000)});
    if (!response.ok) throw new Error('GitHub signing keys unavailable');
    const {keys} = await response.json();
    signingKeys.clear();
    for (const key of keys) {
      if (key.kty === 'RSA' && key.alg === 'RS256' && typeof key.kid === 'string') signingKeys.set(key.kid, key);
    }
    expiresAt = now + 3600;
  }
  const jwk = signingKeys.get(id);
  return jwk && crypto.subtle.importKey('jwk', jwk, {name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256'}, false, ['verify']);
}

async function catalogWriter(request) {
  const authorization = request.headers.get('authorization') ?? '';
  if (authorization.length > 8192 || !authorization.startsWith('Bearer ')) return false;
  const token = authorization.slice(7);
  if (!/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token)) return false;
  try {
    const [encodedHeader, encodedClaims, signature] = token.split('.');
    const decoder = new TextDecoder();
    const header = JSON.parse(decoder.decode(fromBase64Url(encodedHeader)));
    const claims = JSON.parse(decoder.decode(fromBase64Url(encodedClaims)));
    const now = Math.floor(Date.now() / 1000);
    if (header.alg !== 'RS256' || typeof header.kid !== 'string'
      || claims.iss !== oidcIssuer || claims.aud !== catalogAudience
      || claims.repository_id !== githubRepositoryId || claims.workflow_ref !== catalogWorkflow
      || claims.ref !== 'refs/heads/main' || claims.runner_environment !== 'github-hosted'
      || !['schedule', 'push', 'workflow_dispatch'].includes(claims.event_name)
      || !Number.isSafeInteger(claims.exp) || claims.exp <= now
      || !Number.isSafeInteger(claims.nbf) || claims.nbf > now + 30) return false;
    const key = await githubSigningKey(header.kid, now);
    return !!key && await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key,
      fromBase64Url(signature), new TextEncoder().encode(encodedHeader + '.' + encodedClaims));
  } catch {
    return false;
  }
}

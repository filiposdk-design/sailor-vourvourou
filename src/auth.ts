import { ApiError, b64url, json, rateLimit, readJson, sha256, unb64url, type AppEnv } from './lib.ts';

const COOKIE = 'sailor_session';
const DAYS = 14;
const enc = new TextEncoder();
const hmacKey = (secret: string) => crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);

function secrets(env: AppEnv) {
  if (!env.ADMIN_PASSWORD_HASH || !env.SESSION_SECRET || env.SESSION_SECRET.length < 32) throw new ApiError(503, 'auth_not_configured');
  return { hash: env.ADMIN_PASSWORD_HASH, secret: env.SESSION_SECRET };
}

/** Stored as pbkdf2:<iterations>:<salt>:<hash>, base64url. Made by scripts/hash-password.mjs. */
async function passwordMatches(password: string, stored: string) {
  const [scheme, iter, salt, hash] = stored.split(':');
  if (scheme !== 'pbkdf2' || !iter || !salt || !hash) throw new ApiError(503, 'auth_not_configured');
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const got = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: unb64url(salt), iterations: Number(iter) }, key, 256));
  const want = unb64url(hash);
  return got.byteLength === want.byteLength && crypto.subtle.timingSafeEqual(got, want);
}

// The token carries a fingerprint of the password hash, so changing the password signs everyone out.
const fingerprint = async (hash: string) => (await sha256(hash)).slice(0, 16);

async function makeToken(env: AppEnv) {
  const { hash, secret } = secrets(env);
  const body = b64url(enc.encode(JSON.stringify({ exp: Date.now() + DAYS * 864e5, pv: await fingerprint(hash) })));
  return `${body}.${b64url(await crypto.subtle.sign('HMAC', await hmacKey(secret), enc.encode(body)))}`;
}

async function validToken(env: AppEnv, token: string) {
  const { hash, secret } = secrets(env);
  const [body, sig] = token.split('.');
  if (!body || !sig) return false;
  try {
    if (!(await crypto.subtle.verify('HMAC', await hmacKey(secret), unb64url(sig), enc.encode(body)))) return false;
    const p = JSON.parse(new TextDecoder().decode(unb64url(body))) as { exp: number; pv: string };
    return p.exp > Date.now() && p.pv === (await fingerprint(hash));
  } catch { return false; }
}

/** Optional Cloudflare Access sign-in. Off unless both ACCESS_* values are set; the token is always verified. */
async function validAccess(env: AppEnv, token: string) {
  if (!env.ACCESS_TEAM_DOMAIN || !env.ACCESS_AUD) return false;
  try {
    const [h, p, s] = token.split('.');
    if (!h || !p || !s) return false;
    const parse = (x: string) => JSON.parse(new TextDecoder().decode(unb64url(x)));
    const head = parse(h) as { kid: string; alg: string };
    const body = parse(p) as { aud: string[] | string; iss: string; exp: number };
    const iss = `https://${env.ACCESS_TEAM_DOMAIN}`;
    if (head.alg !== 'RS256' || body.iss !== iss || body.exp * 1000 < Date.now() || ![body.aud].flat().includes(env.ACCESS_AUD)) return false;
    const res = await fetch(`${iss}/cdn-cgi/access/certs`, { cf: { cacheTtl: 3600, cacheEverything: true } });
    const { keys } = (await res.json()) as { keys: (JsonWebKey & { kid: string })[] };
    const jwk = keys.find(k => k.kid === head.kid);
    if (!jwk) return false;
    const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    return await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, unb64url(s), enc.encode(`${h}.${p}`));
  } catch { return false; }
}

export async function isAdmin(req: Request, env: AppEnv) {
  const access = req.headers.get('Cf-Access-Jwt-Assertion');
  if (access && (await validAccess(env, access))) return true;
  const token = (req.headers.get('Cookie') ?? '').split(/;\s*/).find(c => c.startsWith(COOKIE + '='))?.slice(COOKIE.length + 1);
  return !!token && validToken(env, token);
}

/** Second line of defence next to SameSite=Strict: a write must come from our own pages. */
export function requireSameOrigin(req: Request) {
  const origin = req.headers.get('Origin');
  if (origin && origin !== new URL(req.url).origin) throw new ApiError(403, 'bad_origin');
}

const cookie = (value: string, maxAge: number) => `${COOKIE}=${value}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${maxAge}`;

export async function authRoute(req: Request, env: AppEnv, path: string): Promise<Response> {
  if (path === '/api/auth/me' && req.method === 'GET') return json({ signedIn: await isAdmin(req, env) });
  if (req.method !== 'POST') throw new ApiError(405, 'method_not_allowed');
  requireSameOrigin(req);
  if (path === '/api/auth/logout') return json({ ok: true }, 200, { 'Set-Cookie': cookie('', 0) });
  if (path === '/api/auth/login') {
    const { hash } = secrets(env);
    await rateLimit(env, req, 'login', 10, 900);
    const { password } = await readJson(req, 4096);
    if (typeof password !== 'string' || !password || password.length > 200 || !(await passwordMatches(password, hash))) throw new ApiError(401, 'wrong_password');
    return json({ ok: true }, 200, { 'Set-Cookie': cookie(await makeToken(env), DAYS * 86400) });
  }
  throw new ApiError(404, 'not_found');
}

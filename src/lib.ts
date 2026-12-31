export interface AppEnv {
  DB: D1Database; MEDIA: R2Bucket; ASSETS: Fetcher;
  ADMIN_PASSWORD_HASH?: string; SESSION_SECRET?: string;
  ACCESS_TEAM_DOMAIN?: string; ACCESS_AUD?: string; R2_PUBLIC_URL?: string;
}

/** An error whose code and message are safe to show to the caller. */
export class ApiError extends Error {
  constructor(public status: number, public code: string, message = code, public details?: unknown) { super(message); }
}

export function json(data: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers },
  });
}

export async function readJson(req: Request, maxBytes = 256 * 1024): Promise<Record<string, unknown>> {
  if (!(req.headers.get('Content-Type') ?? '').includes('application/json')) throw new ApiError(415, 'json_required');
  const text = await req.text();
  if (text.length > maxBytes) throw new ApiError(413, 'too_large');
  let body: unknown;
  try { body = JSON.parse(text); } catch { throw new ApiError(400, 'invalid_json'); }
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new ApiError(400, 'invalid_json');
  return body as Record<string, unknown>;
}

export const nowIso = () => new Date().toISOString();
export const newId = () => crypto.randomUUID();
/** Today's date where the guesthouse is, as YYYY-MM-DD. */
export const todayAthens = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Athens', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());

/* ── Validators ─────────────────────────────────────────────
   Each takes an unknown value and returns what goes into D1, or throws a 422 naming the field. */
type SqlValue = string | number | null;
export type Validator = (v: unknown, field: string) => SqlValue;
export const bad = (field: string, why: string) => new ApiError(422, 'invalid_field', `${field}: ${why}`, { field });

export const str = (max: number, required = false): Validator => (v, f) => {
  if (v == null) v = '';
  if (typeof v !== 'string') throw bad(f, 'text expected');
  const s = v.replace(/\u0000/g, '').trim();
  if (required && !s) throw bad(f, 'required');
  if (s.length > max) throw bad(f, `at most ${max} characters`);
  return s;
};
export const int = (min: number, max: number, nullable = false): Validator => (v, f) => {
  if (v == null || v === '') { if (nullable) return null; throw bad(f, 'required'); }
  if (typeof v !== 'number' || !Number.isInteger(v) || v < min || v > max) throw bad(f, `whole number ${min}–${max} expected`);
  return v;
};
export const oneOf = (...opts: string[]): Validator => (v, f) => {
  if (typeof v !== 'string' || !opts.includes(v)) throw bad(f, `one of ${opts.join(', ')}`);
  return v;
};
export const flag: Validator = v => (v === true || v === 1 ? 1 : 0);
export const isDate = (v: unknown): v is string => {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(v + 'T00:00:00Z');
  return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
};
export const date: Validator = (v, f) => { if (!isDate(v)) throw bad(f, 'date YYYY-MM-DD expected'); return v; };
export const stamp: Validator = (v, f) => {
  if (v == null || v === '') return null;
  if (typeof v !== 'string' || isNaN(Date.parse(v))) throw bad(f, 'timestamp expected');
  return new Date(v).toISOString();
};
export const httpsUrl: Validator = (v, f) => {
  const s = str(600)(v, f) as string;
  if (s && !/^https:\/\/[^\s"'<>]+$/.test(s)) throw bad(f, 'https:// link expected');
  return s;
};

/** Photos are uploads (m/…), files shipped with the site (images/…) or the site's existing Unsplash area photos. */
export const isImageKey = (k: unknown): k is string => typeof k === 'string' && k.length < 200 && !k.includes('..') &&
  (/^m\/[a-z0-9-]+\.(webp|jpg|png)$/.test(k) || /^images\/[A-Za-z0-9_/-]+\.(jpg|webp|png)$/.test(k) || /^https:\/\/images\.unsplash\.com\/photo-[A-Za-z0-9-]+$/.test(k));

export function image(v: unknown, f: string) {
  if (!v || typeof v !== 'object') throw bad(f, 'photo expected');
  const o = v as Record<string, unknown>;
  if (!isImageKey(o.key)) throw bad(f, 'unknown photo');
  const pct = (x: unknown) => (typeof x === 'number' && x >= 0 && x <= 100 ? Math.round(x) : 50);
  const px = (x: unknown) => (typeof x === 'number' && x > 0 && x < 20000 ? Math.round(x) : null);
  const t = (x: unknown) => str(400)(x, f) as string;
  return {
    key: o.key, thumbKey: isImageKey(o.thumbKey) ? o.thumbKey : null, width: px(o.width), height: px(o.height),
    focalX: pct(o.focalX), focalY: pct(o.focalY), altEn: t(o.altEn), altEl: t(o.altEl), captionEn: t(o.captionEn), captionEl: t(o.captionEl),
  };
}
export const imageOrNull: Validator = (v, f) => (v == null ? null : JSON.stringify(image(v, f)));
export function imageArray(v: unknown, f: string) {
  if (!Array.isArray(v) || v.length > 80) throw bad(f, 'up to 80 photos expected');
  return v.map(x => image(x, f));
}
export const images: Validator = (v, f) => JSON.stringify(imageArray(v, f));

/** Validates `body` against a column spec. Inputs for *_json columns are named without the suffix. */
export type Spec = Record<string, Validator>;
export function parse(body: Record<string, unknown>, spec: Spec, partial: boolean): Record<string, SqlValue> {
  const out: Record<string, SqlValue> = {};
  for (const col of Object.keys(spec)) {
    const name = col.replace(/_json$/, '');
    if (!(name in body) && partial) continue;
    out[col] = spec[col]!(body[name], name);
  }
  return out;
}
/** Row → API object: *_json columns become parsed values without the suffix. */
export function fromRow(row: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) {
    if (k.endsWith('_json')) out[k.slice(0, -5)] = v == null ? null : JSON.parse(v as string); else out[k] = v;
  }
  return out;
}

export const bumpVersion = (db: D1Database) => db.prepare('UPDATE site_settings SET content_version = content_version + 1, updated_at = ? WHERE id = 1').bind(nowIso());

const enc = new TextEncoder();
export const b64url = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const unb64url = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
export const sha256 = async (s: string) => b64url(await crypto.subtle.digest('SHA-256', enc.encode(s)));

/** Fixed-window limiter in D1. Throws 429 once `limit` hits are passed inside the window. */
export async function rateLimit(env: AppEnv, req: Request, bucket: string, limit: number, windowSec: number) {
  const ip = req.headers.get('CF-Connecting-IP') ?? 'local';
  const key = await sha256(`${bucket}|${ip}|${env.SESSION_SECRET ?? ''}`);
  const now = Math.floor(Date.now() / 1000);
  const [, res] = await env.DB.batch<{ hits: number }>([
    env.DB.prepare('DELETE FROM rate_limits WHERE window_start < ?').bind(now - 86400),
    env.DB.prepare(`INSERT INTO rate_limits (key, window_start, hits) VALUES (?1, ?2, 1)
      ON CONFLICT(key) DO UPDATE SET
        hits = CASE WHEN window_start < ?3 THEN 1 ELSE hits + 1 END,
        window_start = CASE WHEN window_start < ?3 THEN ?2 ELSE window_start END
      RETURNING hits`).bind(key, now, now - windowSec),
  ]);
  if ((res?.results[0]?.hits ?? 0) > limit) throw new ApiError(429, 'too_many_requests');
}

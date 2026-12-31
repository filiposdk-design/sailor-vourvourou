import { ApiError, json, newId, type AppEnv } from './lib.ts';

const FOREVER = 'public, max-age=31536000, immutable';
const MAX = 5 * 1024 * 1024;
const EXT: Record<string, string> = { 'image/webp': 'webp', 'image/jpeg': 'jpg', 'image/png': 'png' };

/** The real type, read from the file's first bytes. The declared MIME type is never trusted. */
function sniff(b: Uint8Array): string | null {
  const s = String.fromCharCode(...b.subarray(0, 12));
  if (s.startsWith('RIFF') && s.slice(8, 12) === 'WEBP') return 'image/webp';
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (s.startsWith('\x89PNG\r\n\x1a\n')) return 'image/png';
  return null;
}

export async function uploadMedia(req: Request, env: AppEnv): Promise<Response> {
  if (Number(req.headers.get('Content-Length') ?? 0) > MAX * 2 + 65536) throw new ApiError(413, 'photo_too_large');
  const form = await req.formData().catch(() => { throw new ApiError(400, 'invalid_form'); });
  const read = async (name: string) => {
    const f = form.get(name) as unknown;
    if (!(f instanceof File)) throw new ApiError(422, 'photo_missing');
    if (f.size > MAX) throw new ApiError(413, 'photo_too_large');
    const bytes = new Uint8Array(await f.arrayBuffer());
    const type = sniff(bytes);
    if (!type) throw new ApiError(415, 'photo_type');
    return { bytes, type };
  };
  const main = await read('file'), thumb = await read('thumb');
  const dim = (n: string) => { const v = Number(form.get(n)); return Number.isInteger(v) && v > 0 && v < 20000 ? v : null; };
  const id = newId();
  const key = `m/${id}.${EXT[main.type]}`, thumbKey = `m/${id}-thumb.${EXT[thumb.type]}`;
  await Promise.all([
    env.MEDIA.put(key, main.bytes, { httpMetadata: { contentType: main.type } }),
    env.MEDIA.put(thumbKey, thumb.bytes, { httpMetadata: { contentType: thumb.type } }),
  ]);
  return json({ key, thumbKey, width: dim('width'), height: dim('height'), focalX: 50, focalY: 50, altEn: '', altEl: '', captionEn: '', captionEl: '' }, 201);
}

/** Deletes an upload and its thumbnail, unless something on the site still uses it. */
export async function deleteMedia(req: Request, env: AppEnv, key: string): Promise<Response> {
  if (!/^m\/[a-z0-9-]+\.(webp|jpg|png)$/.test(key) || key.includes('-thumb.')) throw new ApiError(422, 'bad_key');
  const used = await env.DB.prepare(`SELECT 1 FROM suites WHERE instr(COALESCE(cover_image_json,''), ?1) OR instr(gallery_json, ?1)
    UNION SELECT 1 FROM local_guide WHERE instr(COALESCE(image_json,''), ?1)
    UNION SELECT 1 FROM site_settings WHERE instr(public_settings_json, ?1) LIMIT 1`).bind(key).first();
  if (used) throw new ApiError(409, 'photo_in_use');
  const stem = key.replace(/\.\w+$/, '-thumb.');
  const files = [key, ...Object.values(EXT).map(e => stem + e)];
  await env.MEDIA.delete(files);
  await Promise.all(files.map(f => caches.default.delete(new URL('/media/' + f, req.url).toString())));
  return json({ ok: true });
}

export async function serveMedia(req: Request, env: AppEnv, ctx: ExecutionContext, path: string): Promise<Response> {
  if (req.method !== 'GET' && req.method !== 'HEAD') throw new ApiError(405, 'method_not_allowed');
  const key = path.slice('/media/'.length);
  if (!/^m\/[a-z0-9-]+\.(webp|jpg|png)$/.test(key)) throw new ApiError(404, 'not_found');
  const cacheKey = new Request(new URL(path, req.url).toString());
  const plain = req.method === 'GET' && !req.headers.has('If-None-Match');
  if (plain) { const hit = await caches.default.match(cacheKey); if (hit) { const h = new Headers(hit.headers); h.set('Cache-Control', FOREVER); return new Response(hit.body, { headers: h }); } }
  const obj = await env.MEDIA.get(key, { onlyIf: req.headers });
  if (!obj) throw new ApiError(404, 'not_found');
  const headers = new Headers({ ETag: obj.httpEtag, 'Cache-Control': FOREVER, 'X-Content-Type-Options': 'nosniff' });
  obj.writeHttpMetadata(headers);
  if (!('body' in obj)) return new Response(null, { status: 304, headers });
  headers.set('Content-Length', String(obj.size));
  const res = new Response(req.method === 'HEAD' ? null : obj.body, { headers });
  if (plain) {
    // Browsers may keep a photo for a year, but our edge copy lasts a day, so a deleted photo disappears everywhere.
    const copy = new Response(res.clone().body, { headers });
    copy.headers.set('Cache-Control', 'public, max-age=86400');
    ctx.waitUntil(caches.default.put(cacheKey, copy));
  }
  return res;
}

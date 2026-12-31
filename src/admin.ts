import { AMENITIES } from './amenities.ts';
import { ApiError, bad, bumpVersion, date, flag, fromRow, httpsUrl, imageOrNull, images, int, newId, json, nowIso, oneOf, parse, readJson, stamp, str, todayAthens, type AppEnv, type Spec, type Validator } from './lib.ts';
import { deleteMedia, uploadMedia } from './media.ts';
import { seed } from './seed.ts';
import { mergeSettings, PRIVATE_FIELDS, PUBLIC_FIELDS } from './settings.ts';

const amenities: Validator = (v, f) => {
  if (!Array.isArray(v) || v.some(x => typeof x !== 'string' || !(x in AMENITIES))) throw bad(f, 'known amenities expected');
  return JSON.stringify([...new Set(v)]);
};
const money = int(0, 100000), order = int(0, 10000), slug: Validator = (v, f) => {
  const s = str(60, true)(v, f) as string; if (!/^[a-z0-9-]+$/.test(s)) throw bad(f, 'a–z, 0–9 and - only'); return s;
};

interface Table { name: string; spec: Spec; defaults: Record<string, unknown>; isPublic: boolean; order: string; check?: (env: AppEnv, row: Record<string, unknown>, id: string, force: boolean) => Promise<void> }

const rangeOk = (row: Record<string, unknown>, a: string, b: string) => { if ((row[a] as string) >= (row[b] as string)) throw new ApiError(422, 'invalid_dates'); };

const TABLES: Record<string, Table> = {
  suites: {
    name: 'suites', isPublic: true, order: 'sort_order, id', defaults: { max_guests: 2, bedrooms: 1, base_price_eur: 0, default_min_nights: 3, amenities: [], gallery: [], sort_order: 99, status: 'active' },
    spec: {
      slug, name_en: str(40, true), name_el: str(40, true), tagline_en: str(40), tagline_el: str(40), description_en: str(320), description_el: str(320),
      max_guests: int(1, 12), bedrooms: int(0, 10), size_sqm: int(1, 1000, true), bed_config_en: str(60), bed_config_el: str(60), view_label_en: str(60), view_label_el: str(60),
      amenities_json: amenities, base_price_eur: money, default_min_nights: int(1, 60), availability_note_en: str(60), availability_note_el: str(60),
      cover_image_json: imageOrNull, gallery_json: images, sort_order: order, status: oneOf('active', 'hidden'),
    },
  },
  rates: {
    name: 'seasonal_rates', isPublic: true, order: 'start_date, suite_id', defaults: { nightly_price_eur: 0, min_nights: 3 },
    spec: { suite_id: str(60, true), label: str(60, true), start_date: date, end_date: date, nightly_price_eur: money, min_nights: int(1, 60) },
    async check(env, row, id) {
      rangeOk(row, 'start_date', 'end_date');
      const clash = await env.DB.prepare('SELECT label FROM seasonal_rates WHERE suite_id = ? AND id <> ? AND start_date < ? AND end_date > ? LIMIT 1').bind(row.suite_id, id, row.end_date, row.start_date).first();
      if (clash) throw new ApiError(409, 'season_overlap', 'season_overlap', clash);
    },
  },
  blocks: {
    name: 'manual_blocks', isPublic: true, order: 'start_date', defaults: { reason: 'ota_manual' },
    spec: { suite_id: str(60, true), start_date: date, end_date: date, reason: oneOf('direct_booking', 'ota_manual', 'owner_stay', 'maintenance'), note: str(200) },
    async check(_env, row) { rangeOk(row, 'start_date', 'end_date'); },
  },
  guide: {
    name: 'local_guide', isPublic: true, order: 'sort_order, id', defaults: { featured: 0, sort_order: 99, status: 'published' },
    spec: {
      category: oneOf('beach', 'dining', 'boat_excursion', 'experience', 'essentials'), title_en: str(80, true), title_el: str(80, true), distance_label: str(40), distance_label_el: str(40),
      description_en: str(400), description_el: str(400), maps_url: httpsUrl, image_json: imageOrNull, featured: flag, sort_order: order, status: oneOf('published', 'hidden'), deleted_at: stamp,
    },
  },
  testimonials: {
    name: 'testimonials', isPublic: true, order: 'sort_order, updated_at DESC', defaults: { source: 'google', rating: 5, featured: 0, sort_order: 0, status: 'published' },
    spec: {
      guest_name: str(80, true), guest_country: str(60), source: oneOf('google', 'booking', 'airbnb', 'direct'), rating: int(1, 5), quote_en: str(500), quote_el: str(500),
      stay_month: str(30), featured: flag, sort_order: order, status: oneOf('published', 'hidden'),
    },
    async check(_env, row) { if (!row.quote_en && !row.quote_el) throw bad('quote_en', 'required'); },
  },
  inquiries: {
    // Confirmed stays can appear as closed dates on the website, so changes here refresh it too.
    name: 'inquiries', isPublic: true, order: 'created_at DESC', defaults: { guest_language: 'en', children: 0, source: 'phone', status: 'new' },
    spec: {
      suite_id: (v, f) => str(60)(v, f) || null, guest_name: str(100, true), guest_email: str(120), guest_phone: str(30), guest_language: oneOf('en', 'el'), check_in: date, check_out: date,
      adults: int(1, 12), children: int(0, 10), estimated_total_eur: int(0, 1000000, true), quoted_total_eur: int(0, 1000000, true), deposit_amount_eur: int(0, 1000000, true),
      source: oneOf('direct_web', 'whatsapp', 'phone', 'repeat'), status: oneOf('new', 'quoted', 'confirmed', 'checked_out', 'declined', 'cancelled'),
      guest_notes: str(1500), internal_notes: str(2000), checkin_sent_at: stamp, review_requested_at: stamp,
    },
    async check(env, row, id, force) {
      rangeOk(row, 'check_in', 'check_out');
      if (row.status !== 'confirmed') return;
      if (!row.suite_id) throw new ApiError(422, 'suite_needed');
      if (force) return;
      const clash = await env.DB.prepare(`SELECT guest_name AS what, check_in AS a, check_out AS b FROM inquiries WHERE status = 'confirmed' AND suite_id = ?1 AND id <> ?2 AND check_in < ?4 AND check_out > ?3
        UNION ALL SELECT reason, start_date, end_date FROM manual_blocks WHERE suite_id = ?1 AND start_date < ?4 AND end_date > ?3 LIMIT 1`).bind(row.suite_id, id, row.check_in, row.check_out).first();
      if (clash) throw new ApiError(409, 'dates_taken', 'dates_taken', clash);
    },
  },
};

async function getRow(env: AppEnv, t: Table, id: string) {
  const row = await env.DB.prepare(`SELECT * FROM ${t.name} WHERE id = ?`).bind(id).first();
  if (!row) throw new ApiError(404, 'not_found');
  return row;
}
/** Runs a write and, for anything guests can see, refreshes the site version in the same transaction. */
const write = (env: AppEnv, isPublic: boolean, ...st: D1PreparedStatement[]) => env.DB.batch<Record<string, unknown>>(isPublic ? [...st, bumpVersion(env.DB)] : st);

// Table and column names below come only from the TABLES constant, never from the request.
async function crud(req: Request, env: AppEnv, t: Table, id: string | undefined, force: boolean): Promise<Response> {
  if (!id && req.method === 'GET') return json((await env.DB.prepare(`SELECT * FROM ${t.name} ORDER BY ${t.order}`).all()).results.map(fromRow));
  if (!id && req.method === 'POST') {
    const body = await readJson(req);
    const row: Record<string, unknown> = { id: newId(), ...parse({ ...t.defaults, ...body }, t.spec, false), updated_at: nowIso() };
    const isInquiry = t.name === 'inquiries', year = Number(todayAthens().slice(0, 4));
    if (isInquiry) row.created_at = row.updated_at;
    await t.check?.(env, row, row.id as string, force);
    const cols = Object.keys(row), marks = cols.map(() => '?').join(', ');
    const res = isInquiry
      ? await write(env, true,
          env.DB.prepare('INSERT INTO request_counters (year, last_number) VALUES (?, 1) ON CONFLICT(year) DO UPDATE SET last_number = last_number + 1').bind(year),
          env.DB.prepare(`INSERT INTO inquiries (${cols.join(', ')}, request_code) SELECT ${marks}, printf('SLR-%d-%03d', year, last_number) FROM request_counters WHERE year = ? RETURNING *`).bind(...Object.values(row), year))
      : await write(env, t.isPublic, env.DB.prepare(`INSERT INTO ${t.name} (${cols.join(', ')}) VALUES (${marks}) RETURNING *`).bind(...Object.values(row)));
    return json(fromRow(res[isInquiry ? 1 : 0]!.results[0]!), 201);
  }
  if (id === 'reorder' && req.method === 'POST' && 'sort_order' in t.spec) {
    const { ids } = await readJson(req);
    if (!Array.isArray(ids) || !ids.length || ids.length > 200 || ids.some(x => typeof x !== 'string')) throw bad('ids', 'list expected');
    await write(env, t.isPublic, ...ids.map((x, i) => env.DB.prepare(`UPDATE ${t.name} SET sort_order = ?, updated_at = ? WHERE id = ?`).bind(i, nowIso(), x)));
    return json({ ok: true });
  }
  if (id && req.method === 'GET') return json(fromRow(await getRow(env, t, id)));
  if (id && req.method === 'PATCH') {
    const current = await getRow(env, t, id);
    const changes = parse(await readJson(req), t.spec, true);
    if (!Object.keys(changes).length) return json(fromRow(current));
    // Only re-check clashes when something that matters to them changed.
    if (['start_date', 'end_date', 'check_in', 'check_out', 'suite_id', 'status', 'quote_en', 'quote_el'].some(k => k in changes)) await t.check?.(env, { ...current, ...changes }, id, force);
    const cols = [...Object.keys(changes), 'updated_at'];
    const [res] = await write(env, t.isPublic, env.DB.prepare(`UPDATE ${t.name} SET ${cols.map(c => `${c} = ?`).join(', ')} WHERE id = ? RETURNING *`).bind(...Object.values(changes), nowIso(), id));
    return json(fromRow(res!.results[0]!));
  }
  if (id && req.method === 'DELETE') {
    const row = await getRow(env, t, id);
    if (t.name === 'suites' && (await env.DB.prepare("SELECT 1 FROM inquiries WHERE suite_id = ? AND status = 'confirmed' AND check_out > ? LIMIT 1").bind(id, todayAthens()).first())) throw new ApiError(409, 'suite_has_stays');
    // Guide entries go to the trash first; deleting one that is already there removes it for good.
    if (t.name === 'local_guide' && !row.deleted_at) await write(env, true, env.DB.prepare('UPDATE local_guide SET deleted_at = ?1, updated_at = ?1 WHERE id = ?2').bind(nowIso(), id));
    else await write(env, t.isPublic, env.DB.prepare(`DELETE FROM ${t.name} WHERE id = ?`).bind(id));
    return json({ ok: true });
  }
  throw new ApiError(405, 'method_not_allowed');
}

async function state(env: AppEnv): Promise<Response> {
  const names = Object.keys(TABLES);
  const res = await env.DB.batch<Record<string, unknown>>([
    ...names.map(n => env.DB.prepare(`SELECT * FROM ${TABLES[n]!.name} ORDER BY ${TABLES[n]!.order}`)),
    env.DB.prepare('SELECT public_settings_json, private_host_json, content_version FROM site_settings WHERE id = 1'),
  ]);
  const s = res[names.length]!.results[0] ?? {};
  return json({
    ...Object.fromEntries(names.map((n, i) => [n, res[i]!.results.map(fromRow)])),
    publicSettings: JSON.parse((s.public_settings_json as string) ?? '{}'), privateSettings: JSON.parse((s.private_host_json as string) ?? '{}'),
    amenities: AMENITIES, today: todayAthens(), mediaBase: (env.R2_PUBLIC_URL || '/media').replace(/\/$/, ''),
  });
}

async function saveSettings(req: Request, env: AppEnv, which: string): Promise<Response> {
  const isPublic = which === 'public';
  const col = isPublic ? 'public_settings_json' : 'private_host_json';
  const row = await env.DB.prepare(`SELECT ${col} AS j FROM site_settings WHERE id = 1`).first<{ j: string }>();
  const next = mergeSettings(JSON.parse(row?.j ?? '{}'), await readJson(req), isPublic ? PUBLIC_FIELDS : PRIVATE_FIELDS);
  await write(env, isPublic, env.DB.prepare(`UPDATE site_settings SET ${col} = ?, updated_at = ? WHERE id = 1`).bind(JSON.stringify(next), nowIso()));
  return json(next);
}

/** Copies every season of one year to the next, skipping any that would overlap what is already there. */
async function copyYear(req: Request, env: AppEnv): Promise<Response> {
  const { from } = await readJson(req);
  const y = int(2024, 2100)(from, 'from') as number;
  const shift = (c: string) => `date(${c}, '+1 year')`;
  const [res] = await write(env, true, env.DB.prepare(`INSERT INTO seasonal_rates (id, suite_id, label, start_date, end_date, nightly_price_eur, min_nights, updated_at)
    SELECT lower(hex(randomblob(16))), r.suite_id, r.label, ${shift('r.start_date')}, ${shift('r.end_date')}, r.nightly_price_eur, r.min_nights, ?1 FROM seasonal_rates r
    WHERE substr(r.start_date, 1, 4) = ?2 AND NOT EXISTS (SELECT 1 FROM seasonal_rates x WHERE x.suite_id = r.suite_id AND x.start_date < ${shift('r.end_date')} AND x.end_date > ${shift('r.start_date')})
    RETURNING id`).bind(nowIso(), String(y)));
  return json({ added: res!.results.length });
}

export async function adminRoute(req: Request, env: AppEnv, path: string): Promise<Response> {
  const [head = '', id, extra] = path.split('/').map(decodeURIComponent);
  const route = `${req.method} ${path}`;
  if (route === 'GET state') return state(env);
  if (route === 'POST seed') return json(await seed(env));
  if (route === 'POST media') return uploadMedia(req, env);
  if (head === 'media' && req.method === 'DELETE') return deleteMedia(req, env, decodeURIComponent(path.slice('media/'.length)));
  if (route === 'POST rates/copy-year') return copyYear(req, env);
  if (head === 'settings' && req.method === 'PUT' && (id === 'public' || id === 'private')) return saveSettings(req, env, id);
  if (Object.hasOwn(TABLES, head) && extra === undefined) return crud(req, env, TABLES[head]!, id, new URL(req.url).searchParams.get('force') === '1');
  throw new ApiError(404, 'not_found');
}

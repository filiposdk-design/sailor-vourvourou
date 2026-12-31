import { AMENITIES } from './amenities.ts';
import { ApiError, bad, fromRow, int, isDate, json, newId, nowIso, oneOf, rateLimit, readJson, str, todayAthens, type AppEnv } from './lib.ts';
import { addDays, estimateStay, nightsBetween, type Estimate, type PricedSuite, type Range, type Rate } from './pricing.ts';
import { loadPublicSettings } from './settings.ts';

const BLOCKED_SQL = `SELECT suite_id, start_date, end_date FROM manual_blocks WHERE end_date > ?1
  UNION SELECT suite_id, check_in, check_out FROM inquiries WHERE status = 'confirmed' AND suite_id IS NOT NULL AND check_out > ?1`;

async function bootstrap(req: Request, env: AppEnv): Promise<Response> {
  const { settings, version } = await loadPublicSettings(env);
  const today = todayAthens();
  const etag = `"c1-${version}-${today}"`;
  const headers = { ETag: etag, 'Cache-Control': 'public, max-age=0, must-revalidate' };
  if (req.headers.get('If-None-Match')?.includes(etag)) return new Response(null, { status: 304, headers });
  const showBlocks = settings.showManualBlocksOnSite === true;
  const [suites, rates, guide, reviews, blocked] = await env.DB.batch<Record<string, unknown>>([
    env.DB.prepare(`SELECT id, slug, name_en, name_el, tagline_en, tagline_el, description_en, description_el, max_guests, bedrooms, size_sqm,
      bed_config_en, bed_config_el, view_label_en, view_label_el, amenities_json, base_price_eur, default_min_nights, availability_note_en, availability_note_el,
      cover_image_json, gallery_json, sort_order FROM suites WHERE status = 'active' ORDER BY sort_order, id`),
    env.DB.prepare(`SELECT r.suite_id, r.start_date, r.end_date, r.nightly_price_eur, r.min_nights FROM seasonal_rates r JOIN suites s ON s.id = r.suite_id
      WHERE s.status = 'active' AND r.end_date > ? ORDER BY r.suite_id, r.start_date`).bind(today),
    env.DB.prepare(`SELECT id, category, title_en, title_el, distance_label, distance_label_el, description_en, description_el, maps_url, image_json, featured
      FROM local_guide WHERE deleted_at IS NULL AND status = 'published' ORDER BY sort_order, id`),
    env.DB.prepare(`SELECT id, guest_name, guest_country, source, rating, quote_en, quote_el, stay_month, featured
      FROM testimonials WHERE status = 'published' ORDER BY featured DESC, sort_order, id`),
    // Dates only: no names, notes or reasons ever leave the database here.
    showBlocks ? env.DB.prepare(BLOCKED_SQL).bind(today) : env.DB.prepare('SELECT NULL AS suite_id WHERE 0'),
  ]);
  return json({
    // Until the site's content has been imported the website keeps its built-in text.
    ready: suites!.results.length > 0,
    contentVersion: version,
    mediaBase: (env.R2_PUBLIC_URL || '/media').replace(/\/$/, ''),
    amenities: AMENITIES,
    suites: suites!.results.map(fromRow), seasonalRates: rates!.results, localGuide: guide!.results.map(fromRow), testimonials: reviews!.results,
    settings, ...(showBlocks ? { blockedDates: blocked!.results } : {}),
  }, 200, headers);
}

interface Stay { suiteId: string | null; checkIn: string; checkOut: string; adults: number; children: number }
function readStay(b: Record<string, unknown>): Stay {
  if (!isDate(b.checkIn)) throw bad('checkIn', 'date expected');
  if (!isDate(b.checkOut)) throw bad('checkOut', 'date expected');
  const today = todayAthens();
  if (b.checkIn < today || b.checkOut <= b.checkIn || nightsBetween(b.checkIn, b.checkOut) > 90 || b.checkIn > addDays(today, 800)) throw new ApiError(422, 'invalid_dates');
  return {
    suiteId: b.suiteId ? (str(60)(b.suiteId, 'suiteId') as string) : null, checkIn: b.checkIn, checkOut: b.checkOut,
    adults: int(1, 12)(b.adults, 'adults') as number, children: int(0, 10)(b.children ?? 0, 'children') as number,
  };
}

/** Prices a stay from the database. With no suite chosen, takes the best open suite that fits the party. */
async function priceStay(env: AppEnv, stay: Stay): Promise<Estimate> {
  const { settings, open } = await loadPublicSettings(env);
  const [s, r, b] = await env.DB.batch<unknown>([
    env.DB.prepare("SELECT id, max_guests, base_price_eur, default_min_nights FROM suites WHERE status = 'active' AND (?1 IS NULL OR id = ?1) ORDER BY max_guests, sort_order").bind(stay.suiteId),
    env.DB.prepare('SELECT suite_id, start_date, end_date, nightly_price_eur, min_nights FROM seasonal_rates WHERE start_date < ? AND end_date > ?').bind(stay.checkOut, stay.checkIn),
    settings.showManualBlocksOnSite === true ? env.DB.prepare(BLOCKED_SQL).bind(stay.checkIn) : env.DB.prepare('SELECT NULL AS suite_id WHERE 0'),
  ]);
  const suites = s!.results as PricedSuite[];
  if (!suites.length) throw new ApiError(404, 'unknown_suite');
  const all = suites.map(x => estimateStay(x, r!.results as Rate[], b!.results as Range[], open, stay.checkIn, stay.checkOut, stay.adults + stay.children));
  return all.find(e => !e.problems.length) ?? all.sort((a, c) => a.problems.length - c.problems.length)[0]!;
}

async function submitInquiry(req: Request, env: AppEnv): Promise<Response> {
  const b = await readJson(req, 16 * 1024);
  // Honeypot: people never see this field. Answer as if it worked so bots learn nothing; nothing is stored.
  if (typeof b.website === 'string' && b.website.trim()) return json({ requestCode: `SLR-${todayAthens().slice(0, 4)}-000`, estimatedTotal: null }, 201);
  if (b.gdprConsent !== true) throw new ApiError(422, 'consent_required');
  const stay = readStay(b);
  const name = str(100, true)(b.guestName, 'guestName'), email = str(120)(b.guestEmail, 'guestEmail') as string, phone = str(30)(b.guestPhone, 'guestPhone') as string;
  if (!email && !phone) throw new ApiError(422, 'contact_required');
  if (email && !/^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/.test(email)) throw bad('guestEmail', 'email expected');
  if (phone && !/^\+?[\d\s().-]{7,30}$/.test(phone)) throw bad('guestPhone', 'phone expected');
  const lang = oneOf('en', 'el')(b.guestLanguage ?? 'en', 'guestLanguage'), notes = str(1500)(b.guestNotes, 'guestNotes');
  const est = await priceStay(env, stay);
  if (est.problems.length) throw new ApiError(422, est.problems[0]!, est.problems[0], { minNights: est.minNights });
  await rateLimit(env, req, 'inquiry', 6, 3600);

  const now = nowIso(), year = Number(todayAthens().slice(0, 4));
  const [, res] = await env.DB.batch<{ request_code: string }>([
    env.DB.prepare('INSERT INTO request_counters (year, last_number) VALUES (?, 1) ON CONFLICT(year) DO UPDATE SET last_number = last_number + 1').bind(year),
    env.DB.prepare(`INSERT INTO inquiries (id, request_code, suite_id, guest_name, guest_email, guest_phone, guest_language, check_in, check_out, adults, children,
        estimated_total_eur, source, status, guest_notes, gdpr_consent_at, created_at, updated_at)
      SELECT ?1, printf('SLR-%d-%03d', year, last_number), ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, 'direct_web', 'new', ?12, ?13, ?13, ?13 FROM request_counters WHERE year = ?14
      RETURNING request_code`).bind(newId(), stay.suiteId, name, email, phone, lang, stay.checkIn, stay.checkOut, stay.adults, stay.children, est.total, notes, now, year),
  ]);
  return json({ requestCode: res!.results[0]!.request_code, estimatedTotal: est.total, nights: est.nights }, 201);
}

export async function publicRoute(req: Request, env: AppEnv, path: string): Promise<Response> {
  const route = `${req.method} ${path.slice('/api/public/'.length)}`;
  if (route === 'GET bootstrap') return bootstrap(req, env);
  if (route === 'POST estimate') return json(await priceStay(env, readStay(await readJson(req, 4096))));
  if (route === 'POST inquiries') return submitInquiry(req, env);
  throw new ApiError(404, 'not_found');
}

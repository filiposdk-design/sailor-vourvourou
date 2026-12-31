import { bad, httpsUrl, imageArray, int, str, type AppEnv } from './lib.ts';

const obj = (v: unknown) => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const s = (max: number) => (v: unknown, f: string) => str(max)(v, f) as string;
const phone = (v: unknown, f: string) => {
  const digits = (str(30)(v, f) as string).replace(/[^\d]/g, '').replace(/^00/, '');
  if (digits && !/^\d{8,15}$/.test(digits)) throw bad(f, 'phone with country code expected');
  return digits; // stored as digits with country code, ready for wa.me and tel: links
};
const monthDay = (v: unknown, f: string) => {
  if (typeof v !== 'string' || !/^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(v)) throw bad(f, 'MM-DD expected');
  return v;
};
const seo = (v: unknown, f: string) => ({ title: s(70)(obj(v).title, f), description: s(200)(obj(v).description, f) });
const iban = (v: unknown, f: string) => {
  const x = (str(60)(v, f) as string).replace(/\s/g, '').toUpperCase();
  if (!x) return '';
  // ISO 13616 checksum, so a mistyped digit never reaches a guest.
  const digits = (x.slice(4) + x.slice(0, 4)).replace(/[A-Z]/g, c => String(c.charCodeAt(0) - 55));
  let r = 0; for (const c of digits) r = (r * 10 + Number(c)) % 97;
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(x) || r !== 1) throw bad(f, 'not a valid IBAN');
  return x.replace(/(.{4})(?=.)/g, '$1 ');
};

type Fields = Record<string, (v: unknown, f: string) => unknown>;
export const PUBLIC_FIELDS: Fields = {
  seasonBanner: (v, f) => ({ enabled: obj(v).enabled === true, textEn: s(90)(obj(v).textEn, f), textEl: s(90)(obj(v).textEl, f) }),
  directBookingPerkEn: s(60), directBookingPerkEl: s(60),
  showManualBlocksOnSite: v => v === true,
  checkInTime: s(20), checkOutTime: s(20), poolHours: s(40),
  seasonOpenDates: (v, f) => ({ start: monthDay(obj(v).start, f), end: monthDay(obj(v).end, f) }),
  phone, phone2: phone, whatsappNumber: phone,
  email: (v, f) => { const e = s(120)(v, f); if (e && !/^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/.test(e)) throw bad(f, 'email expected'); return e; },
  googleMapsUrl: httpsUrl, googleReviewUrl: httpsUrl, instagramUrl: httpsUrl,
  seoEn: seo, seoEl: seo,
  heroGallery: imageArray, areaGallery: imageArray,
};
const pair = (v: unknown, f: string) => ({ en: s(3000)(obj(v).en, f), el: s(3000)(obj(v).el, f) });
export const PRIVATE_FIELDS: Fields = {
  ibanDetails: iban, bankAccountHolder: s(120), depositPercent: int(0, 100), wifiNote: s(300),
  arrivalDirectionsEn: s(2000), arrivalDirectionsEl: s(2000),
  defaultWhatsAppTemplates: (v, f) => Object.fromEntries(['quote', 'alternatives', 'arrival', 'review'].map(k => [k, pair(obj(v)[k], f)])),
};

export function mergeSettings(current: Record<string, unknown>, body: Record<string, unknown>, fields: Fields) {
  const next = { ...current };
  for (const [k, check] of Object.entries(fields)) if (k in body) next[k] = check(body[k], k);
  return next;
}

export interface PublicSettings {
  showManualBlocksOnSite?: boolean; seasonOpenDates?: { start: string; end: string }; [k: string]: unknown;
}
export async function loadPublicSettings(env: AppEnv) {
  // Reads the public column only. The private one is never selected outside /api/admin.
  const row = await env.DB.prepare('SELECT public_settings_json, content_version FROM site_settings WHERE id = 1').first<{ public_settings_json: string; content_version: number }>();
  const settings = JSON.parse(row?.public_settings_json ?? '{}') as PublicSettings;
  return { settings, version: row?.content_version ?? 0, open: settings.seasonOpenDates ?? { start: '05-01', end: '10-31' } };
}

// End-to-end API check against a running `npm run dev`. It writes to the LOCAL database only.
//   npm run test:api
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const BASE = 'http://localhost:8787';
const password = process.env.ADMIN_PASSWORD ?? readFileSync(new URL('../.dev.vars', import.meta.url), 'utf8').match(/admin\/ : (\S+)/)[1];
let cookie = '';
const call = async (method, path, body, headers = {}) => {
  const isForm = body instanceof FormData;
  const res = await fetch(BASE + path, { method, redirect: 'manual', headers: { ...(body && !isForm ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}), ...headers }, body: body ? (isForm ? body : JSON.stringify(body)) : undefined });
  const text = await res.text(); let data; try { data = JSON.parse(text); } catch { data = text; }
  return { status: res.status, data, headers: res.headers };
};
let n = 0; const ok = (name, cond, info) => { if (!cond) { console.error('FAIL', name, info ?? ''); process.exitCode = 1; } else { n++; } };
const cleanup = [];

// Sign-in
ok('admin closed to strangers', (await call('GET', '/api/admin/state')).status === 401);
ok('writes closed to strangers', (await call('POST', '/api/admin/seed')).status === 401);
ok('wrong password', (await call('POST', '/api/auth/login', { password: 'nope' })).status === 401);
ok('foreign origin', (await call('POST', '/api/auth/login', { password }, { Origin: 'https://evil.example' })).status === 403);
const login = await call('POST', '/api/auth/login', { password });
const set = login.headers.get('set-cookie') ?? '';
ok('login', login.status === 200, login); ok('cookie flags', /HttpOnly/.test(set) && /Secure/.test(set) && /SameSite=Strict/.test(set));
cookie = set.split(';')[0];
const good = cookie; cookie = good.slice(0, -3) + 'AAA'; ok('tampered cookie', (await call('GET', '/api/admin/state')).status === 401); cookie = good;

// Import, twice
ok('seed', (await call('POST', '/api/admin/seed')).status === 200);
ok('seed again adds nothing', Object.values((await call('POST', '/api/admin/seed')).data).every(v => v === 0));
const st = (await call('GET', '/api/admin/state')).data;
ok('three suites', st.suites.length === 3); ok('12 guide entries', st.guide.length === 12);

// Settings and secrecy
const before = st.privateSettings;
ok('bad IBAN refused', (await call('PUT', '/api/admin/settings/private', { ibanDetails: 'GR1601101250000000012300696' })).status === 422);
ok('good IBAN saved', (await call('PUT', '/api/admin/settings/private', { ibanDetails: 'GR16 0110 1250 0000 0001 2300 695', bankAccountHolder: 'ΔΟΚΙΜΗ', arrivalDirectionsEn: 'SECRETROUTE' })).status === 200);
ok('unsafe link refused', (await call('PUT', '/api/admin/settings/public', { googleMapsUrl: 'javascript:alert(1)' })).status === 422);
await call('PUT', '/api/admin/settings/public', { showManualBlocksOnSite: false });

// Rates
const y = Number(st.today.slice(0, 4)) + 1, june = st.rates.find(r => r.suite_id === 'two' && r.start_date.endsWith('06-01')), D = md => `${june.start_date.slice(0, 4)}-${md}`;
await call('PATCH', `/api/admin/rates/${june.id}`, { nightly_price_eur: 90 });
const over = await call('POST', '/api/admin/rates', { suite_id: 'two', label: 'x', start_date: D('06-20'), end_date: D('07-05'), nightly_price_eur: 1 });
ok('overlapping season refused', over.status === 409 && over.data.error === 'season_overlap', over);
const est = await call('POST', '/api/public/estimate', { suiteId: 'two', checkIn: D('06-10'), checkOut: D('06-14'), adults: 2, children: 0 });
ok('estimate', est.data.total === 360 && est.data.nights === 4, est);
ok('estimate unpriced', (await call('POST', '/api/public/estimate', { suiteId: 'two', checkIn: D('07-10'), checkOut: D('07-14'), adults: 2 })).data.total === null);
ok('any suite for five is One', (await call('POST', '/api/public/estimate', { checkIn: D('06-10'), checkOut: D('06-14'), adults: 3, children: 2 })).data.suiteId === 'one');
for (const [name, b] of Object.entries({ reversed: { checkIn: D('06-14'), checkOut: D('06-10') }, past: { checkIn: '2020-06-01', checkOut: '2020-06-05' }, fake: { checkIn: D('02-30'), checkOut: D('06-10') }, text: { checkIn: "x' OR 1=1", checkOut: D('06-10') } }))
  ok('bad dates: ' + name, (await call('POST', '/api/public/estimate', { suiteId: 'two', adults: 2, ...b })).status === 422);

// Requests
const guest = { suiteId: 'two', checkIn: D('06-10'), checkOut: D('06-14'), adults: 2, children: 0, guestName: "Robert'); DROP TABLE suites;--", guestEmail: 'guest@example.com', guestPhone: '+44 7700 900123', guestLanguage: 'en', guestNotes: '<img src=x onerror=alert(1)>', gdprConsent: true, estimatedTotal: 1 };
ok('consent needed', (await call('POST', '/api/public/inquiries', { ...guest, gdprConsent: false })).data.error === 'consent_required');
ok('contact needed', (await call('POST', '/api/public/inquiries', { ...guest, guestEmail: '', guestPhone: '' })).data.error === 'contact_required');
ok('min nights enforced', (await call('POST', '/api/public/inquiries', { ...guest, checkOut: D('06-11') })).data.error === 'min_nights');
ok('capacity enforced', (await call('POST', '/api/public/inquiries', { ...guest, adults: 3 })).data.error === 'capacity');
const bot = await call('POST', '/api/public/inquiries', { ...guest, website: 'http://spam' });
ok('honeypot pretends', bot.status === 201);
const codes = await Promise.all([1, 2, 3].map(() => call('POST', '/api/public/inquiries', guest)));
ok('requests saved', codes.every(c => c.status === 201 && /^SLR-\d{4}-\d{3,}$/.test(c.data.requestCode)), codes[0]);
ok('codes unique under load', new Set(codes.map(c => c.data.requestCode)).size === 3);
ok('server prices the stay, not the guest', codes[0].data.estimatedTotal === 360);
const inbox = (await call('GET', '/api/admin/inquiries')).data; const mine = codes.map(c => inbox.find(i => i.request_code === c.data.requestCode)); cleanup.push(...mine.map(m => ['inquiries', m.id]));
ok('honeypot stored nothing', !inbox.some(i => i.request_code.endsWith('-000')));
let limited; for (let i = 0; i < 5; i++) { const r = await call('POST', '/api/public/inquiries', guest); if (r.status === 429) limited = true; else { const row = (await call('GET', '/api/admin/inquiries')).data.find(x => x.request_code === r.data.requestCode); cleanup.push(['inquiries', row.id]); } }
ok('request limit', limited);

// Confirming, clashes, public dates
ok('confirm', (await call('PATCH', `/api/admin/inquiries/${mine[0].id}`, { status: 'confirmed' })).status === 200);
ok('double booking refused', (await call('PATCH', `/api/admin/inquiries/${mine[1].id}`, { status: 'confirmed' })).data.error === 'dates_taken');
ok('double booking can be forced', (await call('PATCH', `/api/admin/inquiries/${mine[1].id}?force=1`, { status: 'confirmed' })).status === 200);
let boot = await call('GET', '/api/public/bootstrap');
ok('no closed dates by default', !('blockedDates' in boot.data));
const raw = JSON.stringify(boot.data);
ok('no private data', !/0110 1250|ΔΟΚΙΜΗ|SECRETROUTE|iban|wifiNote|WhatsAppTemplates|guest@example|DROP TABLE|7700/i.test(raw));
const tag = boot.headers.get('etag');
ok('304 when unchanged', (await call('GET', '/api/public/bootstrap', null, { 'If-None-Match': tag })).status === 304);
await call('PUT', '/api/admin/settings/public', { showManualBlocksOnSite: true });
boot = await call('GET', '/api/public/bootstrap');
ok('version moves', boot.headers.get('etag') !== tag);
ok('closed dates carry dates only', boot.data.blockedDates.length > 0 && boot.data.blockedDates.every(b => Object.keys(b).sort().join() === 'end_date,start_date,suite_id'), boot.data.blockedDates);
ok('closed dates stop an estimate', (await call('POST', '/api/public/estimate', { suiteId: 'two', checkIn: D('06-12'), checkOut: D('06-16'), adults: 2 })).data.problems.includes('unavailable'));
ok('check-out day stays free', (await call('POST', '/api/public/estimate', { suiteId: 'two', checkIn: D('06-14'), checkOut: D('06-18'), adults: 2 })).data.problems.length === 0);
await call('PUT', '/api/admin/settings/public', { showManualBlocksOnSite: false });
ok('suite with stays kept', (await call('DELETE', '/api/admin/suites/two')).status === 409);

// Photos
const webp = Buffer.from('UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA', 'base64');
const form = (a, t = a) => { const f = new FormData(); f.set('file', new File([a], 'a.webp', { type: 'image/webp' })); f.set('thumb', new File([t], 't.webp', { type: 'image/webp' })); f.set('width', '1'); f.set('height', '1'); return f; };
const up = await call('POST', '/api/admin/media', form(webp));
ok('upload', up.status === 201, up);
const got = await call('GET', '/media/' + up.data.key);
ok('photo served', got.status === 200 && got.headers.get('content-type') === 'image/webp' && /immutable/.test(got.headers.get('cache-control')), got.headers);
ok('fake photo refused', (await call('POST', '/api/admin/media', form(Buffer.from('<script>alert(1)</script>')))).status === 415);
ok('huge photo refused', (await call('POST', '/api/admin/media', form(Buffer.concat([webp, Buffer.alloc(5 * 1024 * 1024)])))).status === 413);
const two = st.suites.find(s => s.id === 'two');
await call('PATCH', '/api/admin/suites/two', { gallery: [...two.gallery, up.data] });
ok('photo in use kept', (await call('DELETE', '/api/admin/media/' + encodeURIComponent(up.data.key))).status === 409);
await call('PATCH', '/api/admin/suites/two', { gallery: two.gallery });
ok('photo removed', (await call('DELETE', '/api/admin/media/' + encodeURIComponent(up.data.key))).status === 200);
ok('deleted photo leaves the cache', (await call('GET', '/media/' + up.data.key)).status === 404);
ok('path tricks', (await call('GET', '/media/..%2f..%2fsecrets')).status === 404);

// Guide trash
ok('to trash', (await call('DELETE', '/api/admin/guide/tip-1')).status === 200);
ok('trash hidden from site', !(await call('GET', '/api/public/bootstrap')).data.localGuide.some(g => g.id === 'tip-1'));
ok('restore', (await call('PATCH', '/api/admin/guide/tip-1', { deleted_at: null })).data.deleted_at === null);
// Year copy
const copied = (await call('POST', '/api/admin/rates/copy-year', { from: Number(D('01').slice(0, 4)) })).data.added;
ok('year copied', copied === 15, copied); ok('second copy adds nothing', (await call('POST', '/api/admin/rates/copy-year', { from: Number(D('01').slice(0, 4)) })).data.added === 0);
for (const r of (await call('GET', '/api/admin/rates')).data.filter(r => r.start_date.startsWith(String(Number(D('01').slice(0, 4)) + 1)))) cleanup.push(['rates', r.id]);

// Put everything back
for (const [t, id] of cleanup) ok('delete ' + t, (await call('DELETE', `/api/admin/${t}/${id}`)).status === 200);
ok('guest data gone', !(await call('GET', '/api/admin/inquiries')).data.some(i => mine.some(m => m.id === i.id)));
await call('PATCH', `/api/admin/rates/${june.id}`, { nightly_price_eur: june.nightly_price_eur });
await call('PUT', '/api/admin/settings/private', { ibanDetails: before.ibanDetails ?? '', bankAccountHolder: before.bankAccountHolder ?? '', arrivalDirectionsEn: before.arrivalDirectionsEn ?? '' });
console.log(`${n} checks passed${process.exitCode ? ', some FAILED' : ''}`);

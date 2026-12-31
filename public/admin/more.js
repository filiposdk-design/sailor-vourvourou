import { api, ask, back, bilingual, changed, fmt, guard, h, head, icon, number, run, saveBar, seg, select, store, text, toggle } from './core.js';
import { logout, refresh, render } from './app.js';
import { editPhoto, gallery, thumbImg, uploader } from './photos.js';
import { templateEditor } from './messages.js';

const CAT = { beach: 'Παραλία', dining: 'Φαγητό', boat_excursion: 'Βάρκα & εκδρομές', experience: 'Εμπειρία', essentials: 'Χρήσιμα' };
const SOURCES = { google: 'Google', booking: 'Booking.com', airbnb: 'Airbnb', direct: 'Απευθείας' };
const part = (t, ...k) => h('section', { class: 'stack' }, h('h2', {}, t), k);
const LINKS = [['guide', 'Οδηγός Βουρβουρού', 'Παραλίες, ταβέρνες, βάρκες'], ['reviews', 'Κριτικές', 'Όσες φαίνονται στο site'], ['photos', 'Φωτογραφίες «Γύρω μας»', 'Πισίνα, θέα, περιοχή και κεντρική φωτογραφία'], ['site', 'Banner, ώρες & επικοινωνία', 'Τηλέφωνα, χάρτης, Google, σεζόν'], ['host', 'IBAN & οδηγίες άφιξης', 'Μόνο για εσάς, δεν φαίνονται στο site'], ['messages', 'Έτοιμα μηνύματα', 'Τα κείμενα που στέλνετε στους επισκέπτες']];
export function more(page, id) {
  if (page === 'guide') return id ? guideEdit(id) : guide();
  if (page === 'reviews') return id ? reviewEdit(id) : reviews();
  if (page === 'photos') return photosPage(); if (page === 'site') return site(); if (page === 'host') return host(); if (page === 'messages') return messages();
  return [head('Οδηγός, Κριτικές & Ρυθμίσεις'), h('div', { class: 'list' }, LINKS.map(([k, t, s]) => h('a', { class: 'item', href: '#/more/' + k }, h('span', { class: 'grow' }, h('b', {}, t), h('span', { class: 'muted small', style: 'display:block' }, s)), h('span', { class: 'icon' }, icon('right'))))),
    h('div', { class: 'row', style: 'margin-top:24px' }, h('a', { class: 'btn line', href: '/', target: '_blank', rel: 'noopener' }, 'Άνοιγμα του site'), h('button', { class: 'btn line', type: 'button', onclick: logout }, 'Αποσύνδεση'))];
}
const up = back.bind(null, '#/more', 'Ρυθμίσεις');

/* ── Guide ── */
let trash = false;
function guide() {
  const live = store.data.guide.filter(g => !g.deleted_at), gone = store.data.guide.filter(g => g.deleted_at);
  const move = async (btn, list, i, by) => { const ids = list.map(g => g.id); ids.splice(i + by, 0, ids.splice(i, 1)[0]); const other = live.filter(g => !list.includes(g)).map(g => g.id); if (await run(btn, () => api('POST', 'admin/guide/reorder', { ids: list[0].featured ? [...ids, ...other] : [...other, ...ids] }))) refresh(); };
  const rows = list => h('div', { class: 'list' }, list.length ? list.map((g, i) => h('div', { class: 'item' }, h('a', { class: 'grow row', style: 'text-decoration:none;flex-wrap:nowrap', href: '#/more/guide/' + g.id }, g.image && Object.assign(thumbImg(g.image, 200), { className: 'thumb' }), h('span', {}, h('b', {}, g.title_el), g.status === 'hidden' && [' ', h('span', { class: 'pill' }, 'Κρυμμένο')], h('span', { class: 'muted small', style: 'display:block' }, [CAT[g.category], g.distance_label_el || g.distance_label].filter(Boolean).join(' · ')))),
    h('button', { class: 'icon', type: 'button', 'aria-label': `${g.title_el}: πιο πάνω`, disabled: i === 0, onclick: e => move(e.currentTarget, list, i, -1) }, h('span', { style: 'transform:rotate(90deg);display:block' }, icon('left'))),
    h('button', { class: 'icon', type: 'button', 'aria-label': `${g.title_el}: πιο κάτω`, disabled: i === list.length - 1, onclick: e => move(e.currentTarget, list, i, 1) }, h('span', { style: 'transform:rotate(90deg);display:block' }, icon('right'))))) : h('p', { class: 'empty' }, 'Τίποτα ακόμα.'));
  return [up(), head('Οδηγός Βουρβουρού', h('a', { class: 'btn primary', href: '#/more/guide/new' }, icon('plus'), 'Προσθήκη')), h('div', { class: 'stack lg' },
    seg([['live', 'Στο site'], ['trash', gone.length ? `Κάδος (${gone.length})` : 'Κάδος']], trash ? 'trash' : 'live', v => { trash = v === 'trash'; render(true); }, 'Προβολή'),
    trash ? h('div', { class: 'list' }, gone.length ? gone.map(g => h('div', { class: 'item', style: 'flex-wrap:wrap' }, h('span', { class: 'grow' }, h('b', {}, g.title_el), h('span', { class: 'muted small', style: 'display:block' }, 'Διαγράφηκε ' + fmt(g.deleted_at.slice(0, 10)))), h('button', { class: 'btn line', type: 'button', onclick: async e => { if (await run(e.currentTarget, () => api('PATCH', 'admin/guide/' + g.id, { deleted_at: null }), 'Επανήλθε')) refresh(); } }, 'Επαναφορά'),
      h('button', { class: 'btn danger', type: 'button', onclick: async e => { const b = e.currentTarget; if (await ask('Οριστική διαγραφή;', `Το «${g.title_el}» θα σβηστεί για πάντα.`, 'Οριστική διαγραφή') && (await run(b, () => api('DELETE', 'admin/guide/' + g.id), 'Διαγράφηκε'))) { if (g.image?.key.startsWith('m/')) api('DELETE', 'admin/media/' + encodeURIComponent(g.image.key)).catch(() => {}); refresh(); } } }, 'Οριστικά'))) : h('p', { class: 'empty' }, 'Ο κάδος είναι άδειος.'))
      : [part('Προτάσεις με φωτογραφία', h('p', { class: 'muted' }, 'Στο site φαίνονται οι 3 πρώτες.'), rows(live.filter(g => g.featured))), part('Λίστα αποστάσεων', rows(live.filter(g => !g.featured)))])];
}
function guideEdit(id) {
  const g = id === 'new' ? { category: 'beach', status: 'published', featured: 0 } : store.data.guide.find(x => x.id === id);
  if (!g) return [back('#/more/guide', 'Οδηγός'), h('p', { class: 'empty' }, 'Δεν υπάρχει πια.')];
  let img = g.image ? { ...g.image } : null;
  const f = { cat: select('Κατηγορία', g.category, Object.entries(CAT)), title: bilingual('Τίτλος', g.title_el, g.title_en, { max: 80 }), dist: bilingual('Απόσταση', g.distance_label_el, g.distance_label, { max: 40, hint: 'π.χ. 500 μ. ή 5΄ με το αυτοκίνητο' }), desc: bilingual('Περιγραφή', g.description_el, g.description_en, { max: 400, area: true }), map: text('Σύνδεσμος Google Maps', g.maps_url, { type: 'url', placeholder: 'https://' }), feat: toggle('Πρόταση με φωτογραφία', g.featured, 'Κλειστό: μπαίνει στη λίστα αποστάσεων.'), live: toggle('Φαίνεται στο site', g.status === 'published') };
  const pic = h('div', { class: 'stack' }), draw = () => pic.replaceChildren(...[img && h('button', { type: 'button', 'aria-label': 'Επεξεργασία φωτογραφίας', style: 'width:min(280px,100%);aspect-ratio:4/3;border-radius:12px;overflow:hidden', onclick: () => editPhoto(img, { captions: false, onchange: () => { draw(); changed(pic); }, onremove: () => { img = null; draw(); changed(pic); } }) }, Object.assign(thumbImg(img, 600), { style: `width:100%;height:100%;object-fit:cover;object-position:${img.focalX}% ${img.focalY}%` })), uploader(p => { img = p; draw(); changed(pic); }, { many: false, label: img ? 'Αλλαγή φωτογραφίας' : 'Προσθήκη φωτογραφίας' })].filter(Boolean));
  draw();
  const form = h('div', { class: 'stack' }, f.title.el, f.dist.el, f.desc.el, f.cat.el, f.map.el, h('div', { class: 'lab' }, 'Φωτογραφία'), pic, f.feat.el, f.live.el);
  form.append(saveBar(form, async () => {
    if (img) { img.altEn = f.title.en; img.altEl = f.title.gr; }
    const old = g.image?.key, body = { category: f.cat.value, title_en: f.title.en, title_el: f.title.gr, distance_label: f.dist.en, distance_label_el: f.dist.gr, description_en: f.desc.en, description_el: f.desc.gr, maps_url: f.map.value, image: img, featured: f.feat.value, status: f.live.value ? 'published' : 'hidden' };
    await (id === 'new' ? api('POST', 'admin/guide', body) : api('PATCH', 'admin/guide/' + id, body));
    if (old?.startsWith('m/') && old !== img?.key) api('DELETE', 'admin/media/' + encodeURIComponent(old)).catch(() => {});
    guard.dirty = false; setTimeout(async () => { location.hash = '#/more/guide'; await refresh(); });
  }));
  return [back('#/more/guide', 'Οδηγός'), head(id === 'new' ? 'Νέα πρόταση' : g.title_el), form, id !== 'new' && h('div', { style: 'margin-top:40px' }, h('button', { class: 'btn danger', type: 'button', onclick: async e => { const b = e.currentTarget; if (await ask('Μεταφορά στον κάδο;', 'Θα φύγει από το site. Μπορείτε να το επαναφέρετε όποτε θέλετε.', 'Στον κάδο') && (await run(b, () => api('DELETE', 'admin/guide/' + id), 'Στον κάδο'))) { guard.dirty = false; location.hash = '#/more/guide'; await refresh(); } } }, icon('trash'), 'Στον κάδο'))];
}

/* ── Reviews ── */
function reviews() {
  const list = store.data.testimonials;
  return [up(), head('Κριτικές', h('a', { class: 'btn primary', href: '#/more/reviews/new' }, icon('plus'), 'Προσθήκη')), h('p', { class: 'muted', style: 'margin-bottom:16px' }, 'Αντιγράψτε εδώ πραγματικές κριτικές επισκεπτών. Αν δεν υπάρχει καμία, το κομμάτι των κριτικών δεν φαίνεται στο site.'),
    h('div', { class: 'list' }, list.length ? list.map(r => h('a', { class: 'item', href: '#/more/reviews/' + r.id }, h('span', { class: 'grow' }, h('b', {}, r.guest_name), h('span', { class: 'muted small', style: 'display:block' }, (r.quote_el || r.quote_en).slice(0, 90))), r.status === 'hidden' && h('span', { class: 'pill' }, 'Κρυμμένη'), h('span', { class: 'num', 'aria-label': `${r.rating} στα 5` }, `${r.rating}/5`))) : h('p', { class: 'empty' }, 'Καμία κριτική ακόμα.'))];
}
function reviewEdit(id) {
  const r = id === 'new' ? { source: 'google', rating: 5, status: 'published' } : store.data.testimonials.find(x => x.id === id);
  if (!r) return [back('#/more/reviews', 'Κριτικές'), h('p', { class: 'empty' }, 'Δεν υπάρχει πια.')];
  const f = { name: text('Όνομα επισκέπτη', r.guest_name, { max: 80 }), from: text('Χώρα', r.guest_country, { max: 60 }), quote: bilingual('Κριτική', r.quote_el, r.quote_en, { max: 500, area: true, rows: 6, hint: 'Αρκεί η μία γλώσσα. Στην άλλη φαίνεται η ίδια.' }), src: select('Από πού', r.source, Object.entries(SOURCES)), rate: select('Βαθμολογία', r.rating, [5, 4, 3, 2, 1].map(n => [n, `${n} στα 5`])), month: text('Μήνας διαμονής', r.stay_month, { max: 30, placeholder: 'π.χ. July 2026' }), feat: toggle('Να μπει πρώτη', r.featured), live: toggle('Φαίνεται στο site', r.status === 'published') };
  const form = h('div', { class: 'stack' }, f.quote.el, h('div', { class: 'grid2' }, f.name.el, f.from.el, f.src.el, f.rate.el, f.month.el), f.feat.el, f.live.el);
  form.append(saveBar(form, async () => {
    const body = { guest_name: f.name.value, guest_country: f.from.value, quote_en: f.quote.en, quote_el: f.quote.gr, source: f.src.value, rating: +f.rate.value, stay_month: f.month.value, featured: f.feat.value, status: f.live.value ? 'published' : 'hidden' };
    await (id === 'new' ? api('POST', 'admin/testimonials', body) : api('PATCH', 'admin/testimonials/' + id, body)); guard.dirty = false; setTimeout(async () => { location.hash = '#/more/reviews'; await refresh(); });
  }));
  return [back('#/more/reviews', 'Κριτικές'), head(id === 'new' ? 'Νέα κριτική' : r.guest_name), form, id !== 'new' && h('div', { style: 'margin-top:40px' }, h('button', { class: 'btn danger', type: 'button', onclick: async e => { const b = e.currentTarget; if (await ask('Διαγραφή κριτικής;', 'Δεν γίνεται αναίρεση.', 'Διαγραφή') && (await run(b, () => api('DELETE', 'admin/testimonials/' + id), 'Διαγράφηκε'))) { guard.dirty = false; location.hash = '#/more/reviews'; await refresh(); } } }, icon('trash'), 'Διαγραφή'))];
}

/* ── Photos shared by the whole house ── */
const save = async (which, body) => Object.assign(store.data[which === 'public' ? 'publicSettings' : 'privateSettings'], await api('PUT', 'admin/settings/' + which, body));
function photosPage() {
  const p = store.data.publicSettings, area = structuredClone(p.areaGallery ?? []); let hero = p.heroGallery?.[0] ? { ...p.heroGallery[0] } : null; const old = hero?.key;
  const g = gallery(area), box = h('div', { class: 'stack' });
  const draw = () => box.replaceChildren(...[hero && h('button', { type: 'button', 'aria-label': 'Επεξεργασία κεντρικής φωτογραφίας', style: 'width:100%;aspect-ratio:16/8;border-radius:12px;overflow:hidden', onclick: () => editPhoto(hero, { captions: false, onchange: () => { draw(); changed(box); } }) }, Object.assign(thumbImg({ ...hero, thumbKey: null }, 1200), { style: `width:100%;height:100%;object-fit:cover;object-position:${hero.focalX}% ${hero.focalY}%` })), uploader(x => { hero = x; draw(); changed(box); }, { many: false, label: 'Αλλαγή κεντρικής φωτογραφίας' })].filter(Boolean)); draw();
  const form = h('div', { class: 'stack lg' }, part('Κεντρική φωτογραφία', h('p', { class: 'muted' }, 'Η μεγάλη φωτογραφία στην κορυφή του site.'), box), part('Γύρω μας', h('p', { class: 'muted' }, 'Πισίνα, θέα και περιοχή. Οι φωτογραφίες κάθε σουίτας αλλάζουν μέσα στη σουίτα.'), g.el));
  form.append(saveBar(form, async () => { await save('public', { areaGallery: area, heroGallery: hero ? [hero] : [] }); await g.tidy(); if (old?.startsWith('m/') && old !== hero?.key) api('DELETE', 'admin/media/' + encodeURIComponent(old)).catch(() => {}); }));
  return [up(), head('Φωτογραφίες'), form];
}

/* ── Settings ── */
const plus = v => (v ? '+' + v : '');
function site() {
  const p = store.data.publicSettings, b = p.seasonBanner ?? {}, o = p.seasonOpenDates ?? { start: '05-01', end: '10-31' };
  const day = (label, v) => { const months = Array.from({ length: 12 }, (_, i) => [String(i + 1).padStart(2, '0'), fmt(`2027-${String(i + 1).padStart(2, '0')}-01`, 'el', { month: 'long' })]), m = select(label + ' (μήνας)', v.slice(0, 2), months), d = select('Ημέρα', v.slice(3), Array.from({ length: 31 }, (_, i) => [String(i + 1).padStart(2, '0'), i + 1])); return { m, d, get value() { return `${m.value}-${d.value}`; } }; };
  const f = {
    on: toggle('Εμφάνιση banner', b.enabled), banner: bilingual('Κείμενο banner', b.textEl, b.textEn, { max: 60, hint: 'π.χ. «Ανοίγουμε 1 Μαΐου. Δεκτά αιτήματα για καλοκαίρι.»' }), perk: bilingual('Προνόμιο απευθείας κράτησης', p.directBookingPerkEl, p.directBookingPerkEn, { max: 60, hint: 'Φαίνεται στην αρχή του site.' }),
    in: text('Check-in', p.checkInTime, { max: 20 }), out: text('Check-out έως', p.checkOutTime, { max: 20 }), pool: text('Ώρες πισίνας', p.poolHours, { max: 40, hint: 'Κενό: δεν φαίνεται στο site.' }), a: day('Ανοίγουμε', o.start), z: day('Κλείνουμε', o.end),
    tel: text('Πρώτο τηλέφωνο', plus(p.phone), { type: 'tel' }), tel2: text('Δεύτερο τηλέφωνο', plus(p.phone2), { type: 'tel' }), wa: text('WhatsApp', plus(p.whatsappNumber), { type: 'tel', hint: 'Εδώ έρχονται τα μηνύματα από το site.' }), mail: text('Email (προαιρετικό)', p.email, { type: 'email', hint: 'Αν το συμπληρώσετε, φαίνεται στο κάτω μέρος του site.' }),
    map: text('Σύνδεσμος Google Maps', p.googleMapsUrl, { type: 'url', placeholder: 'https://' }), rev: text('Σύνδεσμος κριτικής Google', p.googleReviewUrl, { type: 'url', placeholder: 'https://', hint: 'Στο Google Business: «Ζητήστε κριτικές» και αντιγραφή συνδέσμου.' }), ig: text('Instagram (προαιρετικό)', p.instagramUrl, { type: 'url', placeholder: 'https://' }),
    t: bilingual('Τίτλος στο Google', p.seoEl?.title, p.seoEn?.title, { max: 70 }), dsc: bilingual('Περιγραφή στο Google', p.seoEl?.description, p.seoEn?.description, { max: 200, area: true, rows: 3 }),
  };
  const g2 = (...k) => h('div', { class: 'grid2' }, k);
  const form = h('div', { class: 'stack lg' }, part('Banner & προνόμιο', f.on.el, f.banner.el, f.perk.el), part('Ώρες & σεζόν', g2(f.in.el, f.out.el), f.pool.el, g2(f.a.m.el, f.a.d.el, f.z.m.el, f.z.d.el)), part('Επικοινωνία', g2(f.tel.el, f.tel2.el, f.wa.el, f.mail.el)), part('Σύνδεσμοι', f.map.el, f.rev.el, f.ig.el), part('Αναζήτηση Google', f.t.el, f.dsc.el));
  form.append(saveBar(form, () => save('public', { seasonBanner: { enabled: f.on.value, textEn: f.banner.en, textEl: f.banner.gr }, directBookingPerkEn: f.perk.en, directBookingPerkEl: f.perk.gr, checkInTime: f.in.value, checkOutTime: f.out.value, poolHours: f.pool.value, seasonOpenDates: { start: f.a.value, end: f.z.value }, phone: f.tel.value, phone2: f.tel2.value, whatsappNumber: f.wa.value, email: f.mail.value, googleMapsUrl: f.map.value, googleReviewUrl: f.rev.value, instagramUrl: f.ig.value, seoEn: { title: f.t.en, description: f.dsc.en }, seoEl: { title: f.t.gr, description: f.dsc.gr } })));
  return [up(), head('Banner, ώρες & επικοινωνία'), form];
}
function host() {
  const p = store.data.privateSettings;
  const f = { iban: text('IBAN', p.ibanDetails, { max: 60, placeholder: 'GR…' }), who: text('Δικαιούχος λογαριασμού', p.bankAccountHolder, { max: 120 }), pct: number('Προκαταβολή (%)', p.depositPercent, { max: 100, empty: 0 }), wifi: text('Wi-Fi (όνομα και κωδικός)', p.wifiNote, { max: 300, hint: 'Μπαίνει στις οδηγίες άφιξης.' }), dir: bilingual('Οδηγίες άφιξης', p.arrivalDirectionsEl, p.arrivalDirectionsEn, { max: 2000, area: true, rows: 7, hint: 'Πώς φτάνει κάποιος, πού παρκάρει, πού βρίσκει το κλειδί.' }) };
  const form = h('div', { class: 'stack' }, h('p', { class: 'note sea' }, 'Αυτά δεν φαίνονται ποτέ στο site. Μπαίνουν μόνο στα μηνύματα που στέλνετε εσείς.'), f.iban.el, h('div', { class: 'grid2' }, f.who.el, f.pct.el), f.dir.el, f.wifi.el);
  form.append(saveBar(form, () => save('private', { ibanDetails: f.iban.value, bankAccountHolder: f.who.value, depositPercent: f.pct.value, wifiNote: f.wifi.value, arrivalDirectionsEn: f.dir.en, arrivalDirectionsEl: f.dir.gr })));
  return [up(), head('IBAN & οδηγίες άφιξης'), form];
}
function messages() {
  const t = templateEditor(), form = h('div', { class: 'stack' }, t.el);
  form.append(saveBar(form, () => save('private', { defaultWhatsAppTemplates: t.value })));
  return [up(), head('Έτοιμα μηνύματα'), form];
}

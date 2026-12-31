import { addDays, api, ask, back, bilingual, euro, h, head, icon, number, run, saveBar, seg, select, sheet, span, store, text, toast, toggle } from './core.js';
import { refresh, render } from './app.js';
import { gallery, thumbImg } from './photos.js';

const tabs = cur => h('div', { class: 'seg', style: 'margin-bottom:22px' }, h('a', { href: '#/suites', 'aria-current': cur === 'list' && 'page' }, 'Σουίτες'), h('a', { href: '#/suites/rates', 'aria-current': cur === 'rates' && 'page' }, 'Εποχικές Τιμές'));
export function suites(arg) {
  if (arg === 'rates') return rates();
  if (arg) return editor(arg);
  const d = store.data;
  return [head('Σουίτες & Τιμές'), tabs('list'), h('div', { class: 'list' }, d.suites.map((s, i) => h('div', { class: 'item' },
    h('a', { class: 'grow row', style: 'text-decoration:none;flex-wrap:nowrap', href: '#/suites/' + s.id }, s.cover_image ? h('span', {}, Object.assign(thumbImg(s.cover_image, 200), { className: 'thumb' })) : h('span', { class: 'thumb' }), h('span', {}, h('b', {}, s.name_el), ' ', s.status === 'hidden' && h('span', { class: 'pill' }, 'Κρυμμένη'), h('span', { class: 'muted small', style: 'display:block' }, `Έως ${s.max_guests} άτομα · ${s.gallery.length} φωτογραφίες`))),
    h('button', { class: 'icon', type: 'button', 'aria-label': `${s.name_el}: πιο πάνω`, disabled: i === 0, onclick: e => shift(e.currentTarget, i, -1) }, h('span', { style: 'transform:rotate(90deg);display:block' }, icon('left'))),
    h('button', { class: 'icon', type: 'button', 'aria-label': `${s.name_el}: πιο κάτω`, disabled: i === d.suites.length - 1, onclick: e => shift(e.currentTarget, i, 1) }, h('span', { style: 'transform:rotate(90deg);display:block' }, icon('right'))))))];
}
async function shift(btn, i, by) {
  const ids = store.data.suites.map(s => s.id); ids.splice(i + by, 0, ids.splice(i, 1)[0]);
  if (await run(btn, () => api('POST', 'admin/suites/reorder', { ids }), 'Η σειρά άλλαξε')) refresh();
}

function editor(id) {
  const s = store.data.suites.find(x => x.id === id);
  if (!s) return [back('#/suites', 'Σουίτες'), h('p', { class: 'empty' }, 'Αυτή η σουίτα δεν υπάρχει.')];
  const photos = structuredClone(s.gallery); let cover = s.cover_image ? { ...s.cover_image } : photos[0] ?? null;
  const g = gallery(photos, { cover: () => cover, oncover: p => (cover = p) });
  const f = {
    tag: bilingual('Ετικέτα στη φωτογραφία', s.tagline_el, s.tagline_en, { max: 40 }), desc: bilingual('Περιγραφή', s.description_el, s.description_en, { max: 320, area: true, rows: 5 }), bed: bilingual('Κρεβάτια', s.bed_config_el, s.bed_config_en, { max: 60 }), view: bilingual('Θέα', s.view_label_el, s.view_label_en, { max: 60 }),
    note: bilingual('Σημείωση διαθεσιμότητας (προαιρετική)', s.availability_note_el, s.availability_note_en, { max: 60, hint: 'π.χ. «Ελάχιστες διαθέσιμες ημερομηνίες για Αύγουστο». Αφήστε το κενό για να μη φαίνεται.' }),
    guests: number('Μέγιστα άτομα', s.max_guests, { min: 1, max: 12, empty: 1 }), rooms: number('Υπνοδωμάτια', s.bedrooms, { max: 10, empty: 0, zero: true }), size: number('Μέγεθος (m²)', s.size_sqm, { max: 1000 }),
    price: number('Βασική τιμή ανά βράδυ (€)', s.base_price_eur, { empty: 0, hint: 'Για νύχτες χωρίς εποχική τιμή. Κενό: το site γράφει ότι την τιμή τη δίνετε εσείς.' }), min: number('Ελάχιστα βράδια', s.default_min_nights, { min: 1, max: 60, empty: 1 }),
    live: toggle('Φαίνεται στο site', s.status === 'active'),
  };
  const picked = new Set(s.amenities);
  const checks = h('div', { class: 'checks' }, Object.entries(store.data.amenities).map(([k, a]) => h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: picked.has(k), onchange: e => (e.target.checked ? picked.add(k) : picked.delete(k)) }), a.el)));
  const card = h('div', { class: 'preview' });
  const paint = () => {
    const el = f.desc.lang === 'el', t = b => (el ? b.gr : b.en);
    card.replaceChildren(h('div', { class: 'pic' }, cover && thumbImg(cover, 700), t(f.tag) && h('span', {}, t(f.tag))), h('h3', {}, s.name_el), h('p', { class: 'small' }, t(f.desc)), h('p', { class: 'muted small', style: 'margin-top:10px' }, [t(f.bed), f.size.value && `${f.size.value} m²`].filter(Boolean).join(' · ')), t(f.note) && h('p', { class: 'pill quoted', style: 'margin-top:10px;white-space:normal' }, t(f.note)));
  };
  const part = (t, ...k) => h('section', { class: 'stack' }, h('h2', {}, t), k);
  const form = h('div', { class: 'stack lg' }, part('Φωτογραφίες', g.el), part('Κείμενα', f.tag.el, f.desc.el, f.bed.el, f.view.el, f.note.el), part('Στοιχεία & τιμή', h('div', { class: 'grid2' }, f.price.el, f.min.el, f.guests.el, f.rooms.el, f.size.el), f.live.el), part('Παροχές', checks));
  form.append(saveBar(form, async () => {
    if (cover && !photos.some(p => p.key === cover.key)) cover = photos[0] ?? null;
    // The cover keeps its own focal point only through its gallery photo, so both always match.
    const c = cover && (photos.find(p => p.key === cover.key) ?? cover);
    await api('PATCH', 'admin/suites/' + id, { tagline_en: f.tag.en, tagline_el: f.tag.gr, description_en: f.desc.en, description_el: f.desc.gr, bed_config_en: f.bed.en, bed_config_el: f.bed.gr, view_label_en: f.view.en, view_label_el: f.view.gr, availability_note_en: f.note.en, availability_note_el: f.note.gr,
      max_guests: f.guests.value, bedrooms: f.rooms.value, size_sqm: f.size.value, base_price_eur: f.price.value, default_min_nights: f.min.value, amenities: [...picked], cover_image: c, gallery: photos, status: f.live.value ? 'active' : 'hidden' });
    await g.tidy(); Object.assign(s, (await api('GET', 'admin/suites/' + id)));
  }));
  form.addEventListener('input', paint); form.addEventListener('changed', paint); form.addEventListener('click', () => queueMicrotask(paint)); paint();
  return [back('#/suites', 'Σουίτες'), head(s.name_el), h('div', { class: 'editor' }, form, h('aside', { class: 'side' }, h('p', { class: 'muted small', style: 'margin-bottom:10px' }, 'Έτσι φαίνεται στο site'), card))];
}

/* ── Seasonal rates ── */
let suite = null, year = null;
function rates() {
  const d = store.data;
  if (!d.suites.length) return [head('Σουίτες & Τιμές'), tabs('rates'), h('p', { class: 'empty' }, 'Κάντε πρώτα εισαγωγή από την Επισκόπηση.')];
  if (!d.suites.some(s => s.id === suite)) suite = d.suites[0].id;
  const years = [...new Set(d.rates.map(r => r.start_date.slice(0, 4)))].sort();
  if (!years.includes(year)) year = years.find(y => y >= d.today.slice(0, 4)) ?? years.at(-1) ?? d.today.slice(0, 4);
  const rows = d.rates.filter(r => r.suite_id === suite && r.start_date.startsWith(year)), next = String(+year + 1);
  return [head('Σουίτες & Τιμές', h('button', { class: 'btn primary', type: 'button', onclick: () => edit() }, icon('plus'), 'Νέα περίοδος')), tabs('rates'),
    h('div', { class: 'stack' }, seg(d.suites.map(s => [s.id, s.name_el]), suite, v => { suite = v; render(true); }, 'Σουίτα'), years.length > 1 && seg(years.map(y => [y, y]), year, v => { year = v; render(true); }, 'Χρονιά'),
      h('div', { class: 'list' }, rows.length ? rows.map(r => h('button', { class: 'item', type: 'button', onclick: () => edit(r) }, h('span', { class: 'grow' }, h('b', {}, r.label), h('span', { class: 'muted small', style: 'display:block' }, `${span(r.start_date, addDays(r.end_date, -1))} · τουλάχιστον ${r.min_nights} βράδια`)), r.nightly_price_eur ? h('b', { class: 'num' }, euro(r.nightly_price_eur)) : h('span', { class: 'pill quoted' }, 'Χωρίς τιμή'))) : h('p', { class: 'empty' }, 'Καμία περίοδος. Ισχύει η βασική τιμή της σουίτας.')),
      rows.length && !years.includes(next) ? h('div', {}, h('button', { class: 'btn line', type: 'button', onclick: async e => { if (await run(e.currentTarget, () => api('POST', 'admin/rates/copy-year', { from: +year }), `Αντιγράφηκαν στο ${next}`)) { year = next; refresh(); } } }, icon('copy'), `Αντιγραφή όλων των σουιτών στο ${next}`)) : null)];
}
function edit(r) {
  sheet(r ? r.label : 'Νέα περίοδος', close => {
    const label = text('Όνομα περιόδου', r?.label, { max: 60, placeholder: 'π.χ. Ιούλιος & Αύγουστος' }), a = text('Πρώτη νύχτα', r?.start_date, { type: 'date' }), b = text('Τελευταία νύχτα', r && addDays(r.end_date, -1), { type: 'date' });
    const price = number('Τιμή ανά βράδυ (€)', r?.nightly_price_eur, { empty: 0 }), min = number('Ελάχιστα βράδια', r?.min_nights ?? 3, { min: 1, max: 60, empty: 1 }), who = select('Σουίτα', r?.suite_id ?? suite, store.data.suites.map(s => [s.id, s.name_el]));
    return h('form', { class: 'stack', onsubmit: async e => {
      e.preventDefault();
      if (!a.value || !b.value) return toast('Βάλτε πρώτη και τελευταία νύχτα.', true);
      const body = { suite_id: who.value, label: label.value, start_date: a.value, end_date: addDays(b.value, 1), nightly_price_eur: price.value, min_nights: min.value };
      if (await run(e.submitter, () => (r ? api('PATCH', 'admin/rates/' + r.id, body) : api('POST', 'admin/rates', body)), 'Αποθηκεύτηκε')) { close(); suite = who.value; year = a.value.slice(0, 4); refresh(); }
    } }, h('div', { class: 'grid2' }, price.el, min.el), label.el, h('div', { class: 'grid2' }, a.el, b.el), who.el,
    h('div', { class: 'row between' }, h('button', { class: 'btn primary' }, 'Αποθήκευση'), r && h('button', { class: 'btn danger', type: 'button', onclick: async e => { const btn = e.currentTarget; if (await ask('Διαγραφή περιόδου;', `Για «${r.label}» θα ισχύει η βασική τιμή της σουίτας.`, 'Διαγραφή') && (await run(btn, () => api('DELETE', 'admin/rates/' + r.id), 'Διαγράφηκε'))) { close(); refresh(); } } }, 'Διαγραφή')));
  });
}

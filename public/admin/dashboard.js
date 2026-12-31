import { addDays, api, fmt, h, head, icon, nights, nightsText, run, span, store, suiteName, toggle } from './core.js';
import { refresh } from './app.js';
import { openMessage } from './messages.js';

export function dashboard() {
  const d = store.data;
  if (!d.suites.length) return [head('Καλώς ήρθατε'), h('div', { class: 'card stack' }, h('h2', {}, 'Ας φέρουμε το περιεχόμενο του site'), h('p', {}, 'Με ένα πάτημα μπαίνουν εδώ οι 3 σουίτες, οι φωτογραφίες, ο οδηγός και οι ρυθμίσεις, όπως είναι σήμερα στο site.'),
    h('div', {}, h('button', { class: 'btn primary', type: 'button', onclick: async e => { if (await run(e.currentTarget, () => api('POST', 'admin/seed'), 'Όλα έτοιμα')) refresh(); } }, 'Εισαγωγή από το site')))];

  const fresh = d.inquiries.filter(i => i.status === 'new'), week = addDays(d.today, 7);
  const soon = d.inquiries.filter(i => i.status === 'confirmed' && i.check_in >= d.today && i.check_in <= week).sort((a, b) => a.check_in.localeCompare(b.check_in));
  const here = d.inquiries.filter(i => i.status === 'confirmed' && i.check_in < d.today && i.check_out > d.today);
  const left = d.inquiries.filter(i => ['confirmed', 'checked_out'].includes(i.status) && i.check_out <= d.today && i.check_out >= addDays(d.today, -30) && !i.review_requested_at);
  const line = (i, sub, right) => h('a', { class: 'item', href: '#/inbox/' + i.id }, h('span', { class: 'grow' }, h('b', {}, i.guest_name), h('span', { class: 'muted small', style: 'display:block' }, sub)), right);
  const section = (title, items, empty) => h('section', {}, h('h2', {}, title), h('div', { class: 'list' }, items.length ? items : h('p', { class: 'empty' }, empty)));

  const b = d.publicSettings.seasonBanner ?? {};
  const sw = toggle('Εμφάνιση banner στο site', b.enabled, b.textEl || b.textEn ? `«${b.textEl || b.textEn}»` : 'Δεν έχετε γράψει ακόμα κείμενο.');
  sw.input.addEventListener('change', async () => {
    if (sw.value && !(b.textEl && b.textEn)) { sw.input.checked = false; location.hash = '#/more/site'; return; }
    if (!(await run(sw.input, () => api('PUT', 'admin/settings/public', { seasonBanner: { ...b, enabled: sw.value } }), sw.value ? 'Το banner φαίνεται στο site' : 'Το banner κρύφτηκε'))) sw.input.checked = !sw.value; else refresh();
  });
  const unpriced = d.suites.filter(s => s.status === 'active' && !s.base_price_eur && !d.rates.some(r => r.suite_id === s.id && r.nightly_price_eur && r.end_date > d.today));
  return [
    head(fmt(d.today, 'el', { weekday: 'long', day: 'numeric', month: 'long' })),
    unpriced.length ? h('p', { class: 'note', style: 'margin-bottom:24px' }, `Δεν έχετε βάλει τιμές για: ${unpriced.map(s => s.name_el).join(', ')}. Μέχρι τότε το site γράφει ότι την τιμή τη δίνετε εσείς. `, h('a', { href: '#/suites/rates' }, 'Προσθήκη τιμών')) : null,
    h('div', { class: 'dash' },
      section('Νέα αιτήματα', fresh.map(i => line(i, `${suiteName(i.suite_id)} · ${span(i.check_in, i.check_out)}`, h('span', { class: 'pill new' }, 'Νέο'))), 'Κανένα νέο αίτημα.'),
      section('Αφίξεις τις επόμενες 7 ημέρες', [...here.map(i => line(i, `${suiteName(i.suite_id)} · μένει έως ${fmt(i.check_out)}`, h('span', { class: 'pill confirmed' }, 'Εδώ τώρα'))), ...soon.map(i => line(i, `${suiteName(i.suite_id)} · ${fmt(i.check_in)} · ${nightsText(nights(i.check_in, i.check_out))}`, i.checkin_sent_at ? h('span', { class: 'pill' }, 'Οδηγίες ✓') : h('span', { class: 'pill quoted' }, 'Θέλει οδηγίες')))], 'Καμία άφιξη αυτή την εβδομάδα.'),
      section('Ζητήστε κριτική Google', left.map(i => h('div', { class: 'item' }, h('a', { class: 'grow', href: '#/inbox/' + i.id, style: 'text-decoration:none' }, h('b', {}, i.guest_name), h('span', { class: 'muted small', style: 'display:block' }, `Έφυγε ${fmt(i.check_out)}`)), h('button', { class: 'btn primary', type: 'button', onclick: () => openMessage('review', i) }, icon('star'), 'Ζητήστε'))), 'Κανείς δεν περιμένει μήνυμα.'),
      h('section', {}, h('h2', {}, 'Εποχικό banner'), h('div', { class: 'card stack' }, sw.el, h('a', { class: 'tap', href: '#/more/site' }, 'Αλλαγή κειμένου')))),
  ];
}

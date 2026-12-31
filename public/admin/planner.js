import { addDays, api, ask, fmt, h, head, icon, run, select, sheet, span, store, text, toast, toggle } from './core.js';
import { refresh, render } from './app.js';

const REASON = { ota_manual: 'Booking / Airbnb', direct_booking: 'Άμεση κράτηση', owner_stay: 'Δική μας χρήση', maintenance: 'Συντήρηση' };
let month = null, pick = null;
export function planner() {
  const d = store.data; month ??= d.today.slice(0, 7);
  const [y, m] = month.split('-').map(Number), len = new Date(Date.UTC(y, m, 0)).getUTCDate(), days = Array.from({ length: len }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`);
  const go = n => { month = new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7); pick = null; render(true); };
  const wd = x => new Date(x + 'T00:00:00Z').getUTCDay(), cls = x => [[0, 6].includes(wd(x)) && 'we', x < d.today && 'past', x === d.today && 'today'].filter(Boolean).join(' ');
  const tap = (suite, day) => {
    if (!pick || pick.suite !== suite || day < pick.day) { pick = { suite, day }; render(true); return; }
    const from = pick.day; pick = null; render(true); editBlock({ suite_id: suite, start_date: from, end_date: addDays(day, 1) });
  };
  const cell = (s, x) => {
    const stay = d.inquiries.find(i => i.status === 'confirmed' && i.suite_id === s.id && i.check_in <= x && x < i.check_out), blk = d.blocks.find(b => b.suite_id === s.id && b.start_date <= x && x < b.end_date);
    const first = o => o === x || x === days[0];
    if (stay) return h('td', { class: 'stay' }, h('button', { type: 'button', 'aria-label': `${s.name_el}, ${fmt(x)}: ${stay.guest_name}`, onclick: () => (location.hash = '#/inbox/' + stay.id) }, first(stay.check_in) ? stay.guest_name.split(' ')[0].slice(0, 7) : ''));
    if (blk) return h('td', { class: 'blk' }, h('button', { type: 'button', 'aria-label': `${s.name_el}, ${fmt(x)}: κλειστό, ${REASON[blk.reason]}`, onclick: () => editBlock(blk) }, first(blk.start_date) ? { ota_manual: 'B/A', direct_booking: 'Άμεση', owner_stay: 'Εμείς', maintenance: 'Συντ.' }[blk.reason] : ''));
    const sel = pick?.suite === s.id && pick.day === x;
    return h('td', { class: [cls(x), sel && 'sel'].filter(Boolean).join(' ') }, h('button', { type: 'button', 'aria-pressed': String(!!sel), 'aria-label': `${s.name_el}, ${fmt(x)}: ελεύθερο`, onclick: () => tap(s.id, x) }, sel ? icon('check') : ''));
  };
  const table = h('div', { class: 'plan' }, h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, h('span', { class: 'muted small' }, 'Νύχτα')), days.map(x => h('th', { scope: 'col', class: cls(x) }, h('span', { class: 'small muted', style: 'display:block;line-height:1' }, fmt(x, 'el', { weekday: 'narrow' })), +x.slice(8))))),
    h('tbody', {}, d.suites.map(s => h('tr', {}, h('th', { scope: 'row' }, s.name_el.replace('Sailor ', '')), days.map(x => cell(s, x)))))));
  // Bring today (or the tapped day) into view on a phone.
  const focus = pick?.day ?? (d.today.startsWith(month) ? d.today : null);
  requestAnimationFrame(() => { if (focus) { table.style.scrollBehavior = 'auto'; table.scrollLeft = Math.max(0, (+focus.slice(8) - 2) * 46); } });

  const sw = toggle('Απόκρυψη κλειστών ημερομηνιών στο site', d.publicSettings.showManualBlocksOnSite);
  sw.input.addEventListener('change', async () => {
    const on = sw.value;
    if (on && !(await ask('Να μην επιλέγονται οι κλειστές ημερομηνίες;', 'Οι επισκέπτες θα βλέπουν ως ελεύθερες όσες ημερομηνίες δεν έχετε κλείσει εδώ. Ανοίξτε το μόνο αν περνάτε εδώ και τις κρατήσεις από Booking και Airbnb.', 'Ναι, άνοιγμα', { danger: false }))) { sw.input.checked = false; return; }
    if (await run(sw.input, () => api('PUT', 'admin/settings/public', { showManualBlocksOnSite: on }), 'Αποθηκεύτηκε')) refresh(); else sw.input.checked = !on;
  });
  return [head('Ημερολόγιο', h('button', { class: 'btn line', type: 'button', onclick: () => editBlock({ suite_id: d.suites[0]?.id, start_date: d.today, end_date: addDays(d.today, 1) }) }, icon('plus'), 'Κλείσιμο ημερομηνιών')),
    h('div', { class: 'stack' }, h('div', { class: 'row between' }, h('button', { class: 'icon', type: 'button', 'aria-label': 'Προηγούμενος μήνας', onclick: () => go(-1) }, icon('left')), h('h2', { 'aria-live': 'polite' }, fmt(days[0], 'el', { month: 'long', year: 'numeric' })), h('button', { class: 'icon', type: 'button', 'aria-label': 'Επόμενος μήνας', onclick: () => go(1) }, icon('right'))),
      h('p', { class: pick ? 'note sea' : 'muted' }, pick ? `Από ${fmt(pick.day)}. Πατήστε τώρα την τελευταία νύχτα, ή την ίδια για ένα βράδυ.` : 'Πατήστε την πρώτη και μετά την τελευταία νύχτα για να κλείσετε ημερομηνίες.'),
      table, h('div', { class: 'key' }, h('span', {}, h('i', { style: 'background:var(--sage)' }), 'Επιβεβαιωμένη κράτηση'), h('span', {}, h('i', { style: 'background:repeating-linear-gradient(45deg,#D9CDB8 0 4px,#E6DECF 4px 8px);border:1px solid var(--line)' }), 'Κλειστό από εσάς')),
      h('div', { class: 'card' }, sw.el, h('p', { class: 'hint' }, 'Κρατήστε το ΚΛΕΙΣΤΟ, εκτός αν περνάτε εδώ με το χέρι και τις ημερομηνίες από Booking και Airbnb. Όταν είναι ανοιχτό, οι κλειστές ημερομηνίες και οι επιβεβαιωμένες κρατήσεις δεν επιλέγονται στο site. Δεν φαίνονται ποτέ ονόματα.')))];
}
function editBlock(b) {
  sheet(b.id ? 'Κλειστές ημερομηνίες' : 'Κλείσιμο ημερομηνιών', close => {
    const s = select('Σουίτα', b.suite_id, store.data.suites.map(x => [x.id, x.name_el])), a = text('Πρώτη νύχτα', b.start_date, { type: 'date' }), z = text('Αναχώρηση (ελεύθερη μέρα)', b.end_date, { type: 'date' }), why = select('Λόγος', b.reason ?? 'ota_manual', Object.entries(REASON)), note = text('Σημείωση', b.note, { max: 200 });
    return h('form', { class: 'stack', onsubmit: async e => {
      e.preventDefault(); if (!a.value || !z.value) return toast('Βάλτε και τις δύο ημερομηνίες.', true);
      const body = { suite_id: s.value, start_date: a.value, end_date: z.value, reason: why.value, note: note.value };
      if (await run(e.submitter, () => (b.id ? api('PATCH', 'admin/blocks/' + b.id, body) : api('POST', 'admin/blocks', body)), 'Οι ημερομηνίες έκλεισαν')) { close(); month = a.value.slice(0, 7); refresh(); }
    } }, s.el, h('div', { class: 'grid2' }, a.el, z.el), why.el, note.el, h('div', { class: 'row between' }, h('button', { class: 'btn primary' }, b.id ? 'Αποθήκευση' : 'Κλείσιμο ημερομηνιών'),
      b.id && h('button', { class: 'btn danger', type: 'button', onclick: async e => { const btn = e.currentTarget; if (await ask('Να ανοίξουν ξανά;', `${span(b.start_date, b.end_date)} θα είναι πάλι ελεύθερα.`, 'Άνοιγμα ημερομηνιών') && (await run(btn, () => api('DELETE', 'admin/blocks/' + b.id), 'Οι ημερομηνίες άνοιξαν'))) { close(); refresh(); } } }, 'Άνοιγμα ημερομηνιών')));
  });
}

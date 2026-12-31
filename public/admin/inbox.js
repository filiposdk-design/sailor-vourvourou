import { api, ask, back, euro, fmt, guard, h, head, icon, nights, nightsText, number, run, saveBar, seg, select, ServerError, sheet, span, store, suiteName, text } from './core.js';
import { refresh } from './app.js';
import { KINDS, openMessage, waNumber } from './messages.js';

export const STATUS = { new: 'Νέο Αίτημα', quoted: 'Απεστάλη Προσφορά', confirmed: 'Επιβεβαιωμένη', checked_out: 'Ολοκληρώθηκε', declined: 'Μη Διαθέσιμο', cancelled: 'Ακυρωμένη' };
const SOURCE = { direct_web: 'Από το site', whatsapp: 'WhatsApp', phone: 'Τηλέφωνο', repeat: 'Παλιός επισκέπτης' };
const FILTERS = [['open', 'Ανοιχτά'], ['confirmed', 'Επιβεβαιωμένες'], ['checked_out', 'Ολοκληρωμένες'], ['off', 'Χωρίς κράτηση']];
const inFilter = { open: s => s === 'new' || s === 'quoted', confirmed: s => s === 'confirmed', checked_out: s => s === 'checked_out', off: s => s === 'declined' || s === 'cancelled' };
let filter = 'open';
const suiteOptions = () => [['', 'Όποια είναι διαθέσιμη'], ...store.data.suites.map(s => [s.id, s.name_el])];
const CLASH = { direct_booking: 'άμεση κράτηση', ota_manual: 'κράτηση Booking/Airbnb', owner_stay: 'δική σας χρήση', maintenance: 'συντήρηση' };

/** Saves a request. If the dates are taken it says by whom, and asks before going ahead. */
export async function saveInquiry(method, path, body) {
  try { return await api(method, path, body); }
  catch (e) {
    if (!(e instanceof ServerError) || e.code !== 'dates_taken') throw e;
    const c = e.details;
    if (!(await ask('Οι ημερομηνίες είναι ήδη πιασμένες', `Υπάρχει ήδη: ${CLASH[c.what] ?? c.what}, ${span(c.a, c.b)}. Θέλετε σίγουρα να επιβεβαιώσετε και αυτή;`, 'Επιβεβαίωση παρ’ όλα αυτά'))) throw new ServerError('kept', 0, null);
    return api(method, path + '?force=1', body);
  }
}
const quiet = fn => async () => { try { return await fn(); } catch (e) { if (e.code === 'kept') e.message = 'Δεν άλλαξε κάτι.'; throw e; } };

export function inbox() {
  const all = store.data.inquiries, list = h('div', { class: 'list' });
  const draw = () => {
    const rows = all.filter(i => inFilter[filter](i.status)).sort((a, b) => (filter === 'confirmed' ? a.check_in.localeCompare(b.check_in) : (b.status === 'new') - (a.status === 'new') || b.created_at.localeCompare(a.created_at)));
    list.replaceChildren(...(rows.length ? rows.map(i => h('a', { class: 'item', href: '#/inbox/' + i.id },
      h('span', { class: 'grow' }, h('b', {}, i.guest_name), h('span', { class: 'small', style: 'display:block' }, `${suiteName(i.suite_id)} · ${i.adults + i.children} άτομα`), h('span', { class: 'muted small', style: 'display:block' }, `${span(i.check_in, i.check_out)} · ${nightsText(nights(i.check_in, i.check_out))}`)),
      h('span', { style: 'text-align:right' }, h('span', { class: 'pill ' + i.status }, STATUS[i.status]), h('span', { class: 'num small', style: 'display:block;margin-top:4px' }, i.quoted_total_eur || i.estimated_total_eur ? euro(i.quoted_total_eur || i.estimated_total_eur) : ''))))
      : [h('p', { class: 'empty' }, filter === 'open' ? 'Δεν υπάρχουν ανοιχτά αιτήματα. Όταν κάποιος στείλει από το site, θα εμφανιστεί εδώ.' : 'Τίποτα εδώ ακόμα.')]));
  };
  draw();
  return [head('Αιτήματα & Κρατήσεις', h('button', { class: 'btn primary', type: 'button', onclick: addBooking }, icon('plus'), 'Προσθήκη Άμεσης Κράτησης')),
    h('div', { class: 'stack' }, seg(FILTERS.map(([k, t]) => { const n = all.filter(i => inFilter[k](i.status)).length; return [k, n ? `${t} (${n})` : t]; }), filter, v => { filter = v; draw(); }, 'Κατάσταση'), list)];
}

function guestFields(q = {}) {
  const f = {
    name: text('Όνομα επισκέπτη', q.guest_name, { max: 100 }), phone: text('Τηλέφωνο', q.guest_phone, { type: 'tel', hint: 'Με κωδικό χώρας, π.χ. +49…' }), email: text('Email', q.guest_email, { type: 'email' }),
    lang: select('Γλώσσα', q.guest_language ?? 'en', [['en', 'Αγγλικά'], ['el', 'Ελληνικά']]), suite: select('Σουίτα', q.suite_id ?? '', suiteOptions()),
    in: text('Άφιξη', q.check_in, { type: 'date' }), out: text('Αναχώρηση', q.check_out, { type: 'date' }), adults: number('Ενήλικες', q.adults ?? 2, { min: 1, max: 12, empty: 1 }), children: number('Παιδιά', q.children ?? 0, { max: 10, empty: 0, zero: true }),
  };
  return { f, value: () => ({ guest_name: f.name.value, guest_phone: f.phone.value, guest_email: f.email.value, guest_language: f.lang.value, suite_id: f.suite.value || null, check_in: f.in.value, check_out: f.out.value, adults: f.adults.value, children: f.children.value }) };
}
function addBooking() {
  sheet('Νέα άμεση κράτηση', close => {
    const g = guestFields(), src = select('Πώς έκλεισε', 'phone', [['phone', 'Τηλέφωνο'], ['whatsapp', 'WhatsApp / Viber'], ['repeat', 'Παλιός επισκέπτης']]), st = select('Κατάσταση', 'confirmed', [['confirmed', 'Επιβεβαιωμένη'], ['quoted', 'Απεστάλη Προσφορά'], ['new', 'Νέο Αίτημα']]), total = number('Συνολική τιμή (€)', null);
    return h('form', { class: 'stack', onsubmit: async e => {
      e.preventDefault();
      const made = await run(e.submitter, quiet(() => { const v = g.value(); if (!v.check_in || !v.check_out) throw new ServerError('invalid_dates', 0); return saveInquiry('POST', 'admin/inquiries', { ...v, source: src.value, status: st.value, quoted_total_eur: total.value }); }), 'Η κράτηση προστέθηκε');
      if (made) { close(); await refresh(); location.hash = '#/inbox/' + made.id; }
    } }, g.f.name.el, h('div', { class: 'grid2' }, g.f.in.el, g.f.out.el, g.f.suite.el, total.el, g.f.adults.el, g.f.children.el, g.f.phone.el, g.f.email.el, g.f.lang.el, src.el, st.el), h('button', { class: 'btn primary' }, 'Προσθήκη'));
  });
}

export function inquiry(id) {
  const d = store.data, q = d.inquiries.find(i => i.id === id);
  if (!q) return [back('#/inbox', 'Αιτήματα'), h('p', { class: 'empty' }, 'Αυτό το αίτημα δεν υπάρχει πια.')];
  const n = nights(q.check_in, q.check_out), pct = d.privateSettings.depositPercent ?? 30, wa = waNumber(q.guest_phone);
  const total = number('Συνολική τιμή (€)', q.quoted_total_eur ?? q.estimated_total_eur, { hint: q.estimated_total_eur ? `Εκτίμηση από το site: ${euro(q.estimated_total_eur)}` : 'Δεν υπήρχαν τιμές για αυτές τις ημερομηνίες.' });
  const auto = t => (t ? Math.round((t * pct) / 100) : null);
  const deposit = number('Προκαταβολή (€)', q.deposit_amount_eur ?? auto(total.value), { hint: `Συνήθως ${pct}%` });
  total.input.addEventListener('input', () => { deposit.input.value = auto(total.value) ?? ''; });
  const notes = text('Δικές σας σημειώσεις', q.internal_notes, { area: true, rows: 3, max: 2000, hint: 'Τις βλέπετε μόνο εσείς.' });
  const g = guestFields(q);
  const offer = () => ({ quoted_total_eur: total.value, deposit_amount_eur: deposit.value, internal_notes: notes.value });
  const form = h('div', { class: 'stack lg' });
  const save = quiet(async () => { await saveInquiry('PATCH', 'admin/inquiries/' + q.id, { ...g.value(), ...offer() }); setTimeout(refresh); return true; });

  const setStatus = async (btn, status) => {
    if (await run(btn, quiet(() => saveInquiry('PATCH', 'admin/inquiries/' + q.id, { ...g.value(), ...offer(), status })), STATUS[status])) { guard.dirty = false; refresh(); }
  };
  const step = (s, cls = 'line') => h('button', { class: 'btn ' + cls, type: 'button', onclick: e => setStatus(e.currentTarget, s) }, { confirmed: 'Επιβεβαίωση κράτησης', declined: 'Μη διαθέσιμο', cancelled: 'Ακύρωση', checked_out: 'Ολοκληρώθηκε', new: 'Επαναφορά στα νέα' }[s]);
  const steps = { new: [step('confirmed'), step('declined')], quoted: [step('confirmed', 'primary'), step('declined'), step('cancelled')], confirmed: [step('checked_out'), step('cancelled')], checked_out: [], declined: [step('new')], cancelled: [step('new')] }[q.status];

  // Messages always use saved details, so anything typed is stored first.
  const message = async (btn, kind) => {
    const unsaved = guard.dirty || (kind === 'quote' && (total.value !== q.quoted_total_eur || deposit.value !== q.deposit_amount_eur));
    let fresh = q;
    if (unsaved) { fresh = await run(btn, quiet(() => saveInquiry('PATCH', 'admin/inquiries/' + q.id, { ...g.value(), ...offer() }))); if (!fresh) return; guard.dirty = false; await refresh(); }
    openMessage(kind, fresh);
  };
  const best = q.status === 'new' ? 'quote' : q.status === 'confirmed' && q.check_out > d.today && !q.checkin_sent_at ? 'arrival' : ['confirmed', 'checked_out'].includes(q.status) && q.check_out <= d.today && !q.review_requested_at ? 'review' : '';
  const log = { arrival: q.checkin_sent_at, review: q.review_requested_at };

  form.append(
    h('div', { class: 'card stack' },
      h('div', { class: 'row between' }, h('span', { class: 'pill ' + q.status }, STATUS[q.status]), h('span', { class: 'muted small num' }, `${q.request_code} · ${SOURCE[q.source]}`)),
      h('p', { style: 'font-size:18px' }, h('b', {}, suiteName(q.suite_id)), h('br'), `${span(q.check_in, q.check_out)} · ${nightsText(n)}`, h('br'), `${q.adults} ενήλικες${q.children ? `, ${q.children} παιδιά` : ''}`),
      q.guest_notes && h('p', { class: 'note', style: 'white-space:pre-line;overflow-wrap:anywhere' }, q.guest_notes),
      h('div', { class: 'row' }, q.guest_phone && h('a', { class: 'btn line', href: 'tel:' + q.guest_phone.replace(/[^\d+]/g, '') }, icon('phone'), q.guest_phone), wa && h('a', { class: 'btn line', href: 'https://wa.me/' + wa, target: '_blank', rel: 'noopener' }, icon('chat'), 'WhatsApp'), q.guest_email && h('a', { class: 'btn line', href: 'mailto:' + encodeURIComponent(q.guest_email) }, icon('mail'), 'Email')),
      steps.length ? h('div', { class: 'row' }, steps) : null),
    h('section', { class: 'stack' }, h('h2', {}, 'Προσφορά'), h('div', { class: 'grid2' }, total.el, deposit.el)),
    h('section', { class: 'stack' }, h('h2', {}, 'Έτοιμα μηνύματα'), h('div', { class: 'acts' }, Object.entries(KINDS).map(([k, K]) => h('button', { class: 'act' + (k === best ? ' hot' : ''), type: 'button', onclick: e => message(e.currentTarget, k) }, icon(K.icon), h('span', {}, h('b', {}, K.title), h('small', {}, log[k] ? `Στάλθηκε ${fmt(log[k].slice(0, 10))}` : K.sub)))))),
    notes.el,
    h('details', {}, h('summary', { style: 'min-height:44px;cursor:pointer;font-weight:500' }, 'Αλλαγή στοιχείων ή ημερομηνιών'), h('div', { class: 'grid2', style: 'margin-top:12px' }, Object.values(g.f).map(x => x.el))));
  form.append(saveBar(form, save));
  return [back('#/inbox', 'Αιτήματα'), head(q.guest_name), form,
    h('div', { style: 'margin-top:50px' }, h('button', { class: 'btn danger', type: 'button', onclick: async e => {
      const btn = e.currentTarget;
      if (await ask('Οριστική διαγραφή στοιχείων;', `Θα σβηστούν για πάντα όλα τα στοιχεία: ${q.guest_name}, ${span(q.check_in, q.check_out)}. Δεν γίνεται αναίρεση.`, 'Οριστική διαγραφή') && (await run(btn, () => api('DELETE', 'admin/inquiries/' + q.id), 'Τα στοιχεία διαγράφηκαν'))) { guard.dirty = false; location.hash = '#/inbox'; await refresh(); }
    } }, icon('trash'), 'Διαγραφή στοιχείων επισκέπτη (GDPR)'))];
}

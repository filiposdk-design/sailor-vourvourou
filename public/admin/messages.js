// The four ready-made guest messages: fills a template and opens it in WhatsApp, email or the clipboard.
import { api, bilingual, euro, fmt, h, icon, nights, run, seg, sheet, store, suiteName, toast } from './core.js';
import { refresh } from './app.js';

export const KINDS = {
  quote: { icon: 'euro', title: 'Προσφορά & προκαταβολή', sub: 'Τιμή, προκαταβολή και IBAN', subject: { en: 'Your stay at Sailor', el: 'Η διαμονή σας στο Sailor' } },
  alternatives: { icon: 'cal', title: 'Εναλλακτικές ημερομηνίες', sub: 'Όταν δεν υπάρχει διαθεσιμότητα', subject: { en: 'Your dates at Sailor', el: 'Οι ημερομηνίες σας στο Sailor' } },
  arrival: { icon: 'pin', title: 'Οδηγίες άφιξης Βουρβουρού', sub: 'Ώρα, χάρτης και οδηγίες', subject: { en: 'Arriving at Sailor', el: 'Η άφιξή σας στο Sailor' } },
  review: { icon: 'star', title: 'Αίτημα κριτικής Google', sub: 'Ευχαριστήριο μετά την αναχώρηση', subject: { en: 'Thank you from Sailor', el: 'Ευχαριστούμε από το Sailor' } },
};
export const TOKENS = { name: 'Όνομα', suite: 'Σουίτα', checkin: 'Άφιξη', checkout: 'Αναχώρηση', nights: 'Βράδια', guests: 'Άτομα', total: 'Σύνολο', deposit: 'Προκαταβολή', iban: 'IBAN', holder: 'Δικαιούχος', code: 'Κωδικός αιτήματος', dates: 'Προτεινόμενες ημερομηνίες', checkInTime: 'Ώρα check-in', maps: 'Χάρτης', directions: 'Οδηγίες', wifi: 'Wi-Fi', reviewUrl: 'Σύνδεσμος κριτικής' };

/** International digits for wa.me. Greek mobiles typed without a country code get 30. */
export function waNumber(phone) {
  let d = phone.replace(/[^\d+]/g, '').replace(/^\+|^00/, '').replace(/\D/g, '');
  if (/^69\d{8}$/.test(d)) d = '30' + d;
  return d.length >= 8 ? d : '';
}
function compose(kind, q, lang, extra) {
  const pub = store.data.publicSettings, prv = store.data.privateSettings;
  const guests = q.adults + q.children;
  const v = {
    name: q.guest_name.split(/\s+/)[0], suite: q.suite_id ? suiteName(q.suite_id) : '', checkin: fmt(q.check_in, lang), checkout: fmt(q.check_out, lang), nights: nights(q.check_in, q.check_out), guests,
    total: q.quoted_total_eur ? euro(q.quoted_total_eur, lang) : '', deposit: q.deposit_amount_eur ? euro(q.deposit_amount_eur, lang) : '', iban: prv.ibanDetails, holder: prv.bankAccountHolder, code: q.request_code,
    checkInTime: pub.checkInTime, maps: pub.googleMapsUrl, directions: lang === 'el' ? prv.arrivalDirectionsEl : prv.arrivalDirectionsEn, wifi: prv.wifiNote, reviewUrl: pub.googleReviewUrl, ...extra,
  };
  const missing = new Set();
  const text = (prv.defaultWhatsAppTemplates?.[kind]?.[lang] ?? '').split('\n').filter(line => {
    const gaps = [...line.matchAll(/\{(\w+)\}/g)].map(m => m[1]).filter(t => t in TOKENS && !v[t]);
    gaps.forEach(t => missing.add(t)); return !gaps.length;
  }).join('\n').replace(/\{(\w+)\}/g, (m, t) => (t in TOKENS ? v[t] : m)).replace(/\n{3,}/g, '\n\n').trim();
  return { text, missing: [...missing] };
}

/** What the message is no use without. Returns a Greek explanation, or nothing when all is well. */
function blocker(kind, q) {
  const pub = store.data.publicSettings, prv = store.data.privateSettings;
  if (kind === 'quote' && !q.suite_id) return ['Διαλέξτε πρώτα ποια σουίτα προσφέρετε και αποθηκεύστε.'];
  if (kind === 'quote' && !q.quoted_total_eur) return ['Γράψτε πρώτα τη συνολική τιμή και αποθηκεύστε.'];
  if (kind === 'quote' && !prv.ibanDetails) return ['Δεν έχετε βάλει ακόμα το IBAN.', '#/more/host'];
  if (kind === 'review' && !pub.googleReviewUrl) return ['Δεν έχετε βάλει ακόμα τον σύνδεσμο για τις κριτικές Google.', '#/more/site'];
}

export function openMessage(kind, q) {
  const K = KINDS[kind], stop = blocker(kind, q);
  sheet(K.title, close => {
    if (stop) return [h('p', { class: 'note' }, stop[0]), stop[1] ? h('a', { class: 'btn primary', href: stop[1], onclick: close }, 'Συμπλήρωση στις Ρυθμίσεις') : h('button', { class: 'btn primary', type: 'button', onclick: close }, 'Εντάξει')];
    let lang = q.guest_language, touched = false;
    const area = h('textarea', { rows: 13, 'aria-label': 'Μήνυμα' }), gaps = h('p', { class: 'hint' });
    const dates = kind === 'alternatives' && h('input', { type: 'text', id: 'alt', placeholder: 'π.χ. 12–16 Ιουλίου ή 20–25 Ιουλίου' });
    const fill = () => {
      const c = compose(kind, q, lang, dates ? { dates: dates.value.trim() } : {}); area.value = c.text; touched = false;
      const m = c.missing.filter(x => x !== 'dates');
      gaps.textContent = m.length ? `Δεν μπήκαν γιατί δεν τα έχετε συμπληρώσει: ${m.map(x => TOKENS[x]).join(', ')}.` : '';
    };
    fill(); area.addEventListener('input', () => (touched = true)); dates && dates.addEventListener('input', fill);
    const already = kind === 'review' ? q.review_requested_at : kind === 'arrival' ? q.checkin_sent_at : null;
    const wa = waNumber(q.guest_phone);
    const sent = async () => {
      const now = new Date().toISOString();
      const change = kind === 'quote' && q.status === 'new' ? { status: 'quoted' } : kind === 'arrival' ? { checkin_sent_at: now } : kind === 'review' ? { review_requested_at: now, ...(q.status === 'confirmed' ? { status: 'checked_out' } : {}) } : null;
      close();
      if (change) { await run(null, () => api('PATCH', `admin/inquiries/${q.id}`, change), 'Σημειώθηκε ως σταλμένο'); await refresh(); }
    };
    const ready = () => { if (dates && !dates.value.trim() && !touched) { toast('Γράψτε πρώτα ποιες ημερομηνίες προτείνετε.', true); dates.focus(); return false; } return true; };
    const go = url => { if (!ready()) return; window.open(url(), '_blank', 'noopener'); sent(); };
    return [
      already && h('p', { class: 'note clay' }, `Έχει ήδη σταλεί στις ${fmt(already.slice(0, 10))}. ${kind === 'review' ? 'Καλύτερα να μην το ξαναζητήσετε.' : ''}`),
      h('div', { class: 'row between' }, h('span', { class: 'muted small' }, 'Γλώσσα επισκέπτη'), seg([['el', 'Ελληνικά'], ['en', 'Αγγλικά']], lang, v => { lang = v; fill(); }, 'Γλώσσα μηνύματος')),
      dates && h('div', { class: 'field' }, h('label', { class: 'lab', for: 'alt' }, 'Ποιες ημερομηνίες προτείνετε;'), dates),
      h('div', {}, area, gaps),
      h('div', { class: 'stack', style: 'gap:10px' },
        wa && h('button', { class: 'btn primary wide', type: 'button', onclick: () => go(() => `https://wa.me/${wa}?text=${encodeURIComponent(area.value)}`) }, icon('chat'), 'Άνοιγμα στο WhatsApp'),
        q.guest_email && h('button', { class: `btn wide ${wa ? 'line' : 'primary'}`, type: 'button', onclick: () => { if (!ready()) return; location.href = `mailto:${encodeURIComponent(q.guest_email)}?subject=${encodeURIComponent(K.subject[lang])}&body=${encodeURIComponent(area.value)}`; sent(); } }, icon('mail'), 'Άνοιγμα σε email'),
        h('button', { class: 'btn line wide', type: 'button', onclick: async () => { if (!ready()) return; try { await navigator.clipboard.writeText(area.value); toast('Αντιγράφηκε. Επικολλήστε το στο Viber ή όπου θέλετε.'); sent(); } catch { area.select(); toast('Επιλέξτε και αντιγράψτε το κείμενο.', true); } } }, icon('copy'), 'Αντιγραφή (για Viber)')),
    ];
  });
}

export function templateEditor() {
  const t = store.data.privateSettings.defaultWhatsAppTemplates ?? {};
  const fields = Object.fromEntries(Object.entries(KINDS).map(([k, K]) => [k, bilingual(K.title, t[k]?.el, t[k]?.en, { area: true, rows: 9, max: 3000 })]));
  return {
    el: h('div', { class: 'stack lg' }, h('p', { class: 'muted' }, 'Όσα είναι μέσα σε { } συμπληρώνονται μόνα τους για κάθε επισκέπτη. Αν λείπει κάτι, η γραμμή του δεν μπαίνει στο μήνυμα.'),
      h('details', {}, h('summary', { style: 'min-height:44px;cursor:pointer' }, 'Τι σημαίνει το καθένα'), h('dl', { class: 'small' }, Object.entries(TOKENS).flatMap(([k, v]) => [h('dt', {}, `{${k}}`), h('dd', {}, v)]))),
      Object.values(fields).map(f => f.el)),
    get value() { return Object.fromEntries(Object.entries(fields).map(([k, f]) => [k, { en: f.en, el: f.gr }])); },
  };
}

// Shared pieces: data access, DOM building, fields, sheets, toasts and the unsaved-changes guard.
export const store = { data: null };

export function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k === 'style') el.style.cssText = v;
    else if (['value', 'checked', 'disabled', 'hidden', 'multiple'].includes(k)) el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  // Text always goes in as text nodes, so nothing a guest types can run as code.
  el.append(...kids.flat(9).filter(x => x != null && x !== false).map(x => (x instanceof Node ? x : String(x))));
  return el;
}
const PATHS = {
  home: 'M3 11l9-7 9 7M5 10v10h14V10M10 20v-6h4v6', inbox: 'M4 5h16v14H4zM4 14h5l1 2h4l1-2h5', bed: 'M3 18v-6h18v6M3 15h18M5 12V7h14v5M8 12v-2h3v2M13 12v-2h3v2', cal: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
  more: 'M4 7h10M18 7h2M4 17h2M10 17h10M16 5v4M8 15v4', left: 'M15 5l-7 7 7 7', right: 'M9 5l7 7-7 7', close: 'M6 6l12 12M18 6L6 18', plus: 'M12 5v14M5 12h14', grip: 'M8 6h.01M8 12h.01M8 18h.01M16 6h.01M16 12h.01M16 18h.01',
  phone: 'M6 3h4l2 5-3 2a12 12 0 005 5l2-3 5 2v4a2 2 0 01-2 2A17 17 0 014 5a2 2 0 012-2', chat: 'M4 20l1.5-4A8 8 0 1112 20a8 8 0 01-4-1z', mail: 'M3 6h18v12H3zM3 7l9 7 9-7', copy: 'M9 9h11v11H9zM5 15H4V4h11v1', pin: 'M12 21s7-6 7-11a7 7 0 10-14 0c0 5 7 11 7 11zM12 12a2 2 0 100-4 2 2 0 000 4z',
  star: 'M12 4l2.5 5.2 5.5.8-4 4 1 5.7-5-2.7-5 2.7 1-5.7-4-4 5.500-.8z', euro: 'M18 6a7 7 0 100 12M4 10h9M4 14h9', trash: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13', photo: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15 9h.01', check: 'M5 12l5 5 9-10', menu: 'M4 7h16M4 12h16M4 17h16',
};
export function icon(name) {
  const NS = 'http://www.w3.org/2000/svg', s = document.createElementNS(NS, 'svg'), p = document.createElementNS(NS, 'path');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true');
  p.setAttribute('d', PATHS[name]); for (const [k, v] of Object.entries({ fill: 'none', stroke: 'currentColor', 'stroke-width': name === 'grip' ? 3 : 1.6, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' })) p.setAttribute(k, v);
  s.append(p); return s;
}

/* ── Server ── */
const ERR = {
  signed_out: 'Χρειάζεται να συνδεθείτε ξανά.', wrong_password: 'Λάθος κωδικός.', too_many_requests: 'Πολλές προσπάθειες. Δοκιμάστε ξανά σε λίγα λεπτά.', auth_not_configured: 'Δεν έχει οριστεί ακόμα κωδικός διαχείρισης.',
  season_overlap: 'Αυτές οι ημερομηνίες πέφτουν πάνω σε άλλη περίοδο της ίδιας σουίτας.', invalid_dates: 'Η αναχώρηση πρέπει να είναι μετά την άφιξη.', suite_needed: 'Διαλέξτε πρώτα σουίτα.',
  photo_too_large: 'Η φωτογραφία είναι πολύ μεγάλη.', photo_type: 'Αυτό το αρχείο δεν είναι φωτογραφία.', not_found: 'Δεν βρέθηκε. Ίσως έχει ήδη διαγραφεί.', offline: 'Δεν υπάρχει σύνδεση. Ελέγξτε το ίντερνετ και δοκιμάστε ξανά.',
};
const FIELD = { ibanDetails: 'Το IBAN δεν είναι σωστό. Ελέγξτε τα ψηφία.', googleMapsUrl: 'Ο σύνδεσμος χάρτη πρέπει να αρχίζει με https://', googleReviewUrl: 'Ο σύνδεσμος κριτικής πρέπει να αρχίζει με https://', instagramUrl: 'Ο σύνδεσμος Instagram πρέπει να αρχίζει με https://', maps_url: 'Ο σύνδεσμος χάρτη πρέπει να αρχίζει με https://', phone: 'Βάλτε το τηλέφωνο με κωδικό χώρας, π.χ. 30694…', phone2: 'Βάλτε το τηλέφωνο με κωδικό χώρας, π.χ. 30694…', whatsappNumber: 'Βάλτε το WhatsApp με κωδικό χώρας, π.χ. 30694…', email: 'Το email δεν είναι σωστό.', guest_name: 'Συμπληρώστε όνομα.', title_en: 'Συμπληρώστε τίτλο και στα δύο (GR και EN).', title_el: 'Συμπληρώστε τίτλο και στα δύο (GR και EN).', quote_en: 'Γράψτε το κείμενο της κριτικής.', label: 'Δώστε ένα όνομα στην περίοδο.', name_en: 'Συμπληρώστε το όνομα.', name_el: 'Συμπληρώστε το όνομα.' };
export class ServerError extends Error { constructor(code, status, details) { super(ERR[code] ?? FIELD[details?.field] ?? 'Κάτι δεν πήγε καλά. Δοκιμάστε ξανά.'); this.code = code; this.status = status; this.details = details; } }
export async function api(method, path, body) {
  let res;
  try { res = await fetch('/api/' + path, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined }); }
  catch { throw new ServerError('offline', 0); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (data.error === 'signed_out') dispatchEvent(new Event('signed-out'));
    throw new ServerError(data.error, res.status, data.details);
  }
  return data;
}
export const reload = async () => (store.data = await api('GET', 'admin/state'));

/* ── Feedback ── */
export function toast(text, bad = false) {
  const box = document.getElementById('toasts'), t = h('div', { class: 'toast' + (bad ? ' bad' : '') }, text);
  box.append(t);
  // Shown as a popover so it sits above any open sheet.
  if (box.showPopover) { box.popover = 'manual'; try { box.hidePopover(); } catch {} box.showPopover(); }
  setTimeout(() => t.remove(), bad ? 6000 : 3000);
}
/** Runs an action with its button disabled, and says what happened. */
export async function run(btn, fn, done) {
  if (btn) btn.disabled = true;
  try { const r = await fn(); if (done) toast(done); return r ?? true; }
  catch (e) { if (!(e instanceof ServerError)) console.error(e); toast(e instanceof ServerError ? e.message : 'Κάτι δεν πήγε καλά. Δοκιμάστε ξανά.', true); return false; }
  finally { if (btn) btn.disabled = false; }
}
export function sheet(title, build, { onclose } = {}) {
  const d = h('dialog', { class: 'sheet', 'aria-label': title }), inner = h('div', { class: 'in' });
  const close = () => d.close();
  d.append(inner);
  inner.append(h('div', { class: 'top' }, h('h2', {}, title), h('button', { class: 'icon', type: 'button', 'aria-label': 'Κλείσιμο', onclick: close }, icon('close'))), ...[build(close)].flat());
  d.addEventListener('click', e => { if (e.target === d) close(); });
  d.addEventListener('close', () => { d.remove(); onclose?.(); });
  document.body.append(d); d.showModal();
  return close;
}
export function ask(title, text, yes, { danger = true, no = 'Άκυρο' } = {}) {
  return new Promise(res => {
    let answer = false;
    sheet(title, close => [h('p', {}, text), h('div', { class: 'row' },
      h('button', { class: 'btn ' + (danger ? 'danger solid' : 'primary'), type: 'button', onclick: () => { answer = true; close(); } }, yes),
      h('button', { class: 'btn line', type: 'button', onclick: close }, no))], { onclose: () => res(answer) });
  });
}

/* ── Unsaved changes ── */
export const guard = { dirty: false };
addEventListener('beforeunload', e => { if (guard.dirty) e.preventDefault(); });
/** Adds a save bar that appears once anything inside `root` changes. */
export function saveBar(root, save) {
  const btn = h('button', { class: 'btn primary', type: 'button' }, 'Αποθήκευση'), bar = h('div', { class: 'savebar', hidden: true }, h('span', {}, 'Δεν έχει αποθηκευτεί'), btn);
  const mark = () => { guard.dirty = true; bar.hidden = false; };
  root.addEventListener('input', mark); root.addEventListener('changed', mark);
  btn.onclick = async () => { if (await run(btn, save, 'Αποθηκεύτηκε')) { guard.dirty = false; bar.hidden = true; } };
  return bar;
}
export const changed = el => el.dispatchEvent(new Event('changed', { bubbles: true }));

/* ── Fields: each returns { el, value } ── */
let uid = 0;
function box(label, control, { max, hint, side } = {}) {
  const id = (control.id = 'f' + ++uid), count = max && h('span', { class: 'count' });
  const tick = () => { if (count) count.textContent = `${control.value.length}/${max}`; };
  if (max) { control.maxLength = max; control.addEventListener('input', tick); tick(); }
  return h('div', { class: 'field' }, h('div', { class: 'lab' }, h('label', { for: id }, label), side ?? count), control, hint && h('p', { class: 'hint' }, hint));
}
export function text(label, value = '', o = {}) {
  const c = o.area ? h('textarea', { rows: o.rows ?? 4 }) : h('input', { type: o.type ?? 'text', inputmode: o.inputmode, placeholder: o.placeholder, autocomplete: o.autocomplete ?? 'off' });
  c.value = value ?? '';
  return { el: box(label, c, o), input: c, get value() { return c.value.trim(); }, set value(v) { c.value = v; c.dispatchEvent(new Event('input', { bubbles: true })); } };
}
/** Whole number. Empty reads as `empty` (null by default). */
export function number(label, value, o = {}) {
  const c = h('input', { type: 'number', inputmode: 'numeric', min: o.min ?? 0, max: o.max, step: 1, placeholder: o.placeholder });
  c.value = value || (o.zero && value === 0) ? value : '';
  return { el: box(label, c, { hint: o.hint }), input: c, get value() { return c.value === '' ? (o.empty ?? null) : Math.round(Number(c.value)); }, set value(v) { c.value = v ?? ''; c.dispatchEvent(new Event('input', { bubbles: true })); } };
}
export function select(label, value, options, o = {}) {
  const c = h('select', {}, options.map(([v, t]) => h('option', { value: v ?? '' }, t))); c.value = value ?? '';
  return { el: box(label, c, o), input: c, get value() { return c.value; } };
}
export function toggle(label, value, hint) {
  const c = h('input', { type: 'checkbox', role: 'switch', checked: !!value });
  return { el: h('div', {}, h('label', { class: 'switch' }, c, h('span', {}, h('b', { style: 'font-weight:600' }, label))), hint && h('p', { class: 'hint' }, hint)), input: c, get value() { return c.checked; } };
}
/** One guest-facing text in two languages, with a [GR | EN] switch. A dot marks a language still empty. */
export function bilingual(label, el, en, o = {}) {
  const vals = { el: el ?? '', en: en ?? '' }; let lang = 'el';
  const c = o.area ? h('textarea', { rows: o.rows ?? 4 }) : h('input', { type: 'text' });
  const count = h('span', { class: 'count' }), max = o.max ?? 200; c.maxLength = max;
  const b = { el: h('button', { type: 'button', 'aria-label': `${label}: Ελληνικά` }), en: h('button', { type: 'button', 'aria-label': `${label}: Αγγλικά` }) };
  const paint = () => {
    for (const k of ['el', 'en']) { b[k].setAttribute('aria-pressed', String(k === lang)); b[k].replaceChildren(k === 'el' ? 'GR' : 'EN', ...(!vals[k].trim() && vals[k === 'el' ? 'en' : 'el'].trim() ? [h('span', { class: 'gap', title: 'Λείπει μετάφραση' })] : [])); }
    count.textContent = `${vals[lang].length}/${max}`; c.lang = lang;
  };
  const go = k => { lang = k; c.value = vals[k]; paint(); };
  b.el.onclick = () => go('el'); b.en.onclick = () => go('en');
  c.addEventListener('input', () => { vals[lang] = c.value; paint(); });
  const wrap = box(label, c, { side: h('span', { class: 'row', style: 'gap:10px;flex-wrap:nowrap' }, count, h('span', { class: 'gren', role: 'group', 'aria-label': 'Γλώσσα' }, b.el, b.en)), hint: o.hint });
  go('el');
  return { el: wrap, input: c, get lang() { return lang; }, get gr() { return vals.el.trim(); }, get en() { return vals.en.trim(); } };
}
export function seg(options, value, onpick, label) {
  const root = h('div', { class: 'seg', role: 'group', 'aria-label': label });
  const paint = v => [...root.children].forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === v)));
  options.forEach(([v, t]) => root.append(h('button', { type: 'button', 'data-v': v, onclick: () => { paint(v); onpick(v); } }, t)));
  paint(value); return root;
}

/* ── Dates and money ── */
const DAY = 864e5, utc = d => new Date(d + 'T00:00:00Z');
export const addDays = (d, n) => new Date(utc(d).getTime() + n * DAY).toISOString().slice(0, 10);
export const nights = (a, b) => Math.round((utc(b) - utc(a)) / DAY);
export const fmt = (d, lang = 'el', o = { day: 'numeric', month: 'short', year: 'numeric' }) => utc(d).toLocaleDateString(lang === 'el' ? 'el-GR' : 'en-GB', { ...o, timeZone: 'UTC' });
export const span = (a, b) => `${fmt(a, 'el', { day: 'numeric', month: 'short' })} – ${fmt(b)}`;
export const euro = (n, lang = 'el') => (lang === 'el' ? `${n.toLocaleString('el-GR')} €` : `€${n.toLocaleString('en-GB')}`);
export const nightsText = n => (n === 1 ? '1 βράδυ' : `${n} βράδια`);
export const imgUrl = (k, w = 900) => (k?.startsWith('https:') ? `${k}?auto=format&fit=crop&w=${w}&q=75` : k?.startsWith('images/') ? '/' + k : `${store.data.mediaBase}/${k}`);
export const suiteName = id => store.data.suites.find(s => s.id === id)?.name_el ?? 'Όποια είναι διαθέσιμη';
export const head = (title, ...right) => h('div', { class: 'head' }, h('h1', {}, title), right.length ? h('div', { class: 'row' }, right) : null);
export const back = (href, label) => h('a', { class: 'back', href }, icon('left'), label);

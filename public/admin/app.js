import { api, ask, guard, h, icon, reload, run, store } from './core.js';
import { dashboard } from './dashboard.js';
import { inbox, inquiry } from './inbox.js';
import { suites } from './suites.js';
import { planner } from './planner.js';
import { more } from './more.js';

const app = document.getElementById('app');
const NAV = [['', 'home', 'Επισκόπηση'], ['inbox', 'inbox', 'Αιτήματα'], ['suites', 'bed', 'Σουίτες'], ['calendar', 'cal', 'Ημερολόγιο'], ['more', 'more', 'Ρυθμίσεις']];
const VIEWS = { '': dashboard, inbox: a => (a ? inquiry(a) : inbox()), suites, calendar: planner, more };
let main, links, last = location.hash;

function login(message) {
  document.querySelectorAll('dialog').forEach(d => d.close());
  main = null;
  const pw = h('input', { type: 'password', id: 'pw', autocomplete: 'current-password', required: true });
  const err = h('p', { class: 'err', role: 'alert' }, message ?? '');
  const btn = h('button', { class: 'btn primary wide' }, 'Σύνδεση');
  app.replaceChildren(h('main', { class: 'login' }, h('form', {
    onsubmit: async e => {
      e.preventDefault(); btn.disabled = true; err.textContent = '';
      try { await api('POST', 'auth/login', { password: pw.value }); await start(); }
      catch (x) { err.textContent = x.message; pw.select(); } finally { btn.disabled = false; }
    },
  }, h('div', {}, h('h1', {}, 'Sailor'), h('p', { class: 'muted' }, 'Διαχείριση ξενώνα')), h('div', { class: 'field' }, h('label', { class: 'lab', for: 'pw' }, 'Κωδικός'), pw), err, btn)));
  pw.focus();
}

function shell() {
  main = h('main', { class: 'main', id: 'main', tabindex: -1 });
  links = NAV.map(([v, ic, label]) => h('a', { href: '#/' + v, title: label }, icon(ic), h('span', {}, label)));
  const slim = localStorage.getItem('sailor.slim') === '1';
  const root = h('div', { class: 'shell' + (slim ? ' slim' : '') },
    h('nav', { class: 'nav', 'aria-label': 'Κύριο μενού' },
      h('div', { class: 'brand' }, h('b', {}, 'Sailor'), h('button', { class: 'icon', type: 'button', 'aria-label': 'Μικρό ή μεγάλο μενού', onclick: () => localStorage.setItem('sailor.slim', root.classList.toggle('slim') ? '1' : '0') }, icon('menu'))),
      links, h('div', { class: 'foot' }, h('button', { class: 'btn line wide', type: 'button', onclick: logout }, 'Αποσύνδεση'))), main);
  app.replaceChildren(root);
}
export async function logout(e) {
  if (guard.dirty && !(await leave())) return;
  await run(e?.currentTarget, () => api('POST', 'auth/logout'));
  guard.dirty = false; store.data = null; login();
}
const leave = async () => { const ok = await ask('Έχετε αλλαγές που δεν αποθηκεύτηκαν', 'Αν φύγετε τώρα, οι αλλαγές θα χαθούν.', 'Να χαθούν', { no: 'Συνέχεια επεξεργασίας' }); if (ok) guard.dirty = false; return ok; };

export function badge() {
  const n = store.data.inquiries.filter(i => i.status === 'new').length, a = links[1];
  a.querySelector('.badge')?.remove();
  if (n) a.append(h('span', { class: 'badge', 'aria-label': `${n} νέα` }, n));
  document.title = (n ? `(${n}) ` : '') + 'Sailor · Διαχείριση';
}
export function render(keepScroll) {
  const [view = '', ...args] = location.hash.replace(/^#\/?/, '').split('/').map(decodeURIComponent);
  const name = Object.hasOwn(VIEWS, view) ? view : '';
  links.forEach((a, i) => (NAV[i][0] === name ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  const y = scrollY;
  main.replaceChildren(...[VIEWS[name](...args)].flat().filter(Boolean));
  badge(); scrollTo(0, keepScroll ? y : 0);
}
/** Reads everything again and redraws the current view in place. */
export async function refresh() { await reload(); render(true); }

addEventListener('hashchange', async () => {
  if (!main) return;
  const next = location.hash;
  if (guard.dirty) {
    history.replaceState(null, '', last || '#/');
    if (!(await leave())) return;
    history.replaceState(null, '', next);
  }
  last = next; render();
});
addEventListener('signed-out', () => { if (main) { guard.dirty = false; login('Η σύνδεση έληξε. Συνδεθείτε ξανά.'); } });

// New requests appear by themselves while the page is open, unless something is being edited.
async function poll() {
  if (!main || document.hidden || guard.dirty || document.querySelector('dialog[open]') || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName)) return;
  try { const before = JSON.stringify(store.data.inquiries); await reload(); if (JSON.stringify(store.data.inquiries) !== before && !guard.dirty) render(true); } catch {}
}
setInterval(poll, 60000);
document.addEventListener('visibilitychange', poll);

async function start() {
  shell();
  main.append(h('div', { class: 'stack' }, [44, 150, 150].map(x => h('div', { class: 'skel', style: `height:${x}px` }))));
  await reload(); render();
}
(async () => {
  try { (await api('GET', 'auth/me')).signedIn ? await start() : login(); }
  catch (e) { app.replaceChildren(h('div', { class: 'boot' }, h('p', {}, e.message), h('button', { class: 'btn line', onclick: () => location.reload() }, 'Δοκιμή ξανά'))); }
})();

// Photo upload, reordering, focal point and captions.
import { api, ask, bilingual, changed, h, icon, imgUrl, sheet, toast } from './core.js';

const canvasBlob = (cv, type, q) => new Promise(r => cv.toBlob(r, type, q));
/** Shrinks to `max` px and re-encodes. Redrawing also drops EXIF, including where the photo was taken. */
async function shrink(bmp, max) {
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height)), cv = h('canvas');
  cv.width = Math.round(bmp.width * k); cv.height = Math.round(bmp.height * k);
  const cx = cv.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, cv.width, cv.height); cx.drawImage(bmp, 0, 0, cv.width, cv.height);
  let b = await canvasBlob(cv, 'image/webp', 0.82);
  if (!b || b.type !== 'image/webp') b = await canvasBlob(cv, 'image/jpeg', 0.84); // Safari cannot write WebP
  return { blob: b, width: cv.width, height: cv.height };
}
function send(form, onprogress) {
  return new Promise((res, rej) => {
    const x = new XMLHttpRequest(); x.open('POST', '/api/admin/media');
    x.upload.onprogress = e => e.lengthComputable && onprogress(e.loaded / e.total);
    x.onload = () => { if (x.status === 401) dispatchEvent(new Event('signed-out')); x.status === 201 ? res(JSON.parse(x.responseText)) : rej(new Error()); };
    x.onerror = () => rej(new Error()); x.send(form);
  });
}
async function upload(file, onprogress) {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const main = await shrink(bmp, 1600), thumb = await shrink(bmp, 480); bmp.close();
  const f = new FormData(); f.set('file', main.blob, 'photo'); f.set('thumb', thumb.blob, 'thumb'); f.set('width', main.width); f.set('height', main.height);
  return send(f, onprogress);
}
export function uploader(onphoto, { many = true, label = 'Προσθήκη φωτογραφιών' } = {}) {
  const bar = h('i'), prog = h('div', { class: 'prog', hidden: true, role: 'progressbar', 'aria-label': 'Μεταφόρτωση' }, bar), info = h('span', { class: 'muted small' }, 'Από το κινητό ή τον υπολογιστή');
  const input = h('input', { type: 'file', accept: 'image/*', multiple: many });
  input.onchange = async () => {
    const files = [...input.files]; input.value = ''; input.disabled = true; prog.hidden = false; let failed = 0;
    for (const [i, f] of files.entries()) {
      info.textContent = `Ανεβαίνει ${i + 1} από ${files.length}…`;
      const set = p => { const v = Math.round(((i + p) / files.length) * 100); bar.style.width = v + '%'; prog.setAttribute('aria-valuenow', v); };
      set(0.05);
      try { onphoto(await upload(f, p => set(0.1 + p * 0.9))); } catch { failed++; }
    }
    input.disabled = false; prog.hidden = true; bar.style.width = 0; info.textContent = 'Από το κινητό ή τον υπολογιστή';
    if (failed) toast(failed === 1 ? 'Μία φωτογραφία δεν ανέβηκε. Δοκιμάστε ξανά.' : `${failed} φωτογραφίες δεν ανέβηκαν. Δοκιμάστε ξανά.`, true);
    else toast(files.length === 1 ? 'Η φωτογραφία ανέβηκε. Πατήστε Αποθήκευση.' : 'Οι φωτογραφίες ανέβηκαν. Πατήστε Αποθήκευση.');
  };
  return h('div', { class: 'stack', style: 'gap:8px' }, h('label', { class: 'drop' }, input, h('span', { class: 'row', style: 'gap:8px;font-weight:500' }, icon('photo'), label), info), prog);
}

const pos = p => `object-position:${p.focalX}% ${p.focalY}%`;
export const thumbImg = (p, w = 500) => h('img', { src: imgUrl(p.thumbKey ?? p.key, w), alt: p.captionEl || p.altEl || '', loading: 'lazy', style: pos(p), draggable: 'false' });

export function editPhoto(p, { onchange, onremove, oncover, captions = true }) {
  sheet('Φωτογραφία', close => {
    const dot = h('i'), crops = [h('img', { src: imgUrl(p.key), alt: '', style: 'width:77px' }), h('img', { src: imgUrl(p.key), alt: '', style: 'width:170px' })];
    const paint = () => { dot.style.left = p.focalX + '%'; dot.style.top = p.focalY + '%'; crops.forEach(c => (c.style.objectPosition = `${p.focalX}% ${p.focalY}%`)); };
    const area = h('div', { class: 'focal', tabindex: 0, role: 'group', 'aria-label': 'Σημείο εστίασης. Μετακίνηση με τα βέλη.' }, h('img', { src: imgUrl(p.key, 1200), alt: '', draggable: 'false' }), dot);
    const at = e => { const r = area.getBoundingClientRect(), c = v => Math.round(Math.min(100, Math.max(0, v))); p.focalX = c(((e.clientX - r.left) / r.width) * 100); p.focalY = c(((e.clientY - r.top) / r.height) * 100); paint(); onchange(); };
    area.addEventListener('pointerdown', e => { area.setPointerCapture(e.pointerId); at(e); });
    area.addEventListener('pointermove', e => { if (area.hasPointerCapture(e.pointerId)) at(e); });
    area.addEventListener('keydown', e => { const m = { ArrowLeft: ['focalX', -5], ArrowRight: ['focalX', 5], ArrowUp: ['focalY', -5], ArrowDown: ['focalY', 5] }[e.key]; if (!m) return; e.preventDefault(); p[m[0]] = Math.min(100, Math.max(0, p[m[0]] + m[1])); paint(); onchange(); });
    paint();
    const cap = captions && bilingual('Λεζάντα (προαιρετική)', p.captionEl, p.captionEn, { max: 160, hint: 'Φαίνεται κάτω από τη φωτογραφία στο site.' });
    if (cap) cap.input.addEventListener('input', () => { p.captionEl = cap.gr; p.captionEn = cap.en; if (cap.gr) p.altEl = cap.gr; if (cap.en) p.altEn = cap.en; onchange(); });
    return [area, h('p', { class: 'muted small', style: 'text-align:center' }, 'Πατήστε στο πιο σημαντικό σημείο, για να μην κόβεται.'),
      h('div', { class: 'crops' }, h('figure', {}, crops[0], 'Κάθετη'), h('figure', {}, crops[1], 'Οριζόντια')), cap && cap.el,
      h('div', { class: 'row' }, h('button', { class: 'btn primary', type: 'button', onclick: close }, 'Έτοιμο'), oncover && h('button', { class: 'btn line', type: 'button', onclick: () => { oncover(); close(); } }, 'Ορισμός ως εξώφυλλο'),
        onremove && h('button', { class: 'btn danger', type: 'button', onclick: async () => { if (await ask('Αφαίρεση φωτογραφίας;', 'Θα φύγει από το site μόλις πατήσετε Αποθήκευση.', 'Αφαίρεση')) { onremove(); close(); } } }, 'Αφαίρεση'))];
  });
}

/** A gallery that can be reordered by dragging the grip (finger or mouse) or with the arrow keys on it. */
export function gallery(photos, { cover, oncover } = {}) {
  const grid = h('div', { class: 'photos' }), removed = [];
  const move = (i, j) => { if (j < 0 || j >= photos.length || i === j) return; photos.splice(j, 0, photos.splice(i, 1)[0]); draw(); changed(grid); };
  function draw(focus) {
    grid.replaceChildren(...photos.map((p, i) => {
      const grip = h('button', { class: 'icon grip', type: 'button', 'aria-label': `Θέση ${i + 1}. Σύρετε ή πατήστε τα βέλη για αλλαγή σειράς.` }, icon('grip'));
      grip.addEventListener('keydown', e => { const d = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key]; if (d) { e.preventDefault(); move(i, i + d); grid.children[Math.min(photos.length - 1, Math.max(0, i + d))]?.querySelector('.grip').focus(); } });
      const tile = h('div', { class: 'ph' }, h('button', { class: 'open', type: 'button', 'aria-label': 'Επεξεργασία: ' + (p.captionEl || 'φωτογραφία ' + (i + 1)), onclick: () => editPhoto(p, {
        onchange: () => { tile.querySelector('img').style.objectPosition = `${p.focalX}% ${p.focalY}%`; changed(grid); },
        onremove: () => { photos.splice(photos.indexOf(p), 1); removed.push(p.key); draw(); changed(grid); }, oncover: oncover && (() => { oncover(p); draw(); changed(grid); }) }) }, thumbImg(p)),
        cover?.()?.key === p.key && h('span', { class: 'tag' }, 'Εξώφυλλο'), h('div', { class: 'bar' }, h('span'), grip));
      grip.addEventListener('pointerdown', e => {
        e.preventDefault(); grip.setPointerCapture(e.pointerId); tile.classList.add('drag');
        // Tiles swap places live under the finger; the list itself is updated on release.
        const over = ev => { const t = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('.ph'); if (t && t !== tile && t.parentNode === grid) { const all = [...grid.children]; all.indexOf(t) > all.indexOf(tile) ? t.after(tile) : t.before(tile); grip.setPointerCapture(ev.pointerId); } if (ev.clientY > innerHeight - 110) scrollBy(0, 12); else if (ev.clientY < 70) scrollBy(0, -12); };
        const end = () => { grip.removeEventListener('pointermove', over); grip.removeEventListener('pointerup', end); grip.removeEventListener('pointercancel', end); tile.classList.remove('drag'); move(photos.indexOf(p), [...grid.children].indexOf(tile)); };
        grip.addEventListener('pointermove', over); grip.addEventListener('pointerup', end); grip.addEventListener('pointercancel', end);
      });
      return tile;
    }));
    if (!photos.length) grid.append(h('p', { class: 'muted' }, 'Καμία φωτογραφία ακόμα.'));
  }
  draw();
  return { el: h('div', { class: 'stack' }, uploader(p => { photos.push(p); draw(); changed(grid); }), grid),
    /** After saving, removes the files of deleted uploads. The server keeps any that are still in use. */
    async tidy() { for (const k of removed.splice(0)) if (k.startsWith('m/')) await api('DELETE', 'admin/media/' + encodeURIComponent(k)).catch(() => {}); } };
}

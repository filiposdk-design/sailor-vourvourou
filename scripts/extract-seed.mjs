// Reads the content already written into public/index.html and saves it as src/seed-data.json,
// which the admin's one-tap import loads into the database. Run again only if the static page changes:
//   node scripts/extract-seed.mjs
import { readFileSync, writeFileSync } from 'node:fs';
const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const grab = name => {
  const m = html.match(new RegExp(`const ${name} = ([\\[{][\\s\\S]*?\\n[\\]}]);`));
  if (!m) throw new Error(`${name} not found in index.html`);
  return new Function(`return ${m[1]}`)();
};
const EL = grab('EL'), GALLERY = grab('GALLERY'), LOCS = grab('LOCS');
const en = k => { const m = html.match(new RegExp(`data-i18n="${k.replace('.', '\\.')}"[^>]*>([\\s\\S]*?)</`)); if (!m) throw new Error(k); return m[1].replace(/&amp;/g, '&'); };
const pair = k => [en(k), EL[k].replace(/&amp;/g, '&')];

function jpegSize(path) {
  const b = readFileSync(new URL('../public/' + path, import.meta.url));
  for (let i = 2; i < b.length;) { const m = b[i + 1]; if (m >= 0xc0 && m <= 0xc3) return { height: b.readUInt16BE(i + 5), width: b.readUInt16BE(i + 7) }; i += 2 + b.readUInt16BE(i + 2); }
  throw new Error('size of ' + path);
}
const img = (id, o = {}) => {
  const local = id.includes('/');
  const [x, y] = (o.pos ?? '').match(/center (\d+)%/) ? [50, +o.pos.match(/center (\d+)%/)[1]] : [50, 50];
  return { key: local ? id : `https://images.unsplash.com/photo-${id}`, thumbKey: null, width: null, height: null, ...(local ? jpegSize(id) : {}), focalX: x, focalY: y,
    altEn: o.alt?.en ?? o.en ?? '', altEl: o.alt?.el ?? o.el ?? '', captionEn: o.en ?? '', captionEl: o.el ?? '' };
};
const gallery = cat => GALLERY.filter(g => g.cat === cat).map(g => img(g.id, g));
const details = ['parking', 'wifi', 'ac_fan', 'washer', 'gym', 'tv', 'no_smoking'];
const cover = id => img(id, GALLERY.find(g => g.id === id));
const suite = (id, n, name, max, bedrooms, size, bed, coverId) => {
  const [tEn, tEl] = pair(`s${n}.tag`), [dEn, dEl] = pair(`s${n}.line`), [bEn, bEl] = pair(bed);
  return { id, slug: `sailor-${id}`, name_en: name, name_el: name, tagline_en: tEn, tagline_el: tEl, description_en: dEn, description_el: dEl, max_guests: max, bedrooms, size_sqm: size,
    bed_config_en: bEn, bed_config_el: bEl, view_label_en: 'Sea & garden view', view_label_el: 'Θέα θάλασσα & κήπο', amenities: details, cover_image: cover(coverId), gallery: gallery(id), sort_order: n - 1 };
};
const cats = { 1: 'beach', 2: 'essentials', 3: 'beach', 4: 'boat_excursion', 5: 'boat_excursion', 6: 'boat_excursion', 7: 'experience', 8: 'experience', 9: 'essentials' };
const tip = (n, category, id, alt) => {
  const [tEn, tEl] = pair(`tip${n}.t`), [bEn, bEl] = pair(`tip${n}.b`);
  return { id: `tip-${n}`, category, title_en: tEn, title_el: tEl, distance_label: '', distance_label_el: '', description_en: bEn, description_el: bEl, image: { ...img(id), altEn: alt, altEl: tEl }, featured: 1, sort_order: n - 1 };
};
const tips = [...html.matchAll(/<img[^>]*src="https:\/\/images\.unsplash\.com\/photo-([\w-]+)\?[^"]*"[^>]*alt="([^"]*)"[^>]*><\/div>\s*<p class="label text-mist mt-6" data-i18n="tip\.k/g)];
if (tips.length !== 3) throw new Error('expected 3 tips, found ' + tips.length);
const hero = html.match(/class="kenburns[^"]*" src="https:\/\/images\.unsplash\.com\/photo-([\w-]+)\?[\s\S]*?alt="([^"]*)"/);
const data = {
  suites: [
    suite('one', 1, 'Sailor One', 5, 2, null, 's1.sp3', 'images/one/terrace-pool.jpg'),
    suite('two', 2, 'Sailor Two', 2, 1, 25, 's2.sp3', 'images/two/balcony-view.jpg'),
    suite('three', 3, 'Sailor Three', 3, 1, 35, 's3.sp3', 'images/three/balcony-pool.jpg'),
  ],
  guide: [
    tip(1, 'boat_excursion', tips[0][1], tips[0][2]), tip(2, 'beach', tips[1][1], tips[1][2]), tip(3, 'dining', tips[2][1], tips[2][2]),
    ...LOCS.map(l => ({ id: `place-${l.pin}`, category: cats[l.pin], title_en: l.en[0], title_el: l.el[0], distance_label: l.en[1], distance_label_el: l.el[1], description_en: '', description_el: '', image: null, featured: 0, sort_order: 10 + l.pin })),
  ],
  heroGallery: [{ ...img(hero[1]), altEn: hero[2], altEl: 'Πεύκα και τιρκουάζ νερά από ψηλά' }],
  areaGallery: gallery('shore'),
};
writeFileSync(new URL('../src/seed-data.json', import.meta.url), JSON.stringify(data, null, 1) + '\n');
console.log(`Saved ${data.suites.length} suites, ${data.guide.length} guide entries, ${data.areaGallery.length + data.suites.reduce((n, s) => n + s.gallery.length, 0)} photos.`);

import data from './seed-data.json';
import { bumpVersion, nowIso, todayAthens, type AppEnv } from './lib.ts';

const HI = { en: 'Hello {name},', el: 'Γεια σας {name},' };
// Message templates. A line whose {token} has no value yet is left out when the message is written.
const TEMPLATES = {
  quote: {
    en: `${HI.en}\n\nGood news: {suite} is free for your dates.\n\nArrival: {checkin}\nDeparture: {checkout} ({nights} nights)\nGuests: {guests}\nTotal: {total}\n\nTo hold the dates we ask for a deposit of {deposit}. The rest is paid when you arrive.\n\nBank transfer to:\nIBAN: {iban}\nName: {holder}\nReference: {code}\n\nSend us a message once it's done and we'll confirm straight away.\n\nWarm regards,\nSailor, Vourvourou`,
    el: `${HI.el}\n\nΚαλά νέα: το {suite} είναι ελεύθερο για τις ημερομηνίες σας.\n\nΆφιξη: {checkin}\nΑναχώρηση: {checkout} ({nights} βράδια)\nΆτομα: {guests}\nΣύνολο: {total}\n\nΓια να κρατήσουμε τις ημερομηνίες ζητάμε προκαταβολή {deposit}. Το υπόλοιπο πληρώνεται κατά την άφιξη.\n\nΚατάθεση στον λογαριασμό:\nIBAN: {iban}\nΔικαιούχος: {holder}\nΑιτιολογία: {code}\n\nΣτείλτε μας ένα μήνυμα μόλις γίνει και θα σας επιβεβαιώσουμε αμέσως.\n\nΜε εκτίμηση,\nSailor, Βουρβουρού`,
  },
  alternatives: {
    en: `${HI.en}\n\nThank you for thinking of us. Unfortunately {checkin} to {checkout} is already taken.\n\nWe could offer you these dates instead: {dates}\n\nWould any of them suit you? We're happy to look at others too.\n\nWarm regards,\nSailor, Vourvourou`,
    el: `${HI.el}\n\nΣας ευχαριστούμε που μας σκεφτήκατε. Δυστυχώς οι ημερομηνίες {checkin} έως {checkout} είναι ήδη κλεισμένες.\n\nΘα μπορούσαμε να σας προτείνουμε: {dates}\n\nΣας βολεύει κάτι από αυτά; Μπορούμε να δούμε και άλλες ημερομηνίες.\n\nΜε εκτίμηση,\nSailor, Βουρβουρού`,
  },
  arrival: {
    en: `${HI.en}\n\nWe're looking forward to welcoming you to {suite} on {checkin}.\n\nCheck-in: {checkInTime}\nMap: {maps}\n{directions}\nWi-Fi: {wifi}\n\nLet us know roughly what time you'll arrive.\n\nSee you soon,\nSailor, Vourvourou`,
    el: `${HI.el}\n\nΣας περιμένουμε στο {suite} στις {checkin}.\n\nCheck-in: {checkInTime}\nΧάρτης: {maps}\n{directions}\nWi-Fi: {wifi}\n\nΠείτε μας περίπου τι ώρα θα φτάσετε.\n\nΤα λέμε σύντομα,\nSailor, Βουρβουρού`,
  },
  review: {
    en: `${HI.en}\n\nThank you for staying with us. It was a pleasure having you at Sailor.\n\nIf you have a minute, a short Google review would help us a lot:\n{reviewUrl}\n\nWe hope to see you again in Vourvourou.\n\nWarm regards,\nSailor`,
    el: `${HI.el}\n\nΣας ευχαριστούμε για τη διαμονή σας. Ήταν χαρά μας που σας φιλοξενήσαμε στο Sailor.\n\nΑν έχετε ένα λεπτό, μια σύντομη κριτική στο Google θα μας βοηθούσε πολύ:\n{reviewUrl}\n\nΕλπίζουμε να σας ξαναδούμε στη Βουρβουρού.\n\nΜε εκτίμηση,\nSailor`,
  },
};

const PUBLIC = {
  seasonBanner: { enabled: false, textEn: '', textEl: '' },
  directBookingPerkEn: 'Welcome basket on arrival', directBookingPerkEl: 'Καλάθι καλωσορίσματος',
  showManualBlocksOnSite: false, checkInTime: '15:00–18:00', checkOutTime: '11:00', poolHours: '', seasonOpenDates: { start: '05-01', end: '10-31' },
  phone: '306945188048', phone2: '306946456745', whatsappNumber: '306945188048', email: '', googleMapsUrl: '', googleReviewUrl: '', instagramUrl: '',
  seoEn: { title: 'Sailor · Vourvourou', description: 'Three bright suites with balconies over a quiet pool, a short walk above the calmest bay in Halkidiki.' },
  seoEl: { title: 'Sailor · Βουρβουρού', description: 'Τρεις φωτεινές σουίτες με μπαλκόνι πάνω από μια ήσυχη πισίνα, λίγα λεπτά με τα πόδια πάνω από τον πιο ήρεμο κόλπο της Χαλκιδικής.' },
  heroGallery: data.heroGallery, areaGallery: data.areaGallery,
};
const PRIVATE = { ibanDetails: '', bankAccountHolder: '', depositPercent: 30, wifiNote: '', arrivalDirectionsEn: '', arrivalDirectionsEl: '', defaultWhatsAppTemplates: TEMPLATES };

const SEASONS: [string, string, string][] = [['Μάιος', '05-01', '06-01'], ['Ιούνιος', '06-01', '07-01'], ['Ιούλιος & Αύγουστος', '07-01', '09-01'], ['Σεπτέμβριος', '09-01', '10-01'], ['Οκτώβριος', '10-01', '11-01']];

/** Fills only what is empty, so running it again never touches the owner's edits. */
export async function seed(env: AppEnv) {
  const now = nowIso(), db = env.DB;
  const [suites, rates, guide, settings] = await db.batch<{ n: number; pub: string; priv: string }>([
    db.prepare('SELECT COUNT(*) AS n FROM suites'), db.prepare('SELECT COUNT(*) AS n FROM seasonal_rates'), db.prepare('SELECT COUNT(*) AS n FROM local_guide'),
    db.prepare('SELECT public_settings_json AS pub, private_host_json AS priv FROM site_settings WHERE id = 1'),
  ]);
  const insert = (table: string, row: Record<string, unknown>) => {
    const cols = Object.keys(row);
    return db.prepare(`INSERT INTO ${table} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`).bind(...Object.values(row));
  };
  const work: D1PreparedStatement[] = [];
  const added = { suites: 0, rates: 0, guide: 0 };
  if (!suites!.results[0]!.n) {
    for (const { amenities, cover_image, gallery, ...s } of data.suites) {
      work.push(insert('suites', { ...s, amenities_json: JSON.stringify(amenities), cover_image_json: JSON.stringify(cover_image), gallery_json: JSON.stringify(gallery), updated_at: now }));
      added.suites++;
    }
    if (!rates!.results[0]!.n) {
      const [y, m] = todayAthens().split('-').map(Number) as [number, number];
      const year = m > 10 ? y + 1 : y;
      // Seasons arrive without prices: real ones have to come from the owner, and 0 means "ask us" on the site.
      for (const s of data.suites) for (const [label, a, b] of SEASONS) {
        work.push(insert('seasonal_rates', { id: `${s.id}-${year}-${a}`, suite_id: s.id, label, start_date: `${year}-${a}`, end_date: `${year}-${b}`, nightly_price_eur: 0, min_nights: 3, updated_at: now }));
        added.rates++;
      }
    }
  }
  if (!guide!.results[0]!.n) for (const { image, ...g } of data.guide) {
    work.push(insert('local_guide', { ...g, image_json: image ? JSON.stringify(image) : null, updated_at: now }));
    added.guide++;
  }
  const cur = settings!.results[0];
  work.push(db.prepare('UPDATE site_settings SET public_settings_json = ?, private_host_json = ? WHERE id = 1')
    .bind(JSON.stringify({ ...PUBLIC, ...JSON.parse(cur?.pub ?? '{}') }), JSON.stringify({ ...PRIVATE, ...JSON.parse(cur?.priv ?? '{}') })));
  await db.batch([...work, bumpVersion(db)]);
  return added;
}

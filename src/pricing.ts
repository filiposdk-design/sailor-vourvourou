// Pure stay maths, shared by the public estimate and the request form. No I/O, so it is unit-tested directly.
export interface Rate { suite_id: string; start_date: string; end_date: string; nightly_price_eur: number; min_nights: number }
export interface PricedSuite { id: string; max_guests: number; base_price_eur: number; default_min_nights: number }
export interface Range { suite_id: string; start_date: string; end_date: string }
export interface Segment { from: string; to: string; nights: number; price: number }
export type Problem = 'capacity' | 'min_nights' | 'closed' | 'unavailable';
export interface Estimate { suiteId: string; nights: number; minNights: number; total: number | null; breakdown: Segment[]; problems: Problem[] }

const DAY = 864e5;
const ms = (d: string) => Date.parse(d + 'T00:00:00Z');
export const addDays = (d: string, n: number) => new Date(ms(d) + n * DAY).toISOString().slice(0, 10);
export const nightsBetween = (a: string, b: string) => Math.round((ms(b) - ms(a)) / DAY);
/** Half-open overlap: a stay that ends on the 10th never clashes with one that starts on the 10th. */
export const overlaps = (aStart: string, aEnd: string, bStart: string, bEnd: string) => aStart < bEnd && bStart < aEnd;

/** Is this night inside the open season? `open` holds inclusive 'MM-DD' limits. */
export function inSeason(night: string, open: { start: string; end: string }) {
  const md = night.slice(5);
  return open.start <= open.end ? md >= open.start && md <= open.end : md >= open.start || md <= open.end;
}

export function estimateStay(suite: PricedSuite, rates: Rate[], blocked: Range[], open: { start: string; end: string }, checkIn: string, checkOut: string, guests: number): Estimate {
  const nights = nightsBetween(checkIn, checkOut);
  const mine = rates.filter(r => r.suite_id === suite.id);
  const rateFor = (n: string) => mine.find(r => r.start_date <= n && n < r.end_date);
  const minNights = rateFor(checkIn)?.min_nights ?? suite.default_min_nights;
  const problems: Problem[] = [];
  const breakdown: Segment[] = [];
  let priced = true, closed = false;
  for (let i = 0; i < nights; i++) {
    const night = addDays(checkIn, i);
    if (!inSeason(night, open)) closed = true;
    // A season without a price falls back to the suite's base price; 0 there too means "ask the owners".
    const price = rateFor(night)?.nightly_price_eur || suite.base_price_eur;
    if (!price) priced = false;
    const last = breakdown[breakdown.length - 1];
    if (last && last.price === price) { last.nights++; last.to = addDays(night, 1); }
    else breakdown.push({ from: night, to: addDays(night, 1), nights: 1, price });
  }
  if (guests > suite.max_guests) problems.push('capacity');
  if (nights < minNights) problems.push('min_nights');
  if (closed) problems.push('closed');
  if (blocked.some(b => b.suite_id === suite.id && overlaps(checkIn, checkOut, b.start_date, b.end_date))) problems.push('unavailable');
  return { suiteId: suite.id, nights, minNights, total: priced ? breakdown.reduce((s, x) => s + x.nights * x.price, 0) : null, breakdown: priced ? breakdown : [], problems };
}

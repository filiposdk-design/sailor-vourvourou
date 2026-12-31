import test from 'node:test';
import assert from 'node:assert/strict';
import { estimateStay, inSeason, overlaps, nightsBetween } from '../src/pricing.ts';
const suite = { id: 'one', max_guests: 5, base_price_eur: 0, default_min_nights: 3 };
const open = { start: '05-01', end: '10-31' };
const rate = (a, b, p, m = 3) => ({ suite_id: 'one', start_date: a, end_date: b, nightly_price_eur: p, min_nights: m });
const rates = [rate('2027-06-01', '2027-07-01', 100), rate('2027-07-01', '2027-09-01', 150, 5)];
const run = (a, b, o = {}) => estimateStay({ ...suite, ...o.suite }, o.rates ?? rates, o.blocked ?? [], open, a, b, o.guests ?? 2);

test('a stay across two seasons adds each night at its own price', () => {
  const e = run('2027-06-28', '2027-07-03');
  assert.equal(e.total, 3 * 100 + 2 * 150);
  assert.deepEqual(e.breakdown.map(b => [b.from, b.to, b.nights]), [['2027-06-28', '2027-07-01', 3], ['2027-07-01', '2027-07-03', 2]]);
  assert.deepEqual(e.problems, []);
});
test('minimum nights come from the season of arrival', () => {
  assert.deepEqual(run('2027-07-10', '2027-07-14').problems, ['min_nights']);
  assert.equal(run('2027-07-10', '2027-07-14').minNights, 5);
});
test('no price anywhere gives no total, never zero', () => {
  const e = run('2027-06-10', '2027-06-13', { rates: [rate('2027-06-01', '2027-07-01', 0)] });
  assert.equal(e.total, null); assert.deepEqual(e.breakdown, []);
});
test('one unpriced night makes the whole stay unpriced', () => assert.equal(run('2027-05-30', '2027-06-03').total, null));
test('nights without a season use the base price', () => assert.equal(run('2027-05-10', '2027-05-13', { suite: { base_price_eur: 80 } }).total, 240));
test('check-out day is free for the next arrival', () => {
  const blocked = [{ suite_id: 'one', start_date: '2027-06-10', end_date: '2027-06-15' }];
  assert.deepEqual(run('2027-06-15', '2027-06-18', { blocked }).problems, []);
  assert.deepEqual(run('2027-06-07', '2027-06-10', { blocked }).problems, []);
  assert.deepEqual(run('2027-06-14', '2027-06-18', { blocked }).problems, ['unavailable']);
  assert.equal(overlaps('2027-06-01', '2027-06-05', '2027-06-05', '2027-06-08'), false);
});
test('season limits are inclusive and checked per night', () => {
  assert.equal(inSeason('2027-10-31', open), true); assert.equal(inSeason('2027-11-01', open), false);
  assert.deepEqual(run('2027-10-29', '2027-11-01', { suite: { base_price_eur: 80 } }).problems, []);
  assert.deepEqual(run('2027-10-30', '2027-11-02', { suite: { base_price_eur: 80 } }).problems, ['closed']);
});
test('nights survive clock changes', () => assert.equal(nightsBetween('2027-03-27', '2027-03-29'), 2));
test('too many guests is reported', () => assert.deepEqual(run('2027-06-10', '2027-06-13', { guests: 6 }).problems, ['capacity']));

// Day keys on nights when the clock changes. Runs in its own process with a
// US time zone, because the main tests run wherever the machine happens to be.
process.env.TZ = 'America/Chicago';

import { test } from 'node:test';
import assert from 'node:assert/strict';

const D = await import('../js/dates.js');

test('this file really runs in a zone with daylight saving', () => {
  assert.equal(new Date(2027, 0, 15, 12).getTimezoneOffset(), 360);
  assert.equal(new Date(2027, 6, 15, 12).getTimezoneOffset(), 300);
});

test('the day rolls over at 3am on the clock, also when the clock changes', () => {
  // Spring forward: 2027-03-14, 02:00 becomes 03:00.
  assert.equal(D.dayKey(new Date(2027, 2, 14, 1, 59)), '2027-03-13');
  assert.equal(D.dayKey(new Date(2027, 2, 14, 3, 0)), '2027-03-14');
  assert.equal(D.dayKey(new Date(2027, 2, 14, 3, 30)), '2027-03-14');
  // Fall back: 2027-11-07, 02:00 becomes 01:00.
  assert.equal(D.dayKey(new Date(2027, 10, 7, 0, 30)), '2027-11-06');
  assert.equal(D.dayKey(new Date(2027, 10, 7, 2, 59)), '2027-11-06');
  assert.equal(D.dayKey(new Date(2027, 10, 7, 3, 0)), '2027-11-07');
  // Ordinary nights.
  assert.equal(D.dayKey(new Date(2027, 5, 10, 2, 59)), '2027-06-09');
  assert.equal(D.dayKey(new Date(2027, 5, 10, 3, 0)), '2027-06-10');
  assert.equal(D.dayKey(new Date(2027, 0, 1, 1, 0)), '2026-12-31');
});

test('day arithmetic is unaffected by the clock change', () => {
  assert.equal(D.addDays('2027-03-13', 1), '2027-03-14');
  assert.equal(D.addDays('2027-03-14', 1), '2027-03-15');
  assert.equal(D.diffDays('2027-03-13', '2027-03-15'), 2);
  assert.equal(D.addDays('2027-11-06', 2), '2027-11-08');
  assert.equal(D.diffDays('2027-11-06', '2027-11-08'), 2);
  assert.deepEqual(D.lastDays('2027-03-15', 3), ['2027-03-13', '2027-03-14', '2027-03-15']);
});

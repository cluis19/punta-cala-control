import test from 'node:test';
import assert from 'node:assert/strict';
import { groupByHour, instantFromLocal, localDate, addDays } from '../../src/lib/time.ts';

const TZ = 'Europe/Madrid';

test('local 20:00 in Madrid is 19:00Z in winter and 18:00Z after the spring change', () => {
  assert.equal(instantFromLocal('2027-01-16', '20:00', TZ), '2027-01-16T19:00:00.000Z');
  assert.equal(instantFromLocal('2027-03-28', '20:00', TZ), '2027-03-28T18:00:00.000Z');
});

test('instant on the day clocks change maps back to the same local time', () => {
  const iso = instantFromLocal('2027-10-31', '13:30', TZ); // autumn change day
  assert.equal(localDate(iso, TZ), '2027-10-31');
});

test('slots are grouped by local hour, last lunch slot 16:20', () => {
  const slots = ['13:30', '13:40', '14:00', '16:20'].map(t => ({ slot_at: instantFromLocal('2027-01-16', t, TZ) }));
  const g = groupByHour(slots, TZ);
  assert.deepEqual(g.map(x => x.hour), ['13', '14', '16']);
  assert.deepEqual(g[2].times.map(t => t.label), ['16:20']);
});

test('addDays crosses month ends', () => { assert.equal(addDays('2027-01-31', 1), '2027-02-01'); });

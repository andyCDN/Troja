'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { updateArchive } = require('../scripts/research-archive.cjs');

const fixture = { h: 2, a: 10, date: '2026-12-16', time: '19:00' };
const result = { ...fixture, venue: '(2-0, 0-2, 0-0, 0-1)', hg: 2, ag: 3 };
const forecasts = {
  base: [0.4, 0.1, 0.2, 0.3], candidate: [0.3, 0.1, 0.1, 0.5],
  teamHome: [0.5, 0.2, 0.1, 0.2], ensemble: [0.6, 0.1, 0.1, 0.2], six: [0.25, 0.25, 0.25, 0.25],
};
const before = '2026-12-16T17:59:59.999Z';
const after = '2026-12-16T21:30:00Z';
const save = (previous, at, game = fixture, p = forecasts) =>
  updateArchive(previous, { games: [game], recentResults: [] }, [p], at, 'v1');
const settle = (previous, g = result, version = 'v1') =>
  updateArchive(previous, { games: [], recentResults: [g] }, [], after, version);

test('only a genuine fixture strictly ahead of the Stockholm clock can get a forecast', () => {
  const summer = { ...fixture, date: '2026-09-24' };
  assert.ok(save(null, before).records['2-10']);
  assert.ok(save(null, '2026-09-24T16:59:59Z', summer).records['2-10']);
  assert.deepEqual(save(null, '2026-09-24T17:00:00Z', summer).records, {});
  assert.deepEqual(save(null, '2026-12-16T18:00:00Z').records, {});
  for (const change of [{ time: '' }, { time: '25:00' }, { dateInferred: true },
    { date: '2027-02-29' }, { date: '2027-03-28', time: '02:30' },
    { date: '2027-10-31', time: '02:30' }]) {
    assert.deepEqual(save(null, before, { ...fixture, ...change }).records, {});
  }
});

test('freeze the last pre-game snapshot, recalculate corrected outcomes and clear retractions', () => {
  const early = save(null, '2026-12-12T10:00:00Z');
  const p = { ...forecasts, candidate: [0, 0, 1, 0] };
  const final = save(early, before, fixture, p);
  const frozen = save(final, after);
  assert.deepEqual(frozen, final);
  const settled = settle(frozen);
  const record = settled.records['2-10'];
  assert.equal(record.at, before);
  assert.deepEqual(record.probabilities, p);
  assert.equal(record.actual, 2); // away OT win, one point for the home team
  assert.equal(settle(settled, { ...result, venue: '(1-0, 2-1, 0-1)', hg: 3, ag: 2 })
    .records['2-10'].actual, 0);
  assert.equal(settle(settled, { ...result, venue: '' }).records['2-10'].actual, null);
  assert.deepEqual(save(settled, after), final);
  assert.equal(record.actual, 2);
});

test('no backfill after a game or reuse across reschedules, versions or corrupted forecasts', () => {
  const old = save(null, before);
  assert.deepEqual(settle(null).records, {});
  assert.deepEqual(settle(old, result, 'v2').records, {});
  assert.deepEqual(settle(old, { ...result, time: '19:30' }).records, {});
  assert.deepEqual(settle(old, { ...result, date: '2026-12-17' }).records, {});
  const postponed = save(old, after, { ...fixture, date: '2026-12-17' });
  assert.equal(postponed.records['2-10'].at, after);
  for (const change of [{ at: after }, { h: 1 }, { at: 'invalid' },
    { probabilities: { ...forecasts, ensemble: [1, -1, 1, 0] } }]) {
    const records = { '2-10': { ...old.records['2-10'], ...change } };
    assert.deepEqual(settle({ version: 'v1', records }).records, {});
  }
});

test('require aligned and complete data at the forecast timestamp', () => {
  const south = { games: [fixture], recentResults: [], updatedAt: after };
  assert.deepEqual(updateArchive(null, south, [forecasts], before, 'v1').records, {});
  assert.throws(() => updateArchive(null, south, [], before, 'v1'), /fixture count/);
  assert.throws(() => save(null, before, fixture, { ...forecasts, base: [0, 0, 0, 0] }),
    /Invalid research probabilities/);
});

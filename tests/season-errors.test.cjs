'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { savedErrors } = require('../scripts/season-errors.cjs');

const game = {h: 2, a: 10, date: '2026-12-16', time: '19:00',
  venue: '(2-0, 0-2, 0-0, 0-1)', hg: 2, ag: 3};
const record = {h: 2, a: 10, date: game.date, time: game.time, at: '2026-12-16T17:59:59Z',
  p: [0.5, 0, 0.5, 0], ensemble: [0, 0, 1, 0], actual: 0};
function compare(change = {}, result = game) {
  return savedErrors({recentResults: [result], updatedAt: '2026-12-16T21:00:00Z'},
    {matchArchive: {records: {'2-10': {...record, ...change}}}});
}

test('recompute a corrected overtime result and reverse both probabilities and outcome for Troja away', () => {
  const {all, troja, season} = compare();
  assert.equal(all.base.n, 1);
  assert.equal(all.base.mae, 1);
  assert.equal(all.base.bias, 1);
  assert.equal(troja.base.bias, -1);
  assert.equal(troja.base.log, Math.log(2));
  assert.equal(troja.base.brier, 0.5);
  assert.equal(troja.ensemble.mae, 0);
  assert.equal(troja.ensemble.accuracy, 1);
  assert.deepEqual(record.p, [0.5, 0, 0.5, 0]);
  assert.equal(season, null);
});

test('the Troja subset excludes other teams while all scores use the home perspective', () => {
  const troja = {...game, h: 10, a: 2}, other = {...game, h: 5, a: 3};
  const archive = {matchArchive: {records: {
    '10-2': {...record, h: 10, a: 2}, '5-3': {...record, h: 5, a: 3, p: [0, 0, 0, 1]}
  }}};
  const result = savedErrors({recentResults: [troja, other]}, archive);
  assert.equal(result.all.base.n, 2);
  assert.equal(result.all.base.bias, 0);
  assert.equal(result.troja.base.n, 1);
  assert.equal(result.troja.base.bias, 1);
});

test('reject reschedules, missing periods, late forecasts and malformed probabilities', () => {
  for (const change of [{at: '2026-12-16T18:00:00Z'}, {at: 'bad'}, {time: '19:15'},
    {sourceAt: '2026-12-16T19:00:00+01:00'}, {date: '2026-12-15'}, {a: 7}]) {
    const {all, troja} = compare(change);
    assert.equal(all.base.n, 0);
    assert.equal(all.ensemble.n, 0);
    assert.equal(troja.base.bias, null);
  }
  assert.equal(compare({}, {...game, venue: ''}).all.base.n, 0);
  assert.equal(compare({ensemble: [1, 0, 1, 0]}).all.ensemble.n, 0);
  assert.equal(compare({ensemble: null}).all.base.n, 1);
  assert.equal(savedErrors({recentResults: [game]}, null).all.base.mae, null);
});

test('only pre-final snapshots are scored and old power rankings are never treated as predictions', () => {
  // Synthetic double round robin for a tied table. Every home team wins 1–0.
  const teams = Array.from({length: 20}, (_, i) => ({i, rank: i + 1, gp: 38, pts: 57}));
  const recentResults = teams.flatMap(({i: h}) => teams.filter(t => t.i !== h).map(({i: a}) =>
    ({h, a, date: '2027-02-27', time: '16:00', hg: 1, ag: 0, venue: '(1-0, 0-0, 0-0)'})));
  const data = {teams, played: 380, games: [], recentResults, updatedAt: '2027-02-27T18:00:00Z'};
  const row = {played: 0, mean: 58, powerRank: 3, at: '2026-09-01T10:00:00Z', top10: .5};
  const archive = {history: [row, {...row, played: 370, meanRank: 9.5, at: '2027-02-27T14:00:00Z'},
    {...row, at: '2027-02-27T15:00:00Z'}, {...row, played: 380}, {...row, trojaPlayed: 38}]};
  const {season} = savedErrors(data, archive);
  assert.equal(season.actualPoints, 57);
  assert.equal(season.actualRank, 11);
  assert.deepEqual(season.snapshots.map(s => s.rankError), [null, -1.5]);
  assert.equal(season.snapshots[0].pointsError, 1);
  assert.equal(season.snapshots[0].top10Brier, .25);
  assert.equal(savedErrors({...data, played: 379}, archive).season, null);
  assert.equal(savedErrors({...data, games: [game]}, archive).season, null);
  teams[10].rank = 1;
  assert.equal(savedErrors(data, archive).season, null);
});

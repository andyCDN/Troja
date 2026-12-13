'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {promotion} = require('../scripts/feedback-promotion.cjs');

// Synthetic leagues with the same team indices and balanced match histories.
const teams = Array.from({length: 12}, (_, i) => ({i, pts: i === 10 ? 36 : 33, gd: 0, gp: 22}));
const recentResults = teams.flatMap(({i: h}) => teams.filter(t => t.i !== h).map(({i: a}) =>
  ({h, a, hg: 3, ag: 2, date: '2027-02-25', venue: '(1-0,1-1,1-1)'})));
const complete = {asOf: '2027-02-28', teams, recentResults, games: []};
const zero = teams.map(() => 0);
const boost = teams.map(t => t.i === 10 ? .1 : 0);

test('zero adjustments reproduce the original seeded bracket', () => {
  const result = promotion(complete, complete, zero, zero, 800);
  assert.equal(result.n, 800);
  assert.equal(result.qualification, 1);
  assert.deepEqual(result.counts, [800, 438, 277, 162, 86]);
  assert.deepEqual(result.probabilities, result.counts.map(c => c / result.n));
});

test('both leagues’ corrections continue into the playoffs after regular play ends', () => {
  const south = promotion(complete, complete, boost, zero, 800);
  const north = promotion(complete, complete, zero, zero.map(() => .1), 800);
  assert.ok(south.counts[1] > 438);
  assert.ok(south.counts[4] > 86);
  assert.ok(north.counts[4] < 86);
  assert.equal(south.qualification, 1);
});

test('corrections affect qualification when Troja must win the last game at home or away', () => {
  const table = teams.map(t => ({...t, pts: t.i < 9 ? 38 : t.i === 9 ? 33 : t.i === 10 ? 32 : 28}));
  for (const [h, a] of [[10, 9], [9, 10]]) {
    const data = {...complete, teams: table, games: [{h, a, date: '2027-03-01'}]};
    const low = promotion(data, complete, boost.map(x => -x), zero, 1000);
    const high = promotion(data, complete, boost, zero, 1000);
    assert.ok(high.qualification > low.qualification);
    assert.ok(high.probabilities[0] <= high.qualification);
  }
  assert.equal(table[10].pts, 32);
});

test('reject missing corrections and invalid sampling inputs', () => {
  assert.throws(() => promotion(complete, complete, zero, [], 10), /correction/);
  assert.throws(() => promotion(complete, complete, zero.map(() => NaN), zero, 10), /correction/);
  assert.throws(() => promotion(complete, complete, zero, zero, 0), /simulation count/);
  assert.throws(() => promotion(complete, {...complete, recentResults: []}, zero, zero), /regulation/);
});

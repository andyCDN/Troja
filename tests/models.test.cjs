'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {BASE, ENSEMBLE, score, validate, predictor, research, liveScores} =
  require('../scripts/model-research.cjs');
const calibration = require('../data/calibration-ensemble.json');
const train = require('../data/history-18270.json');
const held = require('../data/history-18271.json');
const close = (x, y) => assert.ok(Math.abs(x - y) < 1e-10, `${x} differs from ${y}`);

test('four-outcome scoring grants half credit for a tied win forecast', () => {
  const p = [.25, .25, .25, .25];
  const s = score([{p, y: 1}]);
  close(s.log, Math.log(4));
  assert.equal(s.brier, .75);
  assert.equal(s.mae, .5);
  assert.equal(s.accuracy, .5);
  assert.equal(score([{p: [.25, .24999999999999994, .25, .25], y: 3}]).accuracy, .5);
  assert.deepEqual(s.bins[5], {n: 1, forecast: .5, actual: 1});
  assert.equal(score([]).log, null);
  assert.throws(() => score([{p, y: 4}]), /Invalid/);
  assert.throws(() => score([{p: [1, 0, 0, .1], y: 0}]), /Invalid/);
});

test('validation uses five verified prior games and freezes ratings for the day', () => {
  const teams = [{i: 0}, {i: 1}];
  const past = Array.from({length: 5}, (_, i) => ({
    h: 0, a: 1, hg: 2, ag: 1, venue: '(1-0, 0-1, 1-0)', date: '2025-10-0' + (i + 1),
  }));
  const invalid = {...past[0], venue: ''};
  const date = '2025-10-06';
  const first = {...past[0], date, time: '12:00', hg: 9, venue: '(4-1, 2-0, 3-0)'};
  const second = {...past[0], date, time: '19:00', h: 1, a: 0};
  const opts = [BASE, ENSEMBLE];
  const input = {teams, recentResults: [second, invalid, ...past, first]};
  const scores = validate(input, opts);
  for (const [i, opt] of opts.entries()) {
    const predict = predictor({teams, recentResults: past}, date, opt);
    const expected = score([first, second].map(g => ({p: predict(g), y: 0})));
    assert.deepEqual(scores[i], {params: opt, ...expected});
  }
});

test('historical holdout matches calibration and the next away game uses Troja points', () => {
  const away = {date: '2025-11-16', time: '14:00', h: 2, a: 10};
  const south = {...held, series: 'south', asOf: '2025-11-15', season: '2025/26',
    recentResults: held.recentResults.filter(g => g.date < '2025-11-15'),
    games: [{...away, h: 10, a: 7, time: '19:00'}, {...away, a: 1, time: '12:00'}, away]};
  const {report} = research(train, held, south, {...south, series: 'north'});
  const {training, next} = report;
  assert.equal(training.grid, 49);
  assert.equal(training.best.params.home, 0);
  assert.ok(training.homeBest.params.home > 0);
  const historical = report.held.find(h => h.series === calibration.testSeries);
  assert.deepEqual(historical.scores.map(s => s.n), [324, 324, 324, 324, 324]);
  // Compare proper scores. Legacy accuracy counted some floating-point ties as away wins.
  for (const [i, reference] of [[0, calibration.components[0].metrics], [3, calibration.test]]) {
    const s = historical.scores[i];
    close(s.log, reference.log4);
    close(s.brier, reference.brier4);
    assert.equal(s.bins.reduce((sum, bin) => sum + bin.n, 0), s.n);
  }
  assert.equal(next.home, away.h);
  assert.equal(next.away, away.a);
  assert.equal(next.time, away.time);
  for (const [i, model] of report.models.entries()) {
    const p = predictor(south, south.asOf, historical.scores[i].params)(away);
    assert.deepEqual(next[model], [...p].reverse());
  }
});

test('live evaluation scores settled games only and retains the latest six for Troja', () => {
  const p = [1, 0, 0, 0];
  const probabilities = {base: p, candidate: p, teamHome: p, ensemble: p, six: p};
  const records = {'10-9': {h: 10, a: 9, actual: null}, '3-2': {h: 3, a: 2, actual: 0, probabilities}};
  for (let h = 8; h > 0; h--) {
    records[h + '-10'] = {h, a: 10, date: '2025-10-0' + h, actual: 0, probabilities};
  }
  const live = liveScores({records});
  assert.equal(live.saved, 10);
  assert.deepEqual(live.scores.map(s => s.n), [9, 9, 9, 9, 9]);
  assert.deepEqual(live.troja.map(r => r.h), [3, 4, 5, 6, 7, 8]);
});

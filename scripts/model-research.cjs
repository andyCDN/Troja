'use strict';

const fs = require('node:fs');
const {createHash} = require('node:crypto');
const {regulation, fitStrength, goalParams} = require('./model-v05.js');
const {makeComponents, componentProb, mixProb} = require('./ensemble.js');
const {updateArchive} = require('./research-archive.cjs');
const {researchKey, keys: MODELS} = require('../research.js');
const calibration = require('../data/calibration-ensemble.json');

const TROJA = 10;
const BASE = {days: 90, prior: 2, home: 0, mix: 1};
const ENSEMBLE = {ensemble: true};
// Pre-specified sensitivity check from the original form analysis, never chosen on test data.
const SIX = {half: 6, prior: 2, home: 0, mix: 1};
const chronological = (a, b) => a.date.localeCompare(b.date) || (a.time || '').localeCompare(b.time || '');
const fixture = g => g.h + '-' + g.a;

function fit(data, date, opt) {
  const params = {halfLife: opt.days, matchHalfLife: opt.half, prior: opt.prior, homePrior: opt.home};
  const fast = fitStrength(data, date, params);
  if (opt.mix === 1) return fast;
  const slow = fitStrength(data, date, {...params, halfLife: BASE.days, matchHalfLife: null});
  for (const key of ['attack', 'defence']) {
    fast[key] = fast[key].map((v, i) => slow[key][i] * (v / slow[key][i]) ** opt.mix);
  }
  return fast;
}

function predictor(data, date, opt) {
  if (opt.ensemble) {
    const {chosen, changeOpt} = calibration;
    const parts = makeComponents(data, date, chosen.opt, changeOpt);
    return ({h, a}) => mixProb(parts.map((c, i) => componentProb(c, i, h, a)), chosen.weights);
  }
  const f = fit(data, date, opt);
  return ({h, a}) => goalParams(
    f.baseH * f.attack[h] * f.defence[a] * f.home[h],
    f.baseA * f.attack[a] * f.defence[h] / f.home[h]
  ).p;
}

function expected(p) {
  return 3 * p[0] + 2 * p[1] + p[2];
}

// Outcome indices 0..3 mean 3..0 home points, including OT and shootouts.
function score(observations) {
  const bins = Array.from({length: 10}, () => ({n: 0, p: 0, y: 0}));
  let log = 0, brier = 0, mae = 0, wins = 0;
  for (const {p, y} of observations) {
    if (p.length !== 4 || p.some(x => !Number.isFinite(x) || x < 0 || x > 1) ||
        Math.abs(p.reduce((a, b) => a + b, 0) - 1) > 1e-8 || !Number.isInteger(y) || y < 0 || y > 3) {
      throw Error('Invalid four-outcome observation');
    }
    log -= Math.log(Math.max(1e-12, p[y]));
    brier += p.reduce((s, z, k) => s + (z - Number(k === y)) ** 2, 0);
    mae += Math.abs(expected(p) - (3 - y));
    const win = p[0] + p[1];
    wins += Math.abs(win - .5) < 1e-10 ? .5 : Number((win > .5) === (y < 2));
    const bin = bins[Math.min(9, Math.floor(win * 10))];
    bin.n++;
    bin.p += win;
    bin.y += Number(y < 2);
  }
  const n = observations.length;
  const avg = total => n ? total / n : null;
  return {n, log: avg(log), brier: avg(brier), mae: avg(mae), accuracy: avg(wins),
    bins: bins.map(b => ({n: b.n, forecast: b.n ? b.p / b.n : null, actual: b.n ? b.y / b.n : null}))};
}

// Fit once per match day. Only append that day's results after ALL predictions.
function validate(data, options, expectedHome = null) {
  const byDate = new Map();
  for (const game of [...data.recentResults].sort(chronological)) {
    if (!regulation(game)) continue;
    if (!byDate.has(game.date)) byDate.set(game.date, []);
    byDate.get(game.date).push(game);
  }
  const played = Array(data.teams.length).fill(0);
  const past = {teams: data.teams.map(t => ({i: t.i})), recentResults: []};
  const samples = options.map(() => []);
  for (const [date, today] of byDate) {
    const eligible = today.filter(g => played[g.h] >= 5 && played[g.a] >= 5);
    if (eligible.length) {
      options.forEach((opt, i) => {
        const predict = predictor(past, date, opt);
        for (const g of eligible) {
          const p = predict(g);
          samples[i].push({p, y: regulation(g)[2]});
          if (expectedHome && opt === BASE) expectedHome[fixture(g)] = expected(p);
        }
      });
    }
    for (const g of today) {
      past.recentResults.push(g);
      played[g.h]++;
      played[g.a]++;
    }
  }
  return samples.map((rows, i) => ({params: options[i], ...score(rows)}));
}

function trainModels(train) {
  const grid = [BASE];
  for (const half of [3, 6, 10, 15])
    for (const prior of [2, 6])
      for (const home of [0, 12, 30])
        for (const mix of [.65, 1]) grid.push({half, prior, home, mix});
  const ranked = validate(train, grid).sort((a, b) => a.log - b.log);
  if (!ranked[0].n || train.series !== calibration.trainingSeries) throw Error('Unexpected training data');
  // Select within each family, so the two experiments can never be the same model.
  return {series: train.series, season: '2025/26', grid: grid.length,
    base: ranked.find(x => x.params === BASE),
    best: ranked.find(x => x.params.half && !x.params.home),
    homeBest: ranked.find(x => x.params.home)};
}

function liveScores(archive) {
  const records = Object.values(archive.records);
  const settled = records.filter(r => Number.isInteger(r.actual));
  return {saved: records.length, scores: MODELS.map(k =>
    score(settled.map(r => ({p: r.probabilities[k], y: r.actual})))),
    troja: settled.filter(r => r.h === TROJA || r.a === TROJA).sort(chronological).slice(-6)};
}

function research(train, test, south, north, previous = null) {
  const training = trainModels(train);
  const options = [BASE, training.best.params, training.homeBest.params, ENSEMBLE, SIX];
  const expectedHome = {};
  const held = [test, south, north].map(data => ({
    series: data.series, season: data === test ? '2025/26' : south.season,
    scores: validate(data, options, data === south ? expectedHome : null)
  }));
  const passes = i => held.every(({scores: s}) => s[i].n > 0 &&
    s[i].log < s[0].log && s[i].brier <= s[0].brier);
  const data = {...south, recentResults: [...south.recentResults].sort(chronological)};
  const predict = options.map(opt => predictor(data, south.asOf, opt));
  const forecasts = south.games.map(g => Object.fromEntries(MODELS.map((k, i) => [k, predict[i](g)])));
  const g = south.games.filter(g => g.h === TROJA || g.a === TROJA).sort(chronological)[0];
  const next = g ? {date: g.date, time: g.time, home: g.h, away: g.a} : null;
  if (g) {
    const fixtureForecast = forecasts[south.games.indexOf(g)];
    for (const k of MODELS) next[k] = g.h === TROJA ? fixtureForecast[k] : [...fixtureForecast[k]].reverse();
  }
  const [base, fast, individual] = options.slice(0, 3).map(opt => fit(data, south.asOf, opt));
  const six = fit(data, south.asOf, SIX);
  const weights = {base: base.weights, candidate: fast.weights, six: six.weights};
  const byTeam = south.teams.map((t, i) => ({
    i, attack: fast.attack[i], defence: fast.defence[i],
    power: 100 * fast.attack[i] / fast.defence[i], slowPower: 100 * base.attack[i] / base.defence[i],
    sixPower: 100 * six.attack[i] / six.defence[i], homeFactor: individual.home[i]
  }));
  if (byTeam.some(t => !Object.values(t).every(Number.isFinite))) throw Error('Invalid team estimate');
  const signature = createHash('sha256').update(JSON.stringify([
    'research-v2', south.series, south.season, options, calibration.chosen.opt,
    calibration.chosen.weights, calibration.changeOpt
  ])).digest('hex');
  // Timestamp only after calculating the forecasts. A game already underway cannot enter.
  const at = new Date().toISOString();
  const archive = updateArchive(previous, south, forecasts, at, signature);
  const report = {version: 2, asOf: south.asOf, dataKey: researchKey(south), models: MODELS,
    training, held, pass: passes(1), homePass: passes(2), sixPass: passes(4), next, byTeam, weights, expectedHome,
    live: liveScores(archive),
    method: 'Day-batched walk-forward, five verified previous games per team. ' +
      'Four point outcomes at fitted rates. Training only on 18270. Live evaluation uses pre-faceoff snapshots only.'};
  return {report, archive};
}

if (require.main === module) {
  const read = name => JSON.parse(fs.readFileSync('data/' + name + '.json', 'utf8'));
  const archivePath = 'data/research-archive.json';
  const {report, archive} = research(read('history-18270'), read('history-18271'), read('season'),
    read('north'), fs.existsSync(archivePath) ? read('research-archive') : null);
  fs.writeFileSync(archivePath, JSON.stringify(archive) + '\n');
  fs.writeFileSync('data/model-research.json', JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify({training: report.training.best.params, held: report.held.map(r => ({
    series: r.series, n: r.scores[0].n, log: r.scores.map(s => s.log)
  })), pass: report.pass, homePass: report.homePass, sixPass: report.sixPass, saved: report.live.saved}));
}

module.exports = {BASE, ENSEMBLE, expected, score, validate, predictor, research, liveScores};

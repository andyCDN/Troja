'use strict';

const fs = require('node:fs');
const {fitStrength, goalParams, regulation, strengthDecay} = require('./model-v05.js');
const {expected, score} = require('./model-research.cjs');
const {researchKey} = require('../research.js');
const {updateArchive} = require('./research-archive.cjs');
const {savedErrors} = require('./season-errors.cjs');

const {promotion} = require('./feedback-promotion.cjs');
const {createHash} = require('node:crypto');
const TROJA = 10;
const version = 'feedback-1';
const rule = {step: .01, half: 6, limit: .10};
const clip = x => Math.max(-rule.limit, Math.min(rule.limit, x));
const key = g => g.h + '-' + g.a;
const involvesTroja = r => r.h === TROJA || r.a === TROJA;

// A point above expectation raises the team's log goal rate slightly. Apply the
// opposite update to its opponent. No extra points are added to the standings.
function update(bias, observations) {
  const change = bias.map(() => 0), count = bias.map(() => 0);
  for (const {h, a, p, y} of observations) {
    const residual = (3 - y) - expected(p);
    change[h] += residual;
    change[a] -= residual;
    count[h]++;
    count[a]++;
  }
  return bias.map((b, i) => clip(b * 2 ** (-count[i] / rule.half) + rule.step * change[i]));
}

function rates(bias, g, decay = 1) {
  const rateH = Math.exp((bias[g.h] - bias[g.a]) * decay);
  return {rateH, rateA: 1 / rateH};
}

// Rebuild the state in chronological order, including after a result correction.
// Historical evaluation always uses a fresh replay. In production a genuinely
// archived match forecast supersedes the reconstruction for that game.
function replay(data, records = {}) {
  const days = new Map(), played = data.teams.map(() => 0);
  for (const g of data.recentResults) {
    if (!regulation(g)) continue;
    if (!days.has(g.date)) days.set(g.date, []);
    days.get(g.date).push(g);
  }
  let bias = played.slice();
  const past = {teams: data.teams.map(t => ({i: t.i})), recentResults: []}, observations = [];
  for (const date of [...days.keys()].sort()) {
    const today = days.get(date);
    const f = fitStrength(past, date);
    const batch = [];
    for (const g of today) {
      const {h, a} = g;
      if (played[h] < 5 || played[a] < 5) continue;
      const actual = regulation(g)[2];
      const saved = records[key(g)];
      const {rateH, rateA} = rates(bias, g);
      const lh = f.baseH * f.attack[h] * f.defence[a];
      const la = f.baseA * f.attack[a] * f.defence[h];
      const archived = saved?.actual === actual;
      const p = archived ? saved.probabilities.corrected : goalParams(lh * rateH, la * rateA).p;
      batch.push({h, a, date, p, y: actual, base: goalParams(lh, la).p, archived});
    }
    bias = update(bias, batch);
    observations.push(...batch);
    for (const g of today) {
      past.recentResults.push(g);
      played[g.h]++;
      played[g.a]++;
    }
  }
  return {observations, bias};
}

function fromTroja(row) {
  if (row.h === TROJA) return row;
  return {...row, p: [...row.p].reverse(), y: 3 - row.y,
    base: row.base && [...row.base].reverse()};
}

function metrics(rows) {
  const {n, mae, brier, log, accuracy} = score(rows);
  const errors = rows.map(r => expected(r.p) - (3 - r.y));
  const bias = n ? errors.reduce((a, x) => a + x, 0) / n : null;
  return {n, mae, brier, log, accuracy, bias};
}

function comparison(rows) {
  return {corrected: metrics(rows), base: metrics(rows.map(r => ({p: r.base, y: r.y})))};
}

function trojaErrors(rows) {
  return rows.filter(involvesTroja).map(fromTroja).map(r => ({
    date: r.date, h: r.h, a: r.a, expected: expected(r.p), actual: 3 - r.y
  }));
}

function simulateSeason(south, context) {
  // Use precisely the same 20,000 draws and rate adjustment as manual refresh.
  const source = fs.readFileSync('engine.js', 'utf8');
  return new Function('south', 'context', source + `
    acceptData(south); calculateForm(); fitCurrent();
    if (!modern) throw Error('Insufficient verified regulation scores');
    const simulation = simulate({}, N, false, true, context);
    const wishes = wishScenarios(simulation, false, 10000, 1500, context);
    return {simulation, wishes};
  `)(south, context);
}

function generate(south, north, historicalSouth, analytics, previous) {
  const signature = [version, south.series, south.season, rule.step, rule.half, rule.limit].join('/');
  const old = previous?.archive;
  const settled = updateArchive(old, {...south, games: []}, [], new Date().toISOString(),
    signature, ['corrected']);
  const held = [historicalSouth, south, north].map(d => replay(d).observations);
  const active = replay(south, settled.records);
  const context = {fixtures: south.games.map(g => rates(active.bias, g, strengthDecay(g.date, south.asOf)))};
  const dataKey = researchKey(south);
  const unchanged = previous?.dataKey === dataKey && previous?.archive?.version === signature &&
    JSON.stringify(previous.context) === JSON.stringify(context) && previous.wishes;
  const {simulation, wishes} = unchanged ? previous : simulateSeason(south, context);
  const northKey = createHash('sha256').update(JSON.stringify(north)).digest('hex');
  const playoffs = unchanged && previous.northKey === northKey && previous.promotion
    ? previous.promotion : promotion(south, north, active.bias, replay(north).bias);
  const forecasts = simulation.outcomes.map(counts => ({corrected: counts.map(x => x / simulation.n)}));
  const at = new Date().toISOString();
  const archive = updateArchive(old, south, forecasts, at, signature, ['corrected']);
  const live = Object.values(archive.records).filter(r => Number.isInteger(r.actual))
    .map(r => ({...r, y: r.actual, p: r.probabilities.corrected})).sort((a, b) => a.date.localeCompare(b.date));
  const learning = {n: active.observations.length, archived: active.observations.filter(r => r.archived).length,
    rule, bias: active.bias};
  const cutoff = new Date(Date.parse(south.asOf) - 28*86400000).toISOString().slice(0, 10);
  learning.pastBias = replay({...south, recentResults: south.recentResults.filter(g => g.date < cutoff)}, settled.records).bias;
  const history = previous?.northKey && previous?.archive?.version === signature ? [...(previous.history || [])] : [];
  if (!unchanged || previous.northKey !== northKey || !history.length) {
    const rank = simulation.rank[TROJA];
    history.push({at, promotion: playoffs.probabilities[4], modelVersion: version, played: south.played, trojaPlayed: south.teams[TROJA].gp,
      mean: simulation.sum[TROJA] / simulation.n,
      top6: simulation.rank[TROJA].slice(0, 6).reduce((a,b) => a+b, 0) / simulation.n,
      out: simulation.rank[TROJA].slice(16).reduce((a,b) => a+b, 0) / simulation.n,
      meanRank: rank.reduce((s, n, i) => s + n * (i + 1), 0) / simulation.n,
      top10: rank.slice(0, 10).reduce((a, b) => a + b, 0) / simulation.n});
  }
  const saved = savedErrors(south, analytics);
  const errors = {
    expectedHome: Object.fromEntries(held[1].map(r => [key(r), expected(r.p)])),
    backtest: {all: comparison(held.flat()), troja: comparison(held[1].filter(involvesTroja).map(fromTroja)),
      historicalSouth: comparison(held[0]), south: comparison(held[1]), north: comparison(held[2])},
    troja: trojaErrors(held[1]),
    saved: {all: {...saved.all, corrected: metrics(live)},
      troja: {...saved.troja, corrected: metrics(live.filter(involvesTroja).map(fromTroja))}},
    liveTroja: trojaErrors(live), season: savedErrors(south, {history}).season
  };
  return {version: 1, at, dataKey, northKey, promotion: playoffs, simulation, wishes, context, archive, history, learning, errors};
}

if (require.main === module) {
  const read = name => JSON.parse(fs.readFileSync('data/' + name + '.json', 'utf8'));
  const path = 'data/feedback.json';
  const output = generate(read('season'), read('north'), read('history-18271'), read('analytics'),
    fs.existsSync(path) ? read('feedback') : null);
  fs.writeFileSync(path, JSON.stringify(output) + '\n');
  console.log({learning: output.learning, errors: output.errors.backtest, snapshot: output.history.at(-1)});
}

module.exports = {generate, replay, update, rates, comparison, fromTroja, metrics, rule};

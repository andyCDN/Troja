'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {summary, teamResults, weightShare, researchKey} = require('../research.js');
const {regulation, fitStrength} = require('../scripts/model-v05.js');
const season = require('../data/season.json');
const report = require('../data/feedback.json');

test('roll up both sides of each verified game, including overtime and shootouts', () => {
  for (const t of season.teams) {
    const rows = teamResults(season, t.i, report.errors.expectedHome, regulation);
    assert.ok(rows, 'inconsistent standings for team ' + t.i);
    assert.equal(summary(rows).pts, t.pts);
    assert.equal(summary(rows).gd, t.gd);
  }
  const fixture = {date: '2026-10-04', h: 1, a: 0, hg: 2, ag: 3, venue: '(1-0, 0-1, 1-1, 0-0, 0-1)'};
  const data = {teams: [{gp: 1, gd: 1, pts: 2}], recentResults: [fixture]};
  const rows = teamResults(data, 0, {'1-0': 1.75}, regulation);
  assert.deepEqual(summary(rows), {n: 1, pts: 2, gd: 1, ppg: 2, expected: 1.25});
  assert.equal(summary(teamResults(data, 0, {}, regulation)).expected, null);
  data.teams[0].pts = 3;
  assert.equal(teamResults(data, 0, {}, regulation), null);
  assert.equal(regulation({...fixture, hg: 4, ag: 5}), null);
  assert.equal(regulation({...fixture, venue: ''}), null);
});

test('weight share uses the fitted weights, counts both teams and leaves standings untouched', () => {
  const games = [
    {h: 0, a: 1, date: '2026-10-01'},
    {h: 0, a: 2, date: '2026-10-02'},
    {h: 1, a: 0, date: '2026-10-03'},
  ].map(g => ({...g, hg: 2, ag: 0, venue: '(1-0, 1-0, 0-0)'}));
  const data = {teams: [{}, {}, {}], recentResults: games};
  const original = structuredClone(data);
  const fit = fitStrength(data, games.at(-1).date, {matchHalfLife: 1.5, prior: 2});
  assert.equal(fit.weights['0-1'], .5); // (two later games + one later game) / 2
  assert.equal(fit.weights['1-0'], 1);
  const rows = [{key: '0-1'}, {key: '1-0'}];
  assert.equal(weightShare(rows, 1, fit.weights), 1 / 3);
  assert.equal(weightShare(rows, 1, {}), null);
  assert.deepEqual(data, original);
});

test('rescheduling or correcting period scores invalidates an otherwise identical report', () => {
  const data = {asOf: '2026-12-01', teams: season.teams,
    games: [{date: '2026-12-03', time: '19:00', h: 0, a: 1}], recentResults: [season.recentResults[0]]};
  const key = researchKey(data);
  assert.notEqual(key, researchKey({...data, games: [{...data.games[0], time: '19:30'}]}));
  assert.notEqual(key, researchKey({...data, recentResults: [{...data.recentResults[0], venue: 'corrected'}]}));
});

test('GitHub Pages and the root use the same analysis and service worker', () => {
  for (const file of ['index.html', 'fordjupning.html', 'research.js', 'engine.js', 'details.js', 'overview.js', 'sw.js']) {
    assert.equal(fs.readFileSync(file, 'utf8'), fs.readFileSync('docs/' + file, 'utf8'));
  }
});

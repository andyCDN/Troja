'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {replay, update, rates, comparison, fromTroja, metrics, rule} = require('../scripts/feedback.cjs');
const season = require('../data/season.json');
const historical = require('../data/history-18271.json');

test('unexpected points adjust opponents symmetrically, fade and stay bounded', () => {
  const row = {h:0, a:1, p:[.25,.25,.25,.25], y:0};
  const first = update([0,0,0], [row]);
  assert.deepEqual(first, [.015,-.015,0]);
  const {rateH, rateA} = rates(first, row);
  assert.ok(rateH > 1 && rateA < 1);
  assert.ok(rates(first, row, .5).rateH < rateH);
  let b = first;
  for (let i=0; i<rule.half; i++) b=update(b, [{...row,p:[1,0,0,0]}]);
  assert.ok(Math.abs(b[0] - first[0]/2) < 1e-10);
  for (let i=0; i<50; i++) b=update(b, [{...row,p:[0,0,0,1]}]);
  assert.deepEqual(b, [rule.limit,-rule.limit,0]);
});

test('no same-day leakage, including when a real archived forecast replaces a reconstruction', () => {
  const teams = [{i:0},{i:1}];
  const recentResults = Array.from({length:7}, (_,i) => ({
    date:'2026-10-0'+(i+1), h:0, a:1, hg:3, ag:2, venue:'(1-0,1-0,1-2)'
  }));
  recentResults[5] = {...recentResults[5],h:1,a:0};
  recentResults.push({...recentResults[5],h:0,a:1});
  const data = {teams, recentResults};
  const before = replay(data);
  const saved = {'1-0':{actual:0,probabilities:{corrected:[0,0,0,1]}}};
  const after = replay(data,saved);
  assert.equal(after.observations.length,3);
  assert.equal(after.observations[0].archived,true);
  assert.deepEqual(after.observations[1].p,before.observations[1].p);
  assert.notDeepEqual(after.observations[2].p,before.observations[2].p);
  assert.deepEqual(replay(data,saved),after);
});

test('signed errors use Troja perspective, seasonal results stay separate from live scores', () => {
  const row = {h:0,a:10,p:[1,0,0,0],y:2};
  assert.equal(metrics([row]).bias,2);
  assert.equal(metrics([fromTroja(row)]).bias,-2);
  assert.equal(metrics([]).mae,null);
  const held = comparison(replay(historical).observations);
  assert.equal(held.corrected.n,324);
  assert.ok(Math.abs(held.corrected.mae - .9577670885) < 1e-8);
  assert.equal(held.base.n,held.corrected.n);
  const current = replay(season);
  assert.equal(current.observations.some(r=>r.archived),false);
  assert.ok(current.bias.every(v=>Number.isFinite(v) && Math.abs(v)<=rule.limit));
});

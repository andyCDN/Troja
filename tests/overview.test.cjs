'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const season = require('../data/season.json');
const read = file => fs.readFileSync(file, 'utf8');
const html = read('index.html');
const core = read('engine.js');

function overview() {
  const elements = Object.fromEntries([...html.matchAll(/ id="(\w+)"/g)].map(([, id]) =>
    [id, {innerHTML: '', set textContent(v) { this.innerHTML = v; },
      setAttribute() {}, removeAttribute() {}, close() {this.open = false;}}]));
  // Start without a DOM, as the generator does. Exercise the real render and refresh paths.
  return new Function('elements', 'data', 'let document, module;\n' + read('research.js') +
    '\n' + core + '\n' + read('overview.js') + `
    document = {getElementById: id => elements[id]};
    acceptData(data); calculateForm(); fitCurrent();
    const context = {fixtures: games.map(() => ({rateH: 1.05, rateA: 1/1.05}))};
    const feedback = {version: 1, dataKey: researchKey(data), context,
      simulation: simulate({}, 100, false, true, context)};
    const calls = [];
    let manual;
    simulate = (...args) => { manual = args; return feedback.simulation; };
    return {elements, feedback, calls, manual: () => manual,
      refresh(mode, value = feedback) {
        fetchPublished = async (file, fresh) => {
          calls.push([file, fresh]);
          return file === 'season.json' ? data : value;
        };
        return TrojaOverview.refresh(mode);
      }};
  `)(elements, season);
}

test('the overview has one forecast, including the match dialog and manual refresh', async () => {
  const ui = overview();
  await ui.refresh('initial');
  assert.match(html, /Självkorrigerande prognos/);
  assert.match(html, /fordjupning.html#prognosfel/);
  assert.doesNotMatch(html, /analytics\.json|Modellskillnad|promotionMini|expandedMini/);
  assert.match(ui.elements.top10.innerHTML, /%/);
  assert.match(ui.elements.matchReport.innerHTML, /poäng/);
  assert.match(ui.elements.formMini.innerHTML, /målskillnad/);
  assert.equal(ui.manual(), undefined);
  await ui.refresh('manual');
  assert.deepEqual(ui.manual(), [{}, 20000, false, true, ui.feedback.context]);
  assert.deepEqual(ui.calls, [['season.json', false], ['feedback.json', false],
    ['season.json', true], ['feedback.json', true]]);
});

test('missing or wrong corrections clear prior forecasts, retain actuals and allow retry', async () => {
  const ui = overview(), el = ui.elements;
  await ui.refresh('initial');
  for (const bad of [null, {...ui.feedback, dataKey: 'stale'}, {...ui.feedback, context: null}]) {
    el.matchDialog.open = true;
    await ui.refresh('manual', bad);
    assert.equal(el.matchDialog.open, false);
    assert.equal(el.top10.innerHTML, '—');
    assert.equal(el.matches.innerHTML, '');
    assert.match(el.standings.innerHTML, /Troja-Ljungby/);
    assert.doesNotMatch(el.standings.innerHTML, /%/);
    assert.equal(el.refreshData.disabled, false);
    assert.equal(ui.manual(), undefined);
    await ui.refresh('auto');
    assert.match(el.top10.innerHTML, /%/);
  }
  assert.equal(read('overview.js'), read('docs/overview.js'));
});

test('wish list switches at kickoff and never treats overdue fixtures as upcoming', () => {
  const run = new Function(core + `
    const fixtures = [
      {i:0,date:'2026-12-13',time:'14:00',h:0,a:1},
      {i:1,date:'2026-12-13',time:'16:00',h:2,a:3},
      {i:2,date:'2026-12-16',time:'19:00',h:4,a:5},
      {i:3,date:'2026-12-16',time:'19:00',h:10,a:6}
    ];
    return [
      upcomingWishGames(fixtures,'2026-12-13T15:00').map(g=>g.i),
      upcomingWishGames(fixtures,'2026-12-13T21:43').map(g=>g.i),
      overdueWishGames(fixtures,'2026-12-13T21:43').map(g=>g.i),
      stockholmMinute(new Date('2026-12-13T20:43:00Z'))
    ];
  `);
  assert.deepEqual(run(), [[1,2],[2],[0,1],'2026-12-13T21:43']);
});

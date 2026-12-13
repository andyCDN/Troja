'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const read = file => fs.readFileSync(file, 'utf8');

test('only the self-correcting forecast is available on either page', () => {
  for (const page of ['index.html', 'fordjupning.html']) {
    const html = read(page);
    assert.match(html, /Självkorrigerande prognos/);
    assert.match(html, /#prognosfel/);
    assert.doesNotMatch(html, /ensemble|grundmodell|utökad modell|brytpunkt|alternativ modell|modelltest/i);
    assert.match(html, /src=".\/engine.js"/);
    assert.match(html, /src=".\/overview.js"/);
  }
  assert.doesNotMatch(read('overview.js') + read('details.js'), /analytics\.json|model-research\.json/);
  assert.match(read('details.js'), /simulate\(locks,N,false,true,analytics.context\)/);
});

test('the archive displays Troja points, including OT when Troja plays away', () => {
  const view = new Function('var module;\n' + read('engine.js') + '\n' + read('details.js') +
    '\nreturn archiveRows;')();
  const g = {date:'2026-12-11', at:'2026-12-10T10:00:00Z', actual:2,
    probabilities:{corrected:[.1, .2, .3, .4]}};
  const rows = view([{...g, h:10, a:2}, {...g, h:2, a:10}]);
  assert.deepEqual(rows[0].slice(2), ['10,0 %','20,0 %','30,0 %','40,0 %','1 p']);
  assert.deepEqual(rows[1].slice(2), ['40,0 %','30,0 %','20,0 %','10,0 %','2 p']);
});

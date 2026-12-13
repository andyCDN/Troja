'use strict';

// Same fixture order, dates, faceoff times, results and standings in Node and in the page.
function researchKey({asOf, teams, games, recentResults}) {
  const match = g => [g.date, g.time, g.h, g.a, g.hg, g.ag, g.venue];
  return JSON.stringify([asOf, teams.map(t => [t.i, t.gp, t.pts, t.gd, t.rank]),
    games.map(match), recentResults.map(match)]);
}

const TrojaResearch = (() => {
  const keys = ['base', 'candidate', 'teamHome', 'ensemble', 'six'];
  const two = x => x.toLocaleString('sv-SE', {minimumFractionDigits: 2, maximumFractionDigits: 2});
  const signed = x => (x > 0 ? '+' : '') + x.toLocaleString('sv-SE', {maximumFractionDigits: 1});
  const table = (heads, rows) => '<div class="scroll"><table><thead><tr>' +
    heads.map(x => '<th scope="col">' + x + '</th>').join('') + '</tr></thead><tbody>' +
    rows.map(row => '<tr>' + row.map(x => '<td>' + x + '</td>').join('') + '</tr>').join('') +
    '</tbody></table></div>';

  function teamResults(data, team, expectedHome, getRegulation) {
    const rows = [];
    for (const g of data.recentResults) {
      if (g.h !== team && g.a !== team) continue;
      const result = getRegulation(g);
      if (!result) return null;
      const home = g.h === team;
      const key = g.h + '-' + g.a;
      const e = expectedHome?.[key];
      rows.push({key, date: g.date, time: g.time, home, opponent: home ? g.a : g.h,
        gf: home ? g.hg : g.ag, ga: home ? g.ag : g.hg, pts: home ? 3 - result[2] : result[2],
        expected: Number.isFinite(e) ? (home ? e : 3 - e) : null});
    }
    const t = data.teams[team], total = summary(rows);
    if (!total.n || total.n !== t.gp || total.pts !== t.pts || total.gd !== t.gd) return null;
    return rows.sort((a, b) => a.date.localeCompare(b.date) || (a.time || '').localeCompare(b.time || ''));
  }

  function summary(rows) {
    const pts = rows.reduce((a, r) => a + r.pts, 0);
    const gd = rows.reduce((a, r) => a + r.gf - r.ga, 0);
    const expected = rows.length && rows.every(r => r.expected !== null)
      ? rows.reduce((a, r) => a + r.expected, 0) : null;
    return {n: rows.length, pts, gd, ppg: rows.length ? pts / rows.length : null, expected};
  }

  function weightShare(rows, count, weights) {
    const values = rows.map(r => weights[r.key]);
    if (values.some(w => !Number.isFinite(w) || w <= 0)) return null;
    const sum = a => a.reduce((x, y) => x + y, 0);
    return sum(values.slice(0, -count)) / sum(values);
  }

  function showWeights(rows, count) {
    if (!report || rows.length <= count) return '';
    const n = rows.length - count;
    const completed = rows.filter(r => r.expected !== null);
    const results = Object.fromEntries(rows.map(r => [r.key, strengthDecay(asOf, r.date)]));
    const errors = Object.fromEntries(completed.map((r, i) => [r.key,
      2 ** (-(completed.length - 1 - i) / report.learning.rule.half)]));
    const periods = [['Matchmål', weightShare(rows, count, results)]];
    if (completed.length > count && rows.slice(-count).every(r => r.expected !== null)) {
      periods.push(['Prognosfel', weightShare(completed, count, errors)]);
    }
    const bars = periods.map(([title, share]) => {
      if (share === null) return '';
      return '<div class="weight-row"><span>' + title + '</span><b>' + percent1(share) +
        '</b><div class="track" aria-hidden="true"><span style="width:' + share * 100 +
        '%"></span></div><b>' + percent1(1 - share) + '</b></div>';
    }).join('');
    return '<div class="divider"></div><h3>Hur mycket väger de tidiga matcherna?</h3>' +
      '<div class="weight-key"><span>Underlag</span><strong>Första ' + n +
      '</strong><strong>Senaste ' + count + '</strong></div>' + bars +
      '<p class="note">Mål under ordinarie tid får halva vikten efter 90 dagar. Ett prognosfel får halva vikten efter sex nya matcher med prognos. Staplarna gäller varje underlag för sig. ' +
      'Även motståndets styrka påverkar prognosen. Alla intjänade poäng räknas fullt ut.</p>';
  }

  let report = null;
  function showForm() {
    const team = Number($('formTeam')?.value ?? T);
    const count = Number($('formWindow')?.value ?? 6);
    const all = updatedAt && teamResults({teams, recentResults}, team, report?.errors.expectedHome, regulation);
    const mini = $('formMini');
    if (!all) {
      const missing = 'Formen visas när matchresultat och poäng kan verifieras mot tabellen.';
      if (mini) mini.textContent = missing;
      else {
        $('formResults').textContent = missing;
        $('formSplit').textContent = '';
      }
      return;
    }
    const rows = all.slice(-count), recent = summary(rows);
    if (mini) {
      mini.textContent = 'Senaste ' + recent.n + ' matcherna · ' + recent.pts + ' av ' +
        3 * recent.n + ' poäng · ' + signed(recent.gd) + ' i målskillnad';
      return;
    }
    const earlier = summary(all.slice(0, -count));
    const delta = recent.expected === null ? '—' : signed(recent.pts - recent.expected);
    const metric = (label, value, note) => '<div class="kpi"><div class="sub">' + label +
      '</div><div class="big">' + value + '</div><small>' + note + '</small></div>';
    const cards = rows.map(r => '<li class="result-' + r.pts + '"><small>' + datefmt(r.date) +
      '</small><strong>' + teams[r.opponent].name + '</strong><span>' + (r.home ? 'H' : 'B') +
      ' · ' + r.gf + '–' + r.ga + '</span><b>' + r.pts + ' p</b><small>Väntat ' +
      (r.expected === null ? '—' : two(r.expected)) + '</small></li>').join('');
    $('formResults').innerHTML = '<h3>' + teams[team].name + ' · senaste ' + recent.n + '</h3>' +
      '<div class="kpis">' + metric('Poäng', recent.pts, 'av ' + 3 * recent.n + ' möjliga') +
      metric('Målskillnad', signed(recent.gd), two(recent.ppg) + ' p/match') +
      metric('Mot förväntat', delta, recent.expected === null ? 'Ofullständigt underlag' :
        dec(recent.expected) + ' väntade poäng') + '</div><ol class="form-games">' + cards + '</ol>' +
      (earlier.n ? '<p class="sub">Före den valda perioden tog ' + teams[team].name + ' ' + earlier.pts +
        ' poäng på ' + earlier.n + ' matcher (' + two(earlier.ppg) + ' p/match) med ' +
        signed(earlier.gd) + ' i målskillnad.</p>' : '') +
      '<p class="note">H = hemma, B = borta. Väntade poäng räknas i efterhand med den självkorrigerande modellen utifrån tidigare speldagar, motstånd och spelplats. Båda lagen måste ha spelat minst fem matcher. Summan kräver täckning för hela perioden.</p>' + showWeights(all, count);

    const split = [['Hemma', all.filter(r => r.home)], ['Borta', all.filter(r => !r.home)], ['Totalt', all]];
    const bias = report?.learning.bias[team];
    $('formSplit').innerHTML = '<h3>Hela säsongen</h3>' + table(['Spelplats', 'M', 'P', '+/−', 'P/M'],
      split.map(([label, games]) => {
        const s = summary(games);
        return [label, s.n, s.pts, signed(s.gd), s.n ? two(s.ppg) : '—'];
      })) + (Number.isFinite(bias) ? '<div class="divider"></div><h3>Hemmaplan</h3>' +
        '<p class="sub">I serien gör hemmalaget i snitt ' + two(teams[team].baseH) +
        ' mål mot bortalagets ' + two(teams[team].baseA) +
        ' under ordinarie tid, med större vikt för nyare resultat.</p>' +
        '<div class="divider"></div><h3>Så korrigeras prognosen</h3>' +
        '<p class="sub">Tidigare prognosfel justerar just nu lagets förväntade mål med <strong>' +
        signed(100 * Math.expm1(bias)) + ' %</strong> mot en motståndare utan egen korrigering.</p>' +
        '<p class="note">När laget tar fler poäng än väntat höjs skattningen. Vid färre poäng sänks den. Effekten avtar med tiden.</p>'
        : '<p class="note">Aktuella modellvärden inväntas.</p>');
  }

  function load(feedback = null) {
    report = feedback;
    const select = $('formTeam');
    if (select && !select.options.length) {
      for (const t of [...teams].sort((a, b) => a.name.localeCompare(b.name, 'sv'))) {
        select.add(new Option(t.name, t.i));
      }
      select.value = String(T);
      select.onchange = showForm;
      $('formWindow').onchange = showForm;
    }
    showForm();
    if (feedback && $('errorSummary')) showErrors(feedback);
  }

  function showErrors({errors, learning}) {
    const {corrected: all} = errors.backtest.all;
    const {corrected: troja} = errors.backtest.troja;
    const metric = (label, value, note) => '<div class="kpi"><div class="sub">' + label +
      '</div><div class="big">' + value + '</div><small>' + note + '</small></div>';
    const meanError = m => m.n ? two(m.mae) : '—';
    const signedError = x => (x > 0 ? '+' : '') + two(x);
    $('errorSummary').innerHTML = '<div class="kpis">' +
      metric('Trojas poängfel', meanError(troja), troja.n + ' testmatcher') +
      metric('Alla lag', meanError(all), all.n + ' testmatcher') +
      metric('Rätt vinnare', all.n ? percent1(all.accuracy) : '—', 'Alla testmatcher') + '</div>' +
      '<p class="sub">Poängfelet är det genomsnittliga avståndet mellan väntade och tagna poäng per match. ' +
      (troja.n ? 'För Troja låg prognosen i snitt ' + two(Math.abs(troja.bias)) + ' poäng ' +
        (troja.bias < 0 ? 'under' : 'över') + ' det faktiska resultatet.' : '') + '</p>';
    const scores = samples => table(['Urval', 'Matcher', 'Poängfel', 'Avvikelse', 'Brier', 'Log loss', 'Rätt vinnare'],
      samples.map(([label, sample]) => {
        const s = sample.corrected;
        return s.n ? [label, s.n, two(s.mae), signedError(s.bias), score3(s.brier), score3(s.log), percent1(s.accuracy)]
          : [label, 0, '—', '—', '—', '—', '—'];
      }));
    const h = errors.backtest;
    $('errorGroups').innerHTML = scores([['Troja', h.troja], ['Södra 2025/26', h.historicalSouth],
      ['Södra 2026/27', h.south], ['Norra 2026/27', h.north], ['Alla matcher', h.all]]);
    const matchErrors = rows => table(['Match', 'Väntat', 'Utfall', 'Avvikelse'],
      [...rows].reverse().map(r => [datefmt(r.date) + ' · ' + matchLabel(r), two(r.expected),
        r.actual + ' p', signedError(r.expected - r.actual)]));
    $('errorMatches').innerHTML = troja.n ? matchErrors(errors.troja) : 'Inga testmatcher ännu.';
    const saved = errors.saved;
    $('savedErrors').innerHTML = saved.all.corrected.n
      ? scores([['Troja', saved.troja], ['Hela Södra', saved.all]]) +
        (errors.liveTroja.length ? matchErrors(errors.liveTroja) : '')
      : '<p class="sub">Ingen match med en sparad förhandsprognos från den självkorrigerande modellen har avgjorts ännu.</p>';
    $('errorSource').textContent = learning.archived
      ? 'Korrigeringen i Södra bygger på ' + learning.archived + ' sparade förhandsprognoser och ' +
        (learning.n - learning.archived) + ' prognoser beräknade i efterhand.'
      : 'Korrigeringen i Södra bygger hittills på ' + learning.n + ' prognoser beräknade i efterhand.';
    const season = errors.season;
    $('finalErrors').innerHTML = season?.snapshots?.length
      ? table(['Prognosdatum', 'Poängfel med tecken', 'Platsfel med tecken'], season.snapshots.map(r => [
        datefmt(r.at.slice(0, 10)), signedError(r.pointsError), r.rankError === null ? '—' : signedError(r.rankError)]))
      : 'Fel i förväntad slutpoäng och slutplacering kan mätas när sluttabellen är klar och det finns tidigare sparade prognoser.';
  }
  return {keys, load, teamResults, summary, table, weightShare};
})();

if (typeof module !== 'undefined') module.exports = {researchKey, ...TrojaResearch};

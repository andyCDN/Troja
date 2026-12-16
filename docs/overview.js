'use strict';

const TrojaOverview = (() => {
  let busy = false, displayedForecast = null;
  const detail = typeof TrojaDetail === 'undefined' ? null : TrojaDetail;

  // A feedback correction belongs to one exact schedule, including faceoff times.
  function matches(data, value) {
    if (value?.version !== 1 || value.dataKey !== researchKey(data)) return false;
    const s = value.simulation, fixtures = value.context?.fixtures;
    const count = data.games.length, size = data.teams.length;
    const counts = (rows, length, width) => Array.isArray(rows) && rows.length === length &&
      rows.every(row => Array.isArray(row) && row.length === width &&
        row.every(x => Number.isInteger(x) && x >= 0) && row.reduce((a, b) => a + b, 0) === s.n);
    return Array.isArray(fixtures) && fixtures.length === count &&
      fixtures.every(f => [f?.rateH, f?.rateA].every(x => Number.isFinite(x) && x > 0)) &&
      Number.isInteger(s?.n) && s.n > 0 && counts(s.rank, size, size) && counts(s.point, size, 115) &&
      Array.isArray(s.sum) && s.sum.length === size && s.sum.every(Number.isFinite) &&
      counts(s.outcomes, count, 4) && Array.isArray(s.qual) && s.qual.length === count &&
      s.qual.every((row, i) => Array.isArray(row) && row.length === 4 &&
        row.every((x, k) => Number.isInteger(x) && x >= 0 && x <= s.outcomes[i][k]));
  }

  function showActuals() {
    renderMetadata();
    if (detail) { TrojaResearch.load(); return; }
    const rows = TrojaResearch.teamResults({teams, recentResults}, T, null, regulation);
    const latest = rows?.at(-1);
    $('matchReport').textContent = latest
      ? datefmt(latest.date) + ' · Troja ' + latest.gf + '–' + latest.ga + ' mot ' +
        teams[latest.opponent].name + (latest.home ? ' hemma' : ' borta') + ' · ' + latest.pts + ' poäng'
      : 'Inget verifierat matchresultat för Troja.';
    TrojaResearch.load();
  }

  function pending() {
    if (detail) return detail.pending();
    current = null;
    if ($('matchDialog').open) $('matchDialog').close();
    $('matchDialogBody').textContent = '';
    for (const id of ['top10', 'mean', 'interval', 'promotionChance']) $(id).textContent = '—';
    for (const id of ['zones', 'next', 'matches', 'wishMini']) $(id).textContent = '';
    $('sortTable').disabled = $('matchFilter').disabled = true;
    $('standings').innerHTML = updatedAt ? [...teams].sort((a, b) => a.rank - b.rank)
      .map(t => '<tr class="' + (t.i === T ? 'troja' : '') + '"><td>—</td><td class="name">' +
        t.name + '</td><td>' + t.rank + '</td><td>' + t.pts + '</td><td colspan="4">—</td></tr>').join('') : '';
    $('refreshStatus').textContent = 'Inväntar en prognos för aktuella matchdata. Försök igen eller vänta på nästa uppdatering.';
  }

  function display(sim) {
    if ($('matchDialog').open) $('matchDialog').close();
    current = sim;
    $('sortTable').disabled = $('matchFilter').disabled = false;
    const t = stats(sim, T);
    $('top10').textContent = percent1(t.top10);
    $('mean').textContent = dec(t.mean);
    $('interval').textContent = '80 % intervall · ' + t.lo + '–' + t.hi + ' p';
    $('zones').innerHTML = track(t.zones) + legend(t.zones);
    const g = games.find(tg);
    if (g) {
      const p = probability(sim, g.i);
      if (g.a === T) p.reverse();
      $('next').innerHTML = outcomeTable(sim, g) + '<p class="sub">Förväntade poäng <strong>' +
        dec(3 * p[0] + 2 * p[1] + p[2]) + '</strong></p>';
    } else $('next').textContent = 'Inga återstående grundseriematcher.';
    renderMatches();
    renderTable();
    renderWishes(sim);
  }

  async function refresh(mode = 'auto') {
    const manual = mode === 'manual', fresh = mode !== 'initial';
    if (busy || (detail && $('run').disabled && current) ||
        (mode === 'auto' && (document.hidden || Object.keys(locks).length))) return;
    busy = true;
    const button = $('refreshData'), status = $('refreshStatus');
    button.disabled = true;
    button.setAttribute('aria-busy', 'true');
    if (manual) status.textContent = 'Hämtar senaste matchdata och prognos…';
    try {
      let data = await fetchPublished('season.json', fresh);
      let provisional = [];
      try {
        const layer = await fetchPublished('preliminary.json', fresh);
        const copy = JSON.parse(JSON.stringify(data));
        for (const g of layer.results || []) {
          const i = copy.games.findIndex(x => x.h === g.h && x.a === g.a && x.date === g.date);
          if (i < 0 || !Array.isArray(g.points) || g.points.length !== 2 ||
              !g.points.every(p => Number.isInteger(p) && p >= 0 && p <= 3) ||
              g.points[0]+g.points[1] !== 3 || !Number.isInteger(g.hg) ||
              !Number.isInteger(g.ag) || g.hg === g.ag) continue;
          copy.games.splice(i,1);
          copy.recentResults.push(g);
          copy.played++;
          for (const [j,k] of [[g.h,0],[g.a,1]]) {
            copy.teams[j].gp++;
            copy.teams[j].pts += g.points[k];
            copy.teams[j].gd += k === 0 ? g.hg-g.ag : g.ag-g.hg;
          }
          provisional.push(g);
        }
        if (provisional.length) {
          [...copy.teams].sort((a,b)=>b.pts-a.pts || b.gd-a.gd || a.rank-b.rank)
            .forEach((t,i)=>t.rank=i+1);
          data=copy;
        }
      } catch (_) { /* verified data remains available */ }
      if (provisional.length && !detail) {
        acceptData(data);
        pending();
        calculateForm();
        fitCurrent();
        showActuals();
        const sim=simulate({}, N, false, true);
        display(sim);
        $('promotionChance').textContent='—';
        status.textContent='PRELIMINÄR prognos · '+provisional.length+' preliminära resultat · '+sim.n.toLocaleString('sv-SE')+' simuleringar. Arkivet inväntar verifiering.';
        $('matchReport').textContent += ' · Preliminära resultat kan ingå.';
        return;
      }
      if (provisional.length && detail) data = await fetchPublished('season.json', fresh);
      if (mode === 'auto' && (Object.keys(locks).length || (detail && current && $('run').disabled))) return;
      if (!Number.isFinite(Date.parse(data.updatedAt)) || (updatedAt && data.played < recentResults.length) ||
          (updatedAt && Date.parse(data.updatedAt) < Date.parse(updatedAt))) throw Error('Ogiltig eller äldre matchdata');
      // Check the forecast on every automatic refresh, even if the match file
      // is unchanged: the server may have regenerated the forecast independently.
      const sameData = current && updatedAt === data.updatedAt &&
          researchKey(data) === researchKey({asOf, teams, games, recentResults});
      if (mode === 'auto' && sameData) {
        const value = await fetchPublished('feedback.json', fresh);
        if (!matches(data, value)) {
          pending();
          return;
        }
        if (value.at === displayedForecast) {
          renderMetadata();
          renderWishes(current);
          if (detail) detail.refreshWishes();
          return;
        }
      }
      acceptData(data);
      pending();
      calculateForm();
      fitCurrent();
      showActuals();
      const value = await fetchPublished('feedback.json', fresh);
      if (!modern || !matches(data, value)) return;
      if (manual) {
        status.textContent = 'Räknar om prognosen…';
        await new Promise(resolve => setTimeout(resolve, 20));
      }
      const sim = manual ? simulate({}, N, false, true, value.context) : value.simulation;
      if (detail) detail.display(value, sim, mode === 'initial');
      else {
        display(sim);
        const p = value.promotion;
        if (p) $('promotionChance').textContent = p.counts[4] ?
          p.probabilities[4].toLocaleString('sv-SE', {style: 'percent', maximumFractionDigits: 3}) :
          '0 av ' + p.n.toLocaleString('sv-SE');
      }
      displayedForecast = value.at;
      status.textContent = (manual ? 'Omräknad i webbläsaren' : 'Prognosen är uppdaterad') +
        ' · ' + sim.n.toLocaleString('sv-SE') + ' simulerade säsonger.';
    } catch (error) {
      console.warn('Trojaflow', error);
      if (current && mode === 'auto') {
        status.textContent = 'Automatisk kontroll misslyckades. Senast verifierade prognos visas.';
        return;
      }
      pending();
      status.textContent = 'Kunde inte hämta aktuell prognos. Försök igen.';
      if (!updatedAt) {
        $('dataTime').textContent = 'Matchdata saknas.';
        if ($('matchReport')) $('matchReport').textContent = 'Inväntar verifierade matchresultat.';
      }
    } finally {
      button.disabled = false;
      button.removeAttribute('aria-busy');
      busy = false;
    }
  }

  function start() {
    $('refreshData').addEventListener('click', () => refresh('manual'));
    if (detail) detail.start();
    $('matchFilter')?.addEventListener('change', renderMatches);
    $('sortTable')?.addEventListener('change', renderTable);
    $('matches')?.addEventListener('click', e => {
      const b = e.target.closest('[data-match]');
      if (b) openMatch(+b.dataset.match);
    });
    document.addEventListener('visibilitychange', () => refresh());
    window.addEventListener('pageshow', e => { if (e.persisted) refresh(); });
    setInterval(() => refresh(), 60000);
    refresh('initial');
  }
  return {matches, refresh, start};
})();

if (typeof document !== 'undefined') {
  TrojaOverview.start();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(e => console.warn('PWA', e));
}

'use strict';

const { regulation } = require('./model-v05.js');
const { startTime } = require('./research-archive.cjs');
const { expected, score } = require('./model-research.cjs');

const TROJA = 10;
const involvesTroja = g => g.h === TROJA || g.a === TROJA;
const timestamp = at => typeof at === 'string' && /(?:Z|[+-]\d\d:\d\d)$/.test(at) ? Date.parse(at) : NaN;

function summarize(rows) {
  const result = score(rows);
  const error = rows.reduce((sum, {p, y}) => sum + expected(p) - (3 - y), 0);
  return {...result, bias: rows.length ? error / rows.length : null};
}

// Only compare season forecasts with a complete official table. Power ranking
// describes strength and cannot stand in for an archived final-place forecast.
function finalErrors({games, teams, played, recentResults, updatedAt}, history) {
  if (games?.length !== 0 || played !== 380 || recentResults.length !== played ||
      teams?.length !== 20 || teams.some(t => t.gp !== 38 || !Number.isInteger(t.pts) ||
        t.pts < 0 || t.pts > 114) || teams.reduce((sum, t) => sum + t.pts, 0) !== 3 * played) return null;
  const table = [...teams].sort((a, b) => a.rank - b.rank);
  if (table.some((t, i) => t.rank !== i + 1 || (i && t.pts > table[i - 1].pts))) return null;
  const fixtures = new Set();
  for (const g of recentResults) {
    if (g.h === g.a || teams[g.h]?.i !== g.h || teams[g.a]?.i !== g.a ||
        !Number.isInteger(g.hg) || !Number.isInteger(g.ag) || g.hg === g.ag) return null;
    fixtures.add(g.h + '-' + g.a);
  }
  if (fixtures.size !== played) return null;
  const team = teams.find(t => t.i === TROJA);
  const starts = recentResults.filter(involvesTroja).map(startTime);
  const last = Math.max(...starts);
  if (!team || starts.length !== 38 || !Number.isFinite(last) || !(timestamp(updatedAt) > last)) return null;

  const snapshots = [];
  for (const row of history) {
    if (!(timestamp(row.at) < last) || !Number.isInteger(row.played) || row.played < 0 ||
        row.played >= played || row.trojaPlayed >= team.gp || !Number.isFinite(row.mean) ||
        row.mean < 0 || row.mean > 114) continue;
    const validRank = Number.isFinite(row.meanRank) && row.meanRank >= 1 && row.meanRank <= 20;
    const validTop = Number.isFinite(row.top10) && row.top10 >= 0 && row.top10 <= 1;
    snapshots.push({at: row.at, played: row.played, modelVersion: row.modelVersion,
      pointsError: row.mean - team.pts, rankError: validRank ? row.meanRank - team.rank : null,
      top10Brier: validTop ? (row.top10 - Number(team.rank <= 10)) ** 2 : null});
  }
  return {actualPoints: team.pts, actualRank: team.rank, snapshots};
}

function savedErrors(season, analytics) {
  const records = analytics?.matchArchive?.records || {};
  const all = {base: [], ensemble: []}, troja = {base: [], ensemble: []};
  for (const g of season.recentResults) {
    const r = records[g.h + '-' + g.a];
    if (!r || r.h !== g.h || r.a !== g.a || r.date !== g.date || r.time !== g.time) continue;
    const at = timestamp(r.at), start = startTime(g);
    if (!(at < start) || (r.sourceAt != null && !(timestamp(r.sourceAt) <= at)) ||
        (season.updatedAt != null && !(timestamp(season.updatedAt) > start))) continue;
    // Use verified results on each run, including any corrections to archived outcomes.
    const y = regulation(g)?.[2];
    if (y == null) continue;
    for (const [model, p] of [['base', r.p], ['ensemble', r.ensemble]]) {
      if (!Array.isArray(p) || p.length !== 4 || ![...p].every(x => Number.isFinite(x) && x >= 0 && x <= 1) ||
          Math.abs(p.reduce((a, b) => a + b, 0) - 1) > 1e-8) continue;
      all[model].push({p, y});
      if (involvesTroja(g)) troja[model].push(g.h === TROJA ? {p, y} : {p: [...p].reverse(), y: 3 - y});
    }
  }
  const metrics = rows => ({base: summarize(rows.base), ensemble: summarize(rows.ensemble)});
  return {all: metrics(all), troja: metrics(troja), season: finalErrors(season, analytics?.history || [])};
}

module.exports = { savedErrors };

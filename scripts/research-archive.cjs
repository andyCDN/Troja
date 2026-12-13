'use strict';

const { regulation } = require('./model-v05.js');
const {keys: models} = require('../research.js');
const stockholm = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Stockholm', dateStyle: 'short', timeStyle: 'short', hourCycle: 'h23',
});

function startTime({ date, time, dateInferred }) {
  if (dateInferred || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d\d:\d\d$/.test(time)) return NaN;
  const wall = Date.parse(`${date}T${time}:00Z`);
  if (!Number.isFinite(wall)) return NaN;
  // Round-trip both Swedish offsets. Skip missing or ambiguous clock-change hours.
  const matches = [1, 2].map(hours => wall - hours * 3600000)
    .filter(ms => stockholm.format(ms) === `${date} ${time}`);
  return matches.length === 1 ? matches[0] : NaN;
}

function timestamp(at) {
  if (typeof at !== 'string' || !at.endsWith('Z')) return NaN;
  const ms = Date.parse(at);
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 19) === at.slice(0, 19)
    ? ms : NaN;
}

function snapshot(probabilities, fields) {
  const result = {};
  for (const model of fields) {
    const p = probabilities?.[model];
    if (!Array.isArray(p) || p.length !== 4 ||
        ![...p].every(v => Number.isFinite(v) && v >= 0 && v <= 1) ||
        Math.abs(p.reduce((a, b) => a + b, 0) - 1) > 1e-8) return null;
    result[model] = [...p];
  }
  return result;
}

// Keep the last complete pre-game forecast for each fixture in the double round robin.
function updateArchive(previous, south, forecasts, at, version, fields = models) {
  const now = timestamp(at);
  if (!Number.isFinite(now) || !version || forecasts.length !== south.games.length)
    throw new Error('Invalid archive timestamp, model version or fixture count');
  const prior = previous?.version === version ? previous.records : null;
  const sourceReady = south.updatedAt == null || Date.parse(south.updatedAt) <= now;
  const records = {};
  for (const [i, g] of [...south.games, ...south.recentResults].entries()) {
    const start = startTime(g);
    if (!Number.isFinite(start)) continue;
    const { h, a, date, time } = g;
    const key = `${h}-${a}`;
    const scheduled = i < south.games.length;
    const old = prior?.[key];
    const saved = timestamp(old?.at);
    if (saved < start && saved <= now && old.h === h && old.a === a &&
        old.date === date && old.time === time) {
      const probabilities = snapshot(old.probabilities, fields);
      // Re-read outcomes every run so corrections and retractions also update the scores.
      const actual = scheduled || !sourceReady || now < start ? null : regulation(g)?.[2] ?? null;
      if (probabilities) records[key] = { h, a, date, time, at: old.at, probabilities, actual };
    }
    if (scheduled && sourceReady && now < start && !(records[key] && saved === now)) {
      const probabilities = snapshot(forecasts[i], fields);
      if (!probabilities) throw new Error('Invalid research probabilities for ' + key);
      records[key] = { h, a, date, time, at, probabilities, actual: null };
    }
  }
  return { version, records };
}

module.exports = { updateArchive, startTime };

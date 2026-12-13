'use strict';

const {MODEL, regulation, makeRatings, strengthDecay, pairRates, goalParams} = require('./model-v05.js');
const {rng, normal} = require('../engine.js');

const TROJA = 10;
const PLAYOFF_DATE = '2027-03-03';

// The first team can play away. pairRates handles venue, but keeps both rates
// in the order of the arguments. Keep the bias difference in the same order.
function adjustedRates(a, b, decay, noise = 0, home = true) {
  const [first, second] = pairRates(a, b, decay, noise, home);
  const factor = Math.exp((a.bias - b.bias) * decay);
  return [first * factor, second / factor];
}

function prepare(data, asOf, bias, region) {
  if (!Array.isArray(bias) || bias.length !== data.teams.length || ![...bias].every(Number.isFinite))
    throw Error('Expected a finite correction for every team');
  if (data.recentResults.filter(regulation).length < data.teams.length * 5)
    throw Error('Insufficient verified regulation scores for ' + region);
  const teams = makeRatings(data, asOf).map((t, i) => ({...t, bias: bias[i], region}));
  const games = data.games.map(({h, a, date}) => ({
    h, a, rates: adjustedRates(teams[h], teams[a], strengthDecay(date, asOf))
  }));
  return {teams, games};
}

const crossOrder = (a, b) => b.ppg - a.ppg || a.rank - b.rank || b.strength - a.strength;

// Shared bracket for both the legacy archive (zero adjustments) and the live forecast.
function promotion(south, north, southBias, northBias, n = 50000) {
  if (!Number.isSafeInteger(n) || n < 1 || !Number.isFinite(Date.parse(south.asOf)))
    throw Error('Invalid simulation count or forecast date');
  const S = prepare(south, south.asOf, southBias, 'S');
  const N = prepare(north, south.asOf, northBias, 'N');
  const random = rng(339141);
  const decay = strengthDecay(PLAYOFF_DATE, south.asOf);

  function regular({teams, games}) {
    const pts = teams.map(t => t.pts), gd = teams.map(t => t.gd);
    const noise = teams.map(() => MODEL.noise * normal(random));
    const factors = noise.map(x => Math.exp(x / 5.6));
    const tie = teams.map(() => random());
    for (const {h, a, rates} of games) {
      const {p, m} = goalParams(rates[0] * factors[h] / factors[a], rates[1] * factors[a] / factors[h]);
      const u = random(), v = random();
      const k = u < p[0] ? 0 : u < p[0] + p[1] ? 1 : u < p[0] + p[1] + p[2] ? 2 : 3;
      let margin = m[k].at(-1)[0];
      for (const [d, c] of m[k]) if (v <= c) { margin = d; break; }
      pts[h] += 3 - k;
      pts[a] += k;
      gd[h] += margin;
      gd[a] -= margin;
    }
    const standings = teams.map((rating, i) => ({
      rating, pts: pts[i], gd: gd[i], tie: tie[i], noise: noise[i],
      // An equal and opposite shift in the two log goal rates changes their ratio twice.
      strength: Math.log(rating.power / 100) + noise[i] / 2.8 + 2 * rating.bias * decay,
      ppg: pts[i] / (2 * (teams.length - 1))
    })).sort((a, b) => b.pts - a.pts || b.gd - a.gd || b.tie - a.tie);
    standings.forEach((t, i) => { t.rank = i + 1; });
    return standings;
  }

  function duel(a, b, best) {
    const venues = best === 3 ? [false, true, true] : [true, false, true, false, true];
    let x = 0, y = 0;
    for (const home of venues) {
      const rates = adjustedRates(a.rating, b.rating, decay, a.noise - b.noise, home);
      const {p} = goalParams(...rates);
      if (random() < p[0] + p[1]) x++; else y++;
      if (x > best / 2) return a;
      if (y > best / 2) return b;
    }
    throw Error('Incomplete playoff series');
  }

  function rankedRound(list, cross = false) {
    const pool = [...list].sort(cross ? crossOrder : (a, b) => a.rank - b.rank);
    const wins = [];
    while (pool.length) wins.push(duel(pool.shift(), pool.pop(), 5));
    return wins;
  }

  const counts = [0, 0, 0, 0, 0];
  let qualified = 0;
  const isTroja = t => t.rating.region === 'S' && t.rating.i === TROJA;
  function playoffs(standings) {
    const a = standings;
    const playIn = [duel(a[6], a[9], 3), duel(a[7], a[8], 3)].sort((a, b) => a.rank - b.rank);
    const eight = a.slice(0, 6).concat(playIn);
    if (eight.some(isTroja)) counts[0]++;
    return rankedRound(eight);
  }

  for (let i = 0; i < n; i++) {
    const table = regular(S);
    if (table.find(isTroja).rank > 10) continue;
    qualified++;
    const southFour = playoffs(table);
    if (!southFour.some(isTroja)) continue;
    counts[1]++;
    const eight = southFour.concat(playoffs(regular(N))).sort(crossOrder);
    // The four best-seeded teams choose the weakest remaining opponents.
    const bottom = eight.slice(4).sort((a, b) => a.strength - b.strength);
    const semi = eight.slice(0, 4).map(team => duel(team, bottom.shift(), 5));
    if (semi.some(isTroja)) counts[2]++;
    const finalists = rankedRound(semi, true);
    if (finalists.some(isTroja)) counts[3]++;
    if (rankedRound(finalists, true).some(isTroja)) counts[4]++;
  }

  return {n, counts, probabilities: counts.map(c => c / n), qualification: qualified / n,
    assumptions: 'I kvartsfinal antas varje väljande lag välja den svagaste tillgängliga motståndaren. ' +
      'Mellan serierna avgör poäng per match, sedan placering och skattad styrka. ' +
      'Seriernas relativa styrka är okänd. Slutspelets lagstyrkor beräknas för 3 mars 2027.'};
}

module.exports = {promotion};

// RaceRank, JavaScript version: ratings, rankings, championships and season awards for racing, built on Glicko-2.
// The same method as the Python version (racerank/), checked against the same test cases (tests/vectors/).
// Runs in browsers, Node, Deno and Cloudflare Workers; no dependencies. Explanations of each rule: docs/why.md.
// Made by MadLab (https://madlab.com). Apache 2.0.

import { RULESETS } from "./rulesets.js";

// ---------- rules ----------

const clone = x => JSON.parse(JSON.stringify(x));
const isObj = x => x && typeof x === "object" && !Array.isArray(x);

export function merge(base, changes) {
  const out = clone(base);
  for (const [k, v] of Object.entries(changes || {})) out[k] = isObj(v) && isObj(out[k]) ? merge(out[k], v) : clone(v);
  return out;
}

/** A complete rule set: the default, then `rules` (a name or an object of changes), then `changes`. */
export function loadRules(rules, changes) {
  let out;
  if (isObj(rules) && rules.rating && rules.championship && rules.awards) out = clone(rules);
  else if (typeof rules === "string") {
    if (!RULESETS[rules]) throw new Error(`No rule set named ${rules}`);
    out = merge(RULESETS.default, RULESETS[rules]);
  } else out = merge(RULESETS.default, rules);
  return merge(out, changes);
}
export const availableRules = () => Object.keys(RULESETS).sort();

// ---------- Glicko-2 ----------

export const SCALE = 173.7178;
export class Player {
  constructor(rating = 1500, rd = 350, sigma = 0.06) { this.mu = (rating - 1500) / SCALE; this.phi = rd / SCALE; this.sigma = sigma; }
  get rating() { return this.mu * SCALE + 1500; }
  get rd() { return this.phi * SCALE; }
  copy() { const p = Object.create(Player.prototype); p.mu = this.mu; p.phi = this.phi; p.sigma = this.sigma; return p; }
}
const raw = (mu, phi, sigma) => { const p = Object.create(Player.prototype); p.mu = mu; p.phi = phi; p.sigma = sigma; return p; };
export const g = phi => 1 / Math.sqrt(1 + 3 * phi * phi / (Math.PI ** 2));
export const expected = (mu, muJ, phiJ) => 1 / (1 + Math.exp(-g(phiJ) * (mu - muJ)));

/** One rating period with no games: uncertainty grows. */
export function idle(p, maxRd = 350, extra = 0) { p.phi = Math.min(Math.sqrt(p.phi ** 2 + p.sigma ** 2 + extra ** 2), maxRd / SCALE); }

/** One rating period, as published by Glickman. games: [[opponentMu, opponentPhi, score, weight]]. */
export function update(p, games, tau = 0.5, maxRd = 350, eps = 1e-6) {
  if (!games.length) { const q = p.copy(); idle(q, maxRd); return q; }
  let vInv = 0, dSum = 0;
  for (const [muJ, phiJ, s, w] of games) { const gj = g(phiJ), e = expected(p.mu, muJ, phiJ); vInv += w * gj * gj * e * (1 - e); dSum += w * gj * (s - e); }
  const v = 1 / vInv, delta = v * dSum, a = Math.log(p.sigma ** 2), phi2 = p.phi ** 2;
  const f = x => { const ex = Math.exp(x), d = phi2 + v + ex; return ex * (delta ** 2 - phi2 - v - ex) / (2 * d * d) - (x - a) / (tau ** 2); };
  let A = a, B;
  if (delta ** 2 > phi2 + v) B = Math.log(delta ** 2 - phi2 - v);
  else { let k = 1; while (f(a - k * tau) < 0) k++; B = a - k * tau; }
  let fA = f(A), fB = f(B);
  while (Math.abs(B - A) > eps) { const C = A + (A - B) * fA / (fB - fA), fC = f(C); if (fC * fB <= 0) { A = B; fA = fB; } else fA /= 2; B = C; fB = fC; }
  const sigmaNew = Math.exp(A / 2), phiStar = Math.sqrt(phi2 + sigmaNew ** 2), phiNew = 1 / Math.sqrt(1 / phiStar ** 2 + 1 / v);
  return raw(p.mu + phiNew ** 2 * dSum, Math.min(phiNew, maxRd / SCALE), sigmaNew);
}

// ---------- ratings ----------

const ordinal = date => { const [y, m, d] = date.split("-").map(Number); return Date.UTC(y, m - 1, d) / 864e5 + 719163; };
/** The rating period of a date: weeks start on Monday. */
export const week = date => Math.floor((ordinal(date) - 1) / 7);
const days = (a, b) => ordinal(b) - ordinal(a);

/** Each head-to-head's weight in a result of n pilots: the result adds up to sqrt(n - 1) games. */
export const fieldWeight = n => n < 2 ? 1 : 1 / Math.sqrt(n - 1);

/** {pilot: [[opponent, score, weight]]} for one order [[pilot, place]]; a pilot listed twice keeps the better place. */
export function pairGames(order, weight) {
  const best = new Map();
  for (const [p, pl] of order) if (!best.has(p) || pl < best.get(p)) best.set(p, pl);
  const w = weight * fieldWeight(best.size), out = {};
  for (const [a, pa] of best) for (const [b, pb] of best) if (a !== b) (out[a] ||= []).push([b, pa < pb ? 1 : pa > pb ? 0 : 0.5, w]);
  return out;
}

/** A Glicko-2 period that can't blow up: no-information results count as no race; volatility capped. */
export function safeUpdate(p, games, cfg) {
  if (!games.length) return update(p, games, cfg.tau, cfg.max_rd);
  let vInv = 0, dSum = 0;
  for (const [muJ, phiJ, s, w] of games) { const gj = g(phiJ), e = expected(p.mu, muJ, phiJ); vInv += w * gj * gj * e * (1 - e); dSum += w * gj * (s - e); }
  if (!(vInv > 1e-12)) { const q = p.copy(); idle(q, cfg.max_rd); return q; }
  const cap = cfg.max_volatility;
  let q = null, ok = false;
  try { q = update(p, games, cfg.tau, cfg.max_rd); ok = [q.mu, q.phi, q.sigma].every(Number.isFinite); } catch (e) { ok = false; }
  if (ok && !(cap && q.sigma > cap)) return q;
  const sigma = ok ? Math.min(q.sigma, cap) : Math.min(p.sigma, cap || p.sigma);
  const phiStar = Math.sqrt(p.phi ** 2 + sigma ** 2), phiNew = 1 / Math.sqrt(1 / phiStar ** 2 + vInv);
  return raw(p.mu + phiNew ** 2 * dSum, Math.min(phiNew, cfg.max_rd / SCALE), sigma);
}

/** The ratings of one class (or a whole discipline), built by replaying its events in date order. */
export class Ranking {
  constructor(rules, visitors = []) {
    this.rules = loadRules(rules);
    this.cfg = {...this.rules.rating, practice_weight: this.rules.practice.weight};
    this.visitors = new Set(visitors);
    this.players = new Map(); this.lastWeek = new Map(); this.lastDate = new Map(); this.events = new Map();
    this.racesHeld = 0; this.raceAt = new Map();
  }
  replay(events, asOf) {
    for (const ev of [...events].sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0)) if (ev.date <= asOf) this.addEvent(ev, asOf);
    return this;
  }
  addEvent(ev, asOf) {
    const cfg = this.cfg, w = week(ev.date);
    let weight = ev.practice ? cfg.practice_weight : 1;
    if (cfg.age_half_life_years) weight *= 0.5 ** (Math.max(0, days(ev.date, asOf) / 365.25) / cfg.age_half_life_years);
    const orders = [[ev.speed || [], cfg.speed_weight], [ev.finish || [], 1]], games = {};
    const add = (p, gl) => (games[p] ||= []).push(...gl);
    for (const [o, ow] of orders) for (const [p, gl] of Object.entries(pairGames(o.filter(x => !this.visitors.has(x[0])), weight * ow))) add(p, gl);
    for (const [o, ow] of orders) for (const [p, gl] of Object.entries(pairGames(o, weight * ow))) if (this.visitors.has(p)) add(p, gl);
    this.racesHeld++;
    for (const p of Object.keys(games)) {
      if (!this.players.has(p)) {
        const act = [...this.players].filter(([o]) => !this.visitors.has(o) && w - (this.lastWeek.get(o) ?? -1e9) <= 52).map(([, q]) => q.rating);
        const start = act.length && cfg.newcomer_at_class_average ? act.reduce((s, x) => s + x, 0) / act.length : cfg.starting_rating;
        this.players.set(p, new Player(start, cfg.starting_rd, cfg.starting_volatility));
      } else for (let k = 0; k < Math.max(0, w - this.lastWeek.get(p) - 1); k++) idle(this.players.get(p), cfg.max_rd);
    }
    const before = new Map([...this.players].map(([p, q]) => [p, q.copy()]));
    for (const [p, gl] of Object.entries(games)) {
      this.players.set(p, safeUpdate(before.get(p), gl.map(([o, s, wt]) => [before.get(o).mu, before.get(o).phi, s, wt]), cfg));
      this.lastWeek.set(p, w); this.lastDate.set(p, ev.date); this.events.set(p, (this.events.get(p) || 0) + 1); this.raceAt.set(p, this.racesHeld);
    }
  }
  /** A copy of a pilot's rating on a date: uncertainty grown for the weeks since they last raced. */
  on(pilot, date, untilWeekBefore = false) {
    const q = this.players.get(pilot).copy();
    for (let k = 0; k < Math.max(0, week(date) - this.lastWeek.get(pilot) - (untilWeekBefore ? 1 : 0)); k++) idle(q, this.cfg.max_rd);
    return q;
  }
  /** The ranking list, best first: the locals, or with visitors = true the visitors' own list. */
  leaderboard(asOf, visitors = false) {
    const cfg = this.cfg, rows = [], r1 = x => Math.round(x * 10) / 10;
    for (const p of this.players.keys()) {
      if (this.visitors.has(p) !== visitors) continue;
      const q = this.on(p, asOf), mr = cfg.missed_race_fade;
      const fade = mr ? Math.min(mr.max_points, mr.points_per_race * (this.racesHeld - this.raceAt.get(p))) : 0;
      rows.push({pilot: p, score: r1(q.rating - cfg.leaderboard_rd_multiplier * q.rd - fade), rating: r1(q.rating), uncertainty: r1(q.rd),
                 events: this.events.get(p), last_raced: this.lastDate.get(p), missed_race_fade: fade});
    }
    return rows.sort((a, b) => b.score - a.score);
  }
}

/** {class: Ranking}: each class rated on its own. */
export function byClass(events, asOf, rules, visitors = []) {
  const out = {};
  for (const ev of [...events].sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0)) if (ev.date <= asOf) {
    const c = ev.class || ""; (out[c] ||= new Ranking(rules, visitors)).addEvent(ev, asOf);
  }
  return out;
}
/** One ranking for a whole discipline: every class's results rated together. */
export const overall = (events, asOf, rules, visitors = []) => new Ranking(rules, visitors).replay(events, asOf);

// ---------- results ----------

/** [[pilot, place]] from {pilot: [[lap times], ...one list per session]}: best `run` laps in a row, then best single lap. */
export function speedOrder(lapsByPilot, run = 3) {
  const bestRun = {}, bestLap = {};
  for (const [p, sessions] of Object.entries(lapsByPilot)) for (const laps of sessions) {
    if (laps.length) bestLap[p] = Math.min(bestLap[p] ?? Infinity, ...laps);
    for (let i = 0; i + run <= laps.length; i++) { const t = laps.slice(i, i + run).reduce((s, x) => s + x, 0); if (t < (bestRun[p] ?? Infinity)) bestRun[p] = t; }
  }
  const ranked = Object.keys(bestRun).sort((a, b) => bestRun[a] - bestRun[b]).concat(Object.keys(bestLap).filter(p => !(p in bestRun)).sort((a, b) => bestLap[a] - bestLap[b]));
  const key = p => p in bestRun ? `0:${bestRun[p]}` : `1:${bestLap[p]}`, out = [];
  ranked.forEach((p, i) => out.push([p, i && key(p) === key(ranked[i - 1]) ? out[i - 1][1] : i + 1]));
  return out;
}
/** [[pilot, place]] for a final: starters [[pilot, laps, time]] by laps then time, then non-starters in the event's order. */
export function finishingOrder(starters, nonStarters = []) {
  const out = [...starters].sort((a, b) => b[1] - a[1] || a[2] - b[2]).map(([p], i) => [p, i + 1]), seen = new Set(out.map(x => x[0]));
  for (const p of nonStarters) if (!seen.has(p)) { seen.add(p); out.push([p, out.length + 1]); }
  return out;
}
/** A practice night: [order, leftOut]. Short runs in the slower half don't count for the rating. */
export function practiceNight(lapsByPilot, rules) {
  const r = loadRules(rules), order = speedOrder(lapsByPilot, r.results.speed_run_laps);
  const total = Object.fromEntries(order.map(([p]) => [p, lapsByPilot[p].reduce((s, x) => s + x.length, 0)])), xs = Object.values(total).sort((a, b) => a - b);
  if (!xs.length) return [order, []];
  const mid = xs.length % 2 ? xs[(xs.length - 1) / 2] : (xs[xs.length / 2 - 1] + xs[xs.length / 2]) / 2, n = order.length;
  const out = order.filter(([p], i) => total[p] < r.practice.short_run_share * mid && i + 1 > n / 2).map(([p]) => p);
  return [order.filter(([p]) => !out.includes(p)), out];
}

// ---------- championships ----------

/** Points for a place (1 = winner) in a final of `field` pilots. */
export function placePoints(place, field, rules) {
  const ch = loadRules(rules).championship, table = ch.points_table || [], pod = ch.podium_bonus || [];
  return (ch.per_pilot_beaten || 0) * (field - place) + (table[place - 1] || 0) + (pod[place - 1] || 0);
}
/** How many finals count for each pilot in a season of `finals` finals. */
export function counted(finals, rules) {
  const ch = loadRules(rules).championship;
  const n = ch.counted === "all" ? finals : ch.counted === "half_plus_one" ? Math.floor(finals / 2) + 1 : +ch.counted;
  return Math.min(finals, n, ch.max_counted || finals);
}
/** The season table, best first. finals: [{order: [pilot...], fastest}] in date order. Dropped results are negative. */
export function season(finals, visitors = [], rules, points = placePoints) {
  rules = loadRules(rules); const ch = rules.championship, vis = new Set(visitors);
  finals = finals.filter(f => new Set(f.order).size >= ch.min_field);
  const at = new Map(), places = new Map();
  finals.forEach((f, i) => {
    const full = [...new Set(f.order)];
    full.forEach((p, j) => {
      if (vis.has(p)) return;
      const place = j + 1;
      if (!at.has(p)) { at.set(p, new Map()); places.set(p, []); }
      at.get(p).set(i, points(place, full.length, rules) + (f.fastest === p ? ch.fastest_lap_point || 0 : 0));
      const pl = places.get(p); while (pl.length < place) pl.push(0); pl[place - 1]++;
    });
  });
  const keep = counted(finals.length, rules), rows = new Map();
  for (const [p, mine] of at) {
    const best = new Set([...mine.keys()].sort((a, b) => mine.get(b) - mine.get(a) || a - b).slice(0, keep)), pl = places.get(p);
    rows.set(p, {pilot: p, points: [...best].reduce((s, i) => s + mine.get(i), 0), finals: mine.size, wins: pl[0] || 0,
                 podiums: (pl[0] || 0) + (pl[1] || 0) + (pl[2] || 0), results: finals.map((_, i) => !mine.has(i) ? null : best.has(i) ? mine.get(i) : -mine.get(i))});
  }
  const width = Math.max(0, ...[...places.values()].map(x => x.length));
  const countback = p => { const pl = places.get(p); return Array.from({length: width}, (_, i) => -(pl[i] || 0)); };
  const dropped = p => rows.get(p).results.filter(x => x !== null && x < 0).map(x => -Math.abs(x)).sort((a, b) => a - b).concat([0]);
  const cmpList = (a, b) => { for (let i = 0; i < Math.max(a.length, b.length); i++) { const d = (a[i] ?? -Infinity) - (b[i] ?? -Infinity); if (d) return d; } return 0; };
  const order = [...rows.keys()].sort((a, b) => rows.get(b).points - rows.get(a).points || cmpList(countback(a), countback(b)) || cmpList(dropped(a), dropped(b)));
  const level = p => JSON.stringify([rows.get(p).points, countback(p)]);
  for (let j = 0; j < order.length;) {
    const grp = order.slice(j).filter(p => level(p) === level(order[j]));
    if (grp.length === 2) {
      const [a, b] = grp, A = at.get(a), B = at.get(b), both = [...A.keys()].filter(i => B.has(i));
      if (both.filter(i => B.get(i) > A.get(i)).length > both.filter(i => A.get(i) > B.get(i)).length) { order[j] = b; order[j + 1] = a; }
    }
    j += grp.length;
  }
  return order.map(p => rows.get(p));
}
/** The finals of one season (a year, and a class when given), in date order, for season(). */
export const finalsFromEvents = (events, year, cls = null, practice = false, division = null) => {
  const keep = (e, p) => division === null || (e.divisions || {})[p] === division;
  return [...events]
    .sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0)
    .filter(e => e.date.startsWith(year) && e.finish?.length && (cls === null || (e.class || "") === cls) && (practice || !e.practice))
    .map(e => ({order: [...e.finish].sort((a, b) => a[1] - b[1]).map(x => x[0]).filter(p => keep(e, p)), fastest: keep(e, e.fastest ?? null) ? e.fastest : null}));
};

// ---------- predictions ----------

/** The chance that pilot A finishes ahead of pilot B (0 to 1), pulled toward 50 %. */
export function winChance(ratingA, rdA, ratingB, rdB, rules) {
  const pr = loadRules(rules).predict, q = Math.log(10) / 400;
  const gg = 1 / Math.sqrt(1 + 3 * q * q * (rdA ** 2 + rdB ** 2) / Math.PI ** 2), p0 = 1 / (1 + 10 ** (-gg * (ratingA - ratingB) / 400));
  const s = pr.pull + pr.pull_per_100_uncertainty * Math.max(0, Math.max(rdA, rdB) - pr.pull_from_uncertainty) / 100;
  return 1 / (1 + Math.exp(-Math.log(p0 / (1 - p0)) / s));
}
/** The chance as shown: a whole percent rounded toward 50, kept between 10 and 90. */
export function shown(p, rules) {
  const pr = loadRules(rules).predict, v = p * 100;
  return Math.min(pr.shown_max, Math.max(pr.shown_min, v >= 50 ? Math.floor(v) : Math.ceil(v)));
}

// ---------- forecast ----------

/** {pilot: {title, podium, likely_place}} from season() rows so far, ratings {pilot: rating}, finals left and held. */
export function seasonForecast(standings, ratings, racesLeft, racesHeld, rules) {
  rules = loadRules(rules); const fc = rules.forecast, pilots = standings.map(r => r.pilot);
  if (!pilots.length) return {};
  let seed = fc.seed; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;  // the same numbers in every run
  const vals = Object.values(ratings), floor = vals.length ? Math.min(...vals) : rules.rating.starting_rating;
  const R = Object.fromEntries(pilots.map(p => [p, ratings[p] ?? floor]));
  const turnout = Object.fromEntries(standings.map(r => [r.pilot, Math.min(1, Math.max(0.05, r.results.filter(x => x !== null).length / Math.max(1, racesHeld)))]));
  const base = Object.fromEntries(standings.map(r => [r.pilot, r.results.filter(x => x !== null).map(Math.abs)]));
  const keep = counted(racesHeld + racesLeft, rules), n = fc.simulations, places = Object.fromEntries(pilots.map(p => [p, new Array(pilots.length + 1).fill(0)]));
  for (let s = 0; s < n; s++) {
    const got = Object.fromEntries(pilots.map(p => [p, [...base[p]]]));
    for (let d = 0; d < racesLeft; d++) {
      const here = pilots.filter(p => rnd() < turnout[p]).map(p => [p, R[p] - SCALE * Math.log(-Math.log(rnd() || 1e-9))]).sort((a, b) => b[1] - a[1]);
      here.forEach(([p], i) => got[p].push(placePoints(i + 1, here.length, rules)));
    }
    const total = Object.fromEntries(pilots.map(p => [p, got[p].sort((a, b) => b - a).slice(0, keep).reduce((x, y) => x + y, 0)]));
    [...pilots].sort((a, b) => total[b] - total[a] || pilots.indexOf(a) - pilots.indexOf(b)).forEach((p, i) => places[p][i + 1]++);
  }
  const out = {};
  for (const p of pilots) {
    let cum = 0, med = 0;
    for (let i = 1; i <= pilots.length; i++) { cum += places[p][i]; if (!med && cum >= n / 2) med = i; }
    out[p] = {title: places[p][1] / n, podium: (places[p][1] + (places[p][2] || 0) + (places[p][3] || 0)) / n, likely_place: med};
  }
  return out;
}

// ---------- season awards ----------

const expectedElo = (r, ro) => 1 / (1 + 10 ** ((ro - r) / 400));
/** games: [[rival rating, score, weight]] -> the level that best explains them (a performance rating). */
export function performance(games) {
  const tw = games.reduce((s, x) => s + x[2], 0); if (tw <= 0) return null;
  const avg = games.reduce((s, x) => s + x[0] * x[2], 0) / tw, gs = games.concat([[avg, 0.5, 1]]), got = gs.reduce((s, x) => s + x[1] * x[2], 0);
  let lo = avg - 2000, hi = avg + 2000;
  for (let k = 0; k < 60; k++) { const mid = (lo + hi) / 2; if (gs.reduce((s, x) => s + expectedElo(mid, x[0]) * x[2], 0) < got) lo = mid; else hi = mid; }
  return (lo + hi) / 2;
}
/** [{year: {pilot: level}}, {pilot: {year: races}}] from events, from one replay of the whole history (no aging). */
export function seasonLevels(events, rules, visitors = []) {
  const rk = new Ranking(merge(loadRules(rules), {rating: {age_half_life_years: null}}), visitors), games = {}, races = {};
  for (const e of [...events].sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0)) {
    const y = e.date.slice(0, 4), before = new Map([...rk.players].map(([p, q]) => [p, q.rating]));
    for (const o of [e.speed || [], e.finish || []]) for (const [p, gl] of Object.entries(pairGames(o, 1))) if (!rk.visitors.has(p))
      ((games[y] ||= {})[p] ||= []).push(...gl.map(([o2, s, w]) => [before.get(o2) ?? rk.cfg.starting_rating, s, w]));
    for (const p of new Set((e.finish?.length ? e.finish : e.speed || []).map(x => x[0]))) (races[p] ||= {})[y] = (races[p][y] || 0) + 1;
    rk.addEvent(e, e.date);
  }
  const levels = {};
  for (const [y, ps] of Object.entries(games)) levels[y] = Object.fromEntries(Object.entries(ps).map(([p, gs]) => [p, performance(gs)]));
  return [levels, races];
}
/** Driver of the Year, Overall Champion, Rookie of the Year and Most Improved for every year (winners only). */
export function seasonAwards(levels, races, champions = {}, rules) {
  const a = loadRules(rules).awards, out = {}, rookieWon = new Set(), rnd = Math.round; let first = null;
  const firstYear = p => Object.keys(races[p]).sort()[0], start = Object.keys(races).map(firstYear).filter(Boolean).sort()[0];
  for (const y of Object.keys(levels).sort()) {
    const lv = levels[y], cands = Object.keys(lv).filter(p => (races[p][y] || 0) >= a.min_races), res = {};
    const order = ps => [...ps].sort((p, q) => rnd(lv[q]) - rnd(lv[p]) || races[q][y] - races[p][y] || (p < q ? -1 : p > q ? 1 : 0));
    if (cands.length >= a.min_field) {
      res.driver_of_the_year = order(cands).slice(0, 1);
      const ch = order(cands.filter(p => (champions[y] || []).includes(p))); if (ch.length) res.overall_champion = ch.slice(0, 1);
      first ||= y;
    }
    const before = Object.fromEntries(cands.map(p => [p, Object.entries(races[p]).filter(([yy]) => yy < y).reduce((s, [, n]) => s + n, 0)]));
    const rk = cands.filter(p => !rookieWon.has(p) && before[p] < a.rookie_races_before && +y - +firstYear(p) < a.rookie_years && firstYear(p) !== start);
    if (first && y > first && rk.length) {
      const ro = order(rk); res.rookie_of_the_year = ro.filter(p => rnd(lv[ro[0]]) - rnd(lv[p]) < a.rookie_share_points).slice(0, a.rookie_max_winners);
      res.rookie_of_the_year.forEach(p => rookieWon.add(p));
    }
    const taken = new Set([...(res.driver_of_the_year || []), ...(res.rookie_of_the_year || [])]), gains = {};
    for (const p of cands) {
      const past = Object.entries(races[p]).filter(([yy, n]) => yy < y && n >= a.min_races && levels[yy]?.[p] != null).map(([yy]) => levels[yy][p]);
      if (past.length && !taken.has(p) && rnd(lv[p]) - rnd(Math.max(...past)) > 0) gains[p] = rnd(lv[p]) - rnd(Math.max(...past));
    }
    const best = Object.keys(gains).sort((p, q) => gains[q] - gains[p] || rnd(lv[q]) - rnd(lv[p]) || (p < q ? -1 : p > q ? 1 : 0));
    if (best.length) res.most_improved = best.slice(0, a.improved_max_winners).filter(p => gains[best[0]] - gains[p] < a.improved_share_points);
    out[y] = res;
  }
  return out;
}

// ---------- input and everything at once ----------

/** Events from CSV text: date,class,result,place,pilot (optional: event, practice). See docs/format.md. */
export function readCsv(text) {
  const rows = text.replace(/^﻿/, "").split(/\r?\n/).filter(l => l.trim()).map(l => l.split(",").map(x => x.trim()));
  const head = rows.shift().map(h => h.toLowerCase()), col = n => head.indexOf(n), events = new Map();
  for (const r of rows) {
    const get = n => col(n) >= 0 ? r[col(n)] || "" : "", key = [get("date"), get("class"), get("event")].join("\u0000");
    if (!events.has(key)) events.set(key, {date: get("date"), ...(get("class") ? {class: get("class")} : {}), ...(get("event") ? {event: get("event")} : {})});
    const ev = events.get(key), kind = get("result").toLowerCase();
    if (/^(yes|y|true|1)$/i.test(get("practice"))) ev.practice = true;
    if (kind === "fastest") { ev.fastest = get("pilot"); continue; }
    if (kind !== "finish" && kind !== "speed") throw new Error(`result must be finish, speed or fastest, not "${get("result")}"`);
    (ev[kind] ||= []).push([get("pilot"), parseInt(get("place"), 10)]);
  }
  for (const ev of events.values()) for (const k of ["finish", "speed"]) if (ev[k]) ev[k].sort((a, b) => a[1] - b[1]);
  return [...events.values()].sort((a, b) => (a.date + "\u0000" + (a.class || "") + "\u0000" + (a.event || "")) < (b.date + "\u0000" + (b.class || "") + "\u0000" + (b.event || "")) ? -1 : 1);
}

/** Everything at once: rankings, visitors' lists, championships and awards (the same as python3 -m racerank.compute). */
export function compute(events, asOf, rules, visitors = []) {
  rules = loadRules(rules); events = events.filter(e => e.date <= asOf);
  const classes = [...new Set(events.map(e => e.class || ""))].sort(), out = {as_of: asOf, rules, rankings: {}, visitors: {}, championships: {}, awards: {}};
  for (const [c, rk] of Object.entries(byClass(events, asOf, rules, visitors))) { out.rankings[c] = rk.leaderboard(asOf); out.visitors[c] = rk.leaderboard(asOf, true); }
  if (classes.length > 1) out.rankings.overall = overall(events, asOf, rules, visitors).leaderboard(asOf);
  const champs = {};
  for (const c of classes) for (const y of [...new Set(events.filter(e => (e.class || "") === c).map(e => e.date.slice(0, 4)))].sort()) {
    const t = season(finalsFromEvents(events, y, c), visitors, rules); (out.championships[c] ||= {})[y] = t;
    if (t.length) (champs[y] ||= []).push(t[0].pilot);
    const divs = [...new Set(events.filter(e => (e.class || "") === c && e.date.startsWith(y)).flatMap(e => Object.values(e.divisions || {})))].sort();
    for (const d of divs) (out.championships[c ? `${c} · ${d}` : d] ||= {})[y] = season(finalsFromEvents(events, y, c, false, d), visitors, rules);
  }
  const [levels, races] = seasonLevels(events, rules, visitors);
  out.awards = seasonAwards(levels, races, champs, rules);
  return out;
}

// ---------- workbooks ----------

/** A spreadsheet date (text, Date, or a serial day number) as YYYY-MM-DD. */
export function isoDate(v) {
  if (v instanceof Date) return `${v.getFullYear()}-${String(v.getMonth() + 1).padStart(2, "0")}-${String(v.getDate()).padStart(2, "0")}`;
  if (typeof v === "number" && v > 20000 && v < 80000) return new Date(Math.round((v - 25569) * 864e5)).toISOString().slice(0, 10);
  const s = String(v ?? "").trim(), m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  return m ? `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}` : s;
}

/**
 * Events from a workbook: {tab name: rows (arrays of cells)}. See docs/format.md.
 * - Results tabs have a header row with date, pilot and finish (or qualifying); optional: fastest lap, class, division,
 *   subclass, car, race (or event), practice. See read_tabs in racerank/io.py for what each means; divisions named in
 *   the "separate divisions" setting are ranked as their own class.
 *   The class is the tab's name without its year ("2026 Buggy" is Buggy) unless the tab has a class column.
 * - The racer column may be called racer, pilot, driver, rider, runner, athlete or name.
 * - A "Racers" tab (or Pilots, Drivers, Riders, Runners, Athletes): racer, visitor (x), also written as (other spellings, comma-separated).
 * - A "Settings" tab: setting, value. "rule set", "as of", any rule such as championship.max_counted, and the
 *   club site's details (SITE_SETTINGS): club name, sport, language, colour, logo, web address.
 * Returns {events, visitors, rules, asOf, site: {name, sport, language, colour, logo, address}, tabs: [{name, class, races, rows}]}.
 */
export const SITE_SETTINGS = {"club name": "name", sport: "sport", language: "language", colour: "colour", color: "colour", logo: "logo", "web address": "address"};

export function readTabs(tabs) {
  const low = x => String(x ?? "").trim().toLowerCase(), yes = x => x === true || /^(x|yes|y|1|true)$/i.test(String(x ?? "").trim());
  const names = Object.keys(tabs), find = (...n) => names.find(t => n.includes(low(t)));
  const WHO = ["racer", "pilot", "driver", "rider", "runner", "athlete", "name"], who = h => WHO.map(n => h.indexOf(n)).find(i => i >= 0) ?? -1;
  const alias = {}, visitors = new Set(), settings = {rules: "default", changes: {}, site: {}, separate: new Set()};
  const pt = find("racers", "pilots", "drivers", "riders", "runners", "athletes");
  if (pt) {
    const [h, ...rows] = tabs[pt], c = n => h.map(low).indexOf(n);
    for (const r of rows) {
      const p = String(r[who(h.map(low))] ?? "").trim(); if (!p) continue;
      if (c("visitor") >= 0 && yes(r[c("visitor")])) visitors.add(p);
      if (c("also written as") >= 0) String(r[c("also written as")] ?? "").split(",").map(s => s.trim()).filter(Boolean).forEach(a => alias[a.toLowerCase()] = p);
    }
  }
  const st = find("settings");
  if (st) for (const [k0, v] of tabs[st].slice(1)) {
    const k = low(k0); if (!k || k.startsWith("#") || v === "" || v == null) continue;
    if (k === "rule set") settings.rules = String(v).trim();
    else if (k === "as of") settings.asOf = isoDate(v);
    else if (k === "separate divisions") settings.separate = new Set(String(v).split(",").map(x => x.trim().toLowerCase()).filter(Boolean));
    else if (SITE_SETTINGS[k]) settings.site[SITE_SETTINGS[k]] = String(v).trim();
    else if (k.includes(".")) {
      let val = v; if (typeof v === "string" && /^[\[{]/.test(v.trim())) val = JSON.parse(v);
      const path = k.split("."); let o = settings.changes;
      path.slice(0, -1).forEach(p => o = o[p] ||= {}); o[path.at(-1)] = val;
    }
  }
  const events = new Map(), read = [];
  for (const name of names) {
    const rows = tabs[name] || [], hi = rows.findIndex(r => r && r.some(x => low(x) === "date") && who(r.map(low)) >= 0);
    if (hi < 0) continue;
    const h = rows[hi].map(low), c = (...n) => n.map(x => h.indexOf(x)).find(i => i >= 0) ?? -1;
    const cD = c("date"), cP = who(h), cF = c("finish"), cQ = c("qualifying", "speed"), cL = c("fastest lap", "fastest"), cC = c("class"), cE = c("race", "event"), cV = c("visitor");
    const cDv = c("division"), cS = c("subclass"), cCar = c("car"), cPr = c("practice");
    if (cF < 0 && cQ < 0) continue;
    const tabClass = String(name).replace(/(^|\s)(19|20)\d\d(\s|$)/, " ").trim();
    const info = {name, class: tabClass, races: new Set(), rows: 0};
    for (const r of rows.slice(hi + 1)) {
      if (!r) continue;
      const date = isoDate(r[cD]); let pilot = String(r[cP] ?? "").trim();
      if (!/^\d{4}-\d\d-\d\d$/.test(date) || !pilot) continue;
      pilot = alias[pilot.toLowerCase()] || pilot;
      let cls = cC >= 0 && String(r[cC] ?? "").trim() ? String(r[cC]).trim() : tabClass;
      const txt = i => i >= 0 ? String(r[i] ?? "").trim() : "", ev = txt(cE), sub = txt(cS), car = txt(cCar);
      let div = txt(cDv);
      if (div && settings.separate.has(div.toLowerCase())) { cls = `${cls} ${div}`.trim(); div = ""; }  // its own class: no division table inside it
      const key = [date, cls, ev, sub].join("\u0000");
      if (!events.has(key)) events.set(key, {date, ...(cls ? {class: cls} : {}), ...(ev ? {event: ev} : {}), ...(sub ? {subclass: sub} : {})});
      const e = events.get(key), f = parseInt(r[cF], 10), q = parseInt(r[cQ], 10);
      if (!isNaN(f)) (e.finish ||= []).push([pilot, f]);
      if (!isNaN(q)) (e.speed ||= []).push([pilot, q]);
      if (cL >= 0 && yes(r[cL])) e.fastest = pilot;
      if (div) (e.divisions ||= {})[pilot] = div;
      if (car) (e.cars ||= {})[pilot] = car;
      if (cPr >= 0 && yes(r[cPr])) e.practice = true;
      if (cV >= 0 && yes(r[cV])) visitors.add(pilot);
      info.races.add(key); info.rows++;
    }
    read.push({...info, races: info.races.size});
  }
  for (const e of events.values()) for (const k of ["finish", "speed"]) if (e[k]) e[k].sort((a, b) => a[1] - b[1]);
  const list = [...events.entries()].sort((a, b) => a[0] < b[0] ? -1 : 1).map(x => x[1]);
  return {events: list, visitors: [...visitors], rules: merge(loadRules(settings.rules), settings.changes), asOf: settings.asOf, site: settings.site, tabs: read};
}

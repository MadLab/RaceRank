// RaceRank: ratings, rankings, championships and season awards for racing, built on Glicko-2.
// Checked against fixed expected results (tests/vectors/) and unit tests (tests/).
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
    if (!Object.hasOwn(RULESETS, rules)) throw new Error(`No rule set named "${rules}". The rule sets are: ${availableRules().join(", ")}`);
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
    const newcomer = () => {  // a new pilot starts at the average of the class's locals who raced in the last 52 weeks
      const act = [...this.players].filter(([o]) => !this.visitors.has(o) && w - (this.lastWeek.get(o) ?? -1e9) <= 52).map(([, q]) => q.rating);
      const start = act.length && cfg.newcomer_at_class_average ? act.reduce((s, x) => s + x, 0) / act.length : cfg.starting_rating;
      return new Player(start, cfg.starting_rd, cfg.starting_volatility);
    };
    for (const p of Object.keys(games)) {
      if (!this.players.has(p)) this.players.set(p, newcomer());
      else for (let k = 0; k < Math.max(0, w - this.lastWeek.get(p) - 1); k++) idle(this.players.get(p), cfg.max_rd);
    }
    const before = new Map([...this.players].map(([p, q]) => [p, q.copy()]));
    // A local with no rating yet who raced only visitors gets no games, so isn't rated; their visitors play them as a newcomer.
    const fresh = newcomer(), rival = o => before.get(o) ?? fresh;
    for (const [p, gl] of Object.entries(games)) {
      this.players.set(p, safeUpdate(before.get(p), gl.map(([o, s, wt]) => { const q = rival(o); return [q.mu, q.phi, s, wt]; }), cfg));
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

// ---------- the prediction test ----------

/**
 * How well the ratings predict races they haven't seen. Every event is replayed in date order; before each one,
 * every pair of pilots in its finishing order gets a win chance from the ratings as they stood, checked against
 * what happened. Only pairs where both pilots already had a result count.
 * Returns {pairs, log_loss, brier, right_calls}: log loss is the main score (lower is better), the Brier score is
 * the average squared miss (lower is better), right calls is how often the favourite finished ahead (0 to 1).
 */
export function backtest(events, rules, visitors = []) {
  rules = loadRules(rules);
  events = [...events].sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
  const last = events.length ? events[events.length - 1].date : "2000-01-01", byCls = {};
  let n = 0, ll = 0, brier = 0, right = 0;
  for (const ev of events) {
    const rk = byCls[ev.class || ""] ||= new Ranking(rules, visitors);
    const order = [...(ev.finish || [])].sort((a, b) => a[1] - b[1]), now = new Map();
    for (const [p] of order) if (rk.players.has(p)) now.set(p, rk.on(p, ev.date, true));
    for (let i = 0; i < order.length; i++) for (let j = i + 1; j < order.length; j++) {
      const [a, pa] = order[i], [b, pb] = order[j];
      if (!now.has(a) || !now.has(b) || pa === pb) continue;
      const A = now.get(a), B = now.get(b);
      const p = Math.min(Math.max(winChance(A.rating, A.rd, B.rating, B.rd, rk.rules), 1e-6), 1 - 1e-6);
      n++; ll -= Math.log(p); brier += (1 - p) ** 2; if (p > 0.5) right++;
    }
    rk.addEvent(ev, last);
  }
  return {pairs: n, log_loss: n ? ll / n : null, brier: n ? brier / n : null, right_calls: n ? right / n : null};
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

// ---------- everything at once ----------

/** Everything at once: rankings, visitors' lists, championships and awards (the same as the racerank compute command). */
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

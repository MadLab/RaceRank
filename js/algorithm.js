// RaceRank: ratings, rankings and predictions for racing, built on Glicko-2.
// Checked against fixed expected results (tests/vectors/) and unit tests (tests/).
// Runs in browsers, Node, Deno and Cloudflare Workers. Explanations of each rule: docs/why.md.
// Made by MadLab (https://madlab.com). Apache 2.0.

import { rate } from "@madlab/glicko2";
import { defaults } from "./defaults.js";

// ---------- rules ----------

const clone = x => JSON.parse(JSON.stringify(x));
const isObj = x => x && typeof x === "object" && !Array.isArray(x);

function merge(base, changes) {
  const out = clone(base);
  for (const [k, v] of Object.entries(changes || {})) out[k] = isObj(v) && isObj(out[k]) ? merge(out[k], v) : clone(v);
  return out;
}

/** Copy rating settings so each model can tune its own parameters. */
export function loadRules(rules = {}, changes = {}) {
  if (rules === "default") rules = {};
  for (const options of [rules, changes]) {
    if (!isObj(options)) throw new TypeError("Expected RaceRank settings");
    for (const key of Object.keys(options)) {
      if (!Object.hasOwn(defaults, key)) throw new Error("Unknown RaceRank setting: " + key);
    }
  }
  return merge(merge(defaults, rules), changes);
}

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
  const player = {rating: p.rating, rd: p.rd, volatility: p.sigma};
  const results = games.map(([mu, phi, score, weight]) => ({
    opponent: {rating: mu * SCALE + 1500, rd: phi * SCALE},
    score,
    weight,
  }));
  const rated = rate(player, results, {tau, maxRd, epsilon: eps});
  return new Player(rated.rating, rated.rd, rated.volatility);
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
  const w = weight * fieldWeight(best.size), out = Object.create(null);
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
  addEvent(ev, asOf = ev.date) {
    const cfg = this.cfg, w = week(ev.date);
    let weight = ev.practice ? cfg.practice_weight : 1;
    if (cfg.age_half_life_years) weight *= 0.5 ** (Math.max(0, days(ev.date, asOf) / 365.25) / cfg.age_half_life_years);
    const orders = [[ev.speed || [], cfg.speed_weight], [ev.finish || [], 1]], games = Object.create(null);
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
  const out = Object.create(null);
  for (const ev of [...events].sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0)) if (ev.date <= asOf) {
    const c = ev.class || ""; (out[c] ||= new Ranking(rules, visitors)).addEvent(ev, asOf);
  }
  return out;
}
/** One ranking for a whole discipline: every class's results rated together. */
export const overall = (events, asOf, rules, visitors = []) => new Ranking(rules, visitors).replay(events, asOf);

// ---------- predictions ----------
const predictionSettings = rules => ({...defaults.predict, ...rules?.predict});

/** The chance that pilot A finishes ahead of pilot B (0 to 1), pulled toward 50 %. */
export function winChance(ratingA, rdA, ratingB, rdB, rules) {
  const pr = predictionSettings(rules), q = Math.log(10) / 400;
  const gg = 1 / Math.sqrt(1 + 3 * q * q * (rdA ** 2 + rdB ** 2) / Math.PI ** 2), p0 = 1 / (1 + 10 ** (-gg * (ratingA - ratingB) / 400));
  const s = pr.pull + pr.pull_per_100_uncertainty * Math.max(0, Math.max(rdA, rdB) - pr.pull_from_uncertainty) / 100;
  return 1 / (1 + Math.exp(-Math.log(p0 / (1 - p0)) / s));
}
/** The chance as shown: a whole percent rounded toward 50, kept between 10 and 90. */
export function shown(p, rules) {
  const pr = predictionSettings(rules), v = p * 100;
  return Math.min(pr.shown_max, Math.max(pr.shown_min, v >= 50 ? Math.floor(v) : Math.ceil(v)));
}

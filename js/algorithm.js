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
  for (const {rating, predict} of [rules, changes]) {
    if (rating && ("leaderboard_rd_multiplier" in rating || "missed_race_fade" in rating) ||
        predict && ("shown_min" in predict || "shown_max" in predict)) {
      throw new Error("Apply display settings to the returned ratings or probabilities.");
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

function checkedWeight(value) {
  if (!Number.isFinite(value) || value < 0) throw new RangeError("Expected a finite nonnegative weight");
  return value;
}

// Stream pairs so a large field needs only one copy of the games for an update.
function visitPairs(order, weight, scale, accept, visit) {
  const best = new Map();
  for (const [p, pl] of order) if (!best.has(p) || pl < best.get(p)) best.set(p, pl);
  if (best.size < 2) return;
  const w = checkedWeight(checkedWeight(weight) * checkedWeight(scale(best.size)));
  for (const [a, pa] of best) {
    if (!accept(a)) continue;
    for (const [b, pb] of best) {
      if (a !== b) visit(a,b,pa < pb ? 1 : pa > pb ? 0 : 0.5,w);
    }
  }
}

/** {pilot: [[opponent, score, weight]]} for one order [[pilot, place]]; a pilot listed twice keeps the better place. */
export function pairGames(order, weight, scale = fieldWeight) {
  const out = Object.create(null);
  visitPairs(order,weight,scale,()=>true,(p,o,s,w)=>(out[p] ||= []).push([o,s,w]));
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

// The portable form stores raw Glicko coordinates. Converting to a displayed
// rating and back would round them. Map insertion order affects newcomer means.
function check(ok, field) {
  if (!ok) throw new TypeError("Invalid RaceRank checkpoint " + field);
}
const hasKeys = (obj, keys) => isObj(obj) && Object.keys(obj).length === keys.length &&
  keys.every(k => Object.hasOwn(obj, k));
const validId = id => typeof id === "string" && id.length > 0;
const positive = n => Number.isFinite(n) && n > 0;
const validDate = date => typeof date === "string" && /^\d{4}-\d\d-\d\d$/.test(date) &&
  Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0, 10) === date;

function checkRules(rules) {
  check(hasKeys(rules, Object.keys(defaults)), "rules");
  for (const [group, settings] of Object.entries(defaults)) {
    const values = rules[group];
    check(hasKeys(values, Object.keys(settings)), group);
    for (const [key, value] of Object.entries(values)) {
      if (key === "newcomer_at_class_average") check(typeof value === "boolean", key);
      else if (key === "starting_rating") check(Number.isFinite(value), key);
      else if (key === "max_volatility" || key === "age_half_life_years") check(value === null || positive(value), key);
      else if (group !== "rating" || key === "speed_weight") check(Number.isFinite(value) && value >= 0, key);
      else check(positive(value), key);
    }
  }
}

function readCheckpoint(data, restore) {
  check(hasKeys(data, ["version", "rules", "visitors", "racesHeld", "latestWeek", "players", "stages"]) &&
    data.version === 1, "format");
  const {rules, visitors, racesHeld, latestWeek, players, stages} = data;
  checkRules(rules);
  check(Array.isArray(visitors) && visitors.every(validId) && new Set(visitors).size === visitors.length, "visitors");
  check(Number.isSafeInteger(racesHeld) && racesHeld >= 0 && (racesHeld === 0 ? latestWeek === null :
    Number.isSafeInteger(latestWeek) && latestWeek >= 0 && latestWeek <= week("9999-12-31")), "calendar");
  check(Array.isArray(players) && (stages === null || Array.isArray(stages)), "rows");
  const result = restore ? new Ranking(rules, visitors, stages === null ? {} : {stageRatings: true}) : null;
  if (result) {
    result.racesHeld = racesHeld;
    if (racesHeld) result.latestWeek = latestWeek;
  }
  const seen = new Set(), latest = new Set(), dates = new Map();
  for (const row of players) {
    check(Array.isArray(row) && row.length === 7, "player row");
    const [id, mu, phi, sigma, date, events, raceAt] = row;
    check(validId(id) && !seen.has(id), "player ID");
    seen.add(id);
    check(Number.isFinite(mu) && Number.isFinite(mu * SCALE) && positive(phi) &&
      Number.isFinite(phi * SCALE) && positive(sigma), "player state");
    check(Number.isSafeInteger(events) && Number.isSafeInteger(raceAt) &&
      events > 0 && events <= raceAt && raceAt <= racesHeld, "activity");
    // All competitors last seen in a given event must agree on its date.
    if (!dates.has(raceAt)) {
      check(validDate(date), "date");
      dates.set(raceAt, {date, period: week(date)});
    }
    const event = dates.get(raceAt);
    check(event.date === date && event.period <= latestWeek, "event date");
    if (raceAt === racesHeld) {
      check(event.period === latestWeek, "last event");
      if (stages !== null) latest.add(id);
    }
    if (result) {
      result.players.set(id, raw(mu, phi, sigma));
      result.lastWeek.set(id, event.period);
      result.lastDate.set(id, date);
      result.events.set(id, events);
      result.raceAt.set(id, raceAt);
    }
  }
  if (stages !== null) {
    for (const row of stages) {
      check(Array.isArray(row) && row.length === 3 && latest.delete(row[0]), "stage participant");
      const [id, finish, speed] = row;
      check((finish === null || Number.isFinite(finish)) && (speed === null || Number.isFinite(speed)) &&
        (finish !== null || speed !== null), "stage ratings");
      if (result) result.stageRatings.set(id, {finish, speed});
    }
    check(!latest.size, "missing stages");
  }
  return result;
}

/** The ratings of one class (or a whole discipline), built by replaying its events in date order. */
export class Ranking {
  constructor(rules, visitors = [], options = {}) {
    if ("clock" in options) throw new TypeError("Ratings use calendar weeks. Remove the clock option.");
    this.options = {...options};
    if (options.stageRatings) this.stageRatings = new Map();
    this.rules = loadRules(rules);
    this.cfg = {...this.rules.rating, practice_weight: this.rules.practice.weight};
    this.visitors = new Set(visitors);
    this.players = new Map(); this.lastWeek = new Map(); this.lastDate = new Map(); this.events = new Map();
    this.racesHeld = 0; this.raceAt = new Map();
  }
  /** Independent in-memory checkpoint. Policy callbacks must be pure. */
  fork() {
    const copy = new Ranking(this.rules, this.visitors, this.options);
    copy.cfg = {...this.cfg};
    for (const [id, player] of this.players) copy.players.set(id, player.copy());
    for (const key of ["lastWeek", "lastDate", "events", "raceAt"]) copy[key] = new Map(this[key]);
    copy.racesHeld = this.racesHeld;
    copy.latestWeek = this.latestWeek;
    if (this.stageRatings) copy.stageRatings = structuredClone(this.stageRatings);
    return copy;
  }
  /** Export portable data for resuming the same sequence and rating policy. */
  snapshot() {
    check(Object.keys(this.options).every(k => k === "stageRatings"), "options. Use fork() for callbacks.");
    const expected = {...this.rules.rating, practice_weight: this.rules.practice.weight};
    check(hasKeys(this.cfg, Object.keys(expected)) &&
      Object.keys(expected).every(k => this.cfg[k] === expected[k]), "modified settings");
    const data = {
      version: 1,
      rules: structuredClone(this.rules),
      visitors: [...this.visitors],
      racesHeld: this.racesHeld,
      latestWeek: this.latestWeek ?? null,
      players: Array.from(this.players, ([id, p]) => [
        id, p.mu, p.phi, p.sigma, this.lastDate.get(id), this.events.get(id), this.raceAt.get(id)
      ]),
      stages: this.stageRatings ? Array.from(this.stageRatings, ([id, s]) => [id, s.finish, s.speed]) : null,
    };
    readCheckpoint(data, false);
    return data;
  }
  /** Restore an independent ranking from a checked JSON checkpoint. */
  static restore(data) {
    return readCheckpoint(data, true);
  }
  replay(events, asOf) {
    for (const ev of [...events].sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0)) if (ev.date <= asOf) this.addEvent(ev, asOf);
    return this;
  }
  addEvent(ev, asOf = ev.date) {
    const cfg = this.cfg, w = week(ev.date);
    if (w < this.latestWeek) throw new RangeError("Supply events in chronological order");
    let weight = ev.practice ? cfg.practice_weight : 1;
    if (cfg.age_half_life_years) weight *= 0.5 ** (Math.max(0, days(ev.date, asOf) / 365.25) / cfg.age_half_life_years);
    const fields = [
      {stage:"speed", order:ev.speed || []},
      {stage:"finish", order:ev.finish || []},
      ...(ev.fields ?? [])
    ];
    const games = Object.create(null);
    // A visitor plays the complete field. Locals play only other locals.
    for (const visitors of this.visitors.size ? [false,true] : [false]) {
      for (const {stage,order,includePair} of fields) {
        if (!["speed","finish"].includes(stage)) throw new TypeError("Expected speed or finish stage");
        if (!order.length) continue;
        const list = visitors ? order : order.filter(([p]) => !this.visitors.has(p));
        if (visitors && !list.some(([p]) => this.visitors.has(p))) continue;
        const base = weight * (stage === "speed" ? cfg.speed_weight : 1);
        visitPairs(list, base, this.options.fieldWeight ?? fieldWeight,
          p=>this.visitors.has(p) === visitors, (p,o,s,wt)=>{
            if (includePair && !includePair(p,o)) return;
            const factor = stage === "speed" && ev.speedComparisonWeight ? ev.speedComparisonWeight(p,o,s) : 1;
            (games[p] ||= []).push([o,s,checkedWeight(wt * checkedWeight(factor)),stage]);
          });
      }
    }

    // Stage changes locally. A failed policy callback must leave the ranking intact.
    // Only this field needs a copy. Compute the pre-event class mean at most once.
    const before = new Map();
    let prior;
    const newcomer = () => {
      if (prior === undefined) {
        let sum = 0, count = 0;
        if (cfg.newcomer_at_class_average) {
          for (const [id, player] of this.players) {
            if (this.visitors.has(id) || w - this.lastWeek.get(id) > 52) continue;
            sum += player.rating;
            count++;
          }
        }
        prior = count ? sum / count : cfg.starting_rating;
      }
      return new Player(prior, cfg.starting_rd, cfg.starting_volatility);
    };
    for (const p of Object.keys(games)) {
      if (!this.players.has(p)) before.set(p, newcomer());
      else {
        const q = this.players.get(p).copy();
        for (let k = 0; k < w - this.lastWeek.get(p) - 1; k++) idle(q, cfg.max_rd);
        before.set(p,q);
      }
    }
    const next = new Map(), stages = new Map();
    for (const [p, gl] of Object.entries(games)) {
      const player = before.get(p);
      const weighted = gl.map(([o,score,wt,stage]) => {
        const rival = before.get(o) ?? this.players.get(o) ?? newcomer();
        const factor = this.options.comparisonWeight ? this.options.comparisonWeight({
          pilot:p, opponent:o, score, stage, rating:player.rating, opponentRating:rival.rating
        }) : 1;
        return [rival.mu,rival.phi,score,checkedWeight(wt * checkedWeight(factor))];
      });
      next.set(p, safeUpdate(player, weighted, cfg));
      if (this.options.stageRatings) {
        const parts = {};
        for (const stage of ["finish","speed"]) {
          const subset = weighted.filter((_,i) => gl[i][3] === stage);
          parts[stage] = subset.length ? safeUpdate(player,subset,cfg).rating : null;
        }
        stages.set(p,parts);
      }
    }
    this.latestWeek = w;
    this.racesHeld++;
    if (this.options.stageRatings) this.stageRatings = stages;
    for (const [p,q] of next) {
      this.players.set(p,q);
      this.lastWeek.set(p,w);
      this.lastDate.set(p,ev.date);
      this.events.set(p,(this.events.get(p)||0)+1);
      this.raceAt.set(p,this.racesHeld);
    }
  }
  /** A copy of a pilot's rating on a date: uncertainty grown for the weeks since they last raced. */
  on(pilot, date, untilWeekBefore = false) {
    const q = this.players.get(pilot).copy();
    const w = week(date) - (untilWeekBefore ? 1 : 0);
    for (let k = 0; k < w - this.lastWeek.get(pilot); k++) idle(q, this.cfg.max_rd);
    return q;
  }
  /** Full precision rating and activity for one competitor at the cutoff. */
  state(pilot, asOf) {
    const q = this.on(pilot, asOf);
    return {pilot, rating: q.rating, uncertainty: q.rd, volatility: q.sigma,
      events: this.events.get(pilot), last_raced: this.lastDate.get(pilot),
      missed: this.racesHeld - this.raceAt.get(pilot)};
  }
  /** Local competitors by raw rating, or the visitors' own list. */
  leaderboard(asOf, visitors = false) {
    const rows = [];
    for (const p of this.players.keys()) {
      if (this.visitors.has(p) === visitors) rows.push(this.state(p, asOf));
    }
    return rows.sort((a, b) => b.rating - a.rating);
  }
}

/** {class: Ranking}: each class rated on its own. */
export function byClass(events, asOf, rules, visitors = [], options = {}) {
  const out = Object.create(null);
  for (const ev of [...events].sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0)) if (ev.date <= asOf) {
    const c = ev.class || ""; (out[c] ||= new Ranking(rules, visitors, options)).addEvent(ev, asOf);
  }
  return out;
}
/** One ranking for a whole discipline: every class's results rated together. */
export const overall = (events, asOf, rules, visitors = [], options = {}) => new Ranking(rules, visitors, options).replay(events, asOf);

// ---------- predictions ----------
const predictionSettings = rules => ({...defaults.predict, ...rules?.predict});

/** The chance that pilot A finishes ahead of pilot B (0 to 1), pulled toward 50 %. */
export function winChance(ratingA, rdA, ratingB, rdB, rules) {
  const pr = predictionSettings(rules), q = Math.log(10) / 400;
  const gg = 1 / Math.sqrt(1 + 3 * q * q * (rdA ** 2 + rdB ** 2) / Math.PI ** 2), p0 = 1 / (1 + 10 ** (-gg * (ratingA - ratingB) / 400));
  const s = pr.pull + pr.pull_per_100_uncertainty * Math.max(0, Math.max(rdA, rdB) - pr.pull_from_uncertainty) / 100;
  return 1 / (1 + Math.exp(-Math.log(p0 / (1 - p0)) / s));
}

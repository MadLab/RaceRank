// RaceRank: ratings, rankings and predictions for racing, built on Glicko-2.
// Checked against fixed expected results (tests/vectors/) and unit tests (tests/).
// Runs in browsers, Node, Deno and Cloudflare Workers. Explanations of each rule: docs/why.md.
// Made by MadLab (https://madlab.com). Apache 2.0.

import { rate } from "@madlab/glicko2";
import { defaults } from "./defaults.js";

// ---------- rules ----------

const isObj = x => x && typeof x === "object" && !Array.isArray(x);
const positive = n => Number.isFinite(n) && n > 0;
function validSetting(key, value) {
  switch (key) {
    case "newcomer_at_class_average": return typeof value === "boolean";
    case "starting_rating": return Number.isFinite(value);
    case "age_half_life_years": return value === null || positive(value);
    case "starting_rd": case "max_rd": return positive(value) && positive((value / SCALE) ** 2);
    case "max_volatility": return value === null || validSetting("starting_volatility", value);
    case "starting_volatility": case "tau": return positive(value) && positive(value ** 2);
    case "speed_weight": case "weight": case "pull_per_100_uncertainty": case "pull_from_uncertainty":
      return Number.isFinite(value) && value >= 0;
    default: return positive(value);
  }
}

/** Copy rating settings so each model can tune its own parameters. */
export function loadRules(rules = {}, changes = {}) {
  if (rules === "default") rules = {};
  const result = structuredClone(defaults);
  for (const options of [rules, changes]) {
    if (!isObj(options)) throw new TypeError("Expected RaceRank settings");
    for (const [group, values] of Object.entries(options)) {
      if (!Object.hasOwn(defaults, group)) throw new Error("Unknown RaceRank setting: " + group);
      if (!isObj(values)) throw new TypeError("Expected RaceRank " + group + " settings");
      for (const [key, value] of Object.entries(values)) {
        if (["leaderboard_rd_multiplier","missed_race_fade","shown_min","shown_max"].includes(key)) {
          throw new Error("Apply display settings to the returned ratings or probabilities.");
        }
        if (!Object.hasOwn(defaults[group], key)) throw new Error("Unknown RaceRank setting: " + group + "." + key);
        if (!validSetting(key, value)) throw new TypeError("Invalid RaceRank setting: " + group + "." + key);
        result[group][key] = value;
      }
    }
  }
  return result;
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
  // The volatility search must be able to move by tau on the log scale.
  const logVariance = Math.log(p.sigma ** 2);
  if (!validSetting("tau", tau) || logVariance - tau === logVariance || !positive(eps)) {
    throw new RangeError("Invalid Glicko-2 volatility search parameters");
  }
  if (!games.length) { const q = p.copy(); idle(q, maxRd); return q; }
  if (games.every(game => game[3] === 0)) return p.copy();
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

const validDate = date => typeof date === "string" && /^\d{4}-\d\d-\d\d$/.test(date) &&
  !date.startsWith("0000") && Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0, 10) === date;
function ordinal(date) {
  if (!validDate(date)) throw new RangeError("Expected a valid calendar date (YYYY-MM-DD)");
  return Date.parse(date) / 864e5 + 719163;
}
/** The calendar week of a date. Weeks start on Monday. */
export const week = date => Math.floor((ordinal(date) - 1) / 7);
const validId = id => typeof id === "string" && id.trim().length > 0;
function checkedId(id) {
  if (!validId(id)) throw new TypeError("Expected a nonempty string ID");
}
function checkOrder(order) {
  if (!Array.isArray(order)) throw new TypeError("Expected a result order");
  for (const row of order) {
    if (!Array.isArray(row) || row.length !== 2 || !positive(row[1])) {
      throw new TypeError("Expected [ID, positive finite place]");
    }
    checkedId(row[0]);
  }
}

/** Each head-to-head's weight in a result of n pilots: the result adds up to sqrt(n - 1) games. */
export const fieldWeight = n => n < 2 ? 1 : 1 / Math.sqrt(n - 1);

function checkedWeight(value) {
  if (!Number.isFinite(value) || value < 0) throw new RangeError("Expected a finite nonnegative weight");
  return value;
}

// Stream pairs so a large field needs only one copy of the games for an update.
function visitPairs(order, weight, scale, accept, visit) {
  if (checkedWeight(weight) === 0) return;
  const best = new Map();
  for (const [p, pl] of order) if (!best.has(p) || pl < best.get(p)) best.set(p, pl);
  if (best.size < 2) return;
  const w = checkedWeight(weight * checkedWeight(scale(best.size)));
  if (w === 0) return;
  for (const [a, pa] of best) {
    if (!accept(a)) continue;
    for (const [b, pb] of best) {
      if (a !== b) visit(a,b,pa < pb ? 1 : pa > pb ? 0 : 0.5,w);
    }
  }
}

/** {pilot: [[opponent, score, weight]]} for one order [[pilot, place]]; a pilot listed twice keeps the better place. */
export function pairGames(order, weight, scale = fieldWeight) {
  checkOrder(order);
  const out = Object.create(null);
  visitPairs(order,weight,scale,()=>true,(p,o,s,w)=>(out[p] ||= []).push([o,s,w]));
  return out;
}

/** A Glicko-2 period that can't blow up: no-information results count as no race; volatility capped. */
export function safeUpdate(p, games, cfg) {
  if (!games.length) return update(p, games, cfg.tau, cfg.max_rd);
  let vInv = 0, dSum = 0;
  for (const [muJ, phiJ, s, w] of games) {
    if (checkedWeight(w) === 0) continue;
    const gj = g(phiJ), e = expected(p.mu, muJ, phiJ);
    vInv += w * gj * gj * e * (1 - e);
    dSum += w * gj * (s - e);
  }
  if (!Number.isFinite(vInv) || !Number.isFinite(dSum)) throw new RangeError("Invalid numerical result");
  if (!vInv && games.every(game => game[3] === 0)) return p.copy();
  if (!(vInv > 1e-12)) { const q = p.copy(); idle(q, cfg.max_rd); return q; }
  const cap = cfg.max_volatility;
  const q = update(p, games, cfg.tau, cfg.max_rd);
  const ok = validCoordinates(q.mu, q.phi, q.sigma);
  if (ok && !(cap && q.sigma > cap)) return q;
  const sigma = ok ? Math.min(q.sigma, cap) : Math.min(p.sigma, cap || p.sigma);
  const phiStar = Math.sqrt(p.phi ** 2 + sigma ** 2), phiNew = 1 / Math.sqrt(1 / phiStar ** 2 + vInv);
  const fallback = raw(p.mu + phiNew ** 2 * dSum, Math.min(phiNew, cfg.max_rd / SCALE), sigma);
  if (!validCoordinates(fallback.mu, fallback.phi, fallback.sigma)) throw new RangeError("Invalid rating coordinates");
  return fallback;
}

function validCoordinates(mu, phi, sigma) {
  return Number.isFinite(mu) && Number.isFinite(mu * SCALE) && positive(phi) &&
    positive(phi ** 2) && validSetting("starting_volatility", sigma);
}

// The portable form stores raw Glicko coordinates. Converting to a displayed
// rating and back would round them. Map insertion order affects newcomer means.
function check(ok, field) {
  if (!ok) throw new TypeError("Invalid RaceRank checkpoint " + field);
}
const hasKeys = (obj, keys) => isObj(obj) && Object.keys(obj).length === keys.length &&
  keys.every(k => Object.hasOwn(obj, k));
function checkRules(rules) {
  check(hasKeys(rules, Object.keys(defaults)), "rules");
  for (const [group, settings] of Object.entries(defaults)) {
    const values = rules[group];
    check(hasKeys(values, Object.keys(settings)), group);
    for (const [key, value] of Object.entries(values)) {
      check(validSetting(key, value), key);
    }
  }
}

function readCheckpoint(data, restore) {
  check(hasKeys(data, ["version", "rules", "visitors", "racesHeld", "latestDate", "players", "stages"]) &&
    data.version === 2, "format");
  const {rules, visitors, racesHeld, latestDate, players, stages} = data;
  checkRules(rules);
  check(Array.isArray(visitors) && visitors.every(validId) && new Set(visitors).size === visitors.length, "visitors");
  check(Number.isSafeInteger(racesHeld) && racesHeld >= 0 &&
    (racesHeld === 0 ? latestDate === null : validDate(latestDate)), "calendar");
  check(Array.isArray(players) && (stages === null || Array.isArray(stages)), "rows");
  const result = restore ? new Ranking(rules, visitors, stages === null ? {} : {stageRatings: true}) : null;
  if (result) {
    result.racesHeld = racesHeld;
    result.latestDate = latestDate;
  }
  const seen = new Set(), latest = new Set(), dates = new Map();
  for (const row of players) {
    check(Array.isArray(row) && row.length === 7, "player row");
    const [id, mu, phi, sigma, date, events, raceAt] = row;
    check(validId(id) && !seen.has(id), "player ID");
    seen.add(id);
    check(validCoordinates(mu, phi, sigma), "player state");
    check(Number.isSafeInteger(events) && Number.isSafeInteger(raceAt) &&
      events > 0 && events <= raceAt && raceAt <= racesHeld, "activity");
    // All competitors last seen in a given event must agree on its date.
    if (!dates.has(raceAt)) {
      check(validDate(date), "date");
      dates.set(raceAt, {date, period: week(date)});
    }
    const event = dates.get(raceAt);
    check(event.date === date && date <= latestDate, "event date");
    if (raceAt === racesHeld) {
      check(date === latestDate, "last event");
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
  check(!racesHeld || dates.has(racesHeld), "missing last event");
  let previous = "";
  for (const index of [...dates.keys()].sort((a,b)=>a-b)) {
    const {date} = dates.get(index);
    check(date >= previous, "chronology");
    previous = date;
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

function periodWeek(rank, date) {
  const w = week(date);
  if (rank.latestDate && date < rank.latestDate) throw new RangeError("Supply events in chronological order");
  return w;
}

function atWeek(rank, id, targetWeek) {
  const player = rank.players.get(id);
  if (!player) throw new RangeError("Unknown competitor. Use prior() to include newcomers.");
  const copy = player.copy();
  for (let k = rank.lastWeek.get(id); k < targetWeek; k++) {
    idle(copy, rank.cfg.max_rd);
    if (copy.phi === rank.cfg.max_rd / SCALE) break;
  }
  return copy;
}

function standing(rank, pilot, w) {
  const q = atWeek(rank, pilot, w);
  return {pilot, rating: q.rating, uncertainty: q.rd, volatility: q.sigma,
    events: rank.events.get(pilot), last_raced: rank.lastDate.get(pilot),
    missed: rank.racesHeld - rank.raceAt.get(pilot)};
}

// One read of the active pool per period, regardless of how many entrants are new.
function periodPrior(rank, w, newcomerRating) {
  const cfg = rank.cfg;
  if (newcomerRating !== undefined && !Number.isFinite(newcomerRating)) {
    throw new TypeError("Expected a finite newcomer rating");
  }
  let mean = newcomerRating;
  return id => {
    if (rank.players.has(id)) return atWeek(rank, id, w - 1);
    if (mean === undefined) {
      let sum = 0, count = 0;
      if (cfg.newcomer_at_class_average) {
        for (const [pilot, player] of rank.players) {
          if (rank.visitors.has(pilot) || w - rank.lastWeek.get(pilot) > 52) continue;
          sum += player.rating;
          count++;
        }
      }
      mean = count ? sum / count : cfg.starting_rating;
    }
    return new Player(mean, cfg.starting_rd, cfg.starting_volatility);
  };
}

function orderedEvents(events, asOf) {
  ordinal(asOf);
  const eligible = [];
  for (const event of events) {
    ordinal(event.date);
    if (event.date <= asOf) eligible.push(event);
  }
  return eligible.sort((a, b) => compare(a.date, b.date));
}
const compare = (a,b) => a < b ? -1 : a > b ? 1 : 0;

// Keep both insertion order and floating-point sums stable when fields are permuted.
const compareGames = (a,b) => compare(a[3], b[3]) || compare(a[0], b[0]) || a[1]-b[1] || a[2]-b[2];
function eventFields(ev) {
  if (ev.fields !== undefined && !Array.isArray(ev.fields)) throw new TypeError("Expected an array of fields");
  if (ev.practice !== undefined && typeof ev.practice !== "boolean") throw new TypeError("Expected boolean practice");
  for (const key of ["speedComparisonWeight","comparisonWeight","fieldWeight"]) {
    if (ev[key] !== undefined && typeof ev[key] !== "function") throw new TypeError("Expected a " + key + " callback");
  }
  const fields = [...(ev.fields ?? [])];
  if (ev.speed !== undefined) fields.push({stage:"speed", order:ev.speed});
  if (ev.finish !== undefined) fields.push({stage:"finish", order:ev.finish});
  return fields.map(({stage, order, practice, weight = 1, includePair, comparisonWeight}) => {
    if (stage !== "speed" && stage !== "finish") throw new TypeError("Expected speed or finish stage");
    if (practice !== undefined && typeof practice !== "boolean") throw new TypeError("Expected boolean practice");
    if (includePair !== undefined && typeof includePair !== "function") throw new TypeError("Expected an includePair callback");
    if (comparisonWeight !== undefined && typeof comparisonWeight !== "function") throw new TypeError("Expected a comparisonWeight callback");
    checkedWeight(weight);
    checkOrder(order);
    // Sort once for the whole field, so each pilot's comparisons form a sorted run.
    return {stage, order: order.slice().sort((a,b) => compare(a[0], b[0])), practice, weight, includePair, comparisonWeight};
  });
}

/** The ratings of one class (or a whole discipline), built by replaying its events in date order. */
export class Ranking {
  constructor(rules, visitors = [], options = {}) {
    if ("clock" in options) throw new TypeError("Ratings use calendar weeks. Remove the clock option.");
    this.options = {};
    for (const [key,value] of Object.entries(options)) {
      if (key === "stageRatings") {
        if (typeof value !== "boolean") throw new TypeError("Expected boolean stageRatings");
        if (!value) continue;
        this.stageRatings = new Map();
      } else if (!["comparisonWeight","fieldWeight"].includes(key) || typeof value !== "function") {
        throw new TypeError("Invalid RaceRank option: " + key);
      }
      this.options[key] = value;
    }
    this.rules = loadRules(rules);
    this.cfg = {...this.rules.rating, practice_weight: this.rules.practice.weight};
    if (typeof visitors === "string" || visitors == null) throw new TypeError("Expected a collection of visitor IDs");
    this.visitors = new Set(visitors);
    for (const id of this.visitors) checkedId(id);
    this.players = new Map(); this.lastWeek = new Map(); this.lastDate = new Map(); this.events = new Map();
    this.racesHeld = 0; this.raceAt = new Map(); this.latestDate = null;
  }
  /** Independent in-memory checkpoint. Policy callbacks must be pure. */
  fork() {
    const copy = new Ranking(this.rules, this.visitors, this.options);
    copy.cfg = {...this.cfg};
    for (const [id, player] of this.players) copy.players.set(id, player.copy());
    for (const key of ["lastWeek", "lastDate", "events", "raceAt"]) copy[key] = new Map(this[key]);
    copy.racesHeld = this.racesHeld;
    copy.latestDate = this.latestDate;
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
      version: 2,
      rules: structuredClone(this.rules),
      visitors: [...this.visitors],
      racesHeld: this.racesHeld,
      latestDate: this.latestDate,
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
    for (const ev of orderedEvents(events, asOf)) this.addEvent(ev, asOf);
    return this;
  }
  /** Pass the same optional newcomer rating to forecasts and addEvent. */
  prior(pilot, date, newcomerRating) {
    checkedId(pilot);
    return periodPrior(this, periodWeek(this, date), newcomerRating)(pilot);
  }
  /** A lineup forecast shares one calculation of the recent local mean. */
  priors(pilots, date, newcomerRating) {
    if (typeof pilots === "string") throw new TypeError("Expected a collection of competitor IDs");
    const prior = periodPrior(this, periodWeek(this, date), newcomerRating);
    const lineup = new Map();
    for (const id of pilots) {
      checkedId(id);
      if (!lineup.has(id)) lineup.set(id, prior(id));
    }
    return lineup;
  }
  /** Per-event hooks travel with the input. Only the resulting numbers enter a checkpoint.
   * fieldWeight overrides the default scale, and all comparison factors multiply. */
  addEvent(ev, asOf = ev.date) {
    const cfg = this.cfg, w = periodWeek(this, ev.date);
    const elapsed = ordinal(asOf) - ordinal(ev.date);
    if (elapsed < 0) throw new RangeError("Event is later than the rating cutoff");
    if (ev.continueAttendance !== undefined && typeof ev.continueAttendance !== "boolean") {
      throw new TypeError("Expected boolean continueAttendance");
    }
    if (ev.continueAttendance && ev.date !== this.latestDate) {
      throw new RangeError("Continuing attendance requires an earlier period on the same date");
    }
    const age = cfg.age_half_life_years ? 0.5 ** (Math.max(0, elapsed) / 365.25 / cfg.age_half_life_years) : 1;
    const fields = eventFields(ev), initial = periodPrior(this, w, ev.newcomerRating);
    const games = new Map();
    // Visitors compare against the complete field. Locals only compare against locals.
    for (const visitors of this.visitors.size ? [false,true] : [false]) {
      for (const {stage,order,practice=ev.practice,weight=1,includePair,comparisonWeight} of fields) {
        const list = visitors || !this.visitors.size ? order : order.filter(([p]) => !this.visitors.has(p));
        if (visitors && !list.some(([p]) => this.visitors.has(p))) continue;
        const base = age * weight * (practice ? cfg.practice_weight : 1) * (stage === "speed" ? cfg.speed_weight : 1);
        visitPairs(list, base, ev.fieldWeight ?? this.options.fieldWeight ?? fieldWeight,
          p => this.visitors.has(p) === visitors, (p,o,s,wt) => {
            if (includePair && !includePair(p,o)) return;
            const factor = stage === "speed" && ev.speedComparisonWeight ? ev.speedComparisonWeight(p,o,s) : 1;
            let scaled = checkedWeight(wt * checkedWeight(factor));
            if (comparisonWeight) scaled = checkedWeight(scaled * checkedWeight(comparisonWeight(p,o,s)));
            if (scaled === 0) return;
            if (!games.has(p)) games.set(p, []);
            games.get(p).push([o,s,scaled,stage]);
          });
      }
    }

    // Lazily prepare both sides, including opponents in one-way comparisons.
    // Callbacks, validation and every numerical update complete before any write.
    const before = new Map();
    const prior = id => {
      if (!before.has(id)) before.set(id, initial(id));
      return before.get(id);
    };
    const next = new Map(), stages = new Map();
    for (const p of [...games.keys()].sort()) {
      const player = prior(p), weighted = [];
      const parts = this.options.stageRatings ? {finish:[], speed:[]} : null;
      const comparisons = games.get(p);
      if (fields.length > 1) comparisons.sort(compareGames);
      for (const [o,score,wt,stage] of comparisons) {
        const rival = prior(o);
        let scaled = wt;
        if (this.options.comparisonWeight || ev.comparisonWeight) {
          const context = {pilot:p, opponent:o, score, stage, rating:player.rating, opponentRating:rival.rating};
          if (this.options.comparisonWeight) scaled = checkedWeight(scaled * checkedWeight(this.options.comparisonWeight(context)));
          if (ev.comparisonWeight) scaled = checkedWeight(scaled * checkedWeight(ev.comparisonWeight(context)));
        }
        if (scaled === 0) continue;
        const game = [rival.mu, rival.phi, score, scaled];
        weighted.push(game);
        if (parts) parts[stage].push(game);
      }
      if (!weighted.length) continue;
      next.set(p, safeUpdate(player, weighted, cfg));
      if (parts) {
        for (const stage of ["finish","speed"]) {
          parts[stage] = parts[stage].length ? safeUpdate(player,parts[stage],cfg).rating : null;
        }
        stages.set(p,parts);
      }
    }
    if (!next.size) return;
    this.latestDate = ev.date;
    if (!ev.continueAttendance) this.racesHeld++;
    if (this.options.stageRatings) {
      if (!ev.continueAttendance) this.stageRatings = stages;
      else for (const [id, parts] of stages) this.stageRatings.set(id, parts);
    }
    for (const [p,q] of next) {
      this.players.set(p,q);
      this.lastWeek.set(p,w);
      this.lastDate.set(p,ev.date);
      if (this.raceAt.get(p) !== this.racesHeld) this.events.set(p,(this.events.get(p)||0)+1);
      this.raceAt.set(p,this.racesHeld);
    }
  }
  /** A copy of a pilot's rating on a date, including elapsed calendar weeks. */
  on(pilot, date, untilWeekBefore = false) {
    return atWeek(this, pilot, periodWeek(this, date) - (untilWeekBefore ? 1 : 0));
  }
  /** Full precision rating and activity for one competitor at the cutoff. */
  state(pilot, asOf) {
    return standing(this, pilot, periodWeek(this, asOf));
  }
  /** Local competitors by raw rating, or the visitors' own list. */
  leaderboard(asOf, visitors = false) {
    const w = periodWeek(this, asOf), rows = [];
    for (const p of this.players.keys()) {
      if (this.visitors.has(p) === visitors) rows.push(standing(this, p, w));
    }
    return rows.sort((a, b) => b.rating - a.rating);
  }
}

/** {class: Ranking}: each class rated on its own. */
export function byClass(events, asOf, rules, visitors = [], options = {}) {
  const out = Object.create(null);
  for (const ev of orderedEvents(events, asOf)) {
    const c = ev.class || ""; (out[c] ||= new Ranking(rules, visitors, options)).addEvent(ev, asOf);
  }
  return out;
}
/** One ranking for a whole discipline: every class's results rated together. */
export const overall = (events, asOf, rules, visitors = [], options = {}) => new Ranking(rules, visitors, options).replay(events, asOf);

// ---------- predictions ----------
/** The chance that pilot A finishes ahead of pilot B (0 to 1), pulled toward 50 %. */
export function winChance(ratingA, rdA, ratingB, rdB, rules) {
  if (!Number.isFinite(ratingA) || !Number.isFinite(ratingB) || !positive(rdA) || !positive(rdB)) {
    throw new RangeError("Expected finite ratings and positive deviations");
  }
  const pr = {...defaults.predict, ...rules?.predict}, q = Math.log(10) / 400;
  if (!positive(pr.pull) || !validSetting("pull_per_100_uncertainty", pr.pull_per_100_uncertainty) ||
      !validSetting("pull_from_uncertainty", pr.pull_from_uncertainty)) throw new RangeError("Invalid prediction settings");
  const gg = 1 / Math.sqrt(1 + 3 * q * q * (rdA ** 2 + rdB ** 2) / Math.PI ** 2);
  const s = pr.pull + pr.pull_per_100_uncertainty * Math.max(0, Math.max(rdA, rdB) - pr.pull_from_uncertainty) / 100;
  return 1 / (1 + Math.exp(-gg * (q * ratingA - q * ratingB) / s));
}

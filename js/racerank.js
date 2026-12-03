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

// ---------- reading a race day ----------
// From every heat, main, leg and lap of a race day (as a timing site shows them) to each class's finishing order and
// speed order. Every number and choice is in the rules' "reading" section; why each rule is there: docs/why.md.

/** A name as compared: spaces squeezed, upper case. */
export const nameKey = s => String(s ?? "").replace(/\s+/g, " ").trim().toUpperCase();
/** Seconds from "25.730", "1:02.5" or "1:05:12.524"; null for anything else. */
export const clock = s => { s = String(s ?? "").trim(); return /^\d+(:\d+)*(\.\d+)?$/.test(s) ? s.split(":").reduce((t, x) => t * 60 + Number(x), 0) : null; };
/** {laps, time, points} from a result like "[2] 40/30:44.274 (DNF)", "17/5:02.1" or "0". */
export function raceResult(s) {
  s = String(s ?? "");
  const m = s.match(/(?:\[([\d.]+)\]\s*)?(\d+)\/([\d:.]+)/);
  if (m) return {laps: +m[2], time: clock(m[3]), points: m[1] != null ? +m[1] : null};
  const n = s.trim().match(/^(\d+)$/);
  return {laps: n ? +n[1] : null, time: null, points: null};
}
const quantile = (v, q) => { v = [...v].sort((a, b) => a - b); if (!v.length) return null; const k = (v.length - 1) * q, lo = Math.floor(k); return v[lo] + (v[Math.min(lo + 1, v.length - 1)] - v[lo]) * (k - lo); };
const r3 = x => Math.round(x * 1000) / 1000;
const readingRules = rules => loadRules(rules).reading;

/** A racer's normal good lap from their lap lists (each list from lap 1): null with too few laps to tell. */
export function ownPace(lists, rules) {
  const L = readingRules(rules).laps, laps = lists.flatMap(l => l.slice(1)).filter(x => x);
  if (laps.length < L.own_pace_min_laps) return null;
  const med = quantile(laps, 0.5), kept = laps.filter(x => x >= L.own_pace_floor * med);
  return kept.length ? quantile(kept, L.own_pace_share) : null;
}
/** The rest of the field's typical lap, from the other racers' lap lists ([[lists of one racer], ...]); null when too few. */
export function fieldTypical(others, rules) {
  const L = readingRules(rules).laps, laps = others.flatMap(v => v.flatMap(l => l.slice(1))).filter(x => x);
  if (others.filter(v => v.some(l => l.slice(1).some(x => x))).length < L.typical_min_racers || laps.length < L.typical_min_laps) return null;
  return quantile(laps, L.typical_share);
}
/** Which laps of one lap list are real: [true/false per lap]. own: the racer's pace, field: the field's pace, typical: fieldTypical. */
export function realLaps(laps, own, field, typical, rules) {
  const L = readingRules(rules).laps, short = x => typical && x < L.short_lap * typical;
  const good = laps.map((x, i) => {
    if (!x || short(x)) return false;               // no time, or far shorter than anyone's lap: a missed or doubled reading
    if (own == null) return true;                     // too few laps to judge the racer by their own pace
    if (i === 0) return x >= L.first_lap_min * own;   // a partial first lap
    if (x < L.bad_read_own * own && (field == null || x < field)) return false;   // a double read or a cut
    if (field != null && x < L.bad_read_own_2 * own && x < L.bad_read_field_2 * field) return false;
    return true;
  });
  const norm = own || typical;  // a fragment may have split one lap in two: the next lap goes too when it is short as well
  for (let i = 0; i < laps.length - 1; i++) if (laps[i] && (short(laps[i]) || (norm && laps[i] < L.fragment_own * norm))) {
    good[i] = false;
    if (norm && laps[i + 1] && laps[i + 1] < L.after_fragment * norm) good[i + 1] = false;
  }
  return good;
}
/** The best `run` real laps in a row: {time, laps} or null. */
export function bestRun(laps, good, run = 3) {
  let best = null;
  for (let i = 0; i + run <= laps.length; i++) if (good.slice(i, i + run).every(Boolean)) {
    const t = r3(laps.slice(i, i + run).reduce((s, x) => s + x, 0));
    if (!best || t < best.time) best = {time: t, laps: laps.slice(i, i + run)};
  }
  return best;
}
/** Laps the timing missed in one lap list of a main (a lap at a near-exact 2x or 3x the racer's normal lap), or 0. */
export function missedLoops(laps, fieldLap, rules) {
  const M = readingRules(rules).missed_loops;
  if (!fieldLap || laps.length < M.min_laps) return 0;
  const clean = laps.slice(1).filter(x => x >= (1 - M.field_match) * fieldLap).sort((a, b) => a - b);
  if (clean.length < 3) return 0;
  const base = quantile(clean.slice(0, 3), 0.5);
  if (base < (1 - M.field_match) * fieldLap || base > (1 + M.field_match) * fieldLap) return 0;
  if (laps.slice(1).filter(x => Math.abs(x / base - 1) <= M.tolerance).length < M.steady_laps) return 0;
  const extra = x => { const k = Math.round(x / base); return k >= 2 && k <= M.max_multiple && Math.abs(x / base - k) <= M.tolerance * k ? k - 1 : 0; };
  if (laps.slice(1).filter(extra).length < M.share * laps.slice(1).length) return 0;
  return laps.reduce((s, x) => s + extra(x), 0);
}

/** Each race of the day, read: its class, kind (main, bracket, heat or other), main letter and leg, and its rows. */
function readRaces(day, R, known) {
  const re = Object.fromEntries(Object.entries(R.names).map(([k, v]) => [k, new RegExp(v)]));
  const labels = [...known].sort((a, b) => b.length - a.length);
  return (day.races || []).map((race, n) => {
    const name = String(race.heading || race.label || "").replace(/^Race \d+:\s*/, "").replace(/\s+/g, " ").trim();
    let kind = "other", cls = null, letter = null, leg = null, stage = null, m;
    if ((m = name.match(re.main))) { kind = "main"; cls = m[1]; letter = m[2]; leg = m[3] ? +m[3] : null; }
    else if ((m = name.match(re.bracket))) { kind = "bracket"; cls = m[1]; stage = +m[2]; }
    else if ((m = name.match(re.heat))) { kind = "heat"; cls = m[1]; }
    const page = labels.find(l => nameKey(name).startsWith(nameKey(l)));  // the longest class name the race's name starts with
    cls = (page ?? (cls || race.class || name)).replace(/\s+/g, " ").trim();
    const rows = (race.rows || []).map((r, i) => {
      const res = raceResult(r.result), laps = (r.laps || []).map(x => typeof x === "number" ? x : parseFloat(x.time)).filter(x => x > 0);
      return {racer: String(r.racer || "").replace(/\s+/g, " ").trim(), key: nameKey(r.racer), place: parseInt(r.place) || i + 1, grid: parseInt(r.qual) || null,
              car: r.car || String(i), laps: res.laps ?? laps.length, time: res.time, top: clock(r.top3), lapList: laps};
    }).filter(r => r.key);
    return {n, name, kind, cls, page: page ?? null, letter, leg, stage, rows, round: race.round || ""};
  });
}

/** The speed lists of the day: {class key: {best: Map(racer key -> {time, laps, race}), single: Map(racer key -> {lap, race})}}. */
function speedLists(races, entered, R, rules, practice = false) {
  const L = R.laps, run = loadRules(rules).results.speed_run_laps;
  const withPages = new Set(races.filter(r => r.page && r.rows.some(x => x.lapList.length)).map(r => nameKey(r.page)));
  const runs = [], twice = new Set();
  for (const race of races) {
    const seen = new Map();
    for (const row of race.rows) seen.set(row.key, (seen.get(row.key) || 0) + 1);
    for (const [k, c] of seen) if (c > 1) twice.add(k);
    for (const row of race.rows) {
      if (!row.lapList.length) continue;
      const mine = entered.get(row.key) || new Set(), page = race.page ? nameKey(race.page) : null;
      let cls;
      if (R.shared_races === "race_class") cls = nameKey(race.cls);
      else if (page === null) cls = mine.size === 1 ? [...mine][0] : !mine.size && race.kind !== "other" ? nameKey(race.cls) : null;
      else if (mine.has(page) || !mine.size) cls = page;
      else cls = mine.size === 1 && ![...mine].some(c => withPages.has(c)) ? [...mine][0] : null;
      if (cls !== null) runs.push({cls, racer: row.racer, key: row.key, car: row.car, race: race.name, laps: row.lapList});
    }
  }
  const id = x => `${x.cls}\u0000${x.key}\u0000${R.speed.two_cars === "each_car" && twice.has(x.key) ? x.car : ""}`;
  const lists = new Map();
  for (const x of runs) { if (!lists.has(id(x))) lists.set(id(x), {cls: x.cls, key: x.key, lists: []}); lists.get(id(x)).lists.push(x.laps); }
  const enough = v => v.reduce((s, l) => s + l.slice(1).filter(Boolean).length, 0) >= L.field_pace_min_laps;
  const own = new Map([...lists].map(([k, v]) => [k, ownPace(v.lists, rules)]));
  let big = [...lists].filter(([k, v]) => own.get(k) != null && enough(v.lists));
  if (practice) {  // practice laps can be long stops: laps over a few times the field's pace are left out of a racer's own pace
    for (const [k, v] of lists) {
      const others = big.filter(([k2, v2]) => v2.cls === v.cls && v2.key !== v.key).map(([k2]) => own.get(k2));
      if (others.length) { const cap = L.practice_stop_cap * Math.min(...others); own.set(k, ownPace(v.lists.map(l => l.map(x => x && x <= cap ? x : null)), rules)); }
    }
    big = [...lists].filter(([k, v]) => own.get(k) != null && enough(v.lists));
  }
  const out = {};
  for (const x of runs) {
    const c = out[x.cls] ||= {best: new Map(), single: new Map(), names: new Map()};
    if (!c.names.has(x.key)) c.names.set(x.key, x.racer);
    const typ = fieldTypical([...lists.values()].filter(v => v.cls === x.cls && v.key !== x.key).map(v => v.lists), rules);
    const real = x.laps.filter(t => !(typ && t < L.short_lap * typ));
    if (real.length && (!c.single.has(x.key) || Math.min(...real) < c.single.get(x.key).lap)) c.single.set(x.key, {lap: Math.min(...real), race: x.race});
    if (x.laps.length < run) continue;
    const others = big.filter(([, v]) => v.cls === x.cls && v.key !== x.key).map(([k]) => own.get(k));
    const b = bestRun(x.laps, realLaps(x.laps, own.get(id(x)), others.length ? Math.min(...others) : null, typ, rules), run);
    if (b && (!c.best.has(x.key) || b.time < c.best.get(x.key).time)) c.best.set(x.key, {...b, race: x.race});
  }
  for (const c of Object.values(out)) for (const k of c.best.keys()) c.single.delete(k);
  return out;
}

/** The fastest lap of the day of each racer, any class (the last way to order racers who did not start a final). */
function fastestLaps(races, rules) {
  const L = readingRules(rules).laps, laps = new Map(), out = new Map();
  for (const race of races) for (const row of race.rows) (laps.get(row.key) || laps.set(row.key, []).get(row.key)).push(...(row.lapList.length > 1 ? row.lapList.slice(1) : row.lapList));
  for (const [k, v] of laps) { const med = [...v].sort((a, b) => a - b)[Math.floor(v.length / 2)] || 0, ok = v.filter(x => x >= L.own_pace_floor * med); if (ok.length) out.set(k, Math.min(...ok)); }
  return out;
}

// ----- things to check: what a person should look at, each with our suggested answer -----

/** Lower case, no accents, no punctuation, single spaces: "Ana Núñez" and "ANA NUNEZ." read the same. */
export const plainName = s => String(s ?? "").normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9#]+/g, " ").trim();
/** Levenshtein distance: how many letters to add, remove or change to turn a into b. */
export function distance(a, b) {
  let prev = Array.from({length: b.length + 1}, (_, i) => i);
  for (let i = 1; i <= a.length; i++) { const cur = [i]; for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = cur; }
  return prev[b.length];
}
/** Why a row's name looks like a shop, club, track or stand-in rather than a racer: null, or {why, words}. day: its track and organizer. */
export function notARacer(name, day = {}, rules) {
  const N = readingRules(rules).checks.not_a_racer, p = plainName(name), words = p.split(" "), squash = s => plainName(s).replace(/ /g, "");
  if (!p) return null;
  if (new RegExp(N.stand_in).test(p)) return {why: "stand_in", words: [p]};
  const strong = [...new Set(words.filter(w => N.business_words.includes(w)))], weak = [...new Set(words.filter(w => N.weak_words.includes(w)))];
  if (strong.length) return {why: "words", words: [...strong, ...weak]};
  const places = [day.track, day.organizer, /^https?:\/\/([^./]+)\./.exec(day.source || "")?.[1]].filter(Boolean);
  const own = new Set(places.flatMap(s => plainName(s).split(" ")).filter(w => w.length >= N.own_word_min_letters && !N.weak_words.includes(w)));
  const ownWords = [...new Set(words.filter(w => own.has(w)))];
  if (weak.length >= N.weak_needed || (weak.length && ownWords.length)) return {why: "words", words: [...ownWords, ...weak]};
  // the track's or organizer's own name: the whole name at any length ("RC" at "RC"), or one inside the other only when
  // the shorter has same_as_track_min_letters (so a track called "RC" doesn't flag "Marc Rivera")
  const s = squash(name), min = N.same_as_track_min_letters;
  const sameAs = x => { const t = squash(x); return !!t && (t === s || (s.length >= min && t.includes(s)) || (t.length >= min && s.includes(t))); };
  if (places.some(sameAs)) return {why: "track", words: [p]};
  return null;
}
/** How two names look like one person, or null: {how, n, word?}. how: accents, spacing, order, short_first, extra_word, letters. */
export function lookAlike(a, b, rules) {
  const S = readingRules(rules).checks.same_racer, on = w => S.ways.includes(w), pa = plainName(a), pb = plainName(b);
  if (nameKey(a) === nameKey(b) || !pa || !pb) return null;
  if (pa === pb) return on("accents") ? {how: "accents", n: 0} : null;
  if (pa.replace(/ /g, "") === pb.replace(/ /g, "")) return on("spacing") ? {how: "spacing", n: 0} : null;
  const wa = pa.split(" "), wb = pb.split(" ");
  if (on("order") && wa.length === wb.length && [...wa].sort().join(" ") === [...wb].sort().join(" ")) return {how: "order", n: 0};
  if (on("short_first") && wa.length === wb.length && wa.length >= 2 && wa.slice(1).join(" ") === wb.slice(1).join(" ")) {
    const [x, y] = wa[0].length < wb[0].length ? [wa[0], wb[0]] : [wb[0], wa[0]];
    if (x.length >= S.short_first_min && x !== y && y.startsWith(x)) return {how: "short_first", n: y.length - x.length};
  }
  const [short, long] = wa.length < wb.length ? [wa, wb] : [wb, wa];
  if (on("extra_word") && long.length === short.length + 1 && short.length >= 2) {
    const rest = [...long];
    if (short.every(w => { const i = rest.indexOf(w); return i >= 0 && rest.splice(i, 1); }) && !S.family_words.includes(rest[0])) return {how: "extra_word", n: rest[0].length, word: rest[0]};
  }
  const d = distance(pa, pb), len = Math.min(pa.length, pb.length), initial = wa.length === wb.length && wa.some((w, i) => w !== wb[i] && Math.min(w.length, wb[i].length) < S.letters_min_word);
  if (on("letters") && !initial && ((d === 1 && len >= S.one_letter_min) || (d === 2 && len >= S.two_letters_min))) return {how: "letters", n: d};
  return null;
}

const listNames = (v, max) => v.length <= max ? v.join(", ") : `${v.slice(0, max).join(", ")} and ${v.length - max} more`;
const plural = (n, one, many = one + "s") => `${n} ${n === 1 ? one : many}`;
const mainName = m => m == null ? "" : /^[A-Z]$/.test(m) ? `${m}-Main` : m === "Final" ? "knockout final" : `${m} knockout round`;
/** The plain English sentence for one thing to check, made from its fields (so a page can make its own in any language). */
export function checkMessage(c, rules) {
  const d = c.details, C = c.class ? `${c.class}: ` : "", M = mainName(c.main), names = v => listNames(v, readingRules(rules).checks.names_in_message);
  switch (c.type) {
    case "racers_made_no_main": return `${C}${plural(c.racers.length, "racer")} made no main (${names(c.racers)}): placed ${d.counted ? "after the mains, in the finishing order" : "with the racers who did not start, outside the finishing order"}, ${d.source === "final_results_page" ? "in the order of the timing site's Final Results page" : "by how they qualified"}.`;
    case "no_mains": return `${C}no main: ranked by ${{site_best_run: "the timing site's best 3 laps in a row", own_best_run: `the best ${d.run_laps} real laps in a row`, laps: "laps run (no positions or lap times)"}[d.by]}${d.day_has_mains ? ", though other classes had mains" : ""}.`;
    case "looks_like_not_a_racer": return `"${c.racers[0]}" looks like ${d.why === "stand_in" ? "a stand-in" : d.why === "track" ? "the track's or organizer's name" : `a shop, club or track (${d.words.join(", ")})`}, not a racer.`;
    case "same_racer_twice": return `"${c.racers[0]}" and "${c.racers[1]}" may be one racer: ${{accents: "only accents or punctuation differ", spacing: "only the spaces differ", order: "the same words in another order", short_first: "one first name is short for the other", extra_word: `one name has an extra word ("${d.word}")`, letters: `${plural(d.n, "letter")} different`}[d.how]}${d.same_race ? "; but both ran in the same race" : ""}.`;
    case "points_contradict_order": return `${C}${M}: the points page's order goes against its points for ${plural(d.against.length, "pair")} of racers (${d.against.slice(0, 3).map(([a, b]) => `${a} above ${b}`).join("; ")}).`;
    case "main_and_knockout": return `${C}has both ${d.mains.map(mainName).join(", ")} (${plural(d.main_racers, "racer")}) and knockout rounds (final: ${plural(d.final_racers, "racer")}). ${{final_results_page: "Ordered as the timing site's Final Results page lists them", main_first: "The main's racers are placed first, then the knockout's", knockout_first: "The knockout's racers are placed first, then the main's"}[c.applied]}${d.final_results_page === "does_not_match" ? "; the Final Results page was not used: it does not match the race pages" : ""}.`;
    case "main_twice": return `${C}${M} has ${d.pages} result pages with laps; the one with the most racers is used.`;
    case "legs_by_places": return `${C}${M} was run in ${d.legs} legs with no points page; the order is worked out from the places in each leg.`;
    case "main_no_laps": return `${C}${M} has no laps at all; was it run?`;
    case "main_not_timed": return `${C}${M} was not timed${d.grid ? "" : " and has no starting grid"}.`;
    case "untimed_main_no_qualifying": return `${C}${M} was not timed and most of its racers have no qualifying laps: the order is only the starting grid.`;
    case "listed_twice": return `${C}${c.racers[0]} is listed twice${M ? ` in the ${M}` : ""} with laps; the first row is kept.`;
  }
  return `${C}${c.type}`;
}
function makeCheck(type, cls, {main = null, run = null, racers = [], details = {}, options = ["as_read", "fix_by_hand"], suggested = options[0], applied = suggested} = {}, rules) {
  const c = {type, class: cls, main, run, racers, details, options, suggested, applied};
  return {...c, message: checkMessage(c, rules)};
}
/** The names to check once a day is read: rows that look like a shop or club, and two names that look like one racer. */
function nameChecks(day, races, classes, rules) {
  const names = new Map(), together = new Set(), out = [];
  for (const c of classes) for (const x of [...c.finish, ...c.speed]) {
    const n = names.get(nameKey(x.racer)) || names.set(nameKey(x.racer), {name: x.racer, classes: []}).get(nameKey(x.racer));
    if (!n.classes.includes(c.class)) n.classes.push(c.class);
  }
  for (const r of races) { const ks = [...new Set(r.rows.map(x => x.key))].sort(); ks.forEach((a, i) => ks.slice(i + 1).forEach(b => together.add(a + "\u0000" + b))); }
  const people = [];
  for (const [k, n] of names) {
    const why = notARacer(n.name, day, rules);
    if (why) out.push(makeCheck("looks_like_not_a_racer", null, {racers: [n.name], options: ["leave_out", "racer"], suggested: "leave_out", applied: "racer", details: {...why, classes: n.classes}}, rules));
    else people.push([k, n]);
  }
  people.forEach(([ka, a], i) => people.slice(i + 1).forEach(([kb, b]) => {
    const m = lookAlike(a.name, b.name, rules); if (!m) return;
    const same = together.has([ka, kb].sort().join("\u0000"));
    out.push(makeCheck("same_racer_twice", null, {racers: [a.name, b.name], options: ["same", "different"], suggested: !same && (m.how !== "letters" || m.n === 1) ? "same" : "different",
      applied: "different", details: {...m, same_race: same, classes: [a.classes, b.classes]}}, rules));
  }));
  return out;
}
/** Which main or knockout round a row of the timing site's Final Results page names: "A", "Final", "1/2", or null ("Qualified 9th"). */
const resultsRace = r => { const L = String(r.race || "").trim(), m = L.match(/^([A-Z])\d* Main$/i); return m ? m[1].toUpperCase() : /^Final$/i.test(L) ? "Final" : L.match(/^1\/\d+/)?.[0] ?? null; };
/** Whether a class's Final Results page matches its race pages: everyone it places in a main or round ran in it, in the same order. */
function resultsMatch(results, mine) {
  const byRun = new Map(), runOf = x => x.kind === "main" ? x.letter : x.kind === "bracket" ? (x.stage === 1 ? "Final" : `1/${x.stage}`) : null;
  for (const r of results) {
    const run = resultsRace(r); if (!run || !(raceResult(r.result).laps > 0)) continue;
    const rs = mine.filter(x => runOf(x) === run), on = rs.flatMap(x => x.rows.filter(y => y.key === nameKey(r.racer) && y.laps > 0));
    if (!on.length) return false;
    if (rs.length === 1) (byRun.get(run) || byRun.set(run, []).get(run)).push(on[0].place);
  }
  return [...byRun.values()].every(v => v.every((p, i) => !i || p >= v[i - 1]));
}
/** A points page's legs: [[place, points] or null per leg] of one row, from "2nd (2pts) : 28/10:14.513". */
const legPoints = r => (r.mains || []).map(m => { const x = String(m).match(/(\d+)(?:st|nd|rd|th)\s*\(([\d.]+)\s*pts?\)/i); return x ? [+x[1], +x[2]] : null; });
/** Whether fewer points is better on a points page: the rule, or with "auto" what its legs show (1st place's points against 2nd's). */
function lowerBetter(page, F) {
  if (F.points_lower_better !== "auto") return !!F.points_lower_better;
  let up = 0, down = 0; const legs = page.rows.flatMap(legPoints).filter(Boolean);
  for (const [p, a] of legs) for (const [q, b] of legs) if (p < q && a !== b) a < b ? up++ : down++;
  return up >= down;
}

/**
 * One race day, read: per class the finishing order and the speed order, and the things an organizer should check.
 * day: what a timing site shows of the day (docs/format.md, "Race day"). rules: a rule set; its "reading" section holds
 * every setting. Returns {date, name, track, classes: [{class, finish, speed, notes}], events, checks}:
 *   finish: [{racer, place, main, laps, time, started}], best first; racers who did not start come last (started false,
 *           place null). laps: how many laps.
 *   speed: [{racer, place, time, lap_times, lap, race}]: best run of laps in a row (time, and those laps' lap_times),
 *          then best single lap (lap).
 *   events: the same results as RaceRank events ({date, class, finish, speed, practice}), ready for Ranking or compute;
 *           racers who did not start are left out of their finish (they raced nobody in it).
 *   checks: [{type, class, main, run, racers, details, options, suggested, applied, message}], for a person to look at:
 *           `applied` is the answer the orders above already follow, `suggested` our best guess (docs/format.md).
 */
export function readRaceDay(day, rules) {
  rules = loadRules(rules); const R = rules.reading, F = R.finish;
  const entered = new Map(), known = new Map(), checks = [];
  const knowClass = c => { c = String(c || "").replace(/\s+/g, " ").trim(); if (c && !known.has(nameKey(c))) known.set(nameKey(c), c); };
  for (const e of day.entries || []) { knowClass(e.class); if (e.class && e.racer) (entered.get(nameKey(e.racer)) || entered.set(nameKey(e.racer), new Set()).get(nameKey(e.racer))).add(nameKey(e.class)); }
  for (const f of day.finals || []) knowClass(f.class);
  for (const s of day.fastest_laps_ranking || []) knowClass(s.class);
  let races = readRaces(day, R, known.values());
  for (const r of races) if (r.kind === "main" || r.kind === "bracket") knowClass(r.cls);
  races = readRaces(day, R, known.values());
  for (const r of races) knowClass(r.cls);
  const speed = speedLists(races, entered, R, rules, !!day.practice);
  const active = new Set(races.flatMap(r => r.rows.filter(x => x.lapList.length || x.laps > 0).map(x => x.key)));
  let fastest = null;
  const out = [];
  for (const [ck, cls] of known) {
    const notes = [], flag = (type, f) => checks.push(makeCheck(type, cls, f, rules)), noMain = [];
    const mine = races.filter(r => nameKey(r.cls) === ck);
    // a main shared by several classes: each class's result holds only its own racers (those entered in it, or in no class)
    const own = x => !entered.get(x.key)?.size || entered.get(x.key).has(ck) || R.shared_races === "race_class";
    const ownRows = r => ({...r, rows: r.rows.filter(own)});
    const mains = mine.filter(r => r.kind === "main").map(ownRows), brackets = mine.filter(r => r.kind === "bracket").map(ownRows);
    const pointsPages = (day.finals || []).filter(f => nameKey(f.class) === ck);
    const sp = speed[ck] || {best: new Map(), single: new Map(), names: new Map()};
    if (!mine.some(r => r.rows.some(x => x.laps > 0 || x.lapList.length || (r.kind === "main" && x.grid))) && !pointsPages.length && !sp.best.size && !sp.single.size) continue;

    // ----- the speed order -----
    let speedOrder = [];
    const name = k => sp.names.get(k) || k;
    if (sp.best.size) {
      speedOrder = [...sp.best].sort((a, b) => a[1].time - b[1].time).map(([k, v]) => ({racer: name(k), time: v.time, lap_times: v.laps, lap: null, race: v.race}));
      if (R.speed.single_lap_fallback) speedOrder.push(...[...sp.single].sort((a, b) => a[1].lap - b[1].lap).map(([k, v]) => ({racer: name(k), time: null, lap_times: null, lap: v.lap, race: v.race})));
    }

    // ----- the finishing order -----
    let finish = [], frPage = null, noMainsBy = null;
    const results = (day.final_results || []).filter(r => nameKey(r.class) === ck);
    const heatLaps = new Set(mine.filter(r => r.kind !== "main" && r.kind !== "bracket").flatMap(r => r.rows.filter(x => x.laps > 0).map(x => x.key)));
    const grid = new Map();  // racer -> [main letter, starting spot]: their best spot on a main's grid
    for (const m of mains) for (const x of m.rows) if (x.grid) { const g = [m.letter, x.grid], h = grid.get(x.key); if (!h || g[0] < h[0] || (g[0] === h[0] && g[1] < h[1])) grid.set(x.key, g); }
    const byLetter = {};
    for (const m of mains) (byLetter[m.letter] ||= []).push(m);
    const noMains = !mains.length && !brackets.length;
    if (!noMains || pointsPages.length) {
      const letters = [...new Set([...Object.keys(byLetter), ...pointsPages.map(p => p.main).filter(Boolean)])].sort();
      const withLaps = m => m.rows.filter(x => x.laps > 0).length;
      const groups = {};
      for (const letter of letters) {
        let pages = byLetter[letter] || [];
        // a main uploaded twice: the mostly empty copy is left out
        const byLeg = {};
        for (const p of pages) (byLeg[p.leg ?? ""] ||= []).push(p);
        pages = Object.values(byLeg).flatMap(ps => {
          if (ps.length < 2) return ps;
          const best = ps.reduce((a, b) => withLaps(b) > withLaps(a) ? b : a);
          const gone = ps.filter(p => p !== best && 2 * withLaps(p) < p.rows.length && withLaps(p) < withLaps(best));
          if (gone.length) notes.push(`${letter}-Main: a mostly empty copy of the race was left out`);
          if (ps.length - gone.length > 1) flag("main_twice", {main: letter, run: best.name, details: {pages: ps.length - gone.length}});
          return [best];
        });
        const legs = pages.length > 1;
        const lapsOver = k => pages.reduce((s, p) => s + p.rows.filter(x => x.key === k).reduce((t, x) => t + (x.laps || 0), 0), 0);
        const timeOver = k => r3(pages.reduce((s, p) => s + p.rows.filter(x => x.key === k && x.laps > 0).reduce((t, x) => t + (x.time || 0), 0), 0));
        const pp = pointsPages.find(p => p.main === letter), ppPoints = pp ? pp.rows.map(r => parseFloat(r.points)) : [];
        let rows;
        if (pp && ppPoints.some(x => x) && F.legs === "points_page" && (legs || !pages.length)) {
          const low = lowerBetter(pp, F), sign = low ? 1 : -1;
          rows = pp.rows.map(r => { const legs = legPoints(r);
            return {racer: r.racer.replace(/\s+/g, " ").trim(), key: nameKey(r.racer), main: letter, points: parseFloat(r.points),
                    legs: legs.map(x => x?.[1] ?? null), legTotal: legs.length && legs.every(Boolean) ? legs.reduce((s, x) => s + x[1], 0) : null,
                    laps: pages.length ? lapsOver(nameKey(r.racer)) : null, time: pages.length ? timeOver(nameKey(r.racer)) : null, untimed: !pages.length}; });
          if (!pages.length) notes.push(`${letter}-Main: order from its points page (no race pages)`);
          if (F.points_page_order === "points") rows.sort((a, b) => sign * ((Number.isFinite(a.points) ? a.points : Infinity) - (Number.isFinite(b.points) ? b.points : Infinity)) || 0);
          // the points page's order should follow its points: the points column and, when the page shows each leg's points,
          // their total (the column can be one leg's points only). A pair counts only when every reading agrees: a tie is no contradiction.
          let good = 0; const against = [];
          const say = (a, b) => !Number.isFinite(a) || !Number.isFinite(b) || a === b ? 0 : (a < b) === low ? 1 : -1;
          for (let i = 0; i < rows.length; i++) for (let j = i + 1; j < rows.length; j++) {
            const s = [say(rows[i].points, rows[j].points), ...(rows[i].legTotal != null && rows[j].legTotal != null ? [say(rows[i].legTotal, rows[j].legTotal)] : [])];
            if (s.every(x => x === 1)) good++; else if (s.every(x => x === -1)) against.push([rows[i].racer, rows[j].racer]);
          }
          if (against.length > good) {
            if (F.points === "resort") { rows.sort((a, b) => sign * ((a.points ?? Infinity) - (b.points ?? Infinity))); notes.push(`${letter}-Main: order re-sorted by the points shown`); }
            flag("points_contradict_order", {main: letter, racers: [...new Set(against.flat())], options: ["page", "points"], suggested: "page", applied: F.points === "resort" ? "points" : "page",
              details: {lower_better: low, against, rows: rows.map(r => ({racer: r.racer, points: Number.isFinite(r.points) ? r.points : null, legs: r.legs, leg_total: r.legTotal}))}});
          }
          const on = new Set(rows.map(r => r.key)), extra = new Map();
          for (const p of pages) for (const x of p.rows) if (x.laps > 0 && !on.has(x.key)) extra.set(x.key, x.racer);
          if (extra.size) {
            rows.push(...[...extra].sort((a, b) => lapsOver(b[0]) - lapsOver(a[0])).map(([k, racer]) => ({racer, key: k, main: letter, laps: lapsOver(k), time: timeOver(k)})));
            notes.push(`${letter}-Main: ran a leg but not on the points page, placed after it: ${[...extra.values()].join(", ")}`);
          }
        } else if (legs) {
          // a main run in legs: the total of places over the legs (a leg not run counts as the leg's field plus one)
          const keys = new Map(), score = new Map(), best = new Map();
          for (const p of pages) for (const x of p.rows) if (!keys.has(x.key)) keys.set(x.key, x.racer);
          for (const p of pages) {
            const got = new Map(p.rows.filter(x => x.laps > 0).map(x => [x.key, x]));
            for (const k of keys.keys()) {
              const pl = got.has(k) ? got.get(k).place : p.rows.length + F.missed_leg_extra;
              score.set(k, (score.get(k) || 0) + pl); best.set(k, Math.min(best.get(k) ?? Infinity, pl));
            }
          }
          const tie = F.legs_tie === "best_place" ? (a, b) => best.get(a) - best.get(b) : (a, b) => lapsOver(b) - lapsOver(a);
          rows = [...keys.keys()].sort((a, b) => score.get(a) - score.get(b) || tie(a, b)).map(k => ({racer: keys.get(k), key: k, main: letter, laps: lapsOver(k), time: timeOver(k), points: score.get(k)}));
          flag("legs_by_places", {main: letter, details: {legs: pages.length}});
        } else if (pages.length) {
          const p = pages[0];
          rows = [...p.rows].sort((a, b) => a.place - b.place).map(x => ({racer: x.racer, key: x.key, main: letter, laps: x.laps || 0, time: x.time, lapList: x.lapList, page: p}));
        } else continue;
        groups[letter] = {rows, pages, legs, untimed: pages.length > 0 && pages.every(p => p.rows.length) && !pages.some(withLaps)};
      }
      // a main with no laps: not timed (its racers by their starting spot) or not run
      const timed = letters.filter(l => groups[l] && !groups[l].untimed && groups[l].pages.length);
      const allUntimed = letters.length > 0 && !timed.length && letters.every(l => !groups[l] || groups[l].untimed || !groups[l].pages.length);
      for (const letter of letters) {
        const g = groups[letter]; if (!g || !g.untimed) continue;
        if (letter !== letters[0] && !allUntimed) {
          if (timed.some(l => l < letter)) notes.push(`${letter}-Main has no laps: not run`);
          else flag("main_no_laps", {main: letter, run: g.pages[0]?.name ?? null});
          continue;
        }
        if (F.untimed_main !== "grid") { flag("main_not_timed", {main: letter, run: g.pages[0]?.name ?? null, details: {grid: true}}); continue; }
        const spot = new Map(g.pages.flatMap(p => p.rows.filter(x => x.grid).map(x => [x.key, x.grid])));
        if (2 * g.rows.filter(r => spot.has(r.key)).length < g.rows.length) { flag("main_not_timed", {main: letter, run: g.pages[0]?.name ?? null, details: {grid: false}}); continue; }
        if (2 * g.rows.filter(r => heatLaps.has(r.key)).length < g.rows.length) flag("untimed_main_no_qualifying", {main: letter, run: g.pages[0]?.name ?? null, racers: g.rows.filter(r => !heatLaps.has(r.key)).map(r => r.racer)});
        g.rows.sort((a, b) => (spot.get(a.key) ?? 999) - (spot.get(b.key) ?? 999)).forEach(r => { r.untimed = true; r.laps = null; r.time = null; });
        notes.push(`${letter}-Main not timed: racers ordered by their starting spot`);
      }
      for (const letter of letters) if (groups[letter] && groups[letter].untimed && !groups[letter].rows.some(r => r.untimed)) groups[letter].rows.forEach(r => { r.laps = 0; });
      // a racer moved up who did not start the higher main: where the higher main put them, or their lower main's result
      const lowerLaps = (k, letter) => { for (const l of letters) if (l > letter && groups[l]) { const r = groups[l].rows.find(x => x.key === k && x.laps > 0); if (r) return r; } return null; };
      const placed = new Set(), moved = [];
      const placeMains = () => {
        for (const letter of letters) {
          const g = groups[letter]; if (!g) continue;
          for (const r of g.rows) {
            if (placed.has(r.key)) {  // bumped up: already placed by the higher main
              if (finish.some(x => x.key === r.key && x.main === letter) && r.laps > 0) flag("listed_twice", {main: letter, racers: [r.racer]});
              continue;
            }
            if (!r.laps && !r.untimed) {
              const low = lowerLaps(r.key, letter);
              if (low) { if (F.bumped_up_no_start === "lower_main") continue; r.laps = low.laps; r.time = low.time; moved.push(r.racer); }
            }
            placed.add(r.key); finish.push(r);
          }
        }
        if (moved.length) notes.push(`moved up but did not start the higher main: placed last there with the laps of their lower main: ${moved.join(", ")}`);
      };
      // knockout rounds (1/4, 1/2, final): the final's order, then each earlier round's racers who went no further
      const placeKnockout = () => {
        if (!brackets.length) return;
        const stages = [...new Set(brackets.map(b => b.stage))].sort((a, b) => a - b);
        for (const st of stages) {
          const rows = brackets.filter(b => b.stage === st).flatMap(b => b.rows).filter(x => !placed.has(x.key));
          rows.sort((a, b) => (b.laps || 0) - (a.laps || 0) || (a.time ?? Infinity) - (b.time ?? Infinity) || a.place - b.place);
          for (const x of rows) if (!placed.has(x.key)) { placed.add(x.key); finish.push({racer: x.racer, key: x.key, main: st === 1 ? "Final" : `1/${st}`, laps: x.laps || 0, time: x.time}); }
        }
        notes.push("knockout rounds: the final's order, then each earlier round's racers who went no further, by laps and time");
      };
      // a class with both a main and knockout rounds: the timing site's Final Results page says how they go together,
      // when it matches the race pages; else the main first (or the knockout, main_and_knockout), and flagged
      const both = brackets.length > 0 && letters.some(l => groups[l]);
      if (both) frPage = !results.length || !F.final_results_page ? "none" : resultsMatch(results, mine) ? "followed" : "does_not_match";
      const order = both && frPage !== "followed" && F.main_and_knockout === "knockout_first" ? [placeKnockout, placeMains] : [placeMains, placeKnockout];
      order.forEach(f => f());
      if (frPage === "followed") {
        const old = finish, seenF = new Set();
        finish = [];
        for (const r of results) {
          const k = nameKey(r.racer), res = raceResult(r.result), main = resultsRace(r);
          if (!main || seenF.has(k) || !(res.laps > 0) || !own({key: k})) continue;
          seenF.add(k); finish.push({racer: String(r.racer).replace(/\s+/g, " ").trim(), key: k, main, laps: res.laps, time: res.time});
        }
        finish.push(...old.filter(x => !seenF.has(x.key)));
        notes.push("a main and knockout rounds: the order of the timing site's Final Results page");
      }
      if (both) {
        const first = groups[letters.find(l => groups[l])], fin = brackets.filter(b => b.stage === Math.min(...brackets.map(x => x.stage)));
        const size = rs => new Set(rs.flatMap(r => r.rows.filter(x => x.laps > 0).map(x => x.key))).size, long = rs => Math.max(0, ...rs.flatMap(r => r.rows.map(x => x.time || 0)));
        const d = {mains: letters.filter(l => groups[l]), main_racers: size(first.pages), main_minutes: r3(long(first.pages) / 60), final_racers: size(fin), final_minutes: r3(long(fin) / 60), final_results_page: frPage};
        const applied = frPage === "followed" ? "final_results_page" : F.main_and_knockout;
        flag("main_and_knockout", {main: d.mains[0], run: fin[0].name, racers: [...new Set(first.rows.map(r => r.racer))], details: d, applied,
          options: [...(frPage === "followed" ? ["final_results_page"] : []), "main_first", "knockout_first"],
          suggested: frPage === "followed" ? applied : d.final_racers >= d.main_racers && d.final_minutes > d.main_minutes ? "knockout_first" : "main_first"});
      }
      // laps with no time (scored by hand): placed by laps within their main
      const manual = finish.filter(r => r.laps > 0 && r.time === 0);
      for (const r of manual) {
        finish.splice(finish.indexOf(r), 1);
        const same = finish.map((x, i) => [x, i]).filter(([x]) => x.main === r.main), at = same.find(([x]) => (x.laps || 0) < r.laps);
        const after = finish.findIndex(x => (x.main || "Z") > (r.main || "Z"));
        finish.splice(at ? at[1] : same.length ? same[same.length - 1][1] + 1 : after < 0 ? finish.length : after, 0, r);
      }
      if (manual.length) notes.push(`laps with no time (scored by hand), placed by laps in their main: ${manual.map(r => r.racer).join(", ")}`);
      // missed timing loops: laps at 2x or 3x the racer's normal lap are counted back in, and the racer re-placed by laps
      if (R.missed_loops.count) for (const letter of letters) {
        const g = groups[letter]; if (!g || g.legs || g.pages.length !== 1) continue;
        const page = g.pages[0], fixed = [];
        for (const r of finish.filter(x => x.main === letter && x.page === page && x.laps > 0 && x.time)) {
          if (page.rows.filter(x => x.key === r.key).length !== 1 || r.lapList.length !== r.laps) continue;
          const others = page.rows.filter(x => x.key !== r.key && x.lapList.length >= R.missed_loops.min_laps).map(x => quantile(x.lapList.slice(1), 0.25)).sort((a, b) => a - b);
          if (others.length < R.missed_loops.min_other_racers) continue;
          const k = missedLoops(r.lapList, others[Math.floor(others.length / 2)], rules);
          if (!k) continue;
          r.laps += k; r.missed_laps = k; fixed.push(`${r.racer} (${r.laps - k} -> ${r.laps} laps)`);
          finish.splice(finish.indexOf(r), 1);
          const grp = finish.filter(x => x.main === letter), at = grp.find(x => (x.laps || 0) < r.laps || (x.laps === r.laps && (x.time || 0) > r.time));
          finish.splice(at ? finish.indexOf(at) : grp.length ? finish.indexOf(grp[grp.length - 1]) + 1 : finish.length, 0, r);
        }
        if (fixed.length) notes.push(`${letter}-Main: missed timing loops counted back in: ${fixed.join(", ")}`);
      }
    } else {
      // no mains (a club night of timed rounds): ranked by best laps in a row across the rounds
      const top = new Map(); let by = "laps";
      if (F.no_mains === "site_best_run") for (const r of mine) for (const x of r.rows) if (x.top > 0 && x.top < 9999 && (!top.has(x.key) || x.top < top.get(x.key).time)) top.set(x.key, {racer: x.racer, time: x.top});
      if (top.size >= 2) { by = "site_best_run"; finish = [...top].sort((a, b) => a[1].time - b[1].time).map(([k, v]) => ({racer: v.racer, key: k, main: null, laps: null, time: v.time})); }
      else if (sp.best.size >= 2) { by = "own_best_run"; finish = [...sp.best].sort((a, b) => a[1].time - b[1].time).map(([k, v]) => ({racer: name(k), key: k, main: null, laps: null, time: v.time})); }
      else {
        const most = new Map();
        for (const r of mine) for (const x of r.rows) if (x.laps > 0 && x.laps > (most.get(x.key)?.laps || 0)) most.set(x.key, {racer: x.racer, laps: x.laps});
        finish = [...most].sort((a, b) => b[1].laps - a[1].laps).map(([k, v]) => ({racer: v.racer, key: k, main: null, laps: v.laps, time: null}));
      }
      if (finish.length) { finish.forEach(r => { r.counted = true; }); notes.push("no mains: ranked by best laps in a row across the rounds"); }
      noMainsBy = by;
    }
    // the same racer twice: the row with laps is kept
    const seen = new Map(), kept = [];
    for (const r of finish) {
      const had = seen.get(r.key);
      if (!had) { seen.set(r.key, r); kept.push(r); continue; }
      if (had.laps > 0 && r.laps > 0) flag("listed_twice", {main: r.main ?? null, racers: [r.racer]});
      else if (!(had.laps > 0) && r.laps > 0) { kept[kept.indexOf(had)] = r; seen.set(r.key, r); }
    }
    finish = kept;
    const pace = new Map([...sp.best].sort((a, b) => a[1].time - b[1].time).map(([k], i) => [k, i]));
    const site = new Map((day.fastest_laps_ranking || []).filter(s => nameKey(s.class) === ck && raceResult(s.result).laps > 0).map((s, i) => [nameKey(s.racer), i]));
    // racers who made no main, on the timing site's Final Results page ("Qualified 5th"): after every main, as finishers, in
    // the page's order, as the site placed them
    if (!noMains && F.final_results_page && results.length && frPage !== "does_not_match") {
      const inFinal = new Set(finish.map(r => r.key)), seenR = new Set(), add = [];
      for (const r of results) {
        const k = nameKey(r.racer), res = raceResult(r.result);
        if (inFinal.has(k) || seenR.has(k) || !(res.laps > 0) || !own({key: k})) continue;
        seenR.add(k); add.push({racer: String(r.racer).replace(/\s+/g, " ").trim(), key: k, main: null, laps: res.laps, time: res.time, counted: true});
      }
      finish.push(...add);
      if (add.length) { notes.push(`made no main, placed after the mains as the Final Results page lists them: ${add.map(r => r.racer).join(", ")}`); noMain.push({source: "final_results_page", counted: true, keys: add.map(r => r.key)}); }
    }
    // racers who ran this class's heats but made no main: after every main, in the order the day qualified them
    if (!noMains && F.did_not_qualify !== "left_out") {
      const inFinal = new Set(finish.map(r => r.key)), how = k => { for (const [i, w] of F.did_not_qualify_order.entries()) { if (w === "site_ranking" && site.has(k)) return [i, site.get(k)]; if (w === "speed" && pace.has(k)) return [i, pace.get(k)]; } return [9, 0]; };
      const dnq = [...sp.names.keys()].filter(k => !inFinal.has(k) && heatLaps.has(k)).sort((a, b) => how(a)[0] - how(b)[0] || how(a)[1] - how(b)[1]);
      const counted = F.did_not_qualify === "after_mains";  // else they are placed with the racers who did not start the final
      finish.push(...dnq.map(k => ({racer: name(k), key: k, main: null, laps: counted ? null : 0, time: null, counted})));
      if (dnq.length) { notes.push(`ran the heats but made no main, placed after the ${counted ? "mains" : "starters"}: ${dnq.map(name).join(", ")}`); noMain.push({source: "heats", counted, keys: dnq}); }
    }
    // who started: laps in the final (or an untimed main). The rest raced earlier in the day, or not at all.
    const started = finish.filter(r => r.laps > 0 || r.untimed || r.counted);
    let notStarted = finish.filter(r => !started.includes(r) && active.has(r.key));
    const placedBy = {}, other = [];
    if (notStarted.length) {
      const elsewhere = new Set(races.filter(r => nameKey(r.cls) !== ck).flatMap(r => r.rows.filter(x => x.laps > 0).map(x => x.key)));
      if (F.non_starter_order.includes("fastest_lap")) fastest ||= fastestLaps(races, rules);
      const how = r => {
        for (const [i, w] of F.non_starter_order.entries()) {
          if (w === "grid" && grid.has(r.key)) return [i, grid.get(r.key)[0].charCodeAt(0), grid.get(r.key)[1]];
          if (w === "speed" && pace.has(r.key)) return [i, pace.get(r.key)];
          if (w === "site_ranking" && site.has(r.key)) return [i, site.get(r.key)];
          if (w === "fastest_lap" && fastest.has(r.key) && !elsewhere.has(r.key)) return [i, fastest.get(r.key)];
        }
        return null;
      };
      const cmp = (a, b) => { for (let i = 0; i < Math.max(a.length, b.length); i++) if ((a[i] ?? -1) !== (b[i] ?? -1)) return (a[i] ?? -1) - (b[i] ?? -1); return 0; };
      for (const r of notStarted) { const h = how(r); if (h) { r.how = h; placedBy[F.non_starter_order[h[0]]] = (placedBy[F.non_starter_order[h[0]]] || 0) + 1; } else other.push(r.racer); }
      notStarted = notStarted.filter(r => r.how).sort((a, b) => cmp(a.how, b.how));
      notes.push(`did not start the final, placed after its starters: ${Object.entries(placedBy).map(([w, n]) => `${n} by ${w.replace("_", " ")}`).join(", ")}`
                 + (other.length ? `; not placed (laps only in another class): ${other.join(", ")}` : ""));
    }
    const gone = finish.filter(r => !started.includes(r) && !active.has(r.key)).map(r => r.racer);
    if (gone.length) notes.push(`left out (no laps all day): ${gone.join(", ")}`);
    const row = (r, i, s) => ({racer: r.racer, place: s ? i + 1 : null, main: r.main ?? null, laps: r.untimed ? null : r.laps ?? null, time: r.untimed ? null : r.time ?? null, started: s,
                               ...(r.missed_laps ? {missed_laps: r.missed_laps} : {})});
    finish = started.map((r, i) => row(r, i, true)).concat(F.non_starters === "after_starters" ? notStarted.map((r, i) => row(r, i, false)) : []);

    // the track's own ranking, only for a class with no lap times
    if (!sp.best.size && R.speed.site_ranking_fallback && !noMains) {
      const site = (day.fastest_laps_ranking || []).filter(s => nameKey(s.class) === ck && raceResult(s.result).laps > 0);
      const seenS = new Set(), list = site.filter(s => !seenS.has(nameKey(s.racer)) && seenS.add(nameKey(s.racer)));
      // checked against the starting grid of each main: a ranking that did not set the grid measures something else
      const pos = new Map(list.map((s, i) => [nameKey(s.racer), i + 1])), wrong = [];
      let below = new Set();
      for (const m of [...mains].sort((a, b) => (b.letter + (b.leg ?? "")).localeCompare(a.letter + (a.leg ?? "")))) {
        const g = m.rows.filter(x => x.grid && !below.has(x.key) && pos.has(x.key));
        const byGrid = [...g].sort((a, b) => a.grid - b.grid).map(x => x.key), byPos = [...g].sort((a, b) => pos.get(a.key) - pos.get(b.key)).map(x => x.key);
        g.forEach(x => { if (byGrid.indexOf(x.key) !== byPos.indexOf(x.key) && pos.get(x.key) !== x.grid) wrong.push(x.racer); });
        below = new Set([...below, ...m.rows.map(x => x.key)]);
      }
      if (wrong.length) notes.push(`the track's ranking left out: it does not match the starting grid (${wrong.join(", ")})`);
      else if (list.length) { speedOrder = list.map(s => ({racer: s.racer.replace(/\s+/g, " ").trim(), time: null, lap_times: null, lap: null, race: null})); notes.push("speed: the track's own ranking (no lap times)"); }
    }
    speedOrder = speedOrder.map((s, i) => ({...s, place: i + 1}));
    if (day.practice) {  // a practice night: everyone by their speed; a short run in the slower half is left out of the rating
      const tot = new Map();
      for (const r of mine) for (const x of r.rows) tot.set(x.key, (tot.get(x.key) || 0) + x.lapList.length);
      const xs = speedOrder.map(s => tot.get(nameKey(s.racer)) || 0).sort((a, b) => a - b), n = xs.length;
      const mid = n ? (n % 2 ? xs[(n - 1) / 2] : (xs[n / 2 - 1] + xs[n / 2]) / 2) : 0;
      speedOrder.forEach(s => { if ((tot.get(nameKey(s.racer)) || 0) < rules.practice.short_run_share * mid && s.place > n / 2) s.short_run = true; });
      finish = [];
    }
    const enough = x => x.length >= F.min_racers;
    if (!enough(finish.filter(r => r.started)) && finish.length) notes.push(`finishing order not used: fewer than ${F.min_racers} racers`);
    if (!enough(speedOrder) && speedOrder.length) notes.push(`speed order not used: fewer than ${F.min_racers} racers`);
    if (!enough(finish.filter(r => r.started))) finish = [];
    if (!enough(speedOrder)) speedOrder = [];
    if (!finish.length && !speedOrder.length) continue;
    // things to check that need the final order: racers who made no main, a class with no main
    const at = new Map(finish.map(r => [nameKey(r.racer), r]));
    for (const g of noMain) {
      const rows = g.keys.map(k => at.get(k)).filter(Boolean), places = rows.map(r => r.place).filter(x => x != null);
      if (rows.length) flag("racers_made_no_main", {racers: rows.map(r => r.racer), options: ["after_mains", "with_non_starters", "leave_out"], suggested: g.counted ? "after_mains" : "with_non_starters",
        details: {source: g.source, counted: g.counted, from: places.length ? Math.min(...places) : null, to: places.length ? Math.max(...places) : null}});
    }
    if (noMainsBy && finish.some(r => r.started)) flag("no_mains", {racers: finish.filter(r => r.started).map(r => r.racer), options: ["finish", "speed_only"],
      details: {by: noMainsBy, day_has_mains: races.some(r => r.kind === "main" || r.kind === "bracket") || !!(day.finals || []).length, run_laps: rules.results.speed_run_laps}});
    out.push({class: cls, finish, speed: speedOrder, notes});
  }
  const events = [];
  for (const c of out) {
    const fin = c.finish.filter(r => r.started), spd = c.speed.filter(s => !s.short_run).map(s => [s.racer, s.place]);
    const parts = F.mains === "each_main" && fin.some(r => r.main) ? [...new Set(fin.map(r => r.main))].map(m => [` (${m})`, fin.filter(r => r.main === m)]) : [["", fin]];
    parts.forEach(([suffix, rows], i) => events.push({date: day.date, class: c.class + (F.mains === "each_main" ? suffix : ""), ...(day.practice ? {practice: true} : {}),
      finish: rows.map((r, j) => [r.racer, j + 1]), speed: i === 0 ? spd : []}));
  }
  checks.push(...nameChecks(day, races, out, rules));
  return {date: day.date ?? null, name: day.name ?? null, track: day.track ?? null, classes: out, events, checks};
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

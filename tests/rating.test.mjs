// Ratings: Glicko-2 itself, how a race becomes games, and the ranking list.
import { test } from "node:test";
import assert from "node:assert/strict";
import { Player, Ranking, fieldWeight, pairGames, safeUpdate, update } from "../js/racerank.js";

test("Glicko-2 gives the worked example in Glickman's paper", () => {
  const p = new Player(1500, 200, 0.06);
  const games = [[new Player(1400, 30), 1], [new Player(1550, 100), 0], [new Player(1700, 300), 0]].map(([o, s]) => [o.mu, o.phi, s, 1]);
  const q = update(p, games, 0.5);
  assert.ok(Math.abs(q.rating - 1464.05) < 0.01, `rating ${q.rating}`);
  assert.ok(Math.abs(q.rd - 151.52) < 0.01, `RD ${q.rd}`);
  assert.ok(Math.abs(q.sigma - 0.05999) < 0.00001, `volatility ${q.sigma}`);
});

test("a result with negligible information grows uncertainty as an idle period", () => {
  const p = new Player(1500, 100);
  const cfg = {tau: 0.5, max_rd: 350, max_volatility: 0.1};
  assert.deepEqual(safeUpdate(p, [[0, 1, 1, 1e-14]], cfg), update(p, []));
});

test("capped volatility is used to recalculate the rating and deviation", () => {
  const p = new Player(1500, 200, 0.2);
  const cfg = {tau: 0.5, max_rd: 350, max_volatility: 0.08};
  const games = [[0, 0, 1, 1]];
  assert.ok(update(p, games).sigma > cfg.max_volatility);

  const q = safeUpdate(p, games, cfg);
  const phi = 1 / Math.sqrt(1 / (p.phi ** 2 + cfg.max_volatility ** 2) + 0.25);
  assert.equal(q.sigma, cfg.max_volatility);
  assert.ok(Math.abs(q.phi - phi) < 1e-12);
  assert.ok(Math.abs(q.mu - phi ** 2 * 0.5) < 1e-12);
});

test("field weight: a result of n pilots is worth the square root of n - 1 games", () => {
  assert.equal(fieldWeight(2), 1);
  assert.ok(Math.abs(fieldWeight(10) * 9 - 3) < 1e-12);  // a 10-pilot result is worth 3 games in all
  assert.equal(fieldWeight(1), 1);
  assert.equal(fieldWeight(0), 1);
});

test("pair games: a tie scores a half, a pilot listed twice keeps the better place", () => {
  const g = pairGames([["A", 1], ["B", 2], ["B", 3], ["C", 2]], 1);
  assert.equal(g.A.length, 2);  // B counted once, at its better place
  assert.deepEqual(g.B.find(x => x[0] === "C"), ["C", 0.5, 1 / Math.sqrt(2)]);
  assert.deepEqual(g.A.map(x => x[1]), [1, 1]);
});

test("the winner of every race ranks first", () => {
  const ev = [6, 7, 8].map(d => ({date: `2025-01-0${d}`, finish: [["A", 1], ["B", 2], ["C", 3]]}));
  const rows = new Ranking().replay(ev, "2025-01-31").leaderboard("2025-01-31");
  assert.deepEqual(rows.map(r => r.pilot), ["A", "B", "C"]);
});

test("events given out of date order are replayed in date order", () => {
  const ev = [{date: "2025-02-01", finish: [["B", 1], ["A", 2]]}, {date: "2025-01-04", finish: [["A", 1], ["B", 2]]}, {date: "2025-01-18", finish: [["A", 1], ["B", 2]]}];
  const a = new Ranking().replay(ev, "2025-03-01").leaderboard("2025-03-01");
  const b = new Ranking().replay([ev[1], ev[2], ev[0]], "2025-03-01").leaderboard("2025-03-01");
  assert.deepEqual(a, b);
});

test("events after the ranking date are left out", () => {
  const ev = [{date: "2025-01-04", finish: [["A", 1], ["B", 2]]}, {date: "2025-06-07", finish: [["C", 1], ["A", 2]]}];
  assert.deepEqual(new Ranking().replay(ev, "2025-03-01").leaderboard("2025-03-01").map(r => r.pilot).sort(), ["A", "B"]);
});

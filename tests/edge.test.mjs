import test from "node:test";
import assert from "node:assert/strict";
import { Ranking, shown, winChance } from "@madlab/racerank";

test("a new local who races only visitors: the visitors are rated, the local isn't yet", () => {
  const ev = [{date: "2025-01-04", finish: [["V", 1], ["A", 2]]}, {date: "2025-01-11", finish: [["A", 1], ["B", 2], ["V", 3]]}];
  const rk = new Ranking(undefined, ["V"]).replay(ev, "2025-12-31");
  assert.deepEqual(rk.leaderboard("2025-12-31", true).map(r => [r.pilot, r.events]), [["V", 2]]);
  assert.deepEqual(rk.leaderboard("2025-12-31").map(r => [r.pilot, r.events]), [["A", 1], ["B", 1]]);
});

test("a dead heat: equal places give equal ratings", () => {
  const rows = new Ranking().replay([{date: "2025-01-04", finish: [["A", 1], ["B", 1], ["C", 1]]}], "2025-12-31").leaderboard("2025-12-31");
  assert.equal(new Set(rows.map(r => r.rating)).size, 1);
  assert.equal(new Set(rows.map(r => r.score)).size, 1);
});

test("equal ratings: an even chance, shown as 50 %", () => {
  assert.equal(winChance(1500, 100, 1500, 100), 0.5);
  assert.equal(shown(0.5), 50);
  assert.equal(shown(0.999), 90);
  assert.equal(shown(0.001), 10);
  assert.ok(Math.abs(winChance(1700, 80, 1500, 80) + winChance(1500, 80, 1700, 80) - 1) < 1e-12);
});

test("a speed order alone rates the pilots", () => {
  const rows = new Ranking().replay([{date: "2025-01-04", speed: [["A", 1], ["B", 2]]}], "2025-12-31").leaderboard("2025-12-31");
  assert.deepEqual(rows.map(r => r.pilot), ["A", "B"]);
});

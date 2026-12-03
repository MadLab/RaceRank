// Edge cases: no results, one racer, ties, bad rule set names.
import { test } from "node:test";
import assert from "node:assert/strict";
import { Ranking, availableRules, compute, finalsFromEvents, loadRules, practiceNight, season, seasonAwards, seasonForecast, seasonLevels, shown, speedOrder, winChance } from "../js/racerank.js";

test("no events: everything comes back empty", () => {
  const out = compute([], "2025-12-31");
  assert.deepEqual([out.rankings, out.visitors, out.championships, out.awards], [{}, {}, {}, {}]);
  assert.equal(out.rules.name, "RaceRank default");
  assert.deepEqual(new Ranking().replay([], "2025-12-31").leaderboard("2025-12-31"), []);
  assert.deepEqual(season([]), []);
  assert.deepEqual(seasonForecast([], {}, 3, 0), {});
  assert.deepEqual(seasonAwards(...seasonLevels([])), {});
  assert.deepEqual(speedOrder({}), []);
  assert.deepEqual(practiceNight({}), [[], []]);
});

test("one racer alone: no one to beat, so no rating and no championship", () => {
  const ev = [{date: "2025-01-04", finish: [["A", 1]]}, {date: "2025-01-11", finish: [["A", 1]]}];
  const out = compute(ev, "2025-12-31");
  assert.deepEqual(out.rankings, {"": []});
  assert.deepEqual(out.championships, {"": {"2025": []}});
});

test("two racers: rated, but too few for a championship final", () => {
  const out = compute([{date: "2025-01-04", finish: [["A", 1], ["B", 2]]}], "2025-12-31");
  assert.deepEqual(out.rankings[""].map(r => r.pilot), ["A", "B"]);
  assert.deepEqual(out.championships[""]["2025"], []);
});

test("a new local who races only visitors: the visitors are rated, the local isn't yet", () => {
  const ev = [{date: "2025-01-04", finish: [["V", 1], ["A", 2]]}, {date: "2025-01-11", finish: [["A", 1], ["B", 2], ["V", 3]]}];
  const rk = new Ranking(undefined, ["V"]).replay(ev, "2025-12-31");
  assert.deepEqual(rk.leaderboard("2025-12-31", true).map(r => [r.pilot, r.events]), [["V", 2]]);
  assert.deepEqual(rk.leaderboard("2025-12-31").map(r => [r.pilot, r.events]), [["A", 1], ["B", 1]]);
  assert.ok(compute(ev, "2025-12-31", undefined, ["V"]).awards);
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

test("a practice night counts for the rating but not the championship", () => {
  const ev = [{date: "2025-01-04", practice: true, finish: [["A", 1], ["B", 2], ["C", 3]]}];
  assert.equal(finalsFromEvents(ev, "2025").length, 0);
  assert.equal(new Ranking().replay(ev, "2025-12-31").leaderboard("2025-12-31").length, 3);
});

test("an unknown rule set name is an error that lists the rule sets", () => {
  assert.throws(() => loadRules("no-such-rules"), /No rule set named "no-such-rules"\. The rule sets are: classic-points, default/);
  assert.throws(() => compute([], "2025-12-31", "no-such-rules"), /No rule set named/);
  assert.throws(() => loadRules("toString"), /No rule set named/);  // not fooled by the names every object has
  assert.deepEqual(availableRules(), ["classic-points", "default"]);
});

test("a rule set never changes the default for the next caller", () => {
  loadRules({championship: {max_counted: 3}}).championship.podium_bonus.push(99);
  assert.equal(loadRules().championship.max_counted, 10);
  assert.deepEqual(loadRules().championship.podium_bonus, [20, 10, 5]);
});

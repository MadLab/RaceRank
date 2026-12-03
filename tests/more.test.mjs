// Rules, visitors, practice nights, the forecast, everything at once.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Ranking, backtest, compute, counted, loadRules, placePoints, practiceNight, season, seasonForecast } from "../js/racerank.js";
import { readCsv } from "../bin/io.mjs";

const EV = [4, 11, 18, 25].map(d => ({date: `2025-01-${String(d).padStart(2, "0")}`, finish: [["A", 1], ["B", 2], ["C", 3], ["V", 4]]}));

test("a rule set's changes are laid over the default", () => {
  const r = loadRules({championship: {max_counted: 8}});
  assert.equal(r.championship.max_counted, 8);
  assert.deepEqual(r.championship.podium_bonus, [20, 10, 5]);
});

test("classic points: 25, 18, 15...", () => {
  assert.equal(placePoints(1, 10, "classic-points"), 25);
  assert.equal(placePoints(11, 12, "classic-points"), 0);
  assert.equal(counted(12, "classic-points"), 10);  // all count, up to the default cap of 10
});

test("a visitor never moves the locals' ratings", () => {
  const withV = new Ranking(undefined, ["V"]).replay(EV, "2025-01-31").leaderboard("2025-01-31");
  const without = new Ranking().replay(EV.map(e => ({...e, finish: e.finish.slice(0, 3)})), "2025-01-31").leaderboard("2025-01-31");
  assert.deepEqual(withV.map(r => [r.pilot, r.rating]), without.map(r => [r.pilot, r.rating]));
});

test("a visitor never scores championship points", () => {
  const rows = season(EV.map(e => ({order: e.finish.map(([p]) => p)})), ["V"]);
  assert.ok(!rows.map(r => r.pilot).includes("V"));
});

test("practice night: a short run in the slower half is left out", () => {
  const [order, out] = practiceNight({A: [Array(20).fill(10)], B: [Array(20).fill(11)], C: [Array(20).fill(12)], D: [[13, 13, 13]]});
  assert.deepEqual(out, ["D"]);
  assert.deepEqual(order.map(([p]) => p), ["A", "B", "C"]);
});

test("the title chances add up to 1", () => {
  const soFar = season(Array(2).fill({order: ["A", "B", "C"]}));
  const fc = seasonForecast(soFar, {A: 1700, B: 1500, C: 1400}, 3, 2);
  assert.ok(Math.abs(Object.values(fc).reduce((s, x) => s + x.title, 0) - 1) < 1e-9);
  assert.ok(fc.A.title > fc.C.title);
});

test("the forecast gives the same numbers every run", () => {
  const soFar = season(Array(2).fill({order: ["A", "B", "C"]}));
  assert.deepEqual(seasonForecast(soFar, {A: 1600, B: 1550}, 3, 2), seasonForecast(soFar, {A: 1600, B: 1550}, 3, 2));
});

test("the prediction test and everything at once run", () => {
  assert.ok(backtest(EV).pairs > 0);
  const out = compute(EV, "2025-01-31");
  assert.equal(out.championships[""]["2025"][0].pilot, "A");
});

test("CSV results are read into events", () => {
  const ev = readCsv(readFileSync(new URL("../examples/sample_results.csv", import.meta.url), "utf8"));
  assert.ok(ev.length && ev[0].finish && ev[0].class === "Buggy");
});

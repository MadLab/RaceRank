import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import * as algorithm from "@madlab/racerank/algorithm";
import * as root from "@madlab/racerank";

test("both exports expose the same rating algorithm", () => {
  assert.equal(algorithm, root);
  for (const key of ["season", "compute", "readRaceDay", "seasonAwards", "backtest"]) {
    assert.equal(key in root, false);
  }
  assert.deepEqual(Object.keys(root.loadRules()), ["rating", "practice", "predict"]);
  assert.throws(() => root.loadRules({championship: {}}), /Unknown/);
  root.loadRules().rating.starting_rating = 0;
  assert.equal(root.loadRules().rating.starting_rating, 1500);
  assert.throws(() => root.loadRules({rating:{missed_race_fade:null}}), /display/);
  assert.equal("shown" in root, false);
});

test("forecast probabilities match the original reference values", () => {
  const {input, output} = JSON.parse(readFileSync(new URL("./vectors/win_chance.json", import.meta.url)));
  input.forEach((args, i) => {
    const p = root.winChance(...args);
    assert.ok(Math.abs(p - output[i][0]) < 1e-12);
  });
});

test("streaming results accept arbitrary string IDs and independent classes", () => {
  const date = "2026-01-01";
  const event = {date, class:"constructor", finish:[["__proto__", 1], ["constructor", 2]]};
  const ranking = new root.Ranking();
  ranking.addEvent(event);
  const rows = ranking.leaderboard(date);
  assert.deepEqual(rows.map(row => row.pilot), ["__proto__", "constructor"]);
  assert.deepEqual(root.byClass([event], date).constructor.leaderboard(date), rows);
  assert.deepEqual(new root.Ranking().replay([], date).leaderboard(date), []);
});

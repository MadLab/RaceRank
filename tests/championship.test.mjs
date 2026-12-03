// Championships and turning timing into results.
import { test } from "node:test";
import assert from "node:assert/strict";
import { counted, finishingOrder, placePoints, season, speedOrder } from "../js/racerank.js";

test("points: one per pilot beaten plus the podium bonus", () => {
  assert.equal(placePoints(1, 10), 29);  // 9 beaten + 20
  assert.equal(placePoints(4, 10), 6);
});

test("best half of the finals plus one count, at most 10", () => {
  assert.deepEqual([1, 4, 9, 30].map(n => counted(n)), [1, 3, 5, 10]);
});

test("a final with fewer than 3 pilots is left out, and a visitor scores nothing", () => {
  const rows = season([{order: ["V", "A", "B"]}, {order: ["A", "B"]}], ["V"]);
  assert.equal(rows[0].pilot, "A");
  assert.equal(rows[0].finals, 1);
  assert.equal(rows[0].points, 1 + 10);  // place 2 of 3: one beaten, plus 10
  assert.ok(!rows.some(r => r.pilot === "V"));
});

test("dropped results show as negative numbers", () => {
  const rows = season([{order: ["A", "B", "C"]}, {order: ["B", "A", "C"]}, {order: ["B", "C", "A"]}, {order: ["A", "B", "C"]}]);
  const a = rows.find(r => r.pilot === "A");
  assert.equal(a.results.filter(x => x < 0).length, 1);  // 4 finals: the best 3 count
  assert.equal(a.points, a.results.filter(x => x > 0).reduce((s, x) => s + x, 0));
});

test("a tie on points goes to the most wins (with points of your own: 3, 2, 1)", () => {
  const rows = season([{order: ["A", "B", "C"]}, {order: ["C", "B", "A"]}], [], undefined, place => [3, 2, 1][place - 1]);
  assert.deepEqual(rows.map(r => r.points), [4, 4, 4]);
  assert.equal(rows[2].pilot, "B");  // A and C won a final each, B didn't
});

test("with every final counted, the most points come first", () => {
  const rows = season([{order: ["A", "B", "C"]}, {order: ["B", "A", "C"]}, {order: ["B", "C", "A"]}, {order: ["C", "A", "B"]}],
    [], {championship: {counted: "all"}}, place => [3, 2, 1][place - 1]);
  // A: 3+2+1+2 = 8, B: 2+3+3+1 = 9, C: 1+1+2+3 = 7
  assert.deepEqual(rows.map(r => [r.pilot, r.points]), [["B", 9], ["A", 8], ["C", 7]]);
});

test("speed order: best 3 laps in a row, then pilots with fewer laps by their best lap", () => {
  const o = speedOrder({A: [[10, 10, 10]], B: [[9, 11, 9, 11]], C: [[8]]});
  assert.deepEqual(o, [["B", 1], ["A", 2], ["C", 3]]);  // B: 9+11+9 = 29 beats A's 30; C has one lap only, so comes last
});

test("speed order: equal times share a place", () => {
  assert.deepEqual(speedOrder({A: [[10, 10, 10]], B: [[10, 10, 10]], C: [[11, 11, 11]]}), [["A", 1], ["B", 1], ["C", 3]]);
});

test("finishing order: by laps, then time, then the non-starters", () => {
  const o = finishingOrder([["A", 10, 300], ["B", 10, 290], ["C", 4, 120]], ["D"]);
  assert.deepEqual(o, [["B", 1], ["A", 2], ["C", 3], ["D", 4]]);
});

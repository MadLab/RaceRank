// The prediction test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { backtest } from "../js/racerank.js";

const V = JSON.parse(readFileSync(new URL("vectors/backtest.json", import.meta.url), "utf8"));
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-12, `${a} vs ${b}`);

test("gives the expected results on the sample events", () => {
  for (const c of V.cases) {
    const r = backtest(c.events ?? V.events, c.rules ?? undefined, c.visitors ? V.visitors : []);
    assert.equal(r.pairs, c.output.pairs);
    for (const k of ["log_loss", "brier", "right_calls"]) c.output[k] === null ? assert.equal(r[k], null) : near(r[k], c.output[k]);
  }
});

test("no events, or no pilot who meets another twice: nothing to check", () => {
  assert.deepEqual(backtest([]), {pairs: 0, log_loss: null, brier: null, right_calls: null});
  assert.equal(backtest([{date: "2025-01-04", finish: [["A", 1], ["B", 2]]}]).pairs, 0);
  assert.equal(backtest([{date: "2025-01-04", finish: [["A", 1]]}, {date: "2025-01-11", finish: [["A", 1]]}]).pairs, 0);
});

test("only pairs where both pilots already have a result count", () => {
  const ev = [{date: "2025-01-04", finish: [["A", 1], ["B", 2]]}, {date: "2025-01-11", finish: [["A", 1], ["B", 2], ["C", 3]]}];
  const r = backtest(ev);
  assert.equal(r.pairs, 1);
  assert.equal(r.right_calls, 1);  // A beat B before, and did again
  assert.ok(r.log_loss > 0 && r.log_loss < Math.log(2));
  assert.ok(r.brier > 0 && r.brier < 0.25);
});

test("ties aren't checked: there's no favourite to be right about", () => {
  const ev = [{date: "2025-01-04", finish: [["A", 1], ["B", 2]]}, {date: "2025-01-11", finish: [["A", 1], ["B", 1]]}];
  assert.equal(backtest(ev).pairs, 0);
});

test("each class is tested on its own", () => {
  const ev = [{date: "2025-01-04", class: "X", finish: [["A", 1], ["B", 2]]}, {date: "2025-01-11", class: "Y", finish: [["A", 1], ["B", 2]]}];
  assert.equal(backtest(ev).pairs, 0);
});

test("a wrong call costs more the surer it was", () => {
  const ev = [...[4, 11, 18, 25].map(d => ({date: `2025-01-${String(d).padStart(2, "0")}`, finish: [["A", 1], ["B", 2]]})), {date: "2025-02-01", finish: [["B", 1], ["A", 2]]}];
  const r = backtest(ev);
  assert.equal(r.pairs, 4);
  assert.ok(r.right_calls === 0.75);
});

test("visitors count in the test like anyone else", () => {
  const ev = [{date: "2025-01-04", finish: [["A", 1], ["B", 2], ["V", 3]]}, {date: "2025-01-11", finish: [["A", 1], ["V", 2]]}];
  assert.equal(backtest(ev, undefined, ["V"]).pairs, 1);
});

test("an unknown rule set is an error", () => {
  assert.throws(() => backtest([], "no-such-rules"), /No rule set named "no-such-rules"/);
});

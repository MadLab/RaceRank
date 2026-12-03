// The command line (bin/racerank.mjs), run as a separate program on the example files.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { backtest, compute } from "../js/racerank.js";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const BIN = join(ROOT, "bin", "racerank.mjs"), JSON_FILE = "examples/sample_events.json", CSV_FILE = "examples/sample_results.csv";
const run = (args, input) => spawnSync(process.execPath, [BIN, ...args], {cwd: ROOT, input, encoding: "utf8"});
const sample = JSON.parse(readFileSync(join(ROOT, JSON_FILE), "utf8"));
const tmp = mkdtempSync(join(tmpdir(), "racerank-"));

test("rank: a table per class from the events JSON, and the visitors' own list", () => {
  const r = run(["rank", JSON_FILE, "--as-of", "2025-12-31", "--visitors"]);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /\*\*Buggy\*\*\n\n\| #  \| Pilot +\| Score +\| Rating \| Uncertainty \| Races \|/);
  assert.match(r.stdout, /\| 1  \| Greta Holm +\| 1771\.6 \| 2011\.0 \| 79\.8 +\| 47 +\|/);
  assert.match(r.stdout, /\*\*Buggy \(visitors\)\*\*/);
  assert.match(r.stdout, /Nico Varga/);
});

test("rank: the file name alone is short for rank", () => {
  assert.equal(run([JSON_FILE, "--as-of", "2025-12-31"]).stdout, run(["rank", JSON_FILE, "--as-of", "2025-12-31"]).stdout);
});

test("rank: from the CSV file, with another rule set and one overall list", () => {
  const r = run(["rank", CSV_FILE, "--as-of", "2025-12-31", "--rules", "classic-points", "--overall"]);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /^\n\*\*overall\*\*\n\n\| # /);
});

test("compute: JSON out, the same as compute() in code, from a file or standard input", () => {
  const want = JSON.parse(JSON.stringify(compute(sample.events, "2025-12-31", undefined, sample.visitors)));
  const r = run(["compute", JSON_FILE, "--as-of", "2025-12-31"]);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout), want);
  const s = run(["compute", "-", "--as-of", "2025-12-31"], readFileSync(join(ROOT, JSON_FILE)));
  assert.equal(s.stdout, r.stdout);
});

test("compute: CSV from standard input", () => {
  const r = run(["compute", "-", "--as-of", "2025-06-30"], readFileSync(join(ROOT, CSV_FILE)));
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(Object.keys(JSON.parse(r.stdout).rankings), ["Buggy"]);
});

test("backtest: the prediction test's numbers", () => {
  const r = run(["backtest", JSON_FILE]), t = backtest(sample.events, undefined, sample.visitors);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, `${t.pairs} head-to-heads checked\nlog loss    ${t.log_loss.toFixed(4)}  (lower is better; a coin flip is 0.6931)\n` +
    `Brier score ${t.brier.toFixed(4)}  (lower is better; a coin flip is 0.2500)\nright calls ${(t.right_calls * 100).toFixed(1)} %\n`);
  assert.equal(run(["backtest", CSV_FILE]).status, 0);
});

test("a rule set from a JSON file", () => {
  const f = join(tmp, "my-club.json");
  writeFileSync(f, JSON.stringify({name: "My club", championship: {max_counted: 2}}));
  const r = run(["compute", JSON_FILE, "--as-of", "2025-12-31", "--rules", f]);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(r.stdout).rules.championship.max_counted, 2);
  assert.equal(JSON.parse(r.stdout).rules.name, "My club");
});

test("help", () => {
  for (const args of [[], ["--help"], ["help"]]) { const r = run(args); assert.equal(r.status, 0); assert.match(r.stdout, /^RaceRank: /); }
});

test("clear errors for bad input", () => {
  const bad = (name, text) => { const f = join(tmp, name); writeFileSync(f, text); return f; };
  const cases = [
    [["rank", JSON_FILE], 2, /rank needs --as-of/],
    [["rank", JSON_FILE, "--as-of", "2025-02-30"], 2, /--as-of must be a real date/],
    [["rank", "--as-of", "2025-12-31"], 2, /rank needs a results file/],
    [["rank", JSON_FILE, CSV_FILE, "--as-of", "2025-12-31"], 2, /takes one results file/],
    [["backtest", JSON_FILE, "--as-of", "2025-12-31"], 2, /backtest doesn't take --as-of/],
    [["compute", JSON_FILE, "--as-of", "2025-12-31", "--overall"], 2, /compute doesn't take --overall/],
    [["rank", JSON_FILE, "--as-of", "2025-12-31", "--colour"], 2, /Unknown option '--colour'/],
    [["rank", "no-such-file.json", "--as-of", "2025-12-31"], 1, /No file named no-such-file\.json/],
    [["rank", JSON_FILE, "--as-of", "2025-12-31", "--rules", "no-such-rules"], 1, /No rule set named "no-such-rules".*classic-points, default/],
    [["backtest", bad("broken.json", "{\"events\": [")], 1, /broken\.json is not valid JSON/],
    [["backtest", bad("noevents.json", "{\"races\": []}")], 1, /expected an object with an "events" list/],
    [["backtest", bad("date.json", JSON.stringify({events: [{date: "11/01/2025", finish: [["A", 1]]}]}))], 1, /event 1 \(11\/01\/2025\): "date" must be a real date/],
    [["backtest", bad("place.json", JSON.stringify({events: [{date: "2025-01-11", finish: [["A", "1"]]}]}))], 1, /"finish" entry 1 must be \[pilot, place\]/],
    [["backtest", bad("rules.json", JSON.stringify({rules: "nope", events: []}))], 1, /No rule set named "nope"/],
    [["backtest", bad("head.csv", "date,pilot,place\n2025-01-11,A,1\n")], 1, /missing: result/],
    [["backtest", bad("place.csv", "date,class,result,place,pilot\n2025-01-11,Buggy,finish,first,Ana\n")], 1, /line 2: place must be a whole number/],
    [["backtest", bad("kind.csv", "date,class,result,place,pilot\n2025-01-11,Buggy,winner,1,Ana\n")], 1, /line 2: result must be finish, speed or fastest/],
    [["backtest", bad("date.csv", "date,class,result,place,pilot\n11/01/2025,Buggy,finish,1,Ana\n")], 1, /line 2: the date must be a real date/],
    [["backtest", bad("empty.csv", "")], 1, /is empty/],
    [["compute", "-", "--as-of", "2025-12-31"], 1, /Nothing came in on standard input/],
  ];
  for (const [args, status, msg] of cases) {
    const r = run(args, "");
    assert.equal(r.status, status, `${args.join(" ")}: ${r.stderr}`);
    assert.match(r.stderr, msg, args.join(" "));
    assert.doesNotMatch(r.stderr, /\n\s+at /, "no stack trace");
  }
});

test("no results before the date: says so", () => {
  const r = run(["rank", JSON_FILE, "--as-of", "2000-01-01"]);
  assert.equal(r.status, 0);
  assert.equal(r.stdout, "No results on or before 2000-01-01.\n");
});

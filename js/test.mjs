// Checks that RaceRank gives the expected results on the fixed test cases in tests/vectors/.
//   node js/test.mjs        (npm test runs it too)
// The expected results were written by the older Python version of RaceRank, which has been retired, so they
// can't be made again: they are fixed. If a deliberate change to the maths changes a result, update that file by hand.
import { readFileSync } from "node:fs";
import * as R from "./racerank.js";
import { readTabs } from "../web/sheets.js";

const V = n => JSON.parse(readFileSync(new URL(`../tests/vectors/${n}.json`, import.meta.url), "utf8"));
let fails = 0, checks = 0;
const close = (a, b, path, tol) => {
  if (typeof a === "number" && typeof b === "number") { checks++; if (Math.abs(a - b) > tol) { fails++; console.log(`DIFF ${path}: got ${a}, expected ${b}`); } return; }
  if (Array.isArray(b)) { if (!Array.isArray(a) || a.length !== b.length) { fails++; console.log(`DIFF ${path}: length`); return; } b.forEach((x, i) => close(a[i], x, `${path}[${i}]`, tol)); return; }
  if (b && typeof b === "object") { const ka = Object.keys(a || {}).sort(), kb = Object.keys(b).sort();
    if (JSON.stringify(ka) !== JSON.stringify(kb)) { fails++; console.log(`DIFF ${path}: keys ${ka} vs ${kb}`); return; }
    kb.forEach(k => close(a[k], b[k], `${path}.${k}`, tol)); return; }
  checks++;
  if (a !== b) { fails++; console.log(`DIFF ${path}: got ${JSON.stringify(a)}, expected ${JSON.stringify(b)}`); }
};
for (const n of ["compute_default", "compute_classic"]) {
  const {input: i, output: o} = V(n);
  close(R.compute(i.events, i.as_of, i.rules ?? undefined, i.visitors), o, n, 0.11);
}
{ const {input: i, output: o} = V("forecast");
  const js = R.seasonForecast(i.standings, i.ratings, i.races_left, i.races_held);
  for (const p of Object.keys(o)) { close(js[p].title, o[p].title, `forecast.${p}.title`, 0.06); close(js[p].podium, o[p].podium, `forecast.${p}.podium`, 0.06); } }
{ const {input: i, output: o} = V("workbook"), js = readTabs(i);
  close({events: js.events, visitors: js.visitors, rules: js.rules, as_of: js.asOf ?? null, site: js.site, tabs: js.tabs}, o, "workbook", 0); }
{ const {input: i, output: o, compute: c} = V("columns"), js = readTabs(i);
  close({events: js.events, visitors: js.visitors, rules: js.rules, as_of: js.asOf ?? null, site: js.site, tabs: js.tabs}, o, "columns", 0);
  close(R.compute(js.events, "2026-12-31", js.rules, js.visitors), c, "columns.compute", 0.11); }
{ const {input: i, output: o} = V("win_chance");
  i.forEach((p, k) => { close(R.winChance(...p), o[k][0], `win_chance[${k}]`, 1e-9); close(R.shown(R.winChance(...p)), o[k][1], `shown[${k}]`, 0); }); }
{ const b = V("backtest");
  b.cases.forEach((c, k) => close(R.backtest(c.events ?? b.events, c.rules ?? undefined, c.visitors ? b.visitors : []), c.output, `backtest[${k}]`, 1e-12)); }
console.log(fails ? `${fails} differences from the expected results` : `Matches the expected results on every test case (${checks} values checked)`);
process.exitCode = fails ? 1 : 0;

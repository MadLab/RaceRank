#!/usr/bin/env node
// The RaceRank command line: ranking lists, everything as JSON, and the prediction test, from a results file.
// Run with no arguments, or with --help, for how to use it.
import { readFileSync, realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { backtest, byClass, compute, overall } from "../js/racerank.js";
import { InputError, isDate, rankingTable, readEvents, readEventsText, resolveRules } from "./io.mjs";

const HELP = `RaceRank: ratings, rankings, championships and season awards for racing.

Usage:
  racerank rank <file> --as-of <date> [--rules <rules>] [--overall] [--visitors]
      Print the ranking list of each class as a table (Markdown).
      --overall    one list for every class together
      --visitors   also print the visitors' own list
  racerank compute <file> --as-of <date> [--rules <rules>]
      Everything at once as JSON: ranking lists, visitors' lists, every season's
      championship table, the season awards and the rules used.
  racerank backtest <file> [--rules <rules>]
      The prediction test: how well the ratings predict races they haven't seen.
      Run it with two rule sets and keep the one with the lower log loss.

  <file>     RaceRank's events JSON or a CSV file (date,class,result,place,pilot),
             or - to read either from standard input. See docs/format.md.
  <date>     the date to rank on, YYYY-MM-DD.
  <rules>    a rule set's name (default, classic-points) or a JSON file of rules.
             Without it, the "rules" in the events file, or else the default.

  "racerank <file> ..." is short for "racerank rank <file> ...".

Examples:
  racerank rank examples/sample_events.json --as-of 2025-12-31
  racerank rank examples/sample_results.csv --as-of 2025-12-31 --rules classic-points
  racerank compute examples/sample_events.json --as-of 2025-12-31 > results.json
  cat examples/sample_events.json | racerank compute - --as-of 2025-12-31
  racerank backtest examples/sample_events.json --rules classic-points`;

const OPTIONS = {
  "as-of": {type: "string"}, rules: {type: "string"}, overall: {type: "boolean"}, visitors: {type: "boolean"}, help: {type: "boolean", short: "h"},
};
const ALLOWED = {rank: ["as-of", "rules", "overall", "visitors"], compute: ["as-of", "rules"], backtest: ["rules"]};

class UsageError extends Error {}

function load(file) {
  if (file === "-") {
    let text;
    try { text = readFileSync(0, "utf8"); } catch (e) { throw new InputError(`Can't read standard input: ${e.message}`); }
    if (!text.trim()) throw new InputError("Nothing came in on standard input");
    return {...readEventsText(text, "standard input"), dir: process.cwd()};
  }
  return readEvents(file);
}

function rank(data, rules, a) {
  const lists = a.overall ? {overall: overall(data.events, a["as-of"], rules, data.visitors)} : byClass(data.events, a["as-of"], rules, data.visitors);
  const out = [];
  for (const [name, rk] of Object.entries(lists)) for (const visitors of a.visitors ? [false, true] : [false]) {
    const rows = rk.leaderboard(a["as-of"], visitors);
    if (rows.length) out.push(`\n**${name || "Ranking"}${visitors ? " (visitors)" : ""}**\n\n${rankingTable(rows)}`);
  }
  return out.length ? out.join("\n") : `No results on or before ${a["as-of"]}.`;
}

function report(r) {
  if (!r.pairs) return "No pairs to check yet: the test needs pilots who meet again after they each have a result.";
  return [`${r.pairs} head-to-heads checked`,
    `log loss    ${r.log_loss.toFixed(4)}  (lower is better; a coin flip is 0.6931)`,
    `Brier score ${r.brier.toFixed(4)}  (lower is better; a coin flip is 0.2500)`,
    `right calls ${(r.right_calls * 100).toFixed(1)} %`].join("\n");
}

/** Runs the command line with `argv` (the arguments after the program name); returns the text to print. */
export function run(argv) {
  let parsed;
  try { parsed = parseArgs({args: argv, options: OPTIONS, allowPositionals: true, strict: true}); }
  catch (e) { throw new UsageError(e.message.replace(/\. To specify a positional argument.*$/s, "")); }
  const {values: a, positionals: pos} = parsed;
  if (a.help || !pos.length || pos[0] === "help") return HELP;
  const cmd = ALLOWED[pos[0]] ? pos.shift() : "rank";
  if (!pos.length) throw new UsageError(`${cmd} needs a results file (or - for standard input)`);
  if (pos.length > 1) throw new UsageError(`${cmd} takes one results file, not ${pos.length}: ${pos.join(" ")}`);
  for (const k of Object.keys(a)) if (!ALLOWED[cmd].includes(k)) throw new UsageError(`${cmd} doesn't take --${k}`);
  if (cmd !== "backtest") {
    if (a["as-of"] === undefined) throw new UsageError(`${cmd} needs --as-of, the date to rank on, such as --as-of 2025-12-31`);
    if (!isDate(a["as-of"])) throw new UsageError(`--as-of must be a real date written YYYY-MM-DD, not "${a["as-of"]}"`);
  }
  const data = load(pos[0]);
  const rules = resolveRules(a.rules ?? data.rules, [data.dir]);
  try {
    if (cmd === "compute") return JSON.stringify(compute(data.events, a["as-of"], rules, data.visitors), null, 1);
    if (cmd === "backtest") return report(backtest(data.events, rules, data.visitors));
    return rank(data, rules, a);
  } catch (e) {
    if (/^No rule set named/.test(e.message)) throw new InputError(e.message);
    throw e;
  }
}

const isMain = () => { try { return realpathSync(process.argv[1]) === fileURLToPath(import.meta.url); } catch { return false; } };
if (isMain()) {
  process.stdout.on("error", e => { if (e.code !== "EPIPE") throw e; });
  try {
    process.stdout.write(run(process.argv.slice(2)) + "\n");
  } catch (e) {
    if (e instanceof UsageError) { process.stderr.write(`racerank: ${e.message}\nRun racerank --help for how to use it.\n`); process.exitCode = 2; }
    else if (e instanceof InputError) { process.stderr.write(`racerank: ${e.message}\n`); process.exitCode = 1; }
    else throw e;
  }
}

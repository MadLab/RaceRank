// Writes js/rulesets.js from rulesets/*.json, so the package carries the rule sets inside it.
//   node tools/sync.mjs           write js/rulesets.js
//   node tools/sync.mjs --check   only check that js/rulesets.js is up to date (exit code 1 if not)
// Edit the files in rulesets/, never js/rulesets.js, then run this.
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const ROOT = new URL("../", import.meta.url);
export const TARGET = fileURLToPath(new URL("js/rulesets.js", ROOT));

/** The text js/rulesets.js should hold. */
export function rulesetsJs() {
  const dir = new URL("rulesets/", ROOT), sets = {};
  for (const f of readdirSync(dir).filter(f => f.endsWith(".json")).sort()) {
    try { sets[f.slice(0, -5)] = JSON.parse(readFileSync(new URL(f, dir), "utf8")); }
    catch (e) { throw new Error(`rulesets/${f} is not valid JSON: ${e.message}`); }
  }
  if (!sets.default) throw new Error("rulesets/default.json is missing: every other rule set is laid over it");
  return "// Written by tools/sync.mjs from rulesets/*.json: edit those files, not this one.\n" +
    `export const RULESETS = ${JSON.stringify(sets, null, 1)};\n`;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const want = rulesetsJs();
  let have = "";
  try { have = readFileSync(TARGET, "utf8"); } catch {}
  if (process.argv.includes("--check")) {
    if (have !== want) { console.error("js/rulesets.js is out of date: run node tools/sync.mjs"); process.exit(1); }
    console.log("js/rulesets.js is up to date");
  } else {
    writeFileSync(TARGET, want);
    console.log(have === want ? "js/rulesets.js was already up to date" : "js/rulesets.js written");
  }
}

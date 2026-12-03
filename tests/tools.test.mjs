// The tools around the package: the rule sets file, reading CSV, tables, and the made-up club.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { RULESETS } from "../js/rulesets.js";
import { parseCsv, readCsv, table } from "../bin/io.mjs";
import { rulesetsJs } from "../tools/sync.mjs";
import { Twister, makeClub, toCsv } from "../tools/make_club.mjs";

const ROOT = new URL("../", import.meta.url);

test("js/rulesets.js is up to date with rulesets/*.json (if not, run node tools/sync.mjs)", () => {
  assert.equal(readFileSync(new URL("js/rulesets.js", ROOT), "utf8"), rulesetsJs());
  assert.deepEqual(RULESETS.default, JSON.parse(readFileSync(new URL("rulesets/default.json", ROOT), "utf8")));
});

test("CSV: quotes, commas inside quotes, Windows line ends and a BOM", () => {
  assert.deepEqual(parseCsv('﻿a,b\r\n"x, y","say ""hi"""\r\n\r\n1,2'), [
    {line: 1, cells: ["a", "b"]}, {line: 2, cells: ["x, y", 'say "hi"']}, {line: 4, cells: ["1", "2"]}]);
  assert.throws(() => parseCsv('a\n"open'), /line 2: a quote/);
});

test("CSV results: ties, fastest lap, practice, events on the same day, no class column", () => {
  const ev = readCsv([
    "Date,Result,Place,Pilot,Event,Practice",
    "2025-01-11,finish,2,Ben,Heat,", "2025-01-11,finish,1,Ana,Heat,", "2025-01-11,finish,1,Cy,Heat,",
    "2025-01-11,fastest,,Ana,Heat,", "2025-01-11,finish,1,Ben,Final,", "2025-01-04,speed,1,Ana,,yes",
  ].join("\n"));
  assert.deepEqual(ev, [
    {date: "2025-01-04", practice: true, speed: [["Ana", 1]]},
    {date: "2025-01-11", event: "Final", finish: [["Ben", 1]]},
    {date: "2025-01-11", event: "Heat", finish: [["Ana", 1], ["Cy", 1], ["Ben", 2]], fastest: "Ana"},
  ]);
});

test("Markdown tables: columns padded, empty cells as -", () => {
  assert.equal(table(["#", "Pilot"], [[1, "Ana"], [10, null]]), "| #  | Pilot |\n|----|-------|\n| 1  | Ana   |\n| 10 | -     |");
});

test("the made-up club: the default seed gives exactly examples/club_results.csv", () => {
  assert.equal(toCsv(makeClub()), readFileSync(new URL("examples/club_results.csv", ROOT), "utf8"));
  assert.notEqual(toCsv(makeClub(7)), toCsv(makeClub()));
});

test("the random numbers are the first tool's for the same seed", () => {
  const r = new Twister(2026);
  assert.deepEqual([r.random(), r.random(), r.random()], [0.11911988496396309, 0.5025157552312506, 0.511822712773071]);
});

test("the demo runs", () => {
  const r = spawnSync(process.execPath, [fileURLToPath(new URL("examples/demo.mjs", ROOT))], {encoding: "utf8"});
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /^\*\*Ranking on 2025-12-31\*\*/);
  assert.match(r.stdout, /\*\*Prediction test:\*\* 1245 head-to-heads/);
});

test("the example workbook: the same tabs and cells as examples/racerank-example.xlsx", async t => {
  let ExcelJS;
  try { ExcelJS = (await import("exceljs")).default; } catch { return t.skip("needs the devDependency exceljs: npm install"); }
  const { EXAMPLE_SITE, book, readClub } = await import("../tools/make_template.mjs");
  const made = new ExcelJS.Workbook(), kept = new ExcelJS.Workbook();
  await made.xlsx.load(await book(ExcelJS, readClub(fileURLToPath(new URL("examples/club_results.csv", ROOT))), EXAMPLE_SITE).xlsx.writeBuffer());
  await kept.xlsx.readFile(fileURLToPath(new URL("examples/racerank-example.xlsx", ROOT)));
  const cells = wb => wb.worksheets.map(ws => [ws.name, ws.getSheetValues().map(r => (r || []).map(v => v instanceof Date ? v.toISOString() : v?.text ?? v))]);
  assert.deepEqual(cells(made), cells(kept));
});

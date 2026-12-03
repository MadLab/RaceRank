// Makes the spreadsheet people start from: a made-up club's seasons, with a Read me that says how to clear it
// and make it their own. Reads results in the columns of examples/club_results.csv.
//   node tools/make_template.mjs out.xlsx                     from examples/club_results.csv
//   node tools/make_template.mjs my_club.csv out.xlsx         from another file in the same columns
// Needs the devDependency exceljs (npm install). The committed examples/racerank-example.xlsx was made this way
// (by the older tool this one replaces); the playground and the test cases use it, so don't write over it.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseCsv } from "../bin/io.mjs";

const SITE = "https://madlab.github.io/RaceRank/";
const RED = "FFC8361D", HEAD = {bold: true, color: {argb: "FFFFFFFF"}}, FILL = {type: "pattern", pattern: "solid", fgColor: {argb: RED}};
const RESULT_COLS = ["date", "racer", "finish", "qualifying", "fastest lap"];

const README = [
  ["RaceRank results workbook"],
  ["Ratings, rankings, championships and season awards for any kind of race: RC cars, karting, car racing, FPV drones, " +
   "sim racing, running, cycling, swimming, rowing, or anything where several people race at once."],
  [""],
  ["Make it yours", "bold"],
  ["This copy is filled with a made-up club, so you can see how it works. To use it for your club:"],
  ["1. Delete the example season tabs except one, and rename it to your season and class, such as \"2026 Open\"."],
  ["2. On that tab, delete the example rows. Keep the first row (date, racer, finish...)."],
  ["3. On the Racers tab, delete the example rows too, and on the Settings tab put your club's name."],
  [""],
  ["How to use it", "bold"],
  ["1. Put each season and class on its own tab, named like \"2026 Open\". Add a tab whenever a new season or class starts."],
  ["2. One row per racer per race: the date, the racer's name and their finishing place."],
  ["3. Open the RaceRank page, open this file (or paste its Google Sheet link), and download your rankings, " +
   "championship tables and awards, with images to share."],
  [""],
  ["The columns of a season tab", "bold"],
  ["date: the race day, such as 2026-03-14. Every row of one race has the same date."],
  ["racer: the racer's name. Spell it the same way every time, or list other spellings on the Racers tab."],
  ["finish: the finishing place, 1 for the winner. Equal places are a tie. Leave it empty for someone who didn't start."],
  ["qualifying: optional. The place on pace or in qualifying, 1 for the fastest. It counts as a second result."],
  ["fastest lap: optional. An x for the racer with the race's fastest lap or time; it's worth a championship point."],
  [""],
  ["The other tabs", "bold"],
  ["Racers: optional. Mark visitors from outside your club with an x (they're rated, but don't score championship " +
   "points or move your racers' ratings), and list other spellings of a name."],
  ["Settings: your club's name, sport, language, colour, logo and web address (the same settings your club's RaceRank " +
   "site uses), which rules to use, and changes to single rules. All optional."],
  [""],
  ["In the example, the club, the racers and every result are made up."],
  [""],
  ["RaceRank is free and open source, made by MadLab. If you share the results online, please link to RaceRank and MadLab, " +
   "so more people can find it, use it and help improve it."],
  [SITE, "link"],
  ["https://github.com/MadLab/RaceRank", "link"],
  ["https://madlab.com", "link"],
];

function header(ws, cols, widths) {
  ws.addRow(cols);
  widths.forEach((w, i) => { const c = ws.getRow(1).getCell(i + 1); c.font = HEAD; c.fill = FILL; ws.getColumn(i + 1).width = w; });
  ws.views = [{state: "frozen", xSplit: 0, ySplit: 1, topLeftCell: "A2"}];
}

const toDate = s => { const [y, m, d] = s.split("-").map(Number); return new Date(Date.UTC(y, m - 1, d)); };

/** An ExcelJS workbook from rows [date, class, racer, finish, qualifying, fastest lap, visitor] and the club's details. */
export function book(ExcelJS, rows, site) {
  const wb = new ExcelJS.Workbook();
  let ws = wb.addWorksheet("Read me");
  ws.getColumn(1).width = 120;
  README.forEach(([text, style], i) => {
    const c = ws.addRow([text || null]).getCell(1);  // an empty line is an empty cell
    c.alignment = {wrapText: true, vertical: "top"};
    if (i === 0) c.font = {bold: true, size: 16};
    else if (style === "bold") c.font = {bold: true};
    else if (style === "link") { c.value = {text, hyperlink: text}; c.font = {color: {argb: RED}, underline: "single"}; }
  });

  const seasons = new Map();
  for (const r of rows) { const k = `${r[0].slice(0, 4)}\u0000${r[1]}`; if (!seasons.has(k)) seasons.set(k, []); seasons.get(k).push(r); }
  let keys = [...seasons.keys()].map(k => k.split("\u0000")).sort((a, b) => +b[0] - +a[0] || (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0));
  if (!keys.length) keys = [[String(new Date().getFullYear()), "Open"]];
  for (const [year, cls] of keys) {
    ws = wb.addWorksheet(`${year} ${cls}`);
    header(ws, RESULT_COLS, [12, 24, 8, 11, 11]);
    let last = null;
    for (const r of seasons.get(`${year}\u0000${cls}`) || []) {
      if (last !== null && r[0] !== last) ws.addRow([]);  // a blank row between races
      last = r[0];
      ws.addRow([toDate(r[0]), r[2], parseInt(r[3], 10), parseInt(r[4], 10), r[5] || null]).getCell(1).numFmt = "yyyy-mm-dd";
    }
  }

  ws = wb.addWorksheet("Racers");
  header(ws, ["racer", "visitor", "also written as"], [24, 9, 40]);
  for (const v of [...new Set(rows.filter(r => r[6]).map(r => r[2]))].sort()) ws.addRow([v, "x", null]);
  if (rows.length) ws.addRow(["Greta Holm", null, "G. Holm, Greta H"]);

  ws = wb.addWorksheet("Settings");
  header(ws, ["setting", "value", "what it does"], [30, 22, 90]);
  for (const row of [
    ["club name", site.name, "Your club's name, shown on every page, download and share image."],
    ["sport", site.sport, "What you race, such as RC cars, karting, running or rowing. Lists your club under that sport."],
    ["language", site.language, "English or Spanish: the language of your club's site. English if empty."],
    ["colour", site.colour, "Your club's colour, such as #2a7de1. Used for headings and share images."],
    ["logo", site.logo, "Optional: a link to your logo image (https://...), square works best."],
    ["web address", site["web address"], "Your club site's short name: lower-case letters, numbers and hyphens, such as riverside."],
    ["rule set", "default", "default: 1 point per racer beaten plus a podium bonus. classic-points: 25, 18, 15, 12..."],
    ["as of", null, "Leave empty for the latest race, or give a date to see the tables as they were then."],
    ["championship.max_counted", null, "How many results count at most (default 10). Any rule in the rule set can be changed this way."],
    ["championship.podium_bonus", null, "Extra points for the podium, such as [20, 10, 5]."],
  ]) ws.addRow(row.map(x => x ?? null));
  return wb;
}

/** The rows of a results CSV in the columns date,class,pilot,finish,qualifying,fastest lap,visitor, with one spelling slip. */
export function readClub(path) {
  const rows = parseCsv(readFileSync(path, "utf8"), path).slice(1).map(r => r.cells);
  // one spelling slip, fixed by the Racers tab
  const slip = rows.findIndex(r => r[2] === "Greta Holm" && r[0] >= "2026");
  if (slip >= 0) rows[slip][2] = "G. Holm";
  return rows;
}

export const EXAMPLE_SITE = {name: "Riverside Racing Club", sport: "RC cars", language: "English", colour: "#2a7de1", "web address": "riverside"};

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  if (!args.length || args.length > 2 || !/\.xlsx$/i.test(args.at(-1))) {
    console.error("Usage: node tools/make_template.mjs [results.csv] out.xlsx");
    process.exit(2);
  }
  const out = args.at(-1), src = args.length === 2 ? args[0] : fileURLToPath(new URL("../examples/club_results.csv", import.meta.url));
  let ExcelJS;
  try { ExcelJS = (await import("exceljs")).default; }
  catch { console.error("make_template needs exceljs: run npm install first"); process.exit(1); }
  await book(ExcelJS, readClub(src), EXAMPLE_SITE).xlsx.writeFile(out);
  console.error(`${out} written`);
}

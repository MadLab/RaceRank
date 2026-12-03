// Reading results files and printing tables, for the command-line tool (bin/racerank.mjs) and the demo.
// Node only. Not part of the RaceRank package itself, which only does the maths and runs anywhere.
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { availableRules } from "../js/racerank.js";

/** An error in the user's input: the command line prints its message, without a stack trace. */
export class InputError extends Error {}

const isObj = x => x !== null && typeof x === "object" && !Array.isArray(x);
const DATE = /^(\d{4})-(\d\d)-(\d\d)$/;

/** True for a real date written YYYY-MM-DD. */
export function isDate(s) {
  const m = typeof s === "string" && s.match(DATE);
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
}

// ---------- CSV ----------

/** The rows of CSV text: [{line, cells}], quotes and commas inside quotes handled, blank lines left out. */
export function parseCsv(text, name = "the CSV file") {
  text = text.replace(/^﻿/, "");
  const rows = [];
  let cells = [], cell = "", quoted = false, line = 1, start = 1, i = 0, wasQuoted = false;
  const endCell = () => { cells.push(wasQuoted ? cell : cell.trim()); cell = ""; wasQuoted = false; };
  const endRow = () => { endCell(); if (cells.some(c => c !== "")) rows.push({line: start, cells}); cells = []; };
  while (i < text.length) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i += 2; continue; }
      if (c === '"') { quoted = false; i++; continue; }
      if (c === "\n") line++;
      cell += c; i++; continue;
    }
    if (c === '"' && cell.trim() === "") { quoted = true; wasQuoted = true; cell = ""; i++; continue; }
    if (c === ",") { endCell(); i++; continue; }
    if (c === "\r" || c === "\n") {
      endRow();
      if (c === "\r" && text[i + 1] === "\n") i++;
      i++; line++; start = line; continue;
    }
    cell += c; i++;
  }
  if (quoted) throw new InputError(`${name}, line ${start}: a quote (") is opened and never closed`);
  if (cell !== "" || cells.length) endRow();
  return rows;
}

/**
 * Events from CSV text in the long format: one row per pilot per result, with a header row.
 *   date,class,result,place,pilot
 * - date: YYYY-MM-DD
 * - class: the category (any name; blank, or no class column, for a single class)
 * - result: "finish" or "speed" (the finishing order or the speed order), or "fastest" for the pilot with
 *   the race's fastest lap (place left blank)
 * - place: 1 for the winner; equal places are a tie
 * - pilot: the pilot's name, spelled the same way every time
 * Optional columns: "event" (to tell apart two events of one class on the same day) and "practice" (yes/no).
 * Rows of the same date, class and event make one event. See docs/format.md.
 */
export function readCsv(text, name = "the CSV file") {
  const rows = parseCsv(text, name);
  if (!rows.length) throw new InputError(`${name} is empty: it needs a header row (date,class,result,place,pilot) and one row per result`);
  const head = rows[0].cells.map(h => h.trim().toLowerCase()), col = {};
  head.forEach((h, i) => { if (h && !(h in col)) col[h] = i; });
  const missing = ["date", "result", "place", "pilot"].filter(h => !(h in col));
  if (missing.length) throw new InputError(`${name}: the header row needs the columns date, class, result, place and pilot ` +
    `(class may be left out); missing: ${missing.join(", ")}. The first row reads: ${rows[0].cells.join(",")}`);
  const events = new Map();
  for (const {line, cells} of rows.slice(1)) {
    const get = h => h in col ? (cells[col[h]] ?? "").trim() : "", where = `${name}, line ${line}`;
    const date = get("date"), cls = get("class"), ev = get("event"), kind = get("result").toLowerCase(), pilot = get("pilot");
    if (!isDate(date)) throw new InputError(`${where}: the date must be a real date written YYYY-MM-DD, such as 2025-01-11, not "${date}"`);
    if (!pilot) throw new InputError(`${where}: the pilot's name is empty`);
    const key = [date, cls, ev].join("\u0000");
    if (!events.has(key)) events.set(key, {date, ...(cls ? {class: cls} : {}), ...(ev ? {event: ev} : {})});
    const e = events.get(key);
    if (/^(yes|y|true|1)$/i.test(get("practice"))) e.practice = true;
    if (kind === "fastest") { e.fastest = pilot; continue; }
    if (kind !== "finish" && kind !== "speed") throw new InputError(`${where}: result must be finish, speed or fastest, not "${get("result")}"`);
    const place = get("place");
    if (!/^\d+$/.test(place) || +place < 1) throw new InputError(`${where}: place must be a whole number, 1 for the winner, not "${place}"`);
    (e[kind] ||= []).push([pilot, +place]);
  }
  for (const e of events.values()) for (const k of ["finish", "speed"]) if (e[k]) e[k].sort((a, b) => a[1] - b[1]);
  const sortKey = e => [e.date, e.class || "", e.event || ""].join("\u0000");
  return [...events.values()].sort((a, b) => sortKey(a) < sortKey(b) ? -1 : sortKey(a) > sortKey(b) ? 1 : 0);
}

// ---------- events JSON ----------

const isPlace = x => Number.isInteger(x) && x >= 1;

/** Throws an InputError naming the first thing wrong in a list of events, so the maths never sees bad input. */
export function checkEvents(events, name = "the events file") {
  if (!Array.isArray(events)) throw new InputError(`${name}: "events" must be a list of events`);
  events.forEach((e, i) => {
    const where = `${name}, event ${i + 1}` + (isObj(e) && typeof e.date === "string" ? ` (${[e.date, e.class].filter(Boolean).join(", ")})` : "");
    if (!isObj(e)) throw new InputError(`${where}: each event must be an object such as {"date": "2025-01-11", "finish": [["Ana", 1], ["Ben", 2]]}`);
    if (!isDate(e.date)) throw new InputError(`${where}: "date" must be a real date written YYYY-MM-DD, such as "2025-01-11"`);
    for (const k of ["class", "event", "fastest", "subclass"]) if (e[k] != null && typeof e[k] !== "string") throw new InputError(`${where}: "${k}" must be text`);
    if (e.practice != null && typeof e.practice !== "boolean") throw new InputError(`${where}: "practice" must be true or false`);
    for (const k of ["finish", "speed"]) {
      if (e[k] == null) continue;
      if (!Array.isArray(e[k])) throw new InputError(`${where}: "${k}" must be a list of [pilot, place] pairs`);
      e[k].forEach((x, j) => {
        if (!Array.isArray(x) || x.length < 2 || typeof x[0] !== "string" || !x[0].trim() || !isPlace(x[1]))
          throw new InputError(`${where}: "${k}" entry ${j + 1} must be [pilot, place] with a name and a whole number from 1, not ${JSON.stringify(x)}`);
      });
    }
    for (const k of ["divisions", "cars"]) if (e[k] != null && !isObj(e[k])) throw new InputError(`${where}: "${k}" must be an object of {pilot: text}`);
  });
  return events;
}

/** {events, visitors, rules} from the text of an events JSON (an object with "events", or a bare list of events). */
export function readEventsJson(text, name = "the events file") {
  let data;
  try { data = JSON.parse(text.replace(/^﻿/, "")); } catch (e) { throw new InputError(`${name} is not valid JSON: ${e.message}`); }
  if (Array.isArray(data)) data = {events: data};
  if (!isObj(data) || !("events" in data)) throw new InputError(`${name}: expected an object with an "events" list (see docs/format.md)`);
  checkEvents(data.events, name);
  const visitors = data.visitors ?? [];
  if (!Array.isArray(visitors) || !visitors.every(v => typeof v === "string")) throw new InputError(`${name}: "visitors" must be a list of names`);
  if (data.rules != null && typeof data.rules !== "string" && !isObj(data.rules)) throw new InputError(`${name}: "rules" must be a rule set's name or file, or an object of changes`);
  return {events: data.events, visitors, rules: data.rules ?? null};
}

/** {events, visitors, rules} from the text of a file: CSV when the name ends in .csv, or when it doesn't look like JSON. */
export function readEventsText(text, name) {
  const csv = /\.csv$/i.test(name) || (!/\.json$/i.test(name) && !/^\s*[[{]/.test(text.replace(/^﻿/, "")));
  return csv ? {events: readCsv(text, name), visitors: [], rules: null} : readEventsJson(text, name);
}

/** {events, visitors, rules, dir} from an events JSON or CSV file. */
export function readEvents(path) {
  let text;
  try { text = readFileSync(path, "utf8"); }
  catch (e) { throw new InputError(e.code === "ENOENT" ? `No file named ${path}` : e.code === "EISDIR" ? `${path} is a folder, not a file` : `Can't read ${path}: ${e.message}`); }
  return {...readEventsText(text, path), dir: dirname(resolve(path))};
}

/**
 * A rule set for loadRules: a name that comes with RaceRank (such as classic-points), a JSON file of rules
 * (looked for from the current folder, then from `dirs`), or an object of changes.
 */
export function resolveRules(rules, dirs = []) {
  if (rules == null || isObj(rules)) return rules ?? undefined;
  if (typeof rules !== "string") throw new InputError(`The rules must be a rule set's name or file, or an object of changes`);
  for (const p of [resolve(rules), ...dirs.map(d => resolve(d, rules))]) {
    if (!existsSync(p) || !statSync(p).isFile()) continue;
    let r;
    try { r = JSON.parse(readFileSync(p, "utf8")); } catch (e) { throw new InputError(`The rule set ${rules} is not valid JSON: ${e.message}`); }
    if (!isObj(r)) throw new InputError(`The rule set ${rules} must be a JSON object, such as {"championship": {"max_counted": 8}}`);
    return r;
  }
  if (availableRules().includes(rules)) return rules;
  throw new InputError(`No rule set named "${rules}" and no file ${rules}. The rule sets are: ${availableRules().join(", ")}`);
}

// ---------- tables ----------

const width = s => [...s].length;

/** A Markdown table as text; null and undefined cells show as "-". */
export function table(head, rows) {
  rows = rows.map(r => r.map(x => x == null ? "-" : String(x)));
  const w = head.map((h, i) => Math.max(width(String(h)), ...rows.map(r => width(r[i] ?? ""))));
  const line = r => "| " + r.map((x, i) => String(x ?? "") + " ".repeat(w[i] - width(String(x ?? "")))).join(" | ") + " |";
  return [line(head), "|" + w.map(n => "-".repeat(n + 2)).join("|") + "|", ...rows.map(line)].join("\n");
}

const one = x => x == null ? null : x.toFixed(1);

/** A ranking list (Ranking.leaderboard) as a table. */
export const rankingTable = rows => table(["#", "Pilot", "Score", "Rating", "Uncertainty", "Races"],
  rows.map((r, i) => [i + 1, r.pilot, one(r.score), one(r.rating), one(r.uncertainty), r.events]));

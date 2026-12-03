// Reading clubs' spreadsheets for the playground: workbooks (Excel, Google Sheets) and CSV files into RaceRank's races.
// Not part of the RaceRank package, which only does the maths: this belongs to the playground page.
import { merge, loadRules } from "@madlab/racerank";

/** Events from CSV text: date,class,result,place,pilot (optional: event, practice). See docs/format.md. */
export function readCsv(text) {
  const rows = text.replace(/^﻿/, "").split(/\r?\n/).filter(l => l.trim()).map(l => l.split(",").map(x => x.trim()));
  const head = rows.shift().map(h => h.toLowerCase()), col = n => head.indexOf(n), events = new Map();
  for (const r of rows) {
    const get = n => col(n) >= 0 ? r[col(n)] || "" : "", key = [get("date"), get("class"), get("event")].join("\u0000");
    if (!events.has(key)) events.set(key, {date: get("date"), ...(get("class") ? {class: get("class")} : {}), ...(get("event") ? {event: get("event")} : {})});
    const ev = events.get(key), kind = get("result").toLowerCase();
    if (/^(yes|y|true|1)$/i.test(get("practice"))) ev.practice = true;
    if (kind === "fastest") { ev.fastest = get("pilot"); continue; }
    if (kind !== "finish" && kind !== "speed") throw new Error(`result must be finish, speed or fastest, not "${get("result")}"`);
    (ev[kind] ||= []).push([get("pilot"), parseInt(get("place"), 10)]);
  }
  for (const ev of events.values()) for (const k of ["finish", "speed"]) if (ev[k]) ev[k].sort((a, b) => a[1] - b[1]);
  return [...events.values()].sort((a, b) => (a.date + "\u0000" + (a.class || "") + "\u0000" + (a.event || "")) < (b.date + "\u0000" + (b.class || "") + "\u0000" + (b.event || "")) ? -1 : 1);
}

/** A spreadsheet date (text, Date, or a serial day number) as YYYY-MM-DD. */
export function isoDate(v) {
  if (v instanceof Date) return `${v.getFullYear()}-${String(v.getMonth() + 1).padStart(2, "0")}-${String(v.getDate()).padStart(2, "0")}`;
  if (typeof v === "number" && v > 20000 && v < 80000) return new Date(Math.round((v - 25569) * 864e5)).toISOString().slice(0, 10);
  const s = String(v ?? "").trim(), m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  return m ? `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}` : s;
}

/**
 * Events from a workbook: {tab name: rows (arrays of cells)}. See docs/format.md.
 * - Results tabs have a header row with date, pilot and finish (or qualifying); optional: fastest lap, class, division,
 *   subclass, car, race (or event), practice.
 *   - class: what is ranked together, such as a vehicle type (Buggy, Mini-Z).
 *   - division: a skill or age group (Pro, Novice, Masters). Ranked with its class; championships also get a table per
 *     division. Divisions named in the "separate divisions" setting are ranked as their own class.
 *   - subclass: a separate result inside a class on the same day (nitro and electric buggy), ranked with its class.
 *   - car: what the racer drove that day (free text).
 *   - race: tells apart two races of one class on the same day.
 *   The class is the tab's name without its year ("2026 Buggy" is Buggy) unless the tab has a class column.
 * - The racer column may be called racer, pilot, driver, rider, runner, athlete or name.
 * - A "Racers" tab (or Pilots, Drivers, Riders, Runners, Athletes): racer, visitor (x), also written as (other spellings, comma-separated).
 * - A "Settings" tab: setting, value. "rule set", "as of", any rule such as championship.max_counted, and the
 *   club site's details (SITE_SETTINGS): club name, sport, language, colour, logo, web address.
 * Returns {events, visitors, rules, asOf, site: {name, sport, language, colour, logo, address}, tabs: [{name, class, races, rows}]}.
 */
export const SITE_SETTINGS = {"club name": "name", sport: "sport", language: "language", colour: "colour", color: "colour", logo: "logo", "web address": "address"};

export function readTabs(tabs) {
  const low = x => String(x ?? "").trim().toLowerCase(), yes = x => x === true || /^(x|yes|y|1|true)$/i.test(String(x ?? "").trim());
  const names = Object.keys(tabs), find = (...n) => names.find(t => n.includes(low(t)));
  const WHO = ["racer", "pilot", "driver", "rider", "runner", "athlete", "name"], who = h => WHO.map(n => h.indexOf(n)).find(i => i >= 0) ?? -1;
  const alias = {}, visitors = new Set(), settings = {rules: "default", changes: {}, site: {}, separate: new Set()};
  const pt = find("racers", "pilots", "drivers", "riders", "runners", "athletes");
  if (pt) {
    const [h, ...rows] = tabs[pt], c = n => h.map(low).indexOf(n);
    for (const r of rows) {
      const p = String(r[who(h.map(low))] ?? "").trim(); if (!p) continue;
      if (c("visitor") >= 0 && yes(r[c("visitor")])) visitors.add(p);
      if (c("also written as") >= 0) String(r[c("also written as")] ?? "").split(",").map(s => s.trim()).filter(Boolean).forEach(a => alias[a.toLowerCase()] = p);
    }
  }
  const st = find("settings");
  if (st) for (const [k0, v] of tabs[st].slice(1)) {
    const k = low(k0); if (!k || k.startsWith("#") || v === "" || v == null) continue;
    if (k === "rule set") settings.rules = String(v).trim();
    else if (k === "as of") settings.asOf = isoDate(v);
    else if (k === "separate divisions") settings.separate = new Set(String(v).split(",").map(x => x.trim().toLowerCase()).filter(Boolean));
    else if (SITE_SETTINGS[k]) settings.site[SITE_SETTINGS[k]] = String(v).trim();
    else if (k.includes(".")) {
      let val = v; if (typeof v === "string" && /^[\[{]/.test(v.trim())) val = JSON.parse(v);
      const path = k.split("."); let o = settings.changes;
      path.slice(0, -1).forEach(p => o = o[p] ||= {}); o[path.at(-1)] = val;
    }
  }
  const events = new Map(), read = [];
  for (const name of names) {
    const rows = tabs[name] || [], hi = rows.findIndex(r => r && r.some(x => low(x) === "date") && who(r.map(low)) >= 0);
    if (hi < 0) continue;
    const h = rows[hi].map(low), c = (...n) => n.map(x => h.indexOf(x)).find(i => i >= 0) ?? -1;
    const cD = c("date"), cP = who(h), cF = c("finish"), cQ = c("qualifying", "speed"), cL = c("fastest lap", "fastest"), cC = c("class"), cE = c("race", "event"), cV = c("visitor");
    const cDv = c("division"), cS = c("subclass"), cCar = c("car"), cPr = c("practice");
    if (cF < 0 && cQ < 0) continue;
    const tabClass = String(name).replace(/(^|\s)(19|20)\d\d(\s|$)/, " ").trim();
    const info = {name, class: tabClass, races: new Set(), rows: 0};
    for (const r of rows.slice(hi + 1)) {
      if (!r) continue;
      const date = isoDate(r[cD]); let pilot = String(r[cP] ?? "").trim();
      if (!/^\d{4}-\d\d-\d\d$/.test(date) || !pilot) continue;
      pilot = alias[pilot.toLowerCase()] || pilot;
      let cls = cC >= 0 && String(r[cC] ?? "").trim() ? String(r[cC]).trim() : tabClass;
      const txt = i => i >= 0 ? String(r[i] ?? "").trim() : "", ev = txt(cE), sub = txt(cS), car = txt(cCar);
      let div = txt(cDv);
      if (div && settings.separate.has(div.toLowerCase())) { cls = `${cls} ${div}`.trim(); div = ""; }  // its own class: no division table inside it
      const key = [date, cls, ev, sub].join("\u0000");
      if (!events.has(key)) events.set(key, {date, ...(cls ? {class: cls} : {}), ...(ev ? {event: ev} : {}), ...(sub ? {subclass: sub} : {})});
      const e = events.get(key), f = parseInt(r[cF], 10), q = parseInt(r[cQ], 10);
      if (!isNaN(f)) (e.finish ||= []).push([pilot, f]);
      if (!isNaN(q)) (e.speed ||= []).push([pilot, q]);
      if (cL >= 0 && yes(r[cL])) e.fastest = pilot;
      if (div) (e.divisions ||= {})[pilot] = div;
      if (car) (e.cars ||= {})[pilot] = car;
      if (cPr >= 0 && yes(r[cPr])) e.practice = true;
      if (cV >= 0 && yes(r[cV])) visitors.add(pilot);
      info.races.add(key); info.rows++;
    }
    read.push({...info, races: info.races.size});
  }
  for (const e of events.values()) for (const k of ["finish", "speed"]) if (e[k]) e[k].sort((a, b) => a[1] - b[1]);
  const list = [...events.entries()].sort((a, b) => a[0] < b[0] ? -1 : 1).map(x => x[1]);
  return {events: list, visitors: [...visitors], rules: merge(loadRules(settings.rules), settings.changes), asOf: settings.asOf, site: settings.site, tabs: read};
}

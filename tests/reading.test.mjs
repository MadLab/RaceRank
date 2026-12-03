// readRaceDay and the lap helpers, on small hand-made race days (the shape: docs/format.md, "Race day").
import { test } from "node:test";
import assert from "node:assert/strict";
import { readRaceDay, raceResult, clock, ownPace, fieldTypical, realLaps, bestRun, missedLoops, loadRules } from "../js/racerank.js";

// ----- building race days -----
const sum = v => Math.round(v.reduce((s, x) => s + x, 0) * 1000) / 1000;
/** A row: [racer, lap times] (laps and time worked out), or [racer, laps, "time"] for a row with no lap list. */
function row([racer, laps, time], i, grid) {
  const list = Array.isArray(laps) ? laps : [];
  const result = Array.isArray(laps) ? (list.length ? `${list.length}/${sum(list)}` : "0") : time === undefined ? String(laps) : `${laps}/${time}`;
  return {place: String(i + 1), racer, qual: grid ? String(grid[i] ?? "") : "", result, laps: list.map((t, n) => ({lap: n + 1, time: String(t)}))};
}
const race = (heading, rows, grid) => ({heading, round: "", rows: rows.map((r, i) => row(r, i, grid))});
const day = (races, more = {}) => ({source: "test", date: "2026-01-10", name: "Test day", track: "Test track", entries: [], finals: [], fastest_laps_ranking: [], races, ...more});
const laps = (n, t, first = t + 1) => [first, ...Array(n - 1).fill(t)];  // n laps: a slower first lap, then t each
const cls = (out, name = "Buggy") => out.classes.find(c => c.class === name);
const finish = c => c.finish.filter(r => r.started).map(r => r.racer);
const speed = c => c.speed.map(r => r.racer);
const kinds = out => out.problems.map(p => p.kind);

// ----- small helpers -----
test("raceResult and clock read the timing site's results", () => {
  assert.deepEqual(raceResult("17/5:02.1"), {laps: 17, time: 302.1, points: null});
  assert.deepEqual(raceResult("[2] 40/30:44.274 (DNF)"), {laps: 40, time: 1844.274, points: 2});
  assert.deepEqual(raceResult("0"), {laps: 0, time: null, points: null});
  assert.equal(clock("1:05:12.5"), 3912.5);
  assert.equal(clock("DNS"), null);
});

test("ownPace needs enough laps and leaves out laps far below the racer's middle lap", () => {
  assert.equal(ownPace([[21, 20, 20, 20]]), null);
  assert.equal(ownPace([[21, 20, 20, 20, 20, 20, 20]]), 20);
  assert.equal(ownPace([[21, 20, 5, 20, 20, 20, 20, 22]]), 20);  // the 5 s fragment is not the racer's pace
});

test("fieldTypical needs two other racers with laps", () => {
  assert.equal(fieldTypical([[laps(10, 20)]]), null);
  assert.equal(fieldTypical([[laps(10, 20)], [laps(10, 22)]]), 20);
});

test("realLaps: short laps, bad reads, partial first laps and fragments", () => {
  const own = 20, field = 20, typical = 20;
  assert.deepEqual(realLaps([21, 20, 11, 20], own, field, typical), [true, true, false, true]);   // far shorter than anyone's lap
  assert.deepEqual(realLaps([21, 20, 14, 20], own, field, null), [true, true, false, true]);      // under 75% of their own pace
  assert.deepEqual(realLaps([21, 20, 16.5, 20], own, field, null), [true, true, false, true]);    // under 85% own and 90% field
  assert.deepEqual(realLaps([15, 20, 20, 20], own, field, null), [false, true, true, true]);      // a partial first lap
  assert.deepEqual(realLaps([21, 6, 17, 20, 20], own, null, null), [true, false, false, true, true]); // a fragment, and the short lap after it
  assert.deepEqual(realLaps([21, 6, 20], null, null, null), [true, true, true]);                 // no pace to judge by: all kept
});

test("bestRun: the fastest laps in a row among the real ones", () => {
  assert.deepEqual(bestRun([22, 20, 19, 21, 18], [true, true, true, true, true]), {time: 58, laps: [19, 21, 18]});
  assert.deepEqual(bestRun([22, 20, 19, 21, 18], [true, true, true, false, true]), {time: 61, laps: [22, 20, 19]});
  assert.equal(bestRun([20, 20], [true, true]), null);
});

test("missedLoops: laps at twice the racer's lap count as two, only when it keeps happening", () => {
  assert.equal(missedLoops([21, 20, 40, 20, 40, 20, 40.5], 20), 3);
  assert.equal(missedLoops([21, 20, 20, 20, 40, 20, 20, 20], 20), 0);   // one slow lap: a crash, not a missed loop
  assert.equal(missedLoops([21, 20, 40, 20, 40, 20, 40.5], 30), 0);     // the racer's lap does not match the field's
  assert.equal(missedLoops([21, 20, 40, 20, 40, 20, 40.5], 20, {reading: {missed_loops: {max_multiple: 1}}}), 0);
});

// ----- finishing orders -----
test("A and B mains: the A-Main's order, then the B-Main's", () => {
  const out = readRaceDay(day([
    race("Buggy B-Main", [["Dan", laps(10, 21)], ["Eve", laps(9, 22)]]),
    race("Buggy A-Main", [["Ana", laps(10, 20)], ["Ben", laps(10, 20.5)], ["Cy", laps(9, 21)]]),
  ]));
  assert.deepEqual(finish(cls(out)), ["Ana", "Ben", "Cy", "Dan", "Eve"]);
  assert.deepEqual(cls(out).finish.map(r => r.main), ["A", "A", "A", "B", "B"]);
  assert.deepEqual(out.events[0].finish, [["Ana", 1], ["Ben", 2], ["Cy", 3], ["Dan", 4], ["Eve", 5]]);
});

test("mains: each_main makes one event per main", () => {
  const d = day([race("Buggy B-Main", [["Dan", laps(10, 21)], ["Eve", laps(9, 22)]]), race("Buggy A-Main", [["Ana", laps(10, 20)], ["Ben", laps(9, 20)]])]);
  const out = readRaceDay(d, {reading: {finish: {mains: "each_main"}}});
  assert.deepEqual(out.events.map(e => [e.class, e.finish.length]), [["Buggy (A)", 2], ["Buggy (B)", 2]]);
});

test("bumped up: a racer who won the B-Main and started the A-Main is placed by the A-Main", () => {
  const out = readRaceDay(day([
    race("Buggy B-Main", [["Dan", laps(10, 21)], ["Eve", laps(9, 22)]]),
    race("Buggy A-Main", [["Ana", laps(10, 20)], ["Dan", laps(10, 20.5)], ["Ben", laps(9, 21)]]),
  ]));
  assert.deepEqual(finish(cls(out)), ["Ana", "Dan", "Ben", "Eve"]);
});

test("bumped up but did not start the higher main: last there, with the lower main's laps; or left in the lower main", () => {
  const d = day([
    race("Buggy B-Main", [["Dan", laps(10, 21)], ["Eve", laps(9, 22)]]),
    race("Buggy A-Main", [["Ana", laps(10, 20)], ["Ben", laps(9, 21)], ["Dan", []]]),
  ]);
  const placed = rules => cls(readRaceDay(d, rules)).finish.filter(r => r.started).map(r => [r.racer, r.main, r.laps]);
  assert.deepEqual(placed(), [["Ana", "A", 10], ["Ben", "A", 9], ["Dan", "A", 10], ["Eve", "B", 9]]);
  assert.deepEqual(placed({reading: {finish: {bumped_up_no_start: "lower_main"}}}), [["Ana", "A", 10], ["Ben", "A", 9], ["Dan", "B", 10], ["Eve", "B", 9]]);
});

test("a main in legs with a points page: the page's order", () => {
  const out = readRaceDay(day([
    race("Buggy A1-Main", [["Ana", laps(10, 20)], ["Ben", laps(10, 21)], ["Cy", laps(9, 21)]]),
    race("Buggy A2-Main", [["Ben", laps(10, 20)], ["Cy", laps(10, 21)], ["Ana", laps(9, 21)]]),
  ], {finals: [{class: "Buggy", main: "A", rows: [{place: "1", racer: "Ben", points: "3"}, {place: "2", racer: "Ana", points: "4"}, {place: "3", racer: "Cy", points: "5"}]}]}));
  assert.deepEqual(finish(cls(out)), ["Ben", "Ana", "Cy"]);
  assert.deepEqual(kinds(out), []);
});

test("a points page whose order contradicts its points: flagged, or re-sorted with points: resort", () => {
  const d = day([
    race("Buggy A1-Main", [["Ana", laps(10, 20)], ["Ben", laps(10, 21)], ["Cy", laps(9, 21)]]),
    race("Buggy A2-Main", [["Ben", laps(10, 20)], ["Cy", laps(10, 21)], ["Ana", laps(9, 21)]]),
  ], {finals: [{class: "Buggy", main: "A", rows: [{racer: "Cy", points: "5"}, {racer: "Ana", points: "4"}, {racer: "Ben", points: "3"}]}]});
  const out = readRaceDay(d);
  assert.deepEqual(finish(cls(out)), ["Cy", "Ana", "Ben"]);
  assert.deepEqual(kinds(out), ["points_contradict_order"]);
  assert.deepEqual(finish(cls(readRaceDay(d, {reading: {finish: {points: "resort"}}}))), ["Ben", "Ana", "Cy"]);
});

test("a main in legs with no points page: the total of places, a missed leg counting as the field plus one", () => {
  const d = day([
    race("Buggy A1-Main", [["Ana", laps(10, 20)], ["Ben", laps(10, 21)], ["Cy", laps(9, 21)]]),
    race("Buggy A2-Main", [["Ben", laps(10, 20)], ["Cy", laps(10, 21)], ["Ana", []]]),
  ]);
  const out = readRaceDay(d);
  // Ben 2+1 = 3, Cy 3+2 = 5, Ana 1+(3+1) = 5: Cy and Ana tie, Cy ran more laps
  assert.deepEqual(finish(cls(out)), ["Ben", "Cy", "Ana"]);
  assert.deepEqual(kinds(out), ["legs_by_places"]);
  assert.deepEqual(finish(cls(readRaceDay(d, {reading: {finish: {legs_tie: "best_place"}}}))), ["Ben", "Ana", "Cy"]);
});

test("a main uploaded twice: the mostly empty copy is left out", () => {
  const out = readRaceDay(day([
    race("Buggy A-Main", [["Ana", []], ["Ben", []], ["Cy", laps(2, 20)]]),
    race("Buggy A-Main", [["Ana", laps(10, 20)], ["Ben", laps(10, 21)], ["Cy", laps(9, 21)]]),
  ]));
  assert.deepEqual(finish(cls(out)), ["Ana", "Ben", "Cy"]);
  assert.ok(cls(out).notes.some(n => /mostly empty copy/.test(n)));
});

test("the same racer twice in a main: flagged, the first row kept", () => {
  const out = readRaceDay(day([race("Buggy A-Main", [["Ana", laps(10, 20)], ["Ben", laps(10, 21)], ["Ana", laps(9, 21)]])]));
  assert.deepEqual(finish(cls(out)), ["Ana", "Ben"]);
  assert.deepEqual(kinds(out), ["listed_twice"]);
});

test("racers who did not start the main: after the starters, by their starting spot, and left out of the event", () => {
  const out = readRaceDay(day([
    race("Buggy (Heat 1/2)", [["Ana", laps(5, 20)], ["Ben", laps(5, 21)], ["Cy", laps(5, 22)], ["Dee", laps(5, 23)]]),
    race("Buggy A-Main", [["Ana", laps(10, 20)], ["Ben", laps(10, 21)], ["Dee", []], ["Cy", []]], [1, 2, 4, 3]),
  ]));
  const c = cls(out);
  assert.deepEqual(c.finish.map(r => [r.racer, r.started]), [["Ana", true], ["Ben", true], ["Cy", false], ["Dee", false]]);
  assert.deepEqual(out.events[0].finish, [["Ana", 1], ["Ben", 2]]);
  const none = readRaceDay(day([race("Buggy A-Main", [["Ana", laps(10, 20)], ["Ben", laps(10, 21)], ["Cy", []]])]), {reading: {finish: {non_starters: "left_out"}}});
  assert.equal(cls(none).finish.length, 2);
});

test("a racer with no laps all day is left out, not placed", () => {
  const out = readRaceDay(day([race("Buggy A-Main", [["Ana", laps(10, 20)], ["Ben", laps(10, 21)], ["Ghost", []]])]));
  assert.deepEqual(cls(out).finish.map(r => r.racer), ["Ana", "Ben"]);
  assert.ok(cls(out).notes.some(n => /no laps all day\): Ghost/.test(n)));
});

test("racers who ran the heats but made no main: with the non-starters by default, or counted after the mains", () => {
  const d = day([
    race("Buggy (Heat 1/2)", [["Ana", laps(5, 20)], ["Ben", laps(5, 21)], ["Cy", laps(5, 22)]]),
    race("Buggy A-Main", [["Ana", laps(10, 20)], ["Ben", laps(10, 21)]]),
  ]);
  const c = cls(readRaceDay(d));
  assert.deepEqual(c.finish.map(r => [r.racer, r.started]), [["Ana", true], ["Ben", true], ["Cy", false]]);
  assert.deepEqual(finish(cls(readRaceDay(d, {reading: {finish: {did_not_qualify: "after_mains"}}}))), ["Ana", "Ben", "Cy"]);
  assert.deepEqual(cls(readRaceDay(d, {reading: {finish: {did_not_qualify: "left_out"}}})).finish.map(r => r.racer), ["Ana", "Ben"]);
});

test("racers who made no main, on the Final Results page: after the mains as finishers, in the page's order", () => {
  const d = day([
    race("Buggy (Heat 1/2)", [["Ana", laps(5, 20)], ["Ben", laps(5, 21)], ["Cy", laps(5, 22)], ["Dee", laps(5, 21.5)], ["Eve", []]]),
    race("Buggy A-Main", [["Ana", laps(10, 20)], ["Ben", laps(10, 21)]]),
  ], {final_results: [
    {place: "1", racer: "Ana", result: "[1] 10/3:21.000", race: "A Main", class: "Buggy"},
    {place: "2", racer: "Ben", result: "[2] 10/3:31.000", race: "A Main", class: "Buggy"},
    {place: "3", racer: "Cy", result: "5/1:49.000", race: "Qualified 3rd", class: "Buggy"},
    {place: "4", racer: "Dee", result: "5/1:47.000", race: "Qualified 4th", class: "Buggy"},
    {place: "5", racer: "Eve", result: "0", race: "Qualified 5th", class: "Buggy"},
    {place: "1", racer: "Zed", result: "9/3:00.000", race: "A Main", class: "Truck"},
  ]});
  const c = cls(readRaceDay(d));
  // the page's order (Cy before Dee), though Dee was faster; Eve has no laps: not placed
  assert.deepEqual(c.finish.map(r => [r.racer, r.started, r.laps]), [["Ana", true, 10], ["Ben", true, 10], ["Cy", true, 5], ["Dee", true, 5]]);
  assert.ok(c.notes.some(n => /Final Results page lists them: Cy, Dee/.test(n)));
  // off: the heats' racers go with the non-starters, by speed
  const off = cls(readRaceDay(d, {reading: {finish: {final_results_page: false}}}));
  assert.deepEqual(off.finish.map(r => [r.racer, r.started]), [["Ana", true], ["Ben", true], ["Dee", false], ["Cy", false]]);
});

test("an untimed main: its racers by their starting spot, and flagged when there was no qualifying", () => {
  const out = readRaceDay(day([race("Buggy A-Main", [["Ana", 0], ["Ben", 0], ["Cy", 0]], [3, 1, 2])]));
  assert.deepEqual(finish(cls(out)), ["Ben", "Cy", "Ana"]);
  assert.deepEqual(kinds(out), ["untimed_main_no_qualifying"]);
  const flagged = readRaceDay(day([race("Buggy A-Main", [["Ana", 0], ["Ben", 0]], [2, 1])]), {reading: {finish: {untimed_main: "flag"}}});
  assert.deepEqual(kinds(flagged), ["main_not_timed"]);
});

test("laps scored by hand (no time): placed by laps within their main", () => {
  const out = readRaceDay(day([race("Buggy A-Main", [["Ana", laps(10, 20)], ["Ben", laps(9, 21)], ["Cy", 10, "0"]])]));
  assert.deepEqual(finish(cls(out)), ["Ana", "Cy", "Ben"]);
});

test("missed timing loops are counted back in and the racer re-placed; off with count: false", () => {
  const d = day([race("Buggy A-Main", [
    ["Ana", laps(10, 20)], ["Ben", laps(10, 20.5)], ["Cy", laps(10, 21)], ["Dee", [21, 20, 40, 20, 40, 20, 40.2, 20]],
  ])]);
  const c = cls(readRaceDay(d));
  assert.deepEqual(finish(c), ["Dee", "Ana", "Ben", "Cy"]);   // 8 laps timed + 3 missed = 11
  assert.equal(c.finish[0].missed_laps, 3);
  assert.deepEqual(finish(cls(readRaceDay(d, {reading: {missed_loops: {count: false}}}))), ["Ana", "Ben", "Cy", "Dee"]);
});

test("knockout rounds: the final's order, then each earlier round's racers by laps and time", () => {
  const out = readRaceDay(day([
    race("Buggy 1/2 (Odd)", [["Ana", laps(5, 20)], ["Dan", laps(4, 22)]]),
    race("Buggy 1/2 (Even)", [["Ben", laps(5, 20)], ["Cy", laps(5, 21)]]),
    race("Buggy 1/1 Final", [["Ben", laps(5, 20)], ["Ana", laps(5, 20.5)]]),
  ]));
  assert.deepEqual(finish(cls(out)), ["Ben", "Ana", "Cy", "Dan"]);
});

test("a night with no mains: ranked by the site's best laps in a row, else by our own best run", () => {
  const rounds = [race("Buggy (Heat 1/2)", [["Ana", laps(6, 21)], ["Ben", laps(6, 20)]]), race("Buggy (Heat 2/2)", [["Ana", laps(6, 20.5)], ["Ben", laps(6, 20.2)]])];
  rounds[0].rows[0].top3 = "61.0"; rounds[0].rows[1].top3 = "62.0";
  assert.deepEqual(finish(cls(readRaceDay(day(rounds)))), ["Ana", "Ben"]);
  assert.deepEqual(finish(cls(readRaceDay(day(rounds), {reading: {finish: {no_mains: "own_best_run"}}}))), ["Ben", "Ana"]);
});

test("a night with no mains and no lap times: listed by laps, and flagged", () => {
  const out = readRaceDay(day([race("Buggy (Heat 1/2)", [["Ana", 9, "5:00"], ["Ben", 10, "5:00"]])]));
  assert.deepEqual(finish(cls(out)), ["Ben", "Ana"]);
  assert.deepEqual(kinds(out), ["no_positions"]);
});

test("min_racers: a class with one racer gives no order", () => {
  const d = day([race("Buggy A-Main", [["Ana", laps(10, 20)]])]);
  assert.equal(cls(readRaceDay(d)), undefined);
  assert.deepEqual(finish(cls(readRaceDay(d, {reading: {finish: {min_racers: 1}}}))), ["Ana"]);
});

test("a main shared by two classes: each class keeps only its own racers", () => {
  const d = day([
    race("Buggy (Heat 1/2)", [["Ana", laps(5, 20)], ["Ben", laps(5, 21)]]),
    race("Truck (Heat 1/2)", [["Cy", laps(5, 22)], ["Dee", laps(5, 23)]]),
    race("Buggy A-Main", [["Ana", laps(10, 20)], ["Cy", laps(10, 20.5)], ["Ben", laps(9, 21)], ["Dee", laps(9, 22)]]),
  ], {entries: [{racer: "Ana", class: "Buggy"}, {racer: "Ben", class: "Buggy"}, {racer: "Cy", class: "Truck"}, {racer: "Dee", class: "Truck"}]});
  assert.deepEqual(finish(cls(readRaceDay(d))), ["Ana", "Ben"]);
  assert.deepEqual(finish(cls(readRaceDay(d, {reading: {shared_races: "race_class"}}))), ["Ana", "Cy", "Ben", "Dee"]);
});

// ----- speed orders -----
test("speed: best three laps in a row from every race of the day, bad laps left out", () => {
  const out = readRaceDay(day([
    race("Buggy (Heat 1/2)", [["Ana", laps(8, 20)], ["Ben", [21, 19.5, 19.5, 19.5, 20, 20, 20, 20]], ["Cy", [21, 21, 21, 8, 21, 21, 21, 21]]]),
    race("Buggy A-Main", [["Ana", laps(8, 19)], ["Ben", laps(8, 20)], ["Cy", laps(8, 21)]]),
  ]));
  const c = cls(out);
  assert.deepEqual(speed(c), ["Ana", "Ben", "Cy"]);
  assert.deepEqual(c.speed.map(s => s.time), [57, 58.5, 63]);   // Cy's 8 s lap is not a lap
  assert.deepEqual(out.events[0].speed, [["Ana", 1], ["Ben", 2], ["Cy", 3]]);
});

test("speed: racers with fewer than three laps in a row come after, by their best lap (or not at all)", () => {
  const d = day([race("Buggy A-Main", [["Ana", laps(8, 20)], ["Ben", laps(8, 21)], ["Cy", [22, 19]]])]);
  assert.deepEqual(cls(readRaceDay(d)).speed.map(s => [s.racer, s.time, s.lap]), [["Ana", 60, null], ["Ben", 63, null], ["Cy", null, 19]]);
  assert.deepEqual(speed(cls(readRaceDay(d, {reading: {speed: {single_lap_fallback: false}}}))), ["Ana", "Ben"]);
});

test("speed: with no lap times, the site's own ranking, unless it does not match the starting grid", () => {
  const ranking = [{racer: "Ben", result: "10/5:00", class: "Buggy"}, {racer: "Ana", result: "10/5:01", class: "Buggy"}];
  const d = grid => day([race("Buggy A-Main", [["Ana", 10, "5:00"], ["Ben", 9, "5:00"]], grid)], {fastest_laps_ranking: ranking});
  assert.deepEqual(speed(cls(readRaceDay(d([2, 1])))), ["Ben", "Ana"]);
  assert.deepEqual(speed(cls(readRaceDay(d([1, 2])))), []);
  assert.deepEqual(speed(cls(readRaceDay(d([2, 1]), {reading: {speed: {site_ranking_fallback: false}}}))), []);
});

test("speed: a racer in two cars of one class gets one line per car with each_car", () => {
  const d = day([race("Buggy (Heat 1/2)", [["Ana", laps(8, 20)], ["Ben", laps(8, 21)], ["Ana", laps(8, 22)]])]);
  d.races[0].rows.forEach((r, i) => { r.car = String(i + 1); });
  assert.deepEqual(cls(readRaceDay(d)).speed.map(s => s.time), [60, 63]);
});

test("a practice night: a speed order only, short runs in the slower half marked and left out of the event", () => {
  const out = readRaceDay(day([({...race("Buggy", [
    ["Ana", laps(30, 20)], ["Ben", laps(30, 21)], ["Cy", laps(30, 22)], ["Dee", laps(4, 23)],
  ]), round: "Practice Round"})],
    {practice: true, entries: ["Ana", "Ben", "Cy", "Dee"].map(racer => ({racer, class: "Buggy"}))}));
  const c = cls(out);
  assert.deepEqual(c.finish, []);
  assert.deepEqual(c.speed.map(s => [s.racer, !!s.short_run]), [["Ana", false], ["Ben", false], ["Cy", false], ["Dee", true]]);
  assert.deepEqual(out.events[0], {date: "2026-01-10", class: "Buggy", practice: true, finish: [], speed: [["Ana", 1], ["Ben", 2], ["Cy", 3]]});
});

test("the default reading rules are RaceRank CR's", () => {
  const R = loadRules().reading;
  assert.equal(R.laps.short_lap, 0.6);
  assert.equal(R.missed_loops.tolerance, 0.08);
  assert.deepEqual(R.finish.non_starter_order, ["grid", "speed", "site_ranking", "fastest_lap"]);
});

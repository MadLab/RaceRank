// Everything RaceRank works out, on made-up races between invented pilots (examples/sample_events.json).
//   node examples/demo.mjs
// It prints the tables shown in the README's Example section.
import { fileURLToPath } from "node:url";
import { Ranking, backtest, counted, finalsFromEvents, season, seasonAwards, seasonForecast, seasonLevels, shown, winChance } from "../js/racerank.js";
import { rankingTable, readEvents, table } from "../bin/io.mjs";

const {events, visitors} = readEvents(fileURLToPath(new URL("sample_events.json", import.meta.url))), today = "2025-12-31";
const pct = x => `${(x * 100).toFixed(0)} %`;

// 1. The ranking list, and the visitors' own
const rk = new Ranking(undefined, visitors).replay(events, today), board = rk.leaderboard(today);
console.log(`**Ranking on ${today}**\n\n${rankingTable(board)}\n`);
console.log(`**Visitors**\n\n${rankingTable(rk.leaderboard(today, true))}\n`);

// 2. The championship of each year
const years = [...new Set(events.map(e => e.date.slice(0, 4)))].sort();
const seasons = Object.fromEntries(years.map(y => [y, season(finalsFromEvents(events, y), visitors)]));
const fin = finalsFromEvents(events, "2025");
console.log(`**Championship 2025:** ${fin.length} finals, best ${counted(fin.length)} count\n`);
console.log(table(["#", "Pilot", "Points", "Finals", "Wins", "Podiums"],
  seasons["2025"].map((r, i) => [i + 1, r.pilot, r.points, r.finals, r.wins, r.podiums])) + "\n");

// 3. The forecast, halfway through 2025
const half = fin.slice(0, Math.floor(fin.length / 2));
const mid = events[events.map(e => e.date.slice(0, 4)).indexOf("2025") + Math.floor(fin.length / 2) - 1].date;
const soFar = season(half, visitors);
const ratings = Object.fromEntries(new Ranking(undefined, visitors).replay(events, mid).leaderboard(mid).map(r => [r.pilot, r.rating]));
const fc = seasonForecast(soFar, ratings, fin.length - half.length, half.length);
console.log(`**Forecast on ${mid}:** ${half.length} finals run, ${fin.length - half.length} to go\n`);
console.log(table(["#", "Pilot", "Points", "Title", "Podium", "Likely place"],
  soFar.map((r, i) => [i + 1, r.pilot, r.points, pct(fc[r.pilot].title), pct(fc[r.pilot].podium), fc[r.pilot].likely_place])) + "\n");

// 4. Season awards
const [levels, races] = seasonLevels(events, undefined, visitors);
const won = seasonAwards(levels, races, Object.fromEntries(Object.entries(seasons).filter(([, s]) => s.length).map(([y, s]) => [y, [s[0].pilot]])));
const keys = ["driver_of_the_year", "overall_champion", "rookie_of_the_year", "most_improved"];
console.log("**Season awards**\n");
console.log(table(["Year", "Driver of the Year", "Overall Champion", "Rookie of the Year", "Most Improved"],
  Object.keys(won).sort().map(y => [y, ...keys.map(k => (won[y][k] || []).join(", ") || null)])) + "\n");

// 5. Head to head
const [a, b] = board, p = winChance(a.rating, a.uncertainty, b.rating, b.uncertainty);
console.log(`**Next race:** ${a.pilot} finishes ahead of ${b.pilot}: ${shown(p)} %\n`);

// 6. How well the ratings predict
const t = backtest(events, undefined, visitors);
console.log(`**Prediction test:** ${t.pairs} head-to-heads, favourite ahead ${(t.right_calls * 100).toFixed(0)} % of the time, ` +
  `log loss ${t.log_loss.toFixed(3)} (a coin flip is 0.693)`);

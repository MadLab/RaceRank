import { readFile } from "node:fs/promises";
import { backtest, compute } from "@madlab/racerank";

const raceClass = "Formula 1";
const events = [];

const files = process.argv.slice(2);
if (files.length === 0) throw new Error("Pass one Jolpica results JSON file per round");

for (const file of files) {
  const { MRData } = JSON.parse(await readFile(file, "utf8"));
  const race = MRData.RaceTable.Races[0];
  if (MRData.RaceTable.Races.length !== 1 || race.Results.length !== Number(MRData.total)) {
    throw new Error(`Expected one complete race in ${file}`);
  }

  const finish = race.Results
    .filter(result => /^\d+$/.test(result.positionText))
    .map(result => [result.Driver.driverId, Number(result.position)]);
  if (finish.length < 2) throw new Error(`Too few classified drivers in ${file}`);
  events.push({ date: race.date, class: raceClass, finish });
}

const asOf = events.map(event => event.date).sort().at(-1);
const { rankings } = compute(events, asOf);
console.log(`RaceRank leaderboard after ${asOf}`);
console.table(rankings[raceClass].slice(0, 10));
console.log("Pre-race pair predictions:", backtest(events));

import { Ranking, winChance } from "@madlab/racerank";

const date = "2026-02-08";
const ranking = new Ranking().replay([
  {date: "2026-02-01", finish: [["a", 1], ["b", 2], ["c", 2]]},
  {date, finish: [["b", 1], ["a", 2], ["c", 3]]}
], date);

console.table(ranking.leaderboard(date));
const a = ranking.on("a", date);
const b = ranking.on("b", date);
console.log("Probability that A beats B", winChance(a.rating, a.rd, b.rating, b.rd));

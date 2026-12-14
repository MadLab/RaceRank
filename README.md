# RaceRank

An open-source, Glicko-2–based algorithm for rating competitors, building rankings and predicting head-to-head outcomes from race results.

[Try the interactive playground](https://madlab.github.io/RaceRank/) · [Benchmark your season in RaceRank Lab](https://madlab.github.io/RaceRank-Lab/)

The algorithm runs in memory and depends only on [Glicko-2](https://github.com/MadLab/glicko2).

## Try it

From this checkout with Node.js 20 or newer, run `npm ci`, `npm test` and `npm run demo`.
To use this checkout in a neighboring project, run `npm install ../RaceRank` there.

```js
import { Ranking, winChance } from "@madlab/racerank";

const date = "2026-02-08";
const ranking = new Ranking().replay([
  {date: "2026-02-01", finish: [["a", 1], ["b", 2], ["c", 2]]},
  {date, finish: [["b", 1], ["a", 2], ["c", 3]]}
], date);

console.table(ranking.leaderboard(date));
const a = ranking.on("a", date);
const b = ranking.on("b", date);
const probability = winChance(a.rating, a.rd, b.rating, b.rd);
```

The package root and `@madlab/racerank/algorithm` export the same ES module.

## Inputs and outputs

- Supply a calendar date in `YYYY-MM-DD` format and a `finish` or `speed` order, or both. Each order contains pairs of stable string IDs and numeric places. Lower places win. Equal places tie. Repeated IDs keep their best place.
- `new Ranking(settings, visitors)` starts an independent rating pool. Optional visitor IDs receive ratings without moving locals' ratings. Set `practice: true` on an event to apply the practice weight.
- `replay(events, asOf)` adds eligible events in date order through the cutoff. Use a fresh ranking for a new replay. For incremental updates call `addEvent(event, asOf)` in chronological order. The reference date defaults to the event date. Use the same cutoff for every update to match replay's age weighting.
- `on(id, date)` gives a rated competitor's current state with uncertainty grown through that date. To evaluate a historical date, replay only through that date.
- `leaderboard(date)` returns local competitors ordered by score. Each row includes the ID in `pilot`, rating, uncertainty, score and activity. Pass `true` as a second argument for visitors.
- `winChance(ratingA, rdA, ratingB, rdB, settings)` predicts the probability of A beating B. Use unrounded values for model comparisons.
- `loadRules()` returns independent [default settings](js/defaults.js). Pass partial overrides under `rating`, `practice` or `predict`. See [rating design](docs/why.md) for the reasoning behind the defaults.

## Run the playground locally

Run `npm run build:playground` and serve `_site/` with a local HTTP server. The playground uses the same algorithm as the package. Its UI stays outside the npm distribution.

Apache 2.0. Made by [Robert Gentel](https://github.com/robertgentel) at [MadLab](https://madlab.com).

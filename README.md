# RaceRank

RaceRank calculates skill ratings, uncertainty and head-to-head probabilities from ordered results. It uses weighted [Glicko-2](https://github.com/MadLab/glicko2) updates. Each competitor needs a stable ID and a finishing place.

[Playground](https://madlab.github.io/RaceRank/) · [Benchmark methods and results](https://madlab.github.io/RaceRank-Lab/)

## Install

```sh
npm install @madlab/racerank
```

## Example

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
- `fork()` creates a separate in-memory checkpoint. It copies the player states and activity counters. Any custom weighting callbacks should be pure.
- `snapshot()` returns portable JSON data with full-precision player states, activity, visitors, stage results and settings. Resume with `Ranking.restore(JSON.parse(savedText))` after saving `JSON.stringify(ranking.snapshot())`. Use `fork()` for rankings that rely on callbacks. Portable checkpoints require declarative settings.
- `on(id, date)` gives a rated competitor's current state with uncertainty grown through that date. To evaluate a historical date, replay only through that date.
- `leaderboard(date)` returns local competitors ordered by full-precision rating. Use `state(id, date)` for one row. Each row includes `pilot`, `rating`, `uncertainty`, `volatility`, `events`, `last_raced` and the number of events `missed` since the last result. Apply any display deductions or rounding after this step. Pass `true` as a second argument for visitors.
- `winChance(ratingA, rdA, ratingB, rdB, settings)` predicts the probability of A beating B. Use unrounded values for model comparisons.
- `loadRules()` returns independent [default settings](js/defaults.js). Pass partial overrides under `rating`, `practice` or `predict`. See [rating design](docs/why.md) for the reasoning behind the defaults.

## Optional rating policies

These options require `@madlab/racerank` 0.4.0 or newer.

Pass a third argument to `new Ranking(settings, visitors, options)`. The same options are the last
argument of `overall` and `byClass`. Uncertainty grows with elapsed calendar weeks, even when the whole class stops racing.

```js
const ranking = new Ranking({}, [], {
  stageRatings: true,
  fieldWeight: size => 1 / Math.sqrt(Math.max(1, size - 1)),
  comparisonWeight: ({ stage, rating, opponentRating }) =>
    stage === "finish" && rating - opponentRating > 400 ? 0.5 : 1
});
ranking.addEvent({
  date: "2026-06-14",
  speed: [["a", 1], ["b", 2]],
  fields: [
    { stage: "finish", order: [["b", 1], ["a", 2]] },
    { stage: "finish", order: [["a", 1], ["b", 2]] }
  ]
});
console.log(ranking.stageRatings.get("a"));
```

- Each field contributes comparisons to **one** event update from the same pre-event ratings.
  Fields are additive to `speed` and `finish`. Supply each result once. A field's optional
  `includePair(pilot, opponent)` filters directed pairs after computing field size. This can keep
  cross-group comparisons while replacing selected pairs with their head-to-head results in each leg.
- `fieldWeight(size)` replaces the field scale. Event-level `speedComparisonWeight(pilot, opponent, score)`
  multiplies speed weights. `comparisonWeight` multiplies each directed comparison and receives
  `pilot`, `opponent`, `score`, `stage`, `rating` and `opponentRating`. Weights must be finite and nonnegative.
  Use stable string IDs and pure callbacks. Keep executable callbacks in application code.
- `stageRatings: true` exposes the latest hypothetical rating from each stage alone as
  `{finish, speed}`, with null for an absent stage. The combined update is the only one committed.
- Supply events to `addEvent` in chronological order. For a frozen leaderboard, save the rows and cutoff date together.

When resuming a saved checkpoint, use the same RaceRank version and keep the original events, ordering and age-weighting cutoff with it. If an earlier event changes, resume before that event. If the cutoff changes and age weighting is enabled, replay from the beginning. `restore` checks the structure of a checkpoint. The caller verifies that it belongs to the intended inputs.

## Run the playground locally

From a checkout with Node.js 20 or newer, run `npm ci` and `npm test`. Run `npm run demo` for the terminal example. Run `npm run build:playground` and serve `_site/` with a local HTTP server. The playground uses the same algorithm as the package. Its UI stays outside the npm distribution.

Apache 2.0. Made by [Robert Gentel](https://github.com/robertgentel) at [MadLab](https://madlab.com).

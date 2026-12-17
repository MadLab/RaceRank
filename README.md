# RaceRank

RaceRank calculates skill ratings, uncertainty and head-to-head probabilities from ordered results. It uses weighted [Glicko-2](https://github.com/MadLab/glicko2) updates. A race can supply a finish order, a speed order or both. Each entry needs a stable competitor ID and a place in that order.

[Playground](https://madlab.github.io/RaceRank/) · [Benchmark methods and results](https://madlab.github.io/RaceRank-Lab/) · [RaceRank Pro](https://madlab.github.io/RaceRank/pro/) · [Changelog](https://github.com/MadLab/RaceRank/blob/main/CHANGELOG.md)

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
const nextRace = "2026-02-15";
const a = ranking.prior("a", nextRace);
const b = ranking.prior("b", nextRace);
const probability = winChance(a.rating, a.rd, b.rating, b.rd);
```

In the first race, `b` and `c` share second place. In the second race, `b` wins outright. The forecast uses both results and accounts for the week between the second race and the next one.

The package root and `@madlab/racerank/algorithm` export the same ES module.

## Inputs and outputs

- Supply a valid calendar date in `YYYY-MM-DD` format and a `finish` or `speed` order, or both. Each order contains pairs of nonempty string IDs and positive finite places. Lower places win. Equal places tie. Repeated IDs keep their best place.
- `new Ranking(settings, visitors)` starts an independent rating pool. Optional visitor IDs receive ratings without moving locals' ratings. Set `practice: true` on an event to apply the practice weight.
- `replay(events, asOf)` adds eligible events in date order through the cutoff. Use a fresh ranking for a new replay. For incremental updates call `addEvent(event, asOf)` in chronological order. The reference date defaults to the event date. The cutoff must be on or after the event. Use the same cutoff for every update to match replay's age weighting. When changing the cutoff, replay the full history if age weighting is enabled.
- `fork()` creates a separate in-memory checkpoint. It copies the player states and activity counters. Any custom weighting callbacks should be pure.
- `snapshot()` returns portable JSON data with full-precision player states, activity, visitors, stage results and settings. Resume with `Ranking.restore(JSON.parse(savedText))` after saving `JSON.stringify(ranking.snapshot())`. Use `fork()` when passing callbacks to the `Ranking` constructor.
- `on(id, date)` gives a rated competitor's current state with uncertainty grown through that date. To evaluate a historical date, replay only through that date.
- `prior(id, date)` returns the state the next update will use, including a starting rating for a newcomer. For a whole lineup, `priors(ids, date)` returns a Map of IDs to independent players and calculates the newcomer mean once. Take this forecast before adding the results.
- Set `newcomerRating` on an event to give unrated competitors a specific starting rating for that period. Pass that same finite number as the third argument to `prior` or `priors` to forecast the event.
- `leaderboard(date)` returns local competitors ordered by full-precision rating. Use `state(id, date)` for one row. Each row includes `pilot`, `rating`, `uncertainty`, `volatility`, `events`, `last_raced` and the number of events `missed` since the last result. Apply any display deductions or rounding after this step. Pass `true` as a second argument for visitors.
- `winChance(ratingA, rdA, ratingB, rdB, settings)` predicts the probability of A beating B. Use unrounded values for model comparisons.
- `loadRules()` returns independent [default settings](js/defaults.js). Pass partial overrides under `rating`, `practice` or `predict`. See [rating design](docs/why.md) for the reasoning behind the defaults.

## Simultaneous divisions and ordered legs

Each `addEvent` call is one rating period. Put simultaneous orders in `fields` when divisions share a rating pool. Everyone starts from the same pre-race state. Each division supplies its own comparisons. A competitor appearing in multiple orders receives one combined update and one attendance.

```js
const ranking = new Ranking();
const date = "2026-06-14";
ranking.addEvent({date, fields: [
  {stage: "finish", order: [["a", 1], ["b", 2]]},
  {stage: "finish", order: [["c", 1], ["d", 2]]}
]});

// A later final uses the earlier results. Both periods count as one round.
ranking.addEvent({date, finish: [["c", 1], ["a", 2]], continueAttendance: true});
```

Reordering simultaneous divisions leaves the result unchanged. Separate calls on the same day are sequential. Each starts a new attendance unless `continueAttendance: true` joins the most recent rated period on that date. In the example, all four entrants have one event and zero missed events. Use separate `Ranking` instances when divisions need independent ratings.

Only positive-weight comparisons count toward ratings and attendance. A solo result, an empty field or a period with all comparisons excluded leaves the ranking unchanged.

## Optional rating policies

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
  Fields are additive to `speed` and `finish`. Supply each result once. A field can override the event's
  `practice` flag and apply an additional `weight` multiplier, which defaults to 1. A field's optional
  `includePair(pilot, opponent)` filters directed pairs after computing field size. This can keep
  cross-group comparisons while replacing selected pairs with their head-to-head results in each leg.
- `fieldWeight(size)` replaces the field scale. Set it in ranking options or on one event. The event callback takes precedence.
- Event-level `speedComparisonWeight(pilot, opponent, score)` multiplies speed weights. A field can set
  `comparisonWeight(pilot, opponent, score)` for its own comparisons.
- Ranking and event `comparisonWeight` callbacks each receive an object with `pilot`, `opponent`, `score`,
  `stage`, `rating` and `opponentRating`. Their results multiply with the other comparison weights.
  Weights must be finite and nonnegative. Use stable string IDs and pure callbacks. Event and field callbacks
  apply only to that update and can be used with portable checkpoints. Supply the callbacks again on any future events that need them.
- `stageRatings: true` exposes the hypothetical rating from each stage alone as
  `{finish, speed}`, with null for an absent stage. The combined update is the only one committed.
  When periods share attendance, each competitor keeps the values from their latest rated period in that round.
- Supply events to `addEvent` in chronological order. For a frozen leaderboard, save the rows and cutoff date together.

When resuming a saved checkpoint, use the same RaceRank version and keep the original events, ordering and age-weighting cutoff with it. If an earlier event changes, resume before that event. If the cutoff changes and age weighting is enabled, replay from the beginning. The current checkpoint format (version 2) records the date of the last effective period. Rebuild older checkpoints from the original events. `restore` checks the structure of a checkpoint. The caller verifies that it belongs to the intended inputs.

## Run the playground locally

From a checkout with Node.js 20 or newer, run `npm ci` and `npm test`. Run `npm run demo` for the terminal example. Run `npm run build:playground` and serve `_site/` with a local HTTP server. The playground uses the same algorithm as the package. Its UI stays outside the npm distribution.

In the [playground](https://madlab.github.io/RaceRank/), give Avery and Mina first place and Casey third. Select **Record race**. Check their head-to-head forecast. Select **Undo last race**, put Avery second and compare the two forecasts.

## Related projects

- [Glicko-2](https://github.com/MadLab/glicko2) provides the rating updates RaceRank builds on.
- [Open Race Record](https://robertgentel.github.io/open-race-record/spec/guide.html) stores races, finish orders and seasons.
- [RaceRank Lab](https://madlab.github.io/RaceRank-Lab/) compares predictions from RaceRank and other models on the same results.

---

Created by [Robert Gentel](https://madlab.com/is/robertgentel) with support from [MadLab](https://madlab.com). [Apache 2.0](LICENSE)

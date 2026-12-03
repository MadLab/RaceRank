# RaceRank

Ratings, rankings, championships and season awards for any kind of race: RC cars, karting, car racing, FPV drones, sim racing, running, cycling, swimming, rowing, or anything where several people race at once. Built on [our Glicko-2 library](https://github.com/MadLab/glicko2), in 13 languages.

## ▶️ [**Try it in your browser: the RaceRank playground**](https://madlab.github.io/RaceRank/)

**[Open the playground](https://madlab.github.io/RaceRank/)**, press one button, and see every ranking, championship table, season award and share image for a made-up club. Then copy the example spreadsheet, put in your own club's results and see yours. Nothing is uploaded and nothing to install.

## Give your club its own rankings site: [RacingRank](https://racingrank.com)

**Your club's rankings, championships, title races and season awards, on a site of its own, with no code.** Paste your results, link your spreadsheet or import from your timing system, and [RacingRank](https://racingrank.com) builds your club a full site like RaceRank CR below:

- a ranking for every class, updated after every race;
- championship standings with each racer's chances of the title;
- season awards: champion, rookie of the year, most improved;
- a page for every racer, with their history, best results and rivals;
- head-to-head rivalries: who beats whom, and the odds next time;
- images to share on WhatsApp, Instagram and Facebook after every race.

Free at yourclub.racingrank.com, or on your club's own domain. RC cars, karting, car racing, drones, sim racing, running, cycling, rowing: any sport where people race.

### [**Get your club's site at racingrank.com**](https://racingrank.com)

### [See it in use: RaceRank CR](https://racerankcr.com)

[![RaceRank CR, a site built on RaceRank](docs/img/racerankcr.png)](https://racerankcr.com)

[RaceRank CR](https://racerankcr.com) is built on RaceRank: rankings, championships with title forecasts, season awards, a page for every racer, head-to-head rivalries and share images, for RC cars, sim racing and FPV drones in Costa Rica, with races back to 2005. It shows what a full site can do with RaceRank.

Made by [Robert Gentel](https://github.com/robertgentel) at [MadLab](https://madlab.com). This repository holds only the method: the maths and the rules. It has no real race data; every name and result in it is made up.

## What it works out

It's one JavaScript file with no dependencies (`js/racerank.js`, installable as `@madlab/racerank`). An older Python version (`racerank/`) gives the same results on shared test cases.

| Module | What it does |
|---|---|
| `rating.py` | Ratings and ranking lists: per class, or one overall list for a whole discipline; visitors rated one way |
| `results.py` | Turning timing into results: the speed order, the finishing order, practice nights |
| `championship.py` | Season championships: points, dropped results, tie-breaks |
| `forecast.py` | Each pilot's chance of the title and the podium, mid-season |
| `awards.py` | Driver of the Year, Overall Champion, Rookie of the Year, Most Improved |
| `predict.py` | The chance that one pilot finishes ahead of another |
| `backtest.py` | The prediction test: how well the ratings predict races they haven't seen |
| `compute.py` | Everything at once, JSON in and JSON out |
| `io.py`, `report.py` | Reading JSON or CSV results; printing tables |
| `rules.py`, `rulesets/` | Every number RaceRank uses, in one file |
| `glicko2.py` | Standard Glicko-2, checked against the worked example in Glickman's paper (also as [its own library in 13 languages](https://github.com/MadLab/glicko2)) |

## Example

`python3 examples/demo.py` runs everything on made-up races between invented pilots (`examples/sample_events.json`) and prints:

**Ranking on 2025-12-31**

| #  | Pilot             | Score  | Rating | Uncertainty | Races |
|----|-------------------|--------|--------|-------------|-------|
| 1  | Greta Holm        | 1771.6 | 2011.0 | 79.8        | 47    |
| 2  | Iris Calder       | 1684.0 | 1905.6 | 73.8        | 13    |
| 3  | Jonah Reyes       | 1678.4 | 1916.9 | 78.5        | 12    |
| 4  | Hugo Brenner      | 1508.9 | 1725.0 | 72.0        | 48    |
| 5  | Chloe Marsh       | 1481.6 | 1682.2 | 66.9        | 54    |
| 6  | Ava Lindqvist     | 1328.9 | 1530.3 | 67.1        | 57    |
| 7  | Elena Brightwater | 1177.4 | 1391.2 | 71.3        | 48    |
| 8  | Bruno Okafor      | 1121.7 | 1330.6 | 69.6        | 55    |
| 9  | Dario Venn        | 808.9  | 1047.0 | 79.3        | 52    |
| 10 | Felix Ward        | 735.7  | 981.9  | 82.1        | 52    |

**Visitors**

| # | Pilot      | Score  | Rating | Uncertainty | Races |
|---|------------|--------|--------|-------------|-------|
| 1 | Nico Varga | 1563.3 | 1929.1 | 116.9       | 3     |

**Championship 2025:** 15 finals, best 8 count

| #  | Pilot             | Points | Finals | Wins | Podiums |
|----|-------------------|--------|--------|------|---------|
| 1  | Iris Calder       | 181    | 13     | 5    | 9       |
| 2  | Jonah Reyes       | 175    | 12     | 4    | 10      |
| 3  | Greta Holm        | 160    | 9      | 4    | 8       |
| 4  | Hugo Brenner      | 86     | 9      | 2    | 4       |
| 5  | Ava Lindqvist     | 79     | 13     | 0    | 5       |
| 6  | Chloe Marsh       | 62     | 14     | 0    | 4       |
| 7  | Bruno Okafor      | 38     | 13     | 0    | 2       |
| 8  | Elena Brightwater | 22     | 11     | 0    | 0       |
| 9  | Dario Venn        | 9      | 12     | 0    | 0       |
| 10 | Felix Ward        | 6      | 12     | 0    | 0       |

**Forecast on 2025-06-21:** 7 finals run, 8 to go

| #  | Pilot             | Points | Title | Podium | Likely place |
|----|-------------------|--------|-------|--------|--------------|
| 1  | Iris Calder       | 100    | 44 %  | 100 %  | 2            |
| 2  | Jonah Reyes       | 98     | 53 %  | 100 %  | 1            |
| 3  | Greta Holm        | 62     | 3 %   | 83 %   | 3            |
| 4  | Chloe Marsh       | 40     | 0 %   | 17 %   | 4            |
| 5  | Bruno Okafor      | 24     | 0 %   | 0 %    | 6            |
| 6  | Hugo Brenner      | 17     | 0 %   | 0 %    | 5            |
| 7  | Ava Lindqvist     | 10     | 0 %   | 0 %    | 8            |
| 8  | Elena Brightwater | 9      | 0 %   | 0 %    | 7            |
| 9  | Felix Ward        | 2      | 0 %   | 0 %    | 10           |
| 10 | Dario Venn        | 2      | 0 %   | 0 %    | 9            |

**Season awards**

| Year | Driver of the Year | Overall Champion | Rookie of the Year       | Most Improved               |
|------|--------------------|------------------|--------------------------|-----------------------------|
| 2022 | Greta Holm         | Chloe Marsh      | -                        | -                           |
| 2023 | Greta Holm         | Greta Holm       | Greta Holm               | Hugo Brenner                |
| 2024 | Greta Holm         | Greta Holm       | -                        | Hugo Brenner, Ava Lindqvist |
| 2025 | Greta Holm         | Iris Calder      | Iris Calder, Jonah Reyes | Ava Lindqvist               |

**Next race:** Greta Holm finishes ahead of Iris Calder: 61 %

**Prediction test:** 1245 head-to-heads, favourite ahead 83 % of the time, log loss 0.399 (a coin flip is 0.693)

## How to use it

**With a spreadsheet, no code.** Copy the example spreadsheet from [the playground page](https://madlab.github.io/RaceRank/), clear the made-up results as its Read me says, fill in your own, and open it there.

**In your own code.** RaceRank is one small JavaScript file with no dependencies. It runs in browsers, Node, Deno and Cloudflare Workers. It only does the maths: you give it races, it gives back rankings, championships and awards. Reading spreadsheets is up to you (the playground's `web/sheets.js` is one way).

```bash
npm install github:MadLab/RaceRank
```

```js
import { compute } from "@madlab/racerank";
const races = [
  {date: "2026-03-07", class: "Buggy", finish: [["Ana", 1], ["Ben", 2], ["Cy", 3]], speed: [["Ben", 1], ["Ana", 2], ["Cy", 3]]},
  {date: "2026-03-14", class: "Buggy", finish: [["Ben", 1], ["Cy", 2], ["Ana", 3]]},
];
const out = compute(races, "2026-12-31");
console.log(out.rankings, out.championships, out.awards);
```

Or straight from a web page, with no install:

```html
<script type="module">
  import { compute } from "https://cdn.jsdelivr.net/gh/MadLab/RaceRank/js/racerank.js";
</script>
```

The races format is in [docs/format.md](docs/format.md). Every rule is a setting (see Changing the rules below). The pieces can also be used one by one: `Ranking`, `season`, `seasonForecast`, `winChance` and the rest.

**The Python version** (`racerank/`) gives the same results and is checked against the same test cases. It stays while older sites still use it and will be retired after that: new work goes into the JavaScript version.

## Changing the rules

Every number lives in [`racerank/rulesets/default.json`](racerank/rulesets/default.json): rating settings, championship points, award thresholds, prediction settings. A rule set of your own lists only what it changes:

```json
{"name": "My club", "championship": {"podium_bonus": [10, 6, 3], "max_counted": 8}}
```

Use it with `--rules my-club.json`, or `"rules": "my-club.json"` in the events file. `classic-points` (25, 18, 15...) comes included.

For a rule that's more than a number, pass your own function. For example, `championship.season(finals, place_points=my_points)` scores with your own points.

**Check a change before you keep it.** The prediction test replays every race and measures how well the ratings predicted each one:

```bash
python3 -m racerank.backtest my_results.csv
python3 -m racerank.backtest my_results.csv --rules my-club.json
```

Keep the rule set with the lower log loss. [docs/why.md](docs/why.md) explains why each rule is set the way it is.

## The method in short

- **A race becomes head-to-head games.** Every pilot is scored against every other pilot in the result, once for the speed order (best 3 laps in a row) and once for the finishing order.
- **Rating rounds:** one rating period is one week.
- **Field size:** bigger fields count more, but not in proportion. A result of n pilots is worth √(n − 1) games.
- **Age:** results lose half their weight every 4 years.
- **Newcomers** start at the class's current average.
- **The ranking list** shows a cautious score: rating − 3 × uncertainty − a small fade for each race missed. A pilot needs both a high rating and enough results.
- **Visitors** are rated one way: they never move the locals' ratings, and they get their own list.
- **Championships:**
  - 1 point per pilot beaten, plus 20, 10 or 5 for the podium, plus 1 for the fastest lap;
  - best half of the finals plus one count, at most 10;
  - ties broken as in Formula 1.
- **Season awards** come from each pilot's level that year, scored against every rival's rating right before each race.
- **Win chances** are pulled toward 50 % because raw chances ran overconfident. They're shown between 10 % and 90 %.

Full detail and the reasons: [docs/why.md](docs/why.md). Input format: [docs/format.md](docs/format.md).

## Tests

```bash
python3 -m unittest discover -s tests -t .
node js/test.mjs
```

They run on every push. `node js/test.mjs` checks that the JavaScript version gives the Python version's results on the cases in `tests/vectors/`. After changing a rule set or the Python code, run `python3 tools/sync.py` to rewrite `js/rulesets.js` and those cases, then make the JavaScript match.

To try the playground page locally:

```bash
mkdir -p _site && cp web/* _site/ && cp -r js examples _site/ && python3 -m http.server -d _site
```

## Please link back

If you use RaceRank on a site or in an app, please keep a link to [madlab.com](https://madlab.com) and to [this repository](https://github.com/MadLab/RaceRank), for example in the footer: "Rankings by RaceRank, made by MadLab". It isn't required, but it helps more people find RaceRank, use it and help improve it.

## Licence

Apache 2.0. See `LICENSE`. Copyright MadLab.

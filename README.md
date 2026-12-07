# RaceRank

RaceRank is an open-source JavaScript library and Node.js CLI for race rankings and championship scoring. Turn race results into leaderboards, season standings, title forecasts and awards. Use it for sim racing, RC cars, karting, car racing, FPV drones, running, cycling, swimming, or rowing. Racer ratings use [Glicko-2](https://github.com/MadLab/glicko2).

[Install the library or CLI](#how-to-use-it) · [Build a Formula 1 leaderboard from Jolpica results](docs/jolpica-f1.md)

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

RaceRank uses [`@madlab/glicko2`](https://github.com/MadLab/glicko2) for its Glicko-2 rating periods. Import RaceRank as `@madlab/racerank`. The Node.js CLI accepts CSV or JSON race results.

| Function or file | What it does |
|---|---|
| `Ranking`, `byClass`, `overall` | Ratings and ranking lists: per class, or one overall list for a whole discipline; visitors rated one way |
| `speedOrder`, `finishingOrder`, `practiceNight` | Turning timing into results: the speed order, the finishing order, practice nights |
| `readRaceDay`, `realLaps`, `missedLoops`, `checkMessage` | Reading a whole race day (every heat, main, leg and lap) into each class's results, with the things an organizer should check, each with a suggested answer |
| `season`, `finalsFromEvents`, `placePoints`, `counted` | Season championships: points, dropped results, tie-breaks |
| `seasonForecast` | Each pilot's chance of the title and the podium, mid-season |
| `seasonLevels`, `seasonAwards` | Driver of the Year, Overall Champion, Rookie of the Year, Most Improved |
| `winChance`, `shown` | The chance that one pilot finishes ahead of another |
| `backtest` | The prediction test: how well the ratings predict races they haven't seen |
| `compute` | Everything at once, JSON in and JSON out |
| `loadRules`, `rulesets/` | Every number RaceRank uses, in one file |
| `Player`, `update` | Standard Glicko-2, checked against the worked example in Glickman's paper (also as [its own library in 13 languages](https://github.com/MadLab/glicko2)) |
| `bin/racerank.mjs` | The command line: ranking lists, JSON out and the prediction test, from a JSON or CSV file |
| `tools/` | Making the rule sets file, a made-up club's results and the example spreadsheet |

RaceRank `0.2.0` installs from GitHub while npm publishing is pending. It pins the tested [Glicko-2 commit recorded in issue #1](https://github.com/MadLab/RaceRank/issues/1). Before an npm release, pin the exact public `@madlab/glicko2` version, update the lockfile, and repeat the parity, CLI, browser and clean-install checks.

## Example

`node examples/demo.mjs` runs everything on made-up races between invented pilots (`examples/sample_events.json`) and prints:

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
| 1  | Iris Calder       | 100    | 45 %  | 100 %  | 2            |
| 2  | Jonah Reyes       | 98     | 52 %  | 100 %  | 1            |
| 3  | Greta Holm        | 62     | 4 %   | 86 %   | 3            |
| 4  | Chloe Marsh       | 40     | 0 %   | 14 %   | 4            |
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
| 2023 | Greta Holm         | Greta Holm       | -                        | Hugo Brenner                |
| 2024 | Greta Holm         | Greta Holm       | -                        | Hugo Brenner, Ava Lindqvist |
| 2025 | Greta Holm         | Iris Calder      | Iris Calder, Jonah Reyes | Ava Lindqvist               |

**Next race:** Greta Holm finishes ahead of Iris Calder: 61 %

**Prediction test:** 1245 head-to-heads, favourite ahead 83 % of the time, log loss 0.399 (a coin flip is 0.693)

## How to use it

**With a spreadsheet, no code.** Copy the example spreadsheet from [the playground page](https://madlab.github.io/RaceRank/), clear the made-up results as its Read me says, fill in your own, and open it there.

**In your own code.** RaceRank runs in browsers, Node, Deno and Cloudflare Workers. It only does the maths: you give it races, it gives back rankings, championships and awards. Reading spreadsheets is up to you (the playground's `web/sheets.js` is one way).

```bash
npm install --save-exact github:MadLab/RaceRank#v0.2.0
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

For a browser build, run `npm ci` and `npm run build:playground`, then serve `_site/` over HTTP. The build copies the installed Glicko-2 module into the playground, where an import map resolves it locally. Pages deploys the same build. A page served from that directory can use the same imports:

```html
<script type="importmap">
  {"imports": {"@madlab/racerank": "./js/racerank.js", "@madlab/glicko2": "./js/glicko2.js"}}
</script>
<script type="module">
  import { compute } from "@madlab/racerank";
</script>
```

The races format is in [docs/format.md](docs/format.md). Every rule is a setting (see Changing the rules below). The pieces can also be used one by one: `Ranking`, `season`, `seasonForecast`, `winChance` and the rest.

For a complete integration, [turn Jolpica F1 results into a leaderboard](https://github.com/MadLab/RaceRank/blob/main/docs/jolpica-f1.md) and score how well the ratings predict later finishes.

**On the command line.** With Node 20 or newer, RaceRank reads a results file (the events JSON or a CSV, see [docs/format.md](docs/format.md)) and prints ranking lists as tables, everything as JSON, or the prediction test:

```bash
npx racerank rank my_results.csv --as-of 2025-12-31
npx racerank compute my_events.json --as-of 2025-12-31 > results.json
npx racerank backtest my_results.csv
```

`compute` writes one JSON document with the ranking lists, every season's championship table, the season awards and the rules used, so a site in any language can run it and read its output. Use `-` in place of the file name to read from standard input. `npx racerank --help` lists every option. In a copy of this repository, use `node bin/racerank.mjs` in place of `npx racerank`.

## Changing the rules

Every number lives in [`rulesets/default.json`](rulesets/default.json): rating settings, championship points, award thresholds, prediction settings. A rule set of your own lists only what it changes:

```json
{"name": "My club", "championship": {"podium_bonus": [10, 6, 3], "max_counted": 8}}
```

Use it with `--rules my-club.json`, or `"rules": "my-club.json"` in the events file. In code, pass the object itself: `compute(races, "2026-12-31", {championship: {max_counted: 8}})`. `classic-points` (25, 18, 15...) comes included.

For a rule that's more than a number, pass your own function. For example, `season(finals, visitors, rules, myPoints)` scores with your own points: `myPoints(place, field, rules)` gives the points for a place.

**Check a change before you keep it.** The prediction test replays every race and measures how well the ratings predicted each one:

```bash
npx racerank backtest my_results.csv
npx racerank backtest my_results.csv --rules my-club.json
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

## The maths in full

Every number below is a setting in [`rulesets/default.json`](rulesets/default.json); the values shown are the defaults. The rating update itself is standard Glicko-2, written out step by step in [the Glicko-2 library](https://github.com/MadLab/glicko2#the-maths-in-full). This section covers what RaceRank adds around it.

### 1. A race becomes weighted games

A race gives up to two orders: the speed order (best 3 laps in a row, ties broken by the best single lap) and the finishing order. In an order of $n$ pilots, every pilot plays every other pilot once, scoring 1 for finishing ahead, 0 behind and ½ for a tie. Each of those games has the weight

$$w = \frac{a \cdot k}{\sqrt{n - 1}}, \qquad a = 0.5^{\ t / 4}$$

where $t$ is the result's age in years on the ranking date, and $k$ is 1 for the finishing order and the speed order alike (both settings). So each pilot's games in one order add up to $a\sqrt{n-1}$ games, and a result loses half its weight every 4 years. Practice nights count with weight 1; in a practice night, a pilot in the slower half who drove fewer than a quarter of the median pilot's laps is left out.

### 2. Rating periods

One rating period is one week, starting on Monday. All of a week's games are rated together, against every opponent's rating from before that race. For every week a pilot doesn't race, their uncertainty grows as in Glicko-2:

$$\phi \leftarrow \min\left(\sqrt{\phi^2 + \sigma^2},\ \phi_{\max}\right), \qquad \phi_{\max} = 350/173.7178$$

The weights enter Glicko-2's sums for $v$ and $\Delta$ (each game's term multiplied by $w$), exactly as in the library's weighted games. Two guards keep a rating from blowing up: volatility is capped at $\sigma \le 0.15$, and a week whose games carry no information (a $v^{-1}$ of almost 0) counts as a week with no race.

### 3. Newcomers

A new pilot starts at the average rating of the class's pilots who raced in the last 52 weeks (1500 if there are none), with uncertainty 200 and volatility 0.06.

### 4. Visitors

A visitor's games are rated as usual for the visitor, but the locals' games are worked out with the visitors taken out of the order. So a visitor never moves a local's rating, and visitors get their own list.

### 5. The ranking score

$$\text{score} = r - 3\ \mathrm{RD} - \min(150,\ 3m)$$

where $r$ and $\mathrm{RD}$ are the rating and uncertainty on the ranking date (uncertainty grown for each week since the pilot last raced), and $m$ is the number of the class's races held since the pilot's last one.

### 6. Championship points

In a final of $n$ pilots, place $p$ earns

$$\text{points} = (n - p) + b_p + f$$

where $b_p$ is 20, 10 or 5 for the podium (0 otherwise) and $f$ is 1 for the fastest lap. A finals table such as 25, 18, 15... can be added on top. Finals with fewer than 3 pilots don't count. Of a season's $N$ finals, each pilot keeps their best $\min(N,\ \lfloor N/2 \rfloor + 1,\ 10)$. Ties go to the most wins, then the most second places and so on; then the better dropped results; and for two pilots still level, the one ahead in more of the finals they both raced.

### 7. The chance one pilot finishes ahead of another

With ratings $r_A, r_B$ and uncertainties $\mathrm{RD}_A, \mathrm{RD}_B$:

$$q = \frac{\ln 10}{400}, \qquad g = \frac{1}{\sqrt{1 + 3q^2(\mathrm{RD}_A^2 + \mathrm{RD}_B^2)/\pi^2}}, \qquad p_0 = \frac{1}{1 + 10^{-g(r_A - r_B)/400}}$$

Raw chances ran overconfident when tested on past races, so they're pulled toward 50 %, more so when either pilot is uncertain:

$$s = 1.1 + 0.6 \cdot \frac{\max(0,\ \max(\mathrm{RD}_A, \mathrm{RD}_B) - 60)}{100}, \qquad p = \frac{1}{1 + e^{-\mathrm{logit}(p_0)/s}}$$

The chance shown is $p$ as a whole percent, rounded toward 50 and kept between 10 % and 90 %.

### 8. The title forecast

The rest of the season is played out 1,500 times (with a fixed random seed, so every run gives the same numbers). In each remaining final, each pilot turns up with the share of the season's finals they've raced so far (at least 5 %). Each pilot who turns up gets a race performance of

$$r - 173.7178 \cdot \ln(-\ln U), \qquad U \sim \text{Uniform}(0,1)$$

that is, their rating plus Gumbel noise, which makes the chance of finishing ahead match a logistic curve. Places follow the performances, points follow section 6, and the best finals are kept as in the real table. The title chance is the share of runs a pilot wins; the podium chance is the share they finish in the top 3; the likely place is their median place.

### 9. Season awards

Each pilot's level for a year is a performance rating: the rating $L$ that makes their expected score equal their real score over all their games that year,

$$\sum_j w_j\  E(L, r_j) + E(L, \bar r) \cdot 1 = \sum_j w_j\  s_j + \tfrac12, \qquad E(L, r) = \frac{1}{1 + 10^{(r - L)/400}}$$

where $r_j$ is each rival's rating right before that race (from one replay of the whole history, with no aging), and the extra draw against the average rival $\bar r$ keeps a perfect season finite. $L$ is found by bisection.

- **Driver of the Year:** the highest level among pilots with at least 6 races that year (needs at least 3 such pilots).
- **Overall Champion:** the highest level among that year's class champions.
- **Rookie of the Year:** the highest level among pilots in their first 3 years and with fewer than 24 races before that year, who haven't won it before. Anyone within 50 points of the best also shares it, up to 3 winners.
- **Most Improved:** the biggest rise from the pilot's best earlier level (from a year with at least 6 races), not counting that year's Driver of the Year or rookies. Anyone within 50 points of the biggest rise shares it, up to 2 winners.

Ties go to the pilot with more races that year.

## Tests

```bash
npm install
npm test
```

They run on every push, on Node 20 and 22. They cover the maths, the command line, the tools and edge cases such as no results, one racer and ties.

`tests/vectors/` holds fixed expected results that the tests check (`node js/test.mjs` checks just those). They were written by an older Python version of RaceRank, now retired, so they can't be made again. If a deliberate change to the maths changes a result, update the file by hand and say why.

The rule sets live in `rulesets/*.json`. After changing one, run `node tools/sync.mjs` to rewrite `js/rulesets.js`; a test fails while it is out of date.

`node tools/make_club.mjs my_club.csv` makes up a club's results, and `node tools/make_template.mjs my_club.csv my_club.xlsx` turns them into a spreadsheet like the example (it needs `npm install` first). With no seed given, `make_club` gives the same rows as `examples/club_results.csv`. Don't write over that file or `examples/racerank-example.xlsx`: the tables above, the test cases and the playground use them.

To try the playground page locally:

```bash
mkdir -p _site && cp web/* _site/ && cp -r js examples _site/ && npx http-server _site
```

## Please link back

If you use RaceRank on a site or in an app, please keep a link to [madlab.com](https://madlab.com) and to [this repository](https://github.com/MadLab/RaceRank), for example in the footer: "Rankings by RaceRank, made by MadLab". It isn't required, but it helps more people find RaceRank, use it and help improve it.

## Licence

Apache 2.0. See `LICENSE`. Copyright MadLab.

# RaceRank

Ratings, championships and season awards for racing: RC cars, FPV drones, sim racing, or any sport where many people race at once. Built on [Glicko-2](http://www.glicko.net/glicko/glicko2.pdf).

Made by [MadLab](https://madlab.com). This repository holds only the method: the maths and the rules. It has no real race data; every name and result in it is made up.

## What it works out

| Module | What it does |
|---|---|
| `racerank/rating.py` | The ratings and the ranking list |
| `racerank/results.py` | Turning timing into results: the speed order and the finishing order |
| `racerank/championship.py` | Season championships: points, dropped results and tie-breaks |
| `racerank/awards.py` | Season awards: Driver of the Year, Overall Champion, Rookie of the Year, Most Improved |
| `racerank/predict.py` | The chance that one pilot finishes ahead of another |
| `racerank/glicko2.py` | Standard Glicko-2, checked against the worked example in Glickman's paper |

## Example

`python3 examples/demo.py` runs everything on made-up races between invented pilots (`examples/sample_events.json`) and prints:

**Ranking on 2025-12-31**

| #  | Pilot             | Score  | Rating | Uncertainty | Races |
|----|-------------------|--------|--------|-------------|-------|
| 1  | Greta Holm        | 1771.2 | 2010.6 | 79.8        | 47    |
| 2  | Iris Calder       | 1683.4 | 1904.9 | 73.8        | 13    |
| 3  | Jonah Reyes       | 1677.8 | 1916.2 | 78.5        | 12    |
| 4  | Hugo Brenner      | 1508.5 | 1724.6 | 72.0        | 48    |
| 5  | Chloe Marsh       | 1481.2 | 1681.8 | 66.9        | 54    |
| 6  | Ava Lindqvist     | 1328.6 | 1530.0 | 67.1        | 57    |
| 7  | Elena Brightwater | 1177.2 | 1390.9 | 71.2        | 48    |
| 8  | Bruno Okafor      | 1121.5 | 1330.3 | 69.6        | 55    |
| 9  | Dario Venn        | 808.8  | 1046.8 | 79.3        | 52    |
| 10 | Felix Ward        | 735.6  | 981.8  | 82.1        | 52    |

**Championship 2025: 15 finals, best 8 count**

| #  | Pilot             | Points | Finals | Wins | Podiums |
|----|-------------------|--------|--------|------|---------|
| 1  | Iris Calder       | 179    | 13     | 5    | 10      |
| 2  | Jonah Reyes       | 176    | 12     | 4    | 11      |
| 3  | Greta Holm        | 169    | 9      | 4    | 8       |
| 4  | Hugo Brenner      | 86     | 9      | 2    | 4       |
| 5  | Ava Lindqvist     | 79     | 13     | 0    | 5       |
| 6  | Chloe Marsh       | 67     | 14     | 0    | 5       |
| 7  | Bruno Okafor      | 38     | 13     | 0    | 2       |
| 8  | Elena Brightwater | 22     | 11     | 0    | 0       |
| 9  | Dario Venn        | 9      | 12     | 0    | 0       |
| 10 | Felix Ward        | 6      | 12     | 0    | 0       |

**Season awards**

| Year | Driver of the Year | Overall Champion | Rookie of the Year       | Most Improved               |
|------|--------------------|------------------|--------------------------|-----------------------------|
| 2022 | Greta Holm         | Chloe Marsh      | -                        | -                           |
| 2023 | Greta Holm         | Greta Holm       | Greta Holm               | Hugo Brenner                |
| 2024 | Greta Holm         | Greta Holm       | -                        | Hugo Brenner, Ava Lindqvist |
| 2025 | Greta Holm         | Iris Calder      | Jonah Reyes, Iris Calder | Ava Lindqvist               |

**Next race: Greta Holm finishes ahead of Iris Calder: 61 %**

## Ratings

**A race becomes head-to-head games.** Every pilot in a result is scored against every other pilot in it: 1 for finishing ahead, 0.5 for a tie, 0 for finishing behind. Each event gives two results per class:

- the **speed order**: each pilot's best 3 laps in a row, fastest first; pilots without 3 laps in a row follow, by their best single lap;
- the **finishing order**.

Both count together as one Glicko-2 rating period.

**One rating period is one week.** A week without racing doesn't change a pilot's rating. It only makes it less certain.

**Bigger fields count more, but not in proportion.** A result of n pilots is worth √(n − 1) games in all. A 10-pilot race counts as 3 games and a 37-pilot race as 6, so one huge race can't outweigh a season.

**Older results count less.** A result's weight halves every 4 years.

**Practice nights** can count less than races. By default they count the same.

**Safety limits.** Volatility is capped, so one freak result can't blow up a rating. A result whose outcome was already certain carries no information and counts as no race at all.

## The ranking list

The list shows a cautious score, not the rating itself:

```
score = rating − 3 × uncertainty − missed-race fade
```

- A pilot needs both a high rating and enough results to rank high. A newcomer's uncertainty is high, so they start low and climb as they race.
- **Missed-race fade:** a pilot loses 3 points for each race of the class held without them, up to 150. The list then reflects who is racing now. Coming back clears it at once.

## Results

- **Everyone who started gets a place.** A breakdown at any lap is a finish at the back of the race, by how far the pilot got.
- **Non-starters:** a pilot who raced at the event but didn't start the final goes after every starter, in the event's own order: grid slot, else qualifying, else fastest lap.
- **Who is left out:** only a pilot who never turned a lap.
- **For the rating only:**
  - a pilot who didn't start the final has no finishing result, only their speed;
  - groups fixed before the race, which pilots can't move between, are each their own result;
  - mains connected on the day (seeded by that day's speed, with bump-ups) stay one order.

## Championships

- **Points per final:**
  - 1 for every pilot beaten;
  - 20, 10 or 5 extra for 1st, 2nd or 3rd;
  - 1 for the fastest lap of the race.

  Beating a bigger field earns more on purpose, so series of very different sizes can be combined.
- **Which finals count:** each needs at least 3 pilots. Each pilot keeps their best half of the season's finals, plus one, and never more than 10.
- **Ties on points:**
  1. most wins, then most 2nd places, then 3rds and on down;
  2. for two pilots still level, who finished ahead more often on the dates both raced;
  3. then their best dropped result, then the next.
- **Visitors** never score but count in the field: a local 3rd behind two visitors scores 3rd place.

## Season awards

All four come from one number per pilot and year: the **season level**. It's the level that best explains that year's results, each race scored against every rival's rating right before it.

| Award | Rule |
|---|---|
| Driver of the Year | The best level of the year. Needs 6 races that year and at least 3 pilots who qualify. Never shared. |
| Overall Champion | Among that year's season champions, the best level. Never shared. |
| Rookie of the Year | Pilots in their first 3 years with fewer than 24 earlier races. Won once. Rookies within 50 points of the best share it, up to 3. |
| Most Improved | This year's level minus the pilot's best earlier full season, so only a level never reached before counts. Shared when the best two are within 50 points. |

## Predictions

The chance that one pilot finishes ahead of another comes from both pilots' ratings and uncertainties. It's then pulled toward 50 %, more when either pilot has few races, because raw chances ran overconfident when checked against real results. Shown chances are rounded toward 50 and kept between 10 % and 90 %.

## Use it

```bash
python3 -m racerank examples/sample_events.json --as-of 2025-12-31
python3 examples/demo.py
python3 -m unittest discover -s tests -t .
```

Events file format:

```json
{"settings": {"age_half_life_years": 4},
 "events": [{"date": "2025-01-11", "practice": false,
             "speed":  [["Ava Lindqvist", 1], ["Bruno Okafor", 2]],
             "finish": [["Bruno Okafor", 1], ["Ava Lindqvist", 2]]}]}
```

Places can be equal (a tie). `settings` and `speed` are optional. Every setting and its default is in `DEFAULTS` in `racerank/rating.py`.

## Licence

Apache 2.0. See `LICENSE`. Copyright MadLab.

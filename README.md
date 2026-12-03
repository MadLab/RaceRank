# RaceRank

Ratings for racing: RC cars, FPV drones, sim racing, or any sport where many people race at once. Built on [Glicko-2](http://www.glicko.net/glicko/glicko2.pdf).

This repository holds only the method: the maths and the rules. It has no real race data.

## How it works

**A race becomes head-to-head games.** Every pilot in a result is scored against every other pilot in it: 1 for finishing ahead, 0.5 for a tie, 0 for finishing behind. Each event gives two results per class:

- the **speed order**: each pilot's best laps, fastest first;
- the **finishing order**.

Both count together as one Glicko-2 rating period.

**One rating period is one week.** A week without racing doesn't change a pilot's rating. It only makes it less certain.

**Bigger fields count more, but not in proportion.** A result of n pilots is worth √(n − 1) games in all. A 10-pilot race counts as 3 games and a 37-pilot race as 6, so one huge race can't outweigh a season.

**Older results count less.** A result's weight halves every 4 years.

**Practice nights** can count less than races. By default they count the same.

**Safety limits.** Volatility is capped, so one freak result can't blow up a rating. A result whose outcome was already certain carries no information and counts as no race at all.

## The ranking list

The list doesn't show the rating itself. It shows a cautious score:

```
score = rating − 3 × uncertainty − missed-race fade
```

- A pilot needs both a high rating and enough results to rank high. A newcomer's uncertainty is high, so they start low and climb as they race.
- **Missed-race fade:** a pilot loses 3 points for each race of the class held without them, up to 150. The list then reflects who is racing now. Coming back clears it at once.

Every number above is a setting. See `DEFAULTS` in `racerank/rating.py`.

## Try it

```bash
python3 -m racerank examples/sample_events.json --as-of 2025-12-31
```

`examples/sample_events.json` holds made-up races between invented pilots. The input format is:

```json
{"settings": {"age_half_life_years": 4},
 "events": [{"date": "2025-01-11", "practice": false,
             "speed":  [["Pilot A", 1], ["Pilot B", 2]],
             "finish": [["Pilot B", 1], ["Pilot A", 2]]}]}
```

Places can be equal (a tie). `settings` and `speed` are optional.

Run the tests, including Glickman's worked example:

```bash
python3 -m unittest discover -s tests -t .
```

## Licence

Apache 2.0. See `LICENSE`.

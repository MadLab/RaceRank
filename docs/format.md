# Input format

## Workbook (Excel or Google Sheets)

The easiest way. Start from `examples/racerank-example.xlsx`, filled in with a made-up club; its Read me tab says how to clear it for your own club.

- **One tab per season and class**, named like `2026 Open`. The class is the tab's name without the year. Columns: `date`, `racer`, `finish`, and optionally `qualifying` and `fastest lap` (an `x`). One row per racer per race; blank rows are fine. The racer column can also be called `pilot`, `driver`, `rider`, `runner`, `athlete` or `name`.
- **Racers** tab (optional): `racer`, `visitor` (an `x` for racers from outside the club), `also written as` (other spellings of the name, comma-separated).
- **Settings** tab (optional): `setting`, `value`.
  - The club site: `club name`, `sport`, `language` (English or Spanish), `colour` (such as `#2a7de1`), `logo` (an https link to an image) and `web address` (lower-case letters, numbers and hyphens). The playground and RaceRank club sites read the same tab.
  - The maths: `rule set`, `as of`, or any single rule by its path, such as `championship.max_counted`.

The playground reads it (`readTabs` in `web/sheets.js`); the RaceRank package itself only takes races (below).

## Events file (JSON)

```json
{
  "rules": "classic-points",
  "visitors": ["Nico Varga"],
  "events": [
    {
      "date": "2025-01-11",
      "class": "Buggy",
      "practice": false,
      "speed":  [["Ava Lindqvist", 1], ["Bruno Okafor", 2], ["Chloe Marsh", 3]],
      "finish": [["Bruno Okafor", 1], ["Ava Lindqvist", 2], ["Chloe Marsh", 3]],
      "fastest": "Ava Lindqvist"
    }
  ]
}
```

| Field | Needed | What it is |
|---|---|---|
| `events` | yes | One entry per class per event. |
| `date` | yes | `YYYY-MM-DD`. |
| `finish` | yes, or `speed` | The finishing order: `[pilot, place]`, 1 for the winner. Equal places are a tie. |
| `speed` | no | The speed order, in the same form. |
| `class` | no | The category. Events with no class are one class. |
| `practice` | no | `true` for a practice night. |
| `fastest` | no | The pilot with the race's fastest lap, for the championship point. |
| `rules` | no | A rule set's name or file, or an object of changes. A file is looked for from the current folder, then next to the events file. |
| `visitors` | no | Pilots from outside the community. They're rated one way and never score championship points. |

Spell each pilot's name the same way every time: the name is the pilot.

## Race day (JSON, for `readRaceDay`)

Everything a timing site shows of one race day: every heat, main, leg and lap. `readRaceDay(day, rules)` turns it into each class's finishing order and speed order, ready for the events file above, plus a list of problems for an organizer to look at. It is the shape RacingRank's importer (`everything()`) reads off a timing site's pages.

```json
{
  "date": "2025-01-11",
  "name": "Club race 1",
  "track": "Example raceway",
  "practice": false,
  "entries": [{"racer": "Ava Lindqvist", "class": "Buggy", "number": "7", "transponder": "1234567"}],
  "races": [
    {
      "heading": "Buggy A-Main",
      "round": "Main Events",
      "rows": [
        {"place": "1", "racer": "Ava Lindqvist", "car": "1", "qual": "2", "result": "17/5:02.100", "top3": "52.310",
         "laps": [{"lap": 1, "time": "19.200"}, {"lap": 2, "time": "17.550"}]}
      ]
    }
  ],
  "finals": [
    {"class": "Buggy", "main": "A", "rows": [{"place": "1", "racer": "Ava Lindqvist", "points": "3"}]}
  ],
  "final_results": [
    {"place": "1", "racer": "Ava Lindqvist", "result": "[1] 17/5:02.100", "race": "A Main", "class": "Buggy"},
    {"place": "9", "racer": "Bruno Okafor", "result": "6/2:01.300", "race": "Qualified 9th", "class": "Buggy"}
  ],
  "fastest_laps_ranking": [{"place": "1", "racer": "Ava Lindqvist", "result": "3/52.310", "class": "Buggy"}]
}
```

| Field | Needed | What it is |
|---|---|---|
| `races` | yes | Every race of the day, in any order. |
| `races[].heading` | yes | The race's name. Its kind comes from the name, with the patterns in the rules' `reading.names`: `Buggy A-Main` (a main; `A1-Main`, `A2-Main` are legs of one main), `Buggy 1/2 (Odd)` or `Buggy 1/1 Final` (knockout rounds), `Buggy (Heat 1/3)` (a heat). Anything else is a practice or qualifying round. The class is the longest known class name the heading starts with (from `entries`, `finals` and the mains). |
| `races[].rows` | yes | One row per car: `racer`; `place`; `result` as `laps/time` (`17/5:02.1`, `[2] 40/30:44.274` with points, or `0`); `qual`, the starting spot; `car`, to tell apart two cars of one racer; `top3`, the timing site's own best 3 laps in a row; `laps`, each lap's time (`[{"lap", "time"}]`, or plain numbers). Times are seconds or `m:ss.sss`. |
| `races[].round` | no | The timing site's round name. |
| `races[].class` | no | The class, when the heading doesn't say. |
| `date` | no | `YYYY-MM-DD`; copied to the events. |
| `practice` | no | `true` for a practice night: a speed order only. |
| `entries` | no | Who entered which class. With it, a main shared by two classes is split by class, and a heat's racers are matched to their class. |
| `finals` | no | A points page for a main run in legs: `class`, `main` (the letter) and `rows` (`racer`, `points`) in the page's order. |
| `final_results` | no | The timing site's own final results of the day, per class, in its order: `racer`, `place`, `result`, `class`, and `race`, the race that placed them (`A Main`, `Final`, or `Qualified 9th` for a racer who made no main). Used to place racers who made no main (`reading.finish.final_results_page`). |
| `fastest_laps_ranking` | no | The timing site's own ranking of the class (`racer`, `result`, `class`), in its order: used only when a class has no lap times, and for racers who didn't start the main. |

Other fields are ignored. Every number and choice in the reading is in the rule set's `reading` section; `docs/why.md` says why each one is there.

## Spreadsheet (CSV)

One row per pilot per result, with a header row:

```csv
date,class,result,place,pilot
2025-01-11,Buggy,speed,1,Ava Lindqvist
2025-01-11,Buggy,finish,1,Bruno Okafor
```

`result` is `finish` or `speed`, or `fastest` for the pilot with the race's fastest lap (leave `place` blank). `class` can be left blank, or left out, for a single class. Optional columns: `event` (to tell apart two events of one class on the same day) and `practice` (`yes`/`no`). A name with a comma in it goes in quotes: `"Smith, Ana"`. See `examples/sample_results.csv`.

The command line reads both files:

```bash
node bin/racerank.mjs rank examples/sample_results.csv --as-of 2025-12-31
node bin/racerank.mjs compute examples/sample_events.json --as-of 2025-12-31 > results.json
```

It says which line or event is wrong when a file can't be read.

---

RaceRank is open source, made by [Robert Gentel](https://github.com/robertgentel) at [MadLab](https://madlab.com).

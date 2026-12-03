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

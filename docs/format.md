# Input format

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
| `rules` | no | A rule set's name or file, or a dict of changes. |
| `visitors` | no | Pilots from outside the community. They're rated one way and never score championship points. |

Spell each pilot's name the same way every time: the name is the pilot.

## Spreadsheet (CSV)

One row per pilot per result, with a header row:

```csv
date,class,result,place,pilot
2025-01-11,Buggy,speed,1,Ava Lindqvist
2025-01-11,Buggy,finish,1,Bruno Okafor
```

`result` is `finish` or `speed`, or `fastest` for the pilot with the race's fastest lap (leave `place` blank). Optional columns: `event` (to tell apart two events of one class on the same day) and `practice` (`yes`/`no`). See `examples/sample_results.csv`.

---

RaceRank is open source by [MadLab](https://madlab.com).

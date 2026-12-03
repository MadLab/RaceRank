"""Everything RaceRank works out, on made-up races between invented pilots.

    python3 examples/demo.py
"""
import json
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from racerank import Ranking, pair_games  # noqa: E402
from racerank import awards, championship, predict  # noqa: E402

data = json.load(open(os.path.join(os.path.dirname(__file__), "sample_events.json"), encoding="utf-8"))
events, today = data["events"], "2025-12-31"


def table(head, rows):
    w = [max(len(str(x)) for x in col) for col in zip(head, *rows)]
    line = lambda r: "| " + " | ".join(str(x).ljust(n) for x, n in zip(r, w)) + " |"  # noqa: E731
    print(line(head))
    print("|" + "|".join("-" * (n + 2) for n in w) + "|")
    for r in rows:
        print(line(r))
    print()


# 1. The ranking list
rk = Ranking().replay(events, today)
board = rk.leaderboard(today)
print(f"Ranking on {today}\n")
table(["#", "Pilot", "Score", "Rating", "Uncertainty", "Races"],
      [[i, r["pilot"], r["score"], r["rating"], r["uncertainty"], r["events"]] for i, r in enumerate(board, 1)])

# 2. A season championship
champions = {}
for year in sorted({e["date"][:4] for e in events}):
    fin = [{"order": [p for p, _ in sorted(e["finish"], key=lambda x: x[1])], "fastest": e.get("fastest")}
           for e in events if e["date"].startswith(year)]
    rows = championship.season(fin)
    champions[year] = [rows[0]["pilot"]]
    if year != "2025":
        continue
    print(f"Championship {year}: {len(fin)} finals, best {championship.counted(len(fin))} count\n")
    table(["#", "Pilot", "Points", "Finals", "Wins", "Podiums"],
          [[i, r["pilot"], r["points"], r["finals"], r["wins"], r["podiums"]] for i, r in enumerate(rows, 1)])

# 3. Season awards: each pilot's level per year, scored against rivals' ratings before each race
levels, races, games = {}, {}, {}
replay = Ranking()
for e in sorted(events, key=lambda e: e["date"]):
    y = e["date"][:4]
    before = {p: replay.players[p].rating for p in replay.players}
    for order in (e["speed"], e["finish"]):
        for p, gl in pair_games([tuple(x) for x in order], 1.0).items():
            games.setdefault(y, {}).setdefault(p, []).extend(
                (before.get(o, replay.cfg["starting_rating"]), s, w) for o, s, w in gl)
    for p, _ in e["finish"]:
        races.setdefault(p, {})[y] = races.setdefault(p, {}).get(y, 0) + 1
    replay.add_event(e, today)
for y, ps in games.items():
    levels[y] = {p: awards.performance(g) for p, g in ps.items()}
won = awards.season_awards(levels, races, champions)
print("Season awards\n")
table(["Year", "Driver of the Year", "Overall Champion", "Rookie of the Year", "Most Improved"],
      [[y, *[", ".join(won[y].get(k, [])) or "-" for k in ("driver_of_the_year", "overall_champion", "rookie_of_the_year", "most_improved")]]
       for y in sorted(won)])

# 4. Head to head
a, b = board[0], board[1]
p = predict.win_chance(a["rating"], a["uncertainty"], b["rating"], b["uncertainty"])
print(f"Next race: {a['pilot']} finishes ahead of {b['pilot']}: {predict.shown(p)} %")

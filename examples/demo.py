"""Everything RaceRank works out, on made-up races between invented pilots.

    python3 examples/demo.py
"""
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from racerank import Ranking, awards, championship, forecast, predict, report  # noqa: E402
from racerank.backtest import backtest  # noqa: E402
from racerank.io import read_events  # noqa: E402

data = read_events(os.path.join(os.path.dirname(__file__), "sample_events.json"))
events, visitors, today = data["events"], data["visitors"], "2025-12-31"

# 1. The ranking list, and the visitors' own
rk = Ranking(visitors=visitors).replay(events, today)
board = rk.leaderboard(today)
print(f"**Ranking on {today}**\n\n{report.ranking(board)}\n")
print(f"**Visitors**\n\n{report.ranking(rk.leaderboard(today, visitors=True))}\n")

# 2. The championship of each year
years = sorted({e["date"][:4] for e in events})
seasons = {y: championship.season(championship.finals_from_events(events, y), visitors) for y in years}
fin = championship.finals_from_events(events, "2025")
print(f"**Championship 2025:** {len(fin)} finals, best {championship.counted(len(fin))} count\n")
print(report.table(["#", "Pilot", "Points", "Finals", "Wins", "Podiums"],
                   [[i, r["pilot"], r["points"], r["finals"], r["wins"], r["podiums"]] for i, r in enumerate(seasons["2025"], 1)]) + "\n")

# 3. The forecast, halfway through 2025
half, mid = fin[:len(fin) // 2], events[[e["date"][:4] for e in events].index("2025") + len(fin) // 2 - 1]["date"]
so_far = championship.season(half, visitors)
ratings = {r["pilot"]: r["rating"] for r in Ranking(visitors=visitors).replay(events, mid).leaderboard(mid)}
fc = forecast.season_forecast(so_far, ratings, len(fin) - len(half), len(half))
print(f"**Forecast on {mid}:** {len(half)} finals run, {len(fin) - len(half)} to go\n")
print(report.table(["#", "Pilot", "Points", "Title", "Podium", "Likely place"],
                   [[i, r["pilot"], r["points"], f"{fc[r['pilot']]['title'] * 100:.0f} %", f"{fc[r['pilot']]['podium'] * 100:.0f} %",
                     fc[r["pilot"]]["likely_place"]] for i, r in enumerate(so_far, 1)]) + "\n")

# 4. Season awards
levels, races = awards.season_levels(events, visitors=visitors)
won = awards.season_awards(levels, races, {y: [s[0]["pilot"]] for y, s in seasons.items() if s})
keys = ("driver_of_the_year", "overall_champion", "rookie_of_the_year", "most_improved")
print("**Season awards**\n")
print(report.table(["Year", "Driver of the Year", "Overall Champion", "Rookie of the Year", "Most Improved"],
                   [[y, *[", ".join(won[y].get(k, [])) or None for k in keys]] for y in sorted(won)]) + "\n")

# 5. Head to head
a, b = board[0], board[1]
p = predict.win_chance(a["rating"], a["uncertainty"], b["rating"], b["uncertainty"])
print(f"**Next race:** {a['pilot']} finishes ahead of {b['pilot']}: {predict.shown(p)} %\n")

# 6. How well the ratings predict
t = backtest(events, visitors=visitors)
print(f"**Prediction test:** {t['pairs']} head-to-heads, favourite ahead {t['right_calls'] * 100:.0f} % of the time, "
      f"log loss {t['log_loss']:.3f} (a coin flip is 0.693)")

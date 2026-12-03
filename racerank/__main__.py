"""Rate a file of events and print the ranking list.

    python3 -m racerank examples/sample_events.json --as-of 2025-12-31
    python3 -m racerank examples/sample_results.csv --as-of 2025-12-31 --rules classic-points

The file is RaceRank's events JSON or a CSV (see racerank/io.py). With
classes in it, each class gets its own list; --overall rates them together.
"""
import argparse

from . import report
from .io import read_events
from .rating import by_class, overall


def main():
    ap = argparse.ArgumentParser(description="Rate a file of events and print the ranking list.")
    ap.add_argument("events", help="events JSON or CSV")
    ap.add_argument("--as-of", required=True, help="the date to rank on, YYYY-MM-DD")
    ap.add_argument("--rules", help="a rule set name or file (default: RaceRank default)")
    ap.add_argument("--overall", action="store_true", help="one list for every class together")
    ap.add_argument("--visitors", action="store_true", help="also print the visitors' own list")
    a = ap.parse_args()
    data = read_events(a.events)
    rules, vis = a.rules or data["rules"], data["visitors"]
    lists = {"overall": overall(data["events"], a.as_of, rules, vis)} if a.overall else by_class(data["events"], a.as_of, rules, vis)
    for name, rk in lists.items():
        for visitors in ((False, True) if a.visitors else (False,)):
            rows = rk.leaderboard(a.as_of, visitors)
            if not rows:
                continue
            print(f"\n**{name or 'Ranking'}{' (visitors)' if visitors else ''}**\n")
            print(report.ranking(rows))


if __name__ == "__main__":
    main()

"""Rate a file of events and print the ranking list.

    python3 -m racerank examples/sample_events.json --as-of 2025-06-30
"""
import argparse
import json

from .rating import Ranking


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("events", help="a JSON file: {\"settings\": {...} (optional), \"events\": [...]}")
    ap.add_argument("--as-of", required=True, help="the date to rank on, YYYY-MM-DD")
    a = ap.parse_args()
    data = json.load(open(a.events, encoding="utf-8"))
    rows = Ranking(data.get("settings")).replay(data["events"], a.as_of).leaderboard(a.as_of)
    print(f"{'#':>3}  {'pilot':<14}{'score':>8}{'rating':>9}{'uncert.':>9}{'events':>8}")
    for i, r in enumerate(rows, 1):
        print(f"{i:>3}  {r['pilot']:<14}{r['score']:>8.1f}{r['rating']:>9.1f}{r['uncertainty']:>9.1f}{r['events']:>8}")


if __name__ == "__main__":
    main()

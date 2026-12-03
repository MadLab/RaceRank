"""Everything at once, JSON in and JSON out, so any language can use RaceRank.

    python3 -m racerank.compute events.json --as-of 2025-12-31 > results.json
    cat events.json | python3 -m racerank.compute - --as-of 2025-12-31

Reads an events file (see docs/format.md) and writes one JSON document with
the ranking lists, every season's championship table, the season awards and
the settings used. A site in PHP, JavaScript or anything else runs this
command and reads its output.
"""
import argparse
import json
import sys

from . import awards, championship
from . import rules as RULES
from .io import read_events
from .rating import by_class, overall


def compute(events, as_of, rules=None, visitors=()):
    rules = RULES.load(rules)
    events = [e for e in events if e["date"] <= as_of]
    classes = sorted({e.get("class", "") for e in events})
    out = {"as_of": as_of, "rules": rules, "rankings": {}, "visitors": {}, "championships": {}, "awards": {}}
    for c, rk in by_class(events, as_of, rules, visitors).items():
        out["rankings"][c] = rk.leaderboard(as_of)
        out["visitors"][c] = rk.leaderboard(as_of, visitors=True)
    if len(classes) > 1:
        rk = overall(events, as_of, rules, visitors)
        out["rankings"]["overall"] = rk.leaderboard(as_of)
    champs = {}
    for c in classes:
        for y in sorted({e["date"][:4] for e in events if e.get("class", "") == c}):
            table = championship.season(championship.finals_from_events(events, y, c), visitors, rules)
            out["championships"].setdefault(c, {})[y] = table
            if table:
                champs.setdefault(y, []).append(table[0]["pilot"])
            for d in sorted({v for e in events if e.get("class", "") == c and e["date"].startswith(y) for v in e.get("divisions", {}).values()}):
                out["championships"].setdefault(f"{c} · {d}" if c else d, {})[y] = championship.season(
                    championship.finals_from_events(events, y, c, division=d), visitors, rules)
    levels, races = awards.season_levels(events, rules, visitors)
    out["awards"] = awards.season_awards(levels, races, champs, rules)
    return out


def main():
    ap = argparse.ArgumentParser(description="Everything at once, JSON in and JSON out.")
    ap.add_argument("events", help="an events JSON or CSV file, or - to read JSON from standard input")
    ap.add_argument("--as-of", required=True)
    ap.add_argument("--rules")
    a = ap.parse_args()
    if a.events == "-":
        d = json.load(sys.stdin)
        data = {"events": d["events"], "visitors": d.get("visitors", []), "rules": d.get("rules")}
    else:
        data = read_events(a.events)
    json.dump(compute(data["events"], a.as_of, a.rules or data["rules"], data["visitors"]), sys.stdout, indent=1, ensure_ascii=False)
    print()


if __name__ == "__main__":
    main()

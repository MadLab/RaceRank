"""The prediction test: how well do the ratings predict races they haven't seen?

Every event is replayed in date order. Before each one, the win chance of
every pair of pilots in its finishing order is worked out from the ratings
as they stood, and checked against what happened. Only pairs where both
pilots already had a result count. Three numbers come out:

- log loss: the main score, lower is better; it punishes confident misses;
- Brier score: the average squared miss, lower is better;
- right calls: how often the favourite finished ahead.

Use it to check a rule change: run the test with both rule sets and keep the
one with the lower log loss.

    python3 -m racerank.backtest examples/sample_events.json
    python3 -m racerank.backtest examples/sample_events.json --rules classic-points
"""
import argparse
import math

from . import predict
from .io import read_events
from .rating import Ranking


def backtest(events, rules=None, visitors=()):
    events = sorted(events, key=lambda e: e["date"])
    last = events[-1]["date"] if events else "2000-01-01"
    by_class, n, ll, brier, right = {}, 0, 0.0, 0.0, 0
    for ev in events:
        rk = by_class.setdefault(ev.get("class", ""), Ranking(rules, visitors))
        order = sorted(ev.get("finish") or [], key=lambda x: x[1])
        now = {p: rk.on(p, ev["date"], until_week_before=True) for p, _ in order if p in rk.players}
        for i, (a, pa) in enumerate(order):
            for b, pb in order[i + 1:]:
                if a in now and b in now and pa != pb:
                    p = predict.win_chance(now[a].rating, now[a].rd, now[b].rating, now[b].rd, rk.rules)
                    p = min(max(p, 1e-6), 1 - 1e-6)
                    n += 1
                    ll -= math.log(p)
                    brier += (1 - p) ** 2
                    right += p > 0.5
        rk.add_event(ev, last)
    return {"pairs": n, "log_loss": ll / n if n else None, "brier": brier / n if n else None, "right_calls": right / n if n else None}


def main():
    ap = argparse.ArgumentParser(description="How well the ratings predict races they haven't seen.")
    ap.add_argument("events")
    ap.add_argument("--rules", default=None, help="a rule set name or file (default: RaceRank default)")
    a = ap.parse_args()
    data = read_events(a.events)
    r = backtest(data["events"], a.rules or data["rules"], data["visitors"])
    if not r["pairs"]:
        print("No pairs to check yet.")
        return
    print(f"{r['pairs']} head-to-heads checked")
    print(f"log loss    {r['log_loss']:.4f}  (lower is better; a coin flip is 0.6931)")
    print(f"Brier score {r['brier']:.4f}  (lower is better; a coin flip is 0.2500)")
    print(f"right calls {r['right_calls'] * 100:.1f} %")


if __name__ == "__main__":
    main()

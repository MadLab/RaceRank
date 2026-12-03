"""Turning an event's timing into results.

Two orders come out of each class at an event:

- the speed order: each pilot's best 3 laps in a row over every session of
  the event, fastest first; pilots with no 3-lap run follow, by their best
  single lap. Three laps in a row guard against timing glitches; one lap is
  the fallback.
- the finishing order of the final.

Everyone who started gets a place. A breakdown at any lap is a finish at the
back of the race, by how far the pilot got. A pilot who raced at the event
but did not start the final is placed after every starter, in the event's
own order (their grid slot, else qualifying, else their fastest lap). Only a
pilot who never turned a lap is left out.

For the rating only, a pilot who did not start the final has no finishing
result (only their speed), and groups fixed before the race that pilots
cannot move between are each their own result. Mains connected on the day
(seeded by that day's speed, with bump-ups) stay one order.
"""


def speed_order(laps_by_pilot, run=3):
    """[(pilot, place)] from {pilot: [lap times in seconds, in the order driven, one list per session]}.

    Each pilot's best `run` laps in a row in any one session, fastest first;
    pilots without such a run follow, by their best single lap. Equal times
    share a place.
    """
    best_run, best_lap = {}, {}
    for pilot, sessions in laps_by_pilot.items():
        for laps in sessions:
            if laps:
                best_lap[pilot] = min(best_lap.get(pilot, float("inf")), min(laps))
            for i in range(len(laps) - run + 1):
                t = sum(laps[i:i + run])
                if t < best_run.get(pilot, float("inf")):
                    best_run[pilot] = t
    ranked = sorted(best_run, key=lambda p: best_run[p]) + sorted(
        (p for p in best_lap if p not in best_run), key=lambda p: best_lap[p])
    key = lambda p: (0, best_run[p]) if p in best_run else (1, best_lap[p])  # noqa: E731
    out = []
    for i, p in enumerate(ranked):
        place = out[-1][1] if i and key(p) == key(ranked[i - 1]) else i + 1
        out.append((p, place))
    return out


def finishing_order(starters, non_starters=()):
    """[(pilot, place)] for a final.

    starters: [(pilot, laps, time_s)] for everyone who started the final,
    breakdowns included: more laps first, then less time.
    non_starters: pilots who raced at the event but did not start the final,
    already in the event's own order; they go after every starter.
    """
    order = sorted(starters, key=lambda r: (-r[1], r[2]))
    out = [(p, i) for i, (p, _, _) in enumerate(order, 1)]
    seen = {p for p, _ in out}
    for p in non_starters:
        if p not in seen:
            seen.add(p)
            out.append((p, len(out) + 1))
    return out


def rated_groups(final, non_starters=(), groups=None):
    """The parts of a final that count for the rating.

    final: [(pilot, place)]. non_starters: pilots placed only because they did
    not start (left out here). groups: {pilot: group} for groups fixed before
    the race; each group is its own result. Without groups, one result.
    """
    rows = [(p, pl) for p, pl in final if p not in set(non_starters)]
    if not groups or len({groups.get(p) for p, _ in rows}) < 2:
        return [rows]
    out = {}
    for p, pl in rows:
        out.setdefault(groups.get(p), []).append((p, pl))
    return list(out.values())


def practice_night(laps_by_pilot, rules=None):
    """A practice night's result: (order [(pilot, place)], left_out [pilot]).

    Everyone with a timed lap is in it, by speed_order. For the rating, a pilot
    who ran very little (under short_run_share of the laps of the night's
    middle pilot) AND is in the bottom half of the list is left out: a slow
    time from someone who barely ran says nothing (a test, a shakedown), while
    a fast one still proves speed.
    """
    from . import rules as RULES
    pr = RULES.load(rules)
    order = speed_order(laps_by_pilot, pr["results"]["speed_run_laps"])
    total = {p: sum(len(s) for s in laps_by_pilot[p]) for p, _ in order}
    xs = sorted(total.values())
    if not xs:
        return order, []
    mid = xs[len(xs) // 2] if len(xs) % 2 else (xs[len(xs) // 2 - 1] + xs[len(xs) // 2]) / 2
    n = len(order)
    out = [p for i, (p, _) in enumerate(order, 1) if total[p] < pr["practice"]["short_run_share"] * mid and i > n / 2]
    return [(p, pl) for p, pl in order if p not in out], out

"""Season championships: points, dropped results and tie-breaks.

Points for each final: 1 for every pilot beaten, plus 20, 10 or 5 extra for
1st, 2nd or 3rd. Beating a bigger field earns more on purpose, so series of
very different sizes can be combined. One more point goes to the pilot with
the fastest lap time of the race (best 3 laps in a row where laps are timed).

A final counts only with at least 3 pilots in it.

Not every final counts: each pilot keeps their best half of the season's
finals, plus one, and never more than 10. A short season drops little; in a
very long one, a pilot who races 10 good finals can still fight for the title.

Ties on points, as in Formula 1: most wins, then most 2nd places, then 3rds
and on down. Two pilots still level: who finished ahead more often on the
dates both raced. Then their best dropped result, then the next.

Visitors (pilots from outside the community, when the caller marks them)
never score, but they count in the field: a local 3rd behind two visitors
scores 3rd place.
"""

from . import rules as RULES


def place_points(place, field, rules=None):
    """Points for a place (1 = winner) in a final of `field` pilots.

    The default: one per pilot beaten, plus the podium bonus. A rule set can
    instead give a fixed points table (25, 18, 15...), or mix both.
    """
    ch = RULES.load(rules)["championship"]
    table, pod = ch.get("points_table") or [], ch.get("podium_bonus") or []
    return (ch.get("per_pilot_beaten", 0) * (field - place) + (table[place - 1] if place <= len(table) else 0)
            + (pod[place - 1] if place <= len(pod) else 0))


def counted(finals, rules=None):
    """How many finals count for each pilot in a season of `finals` finals."""
    ch = RULES.load(rules)["championship"]
    n = finals if ch.get("counted") == "all" else finals // 2 + 1 if ch.get("counted") == "half_plus_one" else int(ch["counted"])
    return min(finals, n, ch.get("max_counted") or finals)


def season(finals, visitors=(), rules=None, place_points=place_points):
    """The season table, best first.

    finals: in date order, each {"order": [pilot, ...] (winner first),
    "fastest": pilot or None}. place_points: swap in your own scoring
    (place, field size, rules) -> points. Returns [{"pilot", "points", "finals",
    "wins", "podiums", "results": [points per final or None]}], with dropped
    results shown as negative numbers.
    """
    rules = RULES.load(rules)
    ch = rules["championship"]
    visitors = set(visitors)
    finals = [f for f in finals if len(dict.fromkeys(f["order"])) >= ch["min_field"]]
    at, places = {}, {}
    for i, f in enumerate(finals):
        full = list(dict.fromkeys(f["order"]))
        for p in full:
            if p in visitors:
                continue
            place = full.index(p) + 1
            pts = place_points(place, len(full), rules) + (ch.get("fastest_lap_point", 0) if f.get("fastest") == p else 0)
            at.setdefault(p, {})[i] = pts
            places.setdefault(p, [0] * len(full))
            if len(places[p]) < place:
                places[p] += [0] * (place - len(places[p]))
            places[p][place - 1] += 1
    keep = counted(len(finals), rules)
    rows = {}
    for p, mine in at.items():
        best = set(sorted(mine, key=lambda i: (-mine[i], i))[:keep])
        rows[p] = {"pilot": p, "points": sum(mine[i] for i in best), "finals": len(mine),
                   "wins": places[p][0], "podiums": sum(places[p][:3]),
                   "results": [None if i not in mine else (mine[i] if i in best else -mine[i]) for i in range(len(finals))]}
    width = max((len(v) for v in places.values()), default=0)
    countback = lambda p: [-x for x in places[p] + [0] * (width - len(places[p]))]  # noqa: E731
    dropped = lambda p: sorted((-abs(x) for x in rows[p]["results"] if x is not None and x < 0)) + [0]  # noqa: E731
    order = sorted(rows, key=lambda p: (-rows[p]["points"], countback(p), dropped(p)))
    level = lambda p: (rows[p]["points"], countback(p))  # noqa: E731
    j = 0
    while j < len(order):  # two pilots still level: who finished ahead more often when both raced
        g = [p for p in order[j:] if level(p) == level(order[j])]
        if len(g) == 2:
            a, b = g
            both = set(at[a]) & set(at[b])
            if sum(at[b][i] > at[a][i] for i in both) > sum(at[a][i] > at[b][i] for i in both):
                order[j], order[j + 1] = b, a
        j += len(g)
    return [rows[p] for p in order]


def finals_from_events(events, year, cls=None, practice=False, division=None):
    """The finals of one season (a year, and a class when events have them), in date order, for season().
    With a division, only that division's racers, in their order among themselves."""
    keep = lambda e, p: division is None or e.get("divisions", {}).get(p) == division  # noqa: E731
    return [{"order": [p for p, _ in sorted(e["finish"], key=lambda x: x[1]) if keep(e, p)],
             "fastest": e.get("fastest") if keep(e, e.get("fastest")) else None}
            for e in sorted(events, key=lambda e: e["date"])
            if e["date"].startswith(year) and e.get("finish") and (cls is None or e.get("class", "") == cls)
            and (practice or not e.get("practice"))]

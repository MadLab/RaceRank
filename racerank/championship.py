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

PODIUM = (20, 10, 5)
MIN_FIELD = 3
MAX_COUNTED = 10


def place_points(place, field, podium=PODIUM):
    """Points for a place (1 = winner) in a final of `field` pilots."""
    return (field - place) + (podium[place - 1] if place <= len(podium) else 0)


def counted(finals):
    """How many finals count for each pilot in a season of `finals` finals."""
    return min(finals, finals // 2 + 1, MAX_COUNTED)


def season(finals, visitors=(), podium=PODIUM):
    """The season table, best first.

    finals: in date order, each {"order": [pilot, ...] (winner first),
    "fastest": pilot or None}. Returns [{"pilot", "points", "finals",
    "wins", "podiums", "results": [points per final or None]}], with dropped
    results shown as negative numbers.
    """
    visitors = set(visitors)
    finals = [f for f in finals if len(dict.fromkeys(f["order"])) >= MIN_FIELD]
    at, places = {}, {}
    for i, f in enumerate(finals):
        full = list(dict.fromkeys(f["order"]))
        for p in full:
            if p in visitors:
                continue
            place = full.index(p) + 1
            pts = place_points(place, len(full), podium) + (1 if f.get("fastest") == p else 0)
            at.setdefault(p, {})[i] = pts
            places.setdefault(p, [0] * len(full))
            if len(places[p]) < place:
                places[p] += [0] * (place - len(places[p]))
            places[p][place - 1] += 1
    keep = counted(len(finals))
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

"""The season forecast: each pilot's chance of the title and the podium.

The rest of the season is played out many times. In each remaining race,
each pilot turns up as often as they have this season, and their result is
drawn from their rating (with the same spread the ratings assume), so a
stronger pilot usually but not always finishes ahead. Each simulated season
is scored with the championship's own rules, dropped results included, and
the forecast counts how often each pilot ends up champion or on the podium.
"""
import math
import random

from . import championship as C
from . import rules as RULES

SCALE = 173.7178


def season_forecast(standings, ratings, races_left, races_held, rules=None):
    """{pilot: {"title": chance, "podium": chance, "likely_place": place}}.

    standings: championship.season() rows for the season so far.
    ratings: {pilot: rating}; a pilot without one gets the lowest known.
    races_left / races_held: finals still to run / already run.
    """
    rules = RULES.load(rules)
    fc = rules["forecast"]
    rnd = random.Random(fc["seed"])
    pilots = [r["pilot"] for r in standings]
    if not pilots:
        return {}
    floor = min(ratings.values()) if ratings else rules["rating"]["starting_rating"]
    R = {p: ratings.get(p, floor) for p in pilots}
    turnout = {r["pilot"]: min(1.0, max(0.05, sum(x is not None for x in r["results"]) / max(1, races_held))) for r in standings}
    base = {r["pilot"]: [abs(x) for x in r["results"] if x is not None] for r in standings}
    keep = C.counted(races_held + races_left, rules)
    n = rules["forecast"]["simulations"]
    places = {p: [0] * (len(pilots) + 1) for p in pilots}
    for _ in range(n):
        got = {p: list(base[p]) for p in pilots}
        for _ in range(races_left):
            here = [p for p in pilots if rnd.random() < turnout[p]]
            # a draw from the logistic spread the ratings assume: Gumbel noise on each rating
            here.sort(key=lambda p: -(R[p] - SCALE * math.log(-math.log(rnd.random() or 1e-9))))
            for i, p in enumerate(here, 1):
                got[p].append(C.place_points(i, len(here), rules))
        total = {p: sum(sorted(got[p], reverse=True)[:keep]) for p in pilots}
        for i, p in enumerate(sorted(pilots, key=lambda p: (-total[p], pilots.index(p))), 1):
            places[p][i] += 1
    out = {}
    for p in pilots:
        cum, med = 0, 0
        for i in range(1, len(pilots) + 1):
            cum += places[p][i]
            if not med and cum >= n / 2:
                med = i
        out[p] = {"title": places[p][1] / n, "podium": sum(places[p][1:4]) / n, "likely_place": med}
    return out

"""Season awards from each pilot's level that year.

All awards come from one number per pilot and year: the season level. It is
the level that best explains that year's results, each race scored against
what every rival's rating was right before it (a standard performance
rating). One draw against a rival of the pilot's own average opposition is
added, so an unbeaten season still has a finite level.

- Driver of the Year: the best level of the year. Needs at least 6 races
  that year, and at least 3 pilots who qualify. Never shared.
- Overall Champion: among the pilots who won a season championship that
  year, the best level. A title, so the fastest pilot who skipped the finals
  doesn't win it. Never shared.
- Rookie of the Year: the best level among pilots in their first 3 years
  with fewer than 24 races before that season. Pilots already racing in the
  first year of the records can't win it: nobody can tell when they
  started. Nobody wins it twice. Rookies less than 50 points behind the
  best share it, up to 3.
- Most Improved: this year's level minus the pilot's best earlier full
  season (6+ races), so only a level never reached before counts, not a
  rebound. That year's Driver of the Year and Rookie of the Year are left
  out. Shared when the best two are under 50 points apart.
"""

from . import rules as RULES


def expected(r, ro):
    """The chance a pilot of level r finishes ahead of one of level ro."""
    return 1.0 / (1.0 + 10 ** ((ro - r) / 400.0))


def performance(games):
    """games: [(rival rating, score 1/0.5/0, weight)] -> the level that best explains them."""
    tw = sum(w for _, _, w in games)
    if tw <= 0:
        return None
    avg = sum(ro * w for ro, _, w in games) / tw
    gs = games + [(avg, 0.5, 1.0)]
    got = sum(s * w for _, s, w in gs)
    lo, hi = avg - 2000, avg + 2000
    for _ in range(60):
        mid = (lo + hi) / 2
        if sum(expected(mid, ro) * w for ro, _, w in gs) < got:
            lo = mid
        else:
            hi = mid
    return (lo + hi) / 2


def season_awards(levels, races, champions=None, rules=None):
    """The awards for every year.

    levels: {year: {pilot: level}} (from performance()).
    races: {pilot: {year: races that year}}.
    champions: {year: [pilots who won a season championship]}.
    Returns {year: {"driver_of_the_year": [...], "overall_champion": [...],
    "rookie_of_the_year": [...], "most_improved": [...]}} (winners only).
    """
    a = RULES.load(rules)["awards"]
    MIN_RACES, MIN_FIELD = a["min_races"], a["min_field"]
    ROOKIE_YEARS, ROOKIE_BEFORE, ROOKIE_SHARE, ROOKIE_MAX = a["rookie_years"], a["rookie_races_before"], a["rookie_share_points"], a["rookie_max_winners"]
    IMPROVED_SHARE, IMPROVED_MAX = a["improved_share_points"], a["improved_max_winners"]
    out, rookie_won, first = {}, set(), None
    start = min((min(ys) for ys in races.values() if ys), default=None)  # the first year of the records
    for y in sorted(levels):
        lv = levels[y]
        cands = [p for p in lv if races[p].get(y, 0) >= MIN_RACES]
        order = lambda ps: sorted(ps, key=lambda p: (-round(lv[p]), -races[p][y], p))  # noqa: E731
        res = {}
        if len(cands) >= MIN_FIELD:
            res["driver_of_the_year"] = order(cands)[:1]
            ch = order([p for p in cands if p in set((champions or {}).get(y, ()))])
            if ch:
                res["overall_champion"] = ch[:1]
            first = first or y
        before = {p: sum(n for yy, n in races[p].items() if yy < y) for p in cands}
        rk = [p for p in cands if p not in rookie_won and before[p] < ROOKIE_BEFORE
              and int(y) - int(min(races[p])) < ROOKIE_YEARS and min(races[p]) != start]
        if first and y > first and rk:  # from the year after the first Driver of the Year: before that, nobody can tell who is new
            ro = order(rk)
            res["rookie_of_the_year"] = [p for p in ro if round(lv[ro[0]]) - round(lv[p]) < ROOKIE_SHARE][:ROOKIE_MAX]
            rookie_won.update(res["rookie_of_the_year"])
        taken = set(res.get("driver_of_the_year", [])) | set(res.get("rookie_of_the_year", []))
        gains = {}
        for p in cands:
            past = [levels[yy][p] for yy, n in races[p].items() if yy < y and n >= MIN_RACES and p in levels.get(yy, {})]
            if past and p not in taken and round(lv[p]) - round(max(past)) > 0:
                gains[p] = round(lv[p]) - round(max(past))
        if gains:
            best = sorted(gains, key=lambda p: (-gains[p], -round(lv[p]), p))
            res["most_improved"] = [p for p in best[:IMPROVED_MAX] if gains[best[0]] - gains[p] < IMPROVED_SHARE]
        out[y] = res
    return out


def season_levels(events, rules=None, visitors=()):
    """({year: {pilot: level}}, {pilot: {year: races}}) from events: every result scored against
    each rival's rating right before it, from one replay of the whole history (no aging)."""
    from .rating import Ranking, pair_games
    rk = Ranking(RULES.merge(RULES.load(rules), {"rating": {"age_half_life_years": None}}), visitors)
    games, races = {}, {}
    for e in sorted(events, key=lambda e: e["date"]):
        y = e["date"][:4]
        before = {p: q.rating for p, q in rk.players.items()}
        for order in (e.get("speed") or [], e.get("finish") or []):
            for p, gl in pair_games([tuple(x) for x in order], 1.0).items():
                if p not in rk.visitors:
                    games.setdefault(y, {}).setdefault(p, []).extend(
                        (before.get(o, rk.cfg["starting_rating"]), s, w) for o, s, w in gl)
        for p in {x[0] for x in (e.get("finish") or e.get("speed") or [])}:
            mine = races.setdefault(p, {})
            mine[y] = mine.get(y, 0) + 1
        rk.add_event(e, e["date"])
    return {y: {p: performance(g) for p, g in ps.items()} for y, ps in games.items()}, races

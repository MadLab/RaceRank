"""RaceRank: ratings for racing, built on Glicko-2.

A race is not a game between two players. RaceRank turns each result into
head-to-head games: every pilot in a result is scored against every other
pilot in it (win 1, tie 0.5, loss 0). An event gives two results per class:

- the speed order (best laps, fastest first), and
- the finishing order.

Both are applied together as one Glicko-2 rating period. One rating period is
one calendar week (weeks start on Monday); a week without racing only makes a
pilot's rating less certain.

The rules on top of standard Glicko-2, each a setting in DEFAULTS:

- Bigger fields count more, but not in proportion: a result of n pilots is
  worth sqrt(n - 1) games in all (each head-to-head weighs 1 / sqrt(n - 1)).
- Older results count less: a result's weight halves every
  age_half_life_years, measured to the date the ranking is worked out.
- Practice nights can count less than races (practice_weight).
- Volatility is capped (max_volatility) so a freak result cannot blow up a
  rating.
- A result whose outcome was already certain carries no information and is
  treated as no race at all.

The ranking list does not show the rating itself. It shows a cautious score:

    score = rating - leaderboard_rd_multiplier x uncertainty - missed-race fade

so a pilot needs both a high rating and enough results to rank high, and a
pilot loses a few points for each race of the class held without them, up to
a cap.
"""
import datetime as dt

from . import glicko2 as G

DEFAULTS = {
    "starting_rating": 1500.0,
    "starting_rd": 200.0,
    "starting_volatility": 0.06,
    "tau": 0.5,
    "max_rd": 350.0,
    "max_volatility": 0.15,
    "speed_weight": 1.0,          # how much the speed order counts next to the finishing order
    "practice_weight": 1.0,       # a practice night's weight next to a race's
    "age_half_life_years": 4.0,   # None: results never age
    "leaderboard_rd_multiplier": 3.0,
    "missed_race_fade": {"points_per_race": 3.0, "max_points": 150.0},  # None: no fade
}


def week(date):
    """The rating period of a date (ISO string): weeks start on Monday."""
    return (dt.date.fromisoformat(date).toordinal() - 1) // 7


def field_weight(n):
    """Each head-to-head's weight in a result of n pilots: the result adds up to sqrt(n - 1) games."""
    return 1.0 if n < 2 else 1.0 / (n - 1) ** 0.5


def pair_games(order, weight):
    """{pilot: [(opponent, score, weight)]} for one order.

    order: a list of (pilot, place); equal places are a tie. A pilot listed
    twice keeps their better place.
    """
    best = {}
    for pilot, place in order:
        if pilot not in best or place < best[pilot]:
            best[pilot] = place
    w = weight * field_weight(len(best))
    out = {}
    for a, pa in best.items():
        for b, pb in best.items():
            if a != b:
                s = 1.0 if pa < pb else 0.0 if pa > pb else 0.5
                out.setdefault(a, []).append((b, s, w))
    return out


def safe_update(p, games, cfg):
    """A Glicko-2 rating period that cannot blow up.

    Exactly the published update, except: a result that carried no
    information (variance zero) counts as a week without racing, and the new
    volatility is capped at max_volatility (steps 6 and 7 are then redone
    with the capped value).
    """
    if not games:
        return G.update(p, games, tau=cfg["tau"], max_rd=cfg["max_rd"])
    v_inv, delta_sum = 0.0, 0.0
    for mu_j, phi_j, s, w in games:
        gj = G.g(phi_j)
        e = G.expected(p.mu, mu_j, phi_j)
        v_inv += w * gj * gj * e * (1.0 - e)
        delta_sum += w * gj * (s - e)
    if not v_inv > 1e-12:
        q = p.copy()
        G.idle(q, cfg["max_rd"])
        return q
    cap = cfg.get("max_volatility")
    try:
        q = G.update(p, games, tau=cfg["tau"], max_rd=cfg["max_rd"])
        ok = all(x == x and abs(x) != float("inf") for x in (q.mu, q.phi, q.sigma))
    except (ZeroDivisionError, OverflowError, ValueError):
        q, ok = None, False
    if ok and not (cap and q.sigma > cap):
        return q
    sigma = min(q.sigma, cap) if ok else min(p.sigma, cap or p.sigma)
    phi_star = (p.phi ** 2 + sigma ** 2) ** 0.5
    phi_new = 1.0 / (1.0 / phi_star ** 2 + v_inv) ** 0.5
    r = G.Player.__new__(G.Player)
    r.mu, r.phi, r.sigma = p.mu + phi_new ** 2 * delta_sum, min(phi_new, cfg["max_rd"] / G.SCALE), sigma
    return r


class Ranking:
    """The ratings of one class, built by replaying its events in date order."""

    def __init__(self, settings=None):
        self.cfg = {**DEFAULTS, **(settings or {})}
        self.players = {}     # pilot -> glicko2.Player
        self.last_week = {}   # pilot -> rating period of their last event
        self.last_date = {}
        self.events = {}      # pilot -> events with a counted result
        self.races_held = 0   # events of the class so far
        self.race_at = {}     # pilot -> races_held at their last event

    def replay(self, events, as_of):
        """Rate every event up to as_of (ISO date), oldest first.

        Each event: {"date": "YYYY-MM-DD", "practice": bool (optional),
        "speed": [[pilot, place], ...] (optional), "finish": [[pilot, place], ...]}.
        """
        for ev in sorted(events, key=lambda e: e["date"]):
            if ev["date"] <= as_of:
                self.add_event(ev, as_of)
        return self

    def add_event(self, ev, as_of):
        cfg, w = self.cfg, week(ev["date"])
        weight = cfg["practice_weight"] if ev.get("practice") else 1.0
        hl = cfg.get("age_half_life_years")
        if hl:
            age = (dt.date.fromisoformat(as_of) - dt.date.fromisoformat(ev["date"])).days / 365.25
            weight *= 0.5 ** (max(0.0, age) / hl)
        games = {}
        for order, ow in ((ev.get("speed") or [], cfg["speed_weight"]), (ev.get("finish") or [], 1.0)):
            for pilot, gl in pair_games([tuple(x) for x in order], weight * ow).items():
                games.setdefault(pilot, []).extend(gl)
        self.races_held += 1
        for pilot in games:  # bring everyone to this week: newcomers start fresh, the rest grow uncertain for weeks away
            if pilot not in self.players:
                self.players[pilot] = G.Player(cfg["starting_rating"], cfg["starting_rd"], cfg["starting_volatility"])
            else:
                for _ in range(max(0, w - self.last_week[pilot] - 1)):
                    G.idle(self.players[pilot], cfg["max_rd"])
        before = {p: self.players[p].copy() for p in games}  # everyone is rated against the others' ratings before the event
        for pilot, gl in games.items():
            self.players[pilot] = safe_update(before[pilot], [(before[o].mu, before[o].phi, s, wt) for o, s, wt in gl], cfg)
            self.last_week[pilot], self.last_date[pilot] = w, ev["date"]
            self.events[pilot] = self.events.get(pilot, 0) + 1
            self.race_at[pilot] = self.races_held

    def leaderboard(self, as_of):
        """The ranking list on as_of, best score first."""
        cfg, w, rows = self.cfg, week(as_of), []
        for pilot, p in self.players.items():
            q = p.copy()
            for _ in range(max(0, w - self.last_week[pilot])):
                G.idle(q, cfg["max_rd"])
            fade = 0.0
            mr = cfg.get("missed_race_fade")
            if mr:
                fade = min(mr["max_points"], mr["points_per_race"] * (self.races_held - self.race_at[pilot]))
            score = q.rating - cfg["leaderboard_rd_multiplier"] * q.rd - fade
            rows.append({"pilot": pilot, "score": round(score, 1), "rating": round(q.rating, 1), "uncertainty": round(q.rd, 1),
                         "events": self.events[pilot], "last_raced": self.last_date[pilot], "missed_race_fade": fade})
        rows.sort(key=lambda r: -r["score"])
        return rows

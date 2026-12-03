"""RaceRank: ratings, rankings, championships and season awards for racing, built on Glicko-2."""
from .rating import DEFAULTS, Ranking, by_class, overall, pair_games, field_weight, safe_update, week  # noqa: F401
from . import rules  # noqa: F401

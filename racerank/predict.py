"""The chance that one pilot finishes ahead of another.

From both pilots' ratings and uncertainties (Glicko-2's expected score with
both uncertainties combined), then pulled toward 50 %: raw chances ran
overconfident when checked against real results, and more so for pilots with
few races. The more uncertain of the two, the stronger the pull; there is
always a little.

Shown to people rounded toward 50 and never past 10 % or 90 %.
"""
import math


def win_chance(rating_a, rd_a, rating_b, rd_b):
    """The chance that pilot A finishes ahead of pilot B (0 to 1)."""
    q = math.log(10) / 400
    g = 1 / math.sqrt(1 + 3 * q * q * (rd_a ** 2 + rd_b ** 2) / math.pi ** 2)
    p0 = 1 / (1 + 10 ** (-g * (rating_a - rating_b) / 400))
    doubt = max(rd_a, rd_b)
    s = 1.1 + 0.6 * max(0, doubt - 60) / 100
    return 1 / (1 + math.exp(-math.log(p0 / (1 - p0)) / s))


def shown(p):
    """The chance as shown: a whole percent rounded toward 50, kept between 10 and 90."""
    v = p * 100
    v = math.floor(v) if v >= 50 else math.ceil(v)
    return min(90, max(10, v))

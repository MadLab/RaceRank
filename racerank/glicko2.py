"""Standard Glicko-2, as published by Mark Glickman:
http://www.glicko.net/glicko/glicko2.pdf

Only one extension: each game can carry a weight (used for qualifying
matchups). With every weight at 1.0 this is exactly the published method.
"""
import math

SCALE = 173.7178


class Player:
    __slots__ = ("mu", "phi", "sigma")

    def __init__(self, rating=1500.0, rd=350.0, sigma=0.06):
        self.mu = (rating - 1500.0) / SCALE
        self.phi = rd / SCALE
        self.sigma = sigma

    @property
    def rating(self):
        return self.mu * SCALE + 1500.0

    @property
    def rd(self):
        return self.phi * SCALE

    def copy(self):
        p = Player.__new__(Player)
        p.mu, p.phi, p.sigma = self.mu, self.phi, self.sigma
        return p


def g(phi):
    return 1.0 / math.sqrt(1.0 + 3.0 * phi * phi / (math.pi ** 2))


def expected(mu, mu_j, phi_j):
    return 1.0 / (1.0 + math.exp(-g(phi_j) * (mu - mu_j)))


def idle(p, max_rd=350.0, extra=0.0):
    """One rating period with no games: uncertainty grows (step 6 only).
    extra adds a fixed growth per period on top (Glicko-1's "c"), in the
    Glicko-2 scale, so time away weighs more than volatility alone gives."""
    p.phi = min(math.sqrt(p.phi ** 2 + p.sigma ** 2 + extra ** 2), max_rd / SCALE)


def update(p, games, tau=0.5, max_rd=350.0, eps=1e-6):
    """Apply one rating period.

    games: list of (opponent_mu, opponent_phi, score, weight), with the
    opponents' values taken from before the period. score is 1, 0.5 or 0.
    Returns a new Player; p is not changed.
    """
    if not games:
        q = p.copy()
        idle(q, max_rd)
        return q

    v_inv, delta_sum = 0.0, 0.0
    for mu_j, phi_j, s, w in games:
        gj = g(phi_j)
        e = expected(p.mu, mu_j, phi_j)
        v_inv += w * gj * gj * e * (1.0 - e)
        delta_sum += w * gj * (s - e)
    v = 1.0 / v_inv
    delta = v * delta_sum

    # Step 5: new volatility, Illinois algorithm as in the paper
    a = math.log(p.sigma ** 2)
    phi2 = p.phi ** 2

    def f(x):
        ex = math.exp(x)
        d = phi2 + v + ex
        return ex * (delta ** 2 - phi2 - v - ex) / (2.0 * d * d) - (x - a) / (tau ** 2)

    A = a
    if delta ** 2 > phi2 + v:
        B = math.log(delta ** 2 - phi2 - v)
    else:
        k = 1
        while f(a - k * tau) < 0:
            k += 1
        B = a - k * tau
    fA, fB = f(A), f(B)
    while abs(B - A) > eps:
        C = A + (A - B) * fA / (fB - fA)
        fC = f(C)
        if fC * fB <= 0:
            A, fA = B, fB
        else:
            fA /= 2.0
        B, fB = C, fC
    sigma_new = math.exp(A / 2.0)

    # Steps 6 and 7
    phi_star = math.sqrt(phi2 + sigma_new ** 2)
    phi_new = 1.0 / math.sqrt(1.0 / phi_star ** 2 + 1.0 / v)
    mu_new = p.mu + phi_new ** 2 * delta_sum

    q = Player.__new__(Player)
    q.mu, q.phi, q.sigma = mu_new, min(phi_new, max_rd / SCALE), sigma_new
    return q


def _check_paper_example():
    """The worked example in Glickman's paper must give 1464.06 / 151.52 / 0.05999."""
    p = Player(1500, 200, 0.06)
    opp = [(Player(1400, 30), 1), (Player(1550, 100), 0), (Player(1700, 300), 0)]
    q = update(p, [(o.mu, o.phi, s, 1.0) for o, s in opp], tau=0.5)
    assert abs(q.rating - 1464.06) < 0.01, q.rating
    assert abs(q.rd - 151.52) < 0.01, q.rd
    assert abs(q.sigma - 0.05999) < 0.00001, q.sigma
    return q


if __name__ == "__main__":
    q = _check_paper_example()
    print(f"paper example OK: rating {q.rating:.2f}, RD {q.rd:.2f}, volatility {q.sigma:.5f}")

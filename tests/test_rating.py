import unittest

from racerank import glicko2 as G
from racerank import Ranking, field_weight, pair_games


class TestRating(unittest.TestCase):
    def test_glicko2_paper_example(self):
        G._check_paper_example()

    def test_field_weight(self):
        self.assertEqual(field_weight(2), 1.0)
        self.assertAlmostEqual(field_weight(10) * 9, 3.0)  # a 10-pilot result is worth 3 games in all

    def test_pair_games_tie_and_duplicate(self):
        g = pair_games([("A", 1), ("B", 2), ("B", 3), ("C", 2)], 1.0)
        self.assertEqual(len(g["A"]), 2)  # B counted once, at its better place
        self.assertIn(("C", 0.5, 1 / 2 ** 0.5), g["B"])

    def test_winner_ranks_first(self):
        ev = [{"date": "2025-01-0%d" % d, "finish": [["A", 1], ["B", 2], ["C", 3]]} for d in (6, 7, 8)]
        rows = Ranking().replay(ev, "2025-01-31").leaderboard("2025-01-31")
        self.assertEqual([r["pilot"] for r in rows], ["A", "B", "C"])


if __name__ == "__main__":
    unittest.main()

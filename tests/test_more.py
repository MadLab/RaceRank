import unittest

from racerank import Ranking, rules
from racerank import championship as C
from racerank.backtest import backtest
from racerank.compute import compute
from racerank.forecast import season_forecast
from racerank.io import read_csv
from racerank.results import practice_night

EV = [{"date": "2025-01-%02d" % d, "finish": [["A", 1], ["B", 2], ["C", 3], ["V", 4]]} for d in (4, 11, 18, 25)]


class TestRules(unittest.TestCase):
    def test_changes_laid_over_default(self):
        r = rules.load({"championship": {"max_counted": 8}})
        self.assertEqual(r["championship"]["max_counted"], 8)
        self.assertEqual(r["championship"]["podium_bonus"], [20, 10, 5])

    def test_classic_points(self):
        self.assertEqual(C.place_points(1, 10, "classic-points"), 25)
        self.assertEqual(C.place_points(11, 12, "classic-points"), 0)
        self.assertEqual(C.counted(12, "classic-points"), 10)  # all count, up to the default cap of 10


class TestVisitors(unittest.TestCase):
    def test_visitor_never_moves_locals(self):
        with_v = Ranking(visitors={"V"}).replay(EV, "2025-01-31").leaderboard("2025-01-31")
        without = Ranking().replay([{**e, "finish": e["finish"][:3]} for e in EV], "2025-01-31").leaderboard("2025-01-31")
        self.assertEqual([(r["pilot"], r["rating"]) for r in with_v], [(r["pilot"], r["rating"]) for r in without])

    def test_visitor_never_scores(self):
        rows = C.season([{"order": [p for p, _ in e["finish"]]} for e in EV], visitors={"V"})
        self.assertNotIn("V", [r["pilot"] for r in rows])


class TestOthers(unittest.TestCase):
    def test_practice_short_slow_run_left_out(self):
        order, out = practice_night({"A": [[10] * 20], "B": [[11] * 20], "C": [[12] * 20], "D": [[13, 13, 13]]})
        self.assertEqual(out, ["D"])
        self.assertEqual([p for p, _ in order], ["A", "B", "C"])

    def test_forecast_sums_to_one(self):
        so_far = C.season([{"order": ["A", "B", "C"]}] * 2)
        fc = season_forecast(so_far, {"A": 1700, "B": 1500, "C": 1400}, 3, 2)
        self.assertAlmostEqual(sum(x["title"] for x in fc.values()), 1.0)

    def test_backtest_and_compute_run(self):
        self.assertGreater(backtest(EV)["pairs"], 0)
        out = compute(EV, "2025-01-31")
        self.assertEqual(out["championships"][""]["2025"][0]["pilot"], "A")

    def test_csv(self):
        ev = read_csv("examples/sample_results.csv")
        self.assertTrue(ev and ev[0]["finish"] and ev[0]["class"] == "Buggy")


if __name__ == "__main__":
    unittest.main()

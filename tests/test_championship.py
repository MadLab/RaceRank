import unittest

from racerank import championship as C
from racerank.results import finishing_order, speed_order


class TestChampionship(unittest.TestCase):
    def test_points(self):
        self.assertEqual(C.place_points(1, 10), 29)  # 9 beaten + 20
        self.assertEqual(C.place_points(4, 10), 6)

    def test_counted(self):
        self.assertEqual([C.counted(n) for n in (1, 4, 9, 30)], [1, 3, 5, 10])

    def test_small_final_left_out_and_visitor(self):
        rows = C.season([{"order": ["V", "A", "B"]}, {"order": ["A", "B"]}], visitors={"V"})
        self.assertEqual(rows[0]["pilot"], "A")
        self.assertEqual(rows[0]["finals"], 1)
        self.assertEqual(rows[0]["points"], 1 + 10)  # 2nd of 3: one beaten, plus 10


class TestResults(unittest.TestCase):
    def test_speed_order(self):
        o = speed_order({"A": [[10, 10, 10]], "B": [[9, 11, 9, 11]], "C": [[8]]})
        self.assertEqual(o, [("B", 1), ("A", 2), ("C", 3)])  # B: 9+11+9 = 29 beats A's 30; C has one lap only, so comes last

    def test_finishing_order(self):
        o = finishing_order([("A", 10, 300), ("B", 10, 290), ("C", 4, 120)], ["D"])
        self.assertEqual(o, [("B", 1), ("A", 2), ("C", 3), ("D", 4)])


if __name__ == "__main__":
    unittest.main()

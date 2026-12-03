"""Writes examples/club_results.csv: a made-up club's three seasons, one row per pilot per race.

    python3 tools/make_club.py

Every name and result is invented. The 2026 season stops after 14 of its 16 race days,
so the forecast has something to forecast.
"""
import csv
import datetime
import os
import random

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
rng = random.Random(2026)

# pilot: (skill in 2024, change by 2026, chance of turning up)
OPEN = {"Ava Lindqvist": (62, 0, .85), "Bruno Okafor": (48, 2, .8), "Chloe Marsh": (69, 2, .9), "Dario Venn": (35, 0, .75),
         "Elena Brightwater": (55, 4, .8), "Felix Ward": (30, 1, .7), "Greta Holm": (71, -4, .85), "Hugo Brenner": (50, 16, .9)}
MASTERS = {"Ava Lindqvist": (58, 0, .6), "Greta Holm": (60, 0, .55), "Jonah Reyes": (61, 3, .85), "Kai Moreno": (52, 0, .8),
           "Lena Fischer": (64, -4, .85), "Milo Grant": (40, 6, .75), "Nora Pike": (45, 0, .7)}
NEWCOMER = ("Open", "Iris Calder", 68, .9)        # first race in 2026
VISITOR = ("Open", "Nico Varga", 80, {3, 7})     # visits two race days in 2026


def race_days(year, n):
    d = datetime.date(year, 1, 20)
    while d.weekday() != 5:
        d += datetime.timedelta(days=1)
    return [d + datetime.timedelta(weeks=3 * i) for i in range(n)]


rows = []
for year, held in ((2024, 16), (2025, 16), (2026, 14)):
    for i, day in enumerate(race_days(year, 16)[:held]):
        for cls, field in (("Open", OPEN), ("Masters", MASTERS)):
            skill = {p: s + c * (year - 2024) / 2 for p, (s, c, _) in field.items() if rng.random() < field[p][2]}
            if year == 2026 and cls == NEWCOMER[0] and rng.random() < NEWCOMER[3]:
                skill[NEWCOMER[1]] = NEWCOMER[2] + min(i, 8)  # a newcomer learning fast
            if year == 2026 and cls == VISITOR[0] and i in VISITOR[3]:
                skill[VISITOR[1]] = VISITOR[2]
            if len(skill) < 3:
                continue
            quali = sorted(skill, key=lambda p: -(skill[p] + rng.gauss(0, 4)))
            finish = sorted(skill, key=lambda p: -(skill[p] + rng.gauss(0, 10)))
            fastest = min(skill, key=lambda p: -(skill[p] + rng.gauss(0, 5)))
            for p in finish:
                rows.append([day.isoformat(), cls, p, finish.index(p) + 1, quali.index(p) + 1,
                             "x" if p == fastest else "", "x" if p == VISITOR[1] else ""])

with open(os.path.join(ROOT, "examples", "club_results.csv"), "w", newline="") as f:
    w = csv.writer(f, lineterminator="\n")
    w.writerow(["date", "class", "pilot", "finish", "qualifying", "fastest lap", "visitor"])
    w.writerows(rows)
print(len(rows), "rows")

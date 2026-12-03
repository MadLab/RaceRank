"""Keep the JavaScript version and the shared test cases in step with the Python version.

    python3 tools/sync.py

1. Writes js/rulesets.js from racerank/rulesets/*.json, so both versions read the same rules.
2. Writes tests/vectors/*.json: inputs and the Python version's outputs, which both versions' tests check.
"""
import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)

from racerank import championship, predict, rules  # noqa: E402
from racerank.compute import compute  # noqa: E402
from racerank.forecast import season_forecast  # noqa: E402
from racerank.io import read_events  # noqa: E402


def rulesets():
    sets = {n: rules._read(n) for n in rules.available()}
    with open(os.path.join(ROOT, "js", "rulesets.js"), "w", encoding="utf-8") as f:
        f.write("// Written by tools/sync.py from racerank/rulesets/*.json: edit those files, not this one.\n")
        f.write(f"export const RULESETS = {json.dumps(sets, indent=1, ensure_ascii=False)};\n")


def vectors():
    data = read_events(os.path.join(ROOT, "examples", "sample_events.json"))
    ev, vis = data["events"], data["visitors"]
    cases = {
        "compute_default": {"input": {"events": ev, "visitors": vis, "as_of": "2025-12-31", "rules": None},
                            "output": compute(ev, "2025-12-31", None, vis)},
        "compute_classic": {"input": {"events": ev, "visitors": vis, "as_of": "2024-06-30", "rules": "classic-points"},
                            "output": compute(ev, "2024-06-30", "classic-points", vis)},
    }
    half = championship.finals_from_events(ev, "2025")[:7]
    so_far = championship.season(half, vis)
    ratings = {r["pilot"]: r["rating"] for r in cases["compute_default"]["output"]["rankings"]["Buggy"]}
    cases["forecast"] = {"input": {"standings": so_far, "ratings": ratings, "races_left": 8, "races_held": 7},
                         "output": season_forecast(so_far, ratings, 8, 7)}
    pairs = [(1900, 60, 1700, 80), (1500, 200, 1500, 200), (1600, 120, 1800, 70)]
    cases["win_chance"] = {"input": pairs, "output": [[predict.win_chance(*p), predict.shown(predict.win_chance(*p))] for p in pairs]}
    import openpyxl
    from racerank.io import read_tabs, iso_date
    wb = openpyxl.load_workbook(os.path.join(ROOT, "examples", "racerank-example.xlsx"), data_only=True)
    tabs = {ws.title: [[iso_date(x) if hasattr(x, "year") else x for x in r] for r in ws.iter_rows(values_only=True)] for ws in wb.worksheets}
    cases["workbook"] = {"input": tabs, "output": read_tabs(tabs)}
    # the optional columns: class, division (one ranked on its own), subclass, car, race, practice
    cols = ["date", "race", "class", "division", "subclass", "car", "racer", "finish", "practice"]
    rows = [cols] + [["2026-03-07", "Round 1", "Buggy", d, s, car, p, f, None] for p, f, d, s, car in [
        ("Ana", 1, "Pro", "Nitro", "MBX8"), ("Ben", 2, "Novice", "Nitro", "MBX8"), ("Cy", 3, "Pro", "Nitro", "RC8"),
        ("Dee", 4, "Novice", "Nitro", None), ("Eve", 1, "Junior", "Electric", "RC8"), ("Fay", 2, "Junior", "Electric", None),
        ("Gus", 1, "Pro", "Electric", "MBX8e"), ("Hal", 2, "Novice", "Electric", None)]] + [
        ["2026-03-14", "Round 2", "Buggy", d, "Nitro", None, p, f, None] for p, f, d in [("Ben", 1, "Novice"), ("Ana", 2, "Pro"), ("Dee", 3, "Novice"), ("Cy", 4, "Pro")]] + [
        ["2026-03-10", "", "Buggy", "Pro", "Nitro", None, p, f, "x"] for p, f in [("Cy", 1), ("Ana", 2), ("Gus", 3)]]
    cols_tabs = {"2026": rows, "Settings": [["setting", "value"], ["separate divisions", "Junior"]]}
    out = read_tabs(cols_tabs)
    cases["columns"] = {"input": cols_tabs, "output": out, "compute": compute(out["events"], "2026-12-31", out["rules"], out["visitors"])}
    for name, c in cases.items():
        with open(os.path.join(ROOT, "tests", "vectors", name + ".json"), "w", encoding="utf-8") as f:
            json.dump(c, f, indent=1, ensure_ascii=False)


if __name__ == "__main__":
    rulesets()
    vectors()
    print("js/rulesets.js and tests/vectors/ written")

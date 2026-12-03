"""Writes the one spreadsheet people start from: a made-up club's three seasons, with a Read me that says how to
clear it and make it their own (from examples/club_results.csv).

    python3 tools/make_template.py

examples/racerank-example.xlsx; its Google Sheets copy is linked from the playground page.
"""
import csv
import datetime
import os
from itertools import groupby

from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SITE = "https://madlab.github.io/RaceRank/"
HEAD = Font(bold=True, color="FFFFFF")
FILL = PatternFill("solid", fgColor="C8361D")
RESULT_COLS = ["date", "racer", "finish", "qualifying", "fastest lap"]

README = [
    ("RaceRank results workbook", None),
    ("Ratings, rankings, championships and season awards for any kind of race: RC cars, karting, car racing, FPV drones, "
     "sim racing, running, cycling, swimming, rowing, or anything where several people race at once.", None),
    ("", None),
    ("Make it yours", "bold"),
    ("This copy is filled with a made-up club, so you can see how it works. To use it for your club:", None),
    ("1. Delete the example season tabs except one, and rename it to your season and class, such as \"2026 Open\".", None),
    ("2. On that tab, delete the example rows. Keep the first row (date, racer, finish...).", None),
    ("3. On the Racers tab, delete the example rows too, and on the Settings tab put your club's name.", None),
    ("", None),
    ("How to use it", "bold"),
    ("1. Put each season and class on its own tab, named like \"2026 Open\". Add a tab whenever a new season or class starts.", None),
    ("2. One row per racer per race: the date, the racer's name and their finishing place.", None),
    ("3. Open the RaceRank page, open this file (or paste its Google Sheet link), and download your rankings, "
     "championship tables and awards, with images to share.", None),
    ("", None),
    ("The columns of a season tab", "bold"),
    ("date: the race day, such as 2026-03-14. Every row of one race has the same date.", None),
    ("racer: the racer's name. Spell it the same way every time, or list other spellings on the Racers tab.", None),
    ("finish: the finishing place, 1 for the winner. Equal places are a tie. Leave it empty for someone who didn't start.", None),
    ("qualifying: optional. The place on pace or in qualifying, 1 for the fastest. It counts as a second result.", None),
    ("fastest lap: optional. An x for the racer with the race's fastest lap or time; it's worth a championship point.", None),
    ("", None),
    ("The other tabs", "bold"),
    ("Racers: optional. Mark visitors from outside your club with an x (they're rated, but don't score championship "
     "points or move your racers' ratings), and list other spellings of a name.", None),
    ("Settings: your club's name, sport, language, colour, logo and web address (the same settings your club's RaceRank "
     "site uses), which rules to use, and changes to single rules. All optional.", None),
    ("", None),
    ("In the example, the club, the racers and every result are made up.", None),
    ("", None),
    ("RaceRank is free and open source, made by MadLab. If you share the results online, please link to RaceRank and MadLab, "
     "so more people can find it, use it and help improve it.", None),
    (SITE, "link"),
    ("https://github.com/MadLab/RaceRank", "link"),
    ("https://madlab.com", "link"),
]


def header(ws, cols, widths):
    ws.append(cols)
    for i, w in enumerate(widths, 1):
        c = ws.cell(row=1, column=i)
        c.font, c.fill = HEAD, FILL
        ws.column_dimensions[c.column_letter].width = w
    ws.freeze_panes = "A2"


def book(rows, site):
    wb = Workbook()
    ws = wb.active
    ws.title = "Read me"
    ws.column_dimensions["A"].width = 120
    for text, style in README:
        ws.append([text])
        c = ws.cell(row=ws.max_row, column=1)
        c.alignment = Alignment(wrap_text=True, vertical="top")
        if ws.max_row == 1:
            c.font = Font(bold=True, size=16)
        elif style == "bold":
            c.font = Font(bold=True)
        elif style == "link":
            c.hyperlink, c.font = text, Font(color="C8361D", underline="single")

    seasons = {}
    for r in rows:
        seasons.setdefault((r[0][:4], r[1]), []).append(r)
    keys = sorted(seasons, key=lambda k: (-int(k[0]), k[1])) or [(str(datetime.date.today().year), "Open")]
    for year, cls in keys:
        ws = wb.create_sheet(f"{year} {cls}")
        header(ws, RESULT_COLS, [12, 24, 8, 11, 11])
        for i, (_, race) in enumerate(groupby(seasons.get((year, cls), []), key=lambda r: r[0])):
            if i:
                ws.append([])
            for r in race:
                ws.append([datetime.date.fromisoformat(r[0]), r[2], int(r[3]), int(r[4]), r[5] or None])
                ws.cell(row=ws.max_row, column=1).number_format = "yyyy-mm-dd"

    ws = wb.create_sheet("Racers")
    header(ws, ["racer", "visitor", "also written as"], [24, 9, 40])
    visitors = sorted({r[2] for r in rows if r[6]})
    for v in visitors:
        ws.append([v, "x", None])
    if rows:
        ws.append(["Greta Holm", None, "G. Holm, Greta H"])

    ws = wb.create_sheet("Settings")
    header(ws, ["setting", "value", "what it does"], [30, 22, 90])
    for row in [
        ["club name", site.get("name"), "Your club's name, shown on every page, download and share image."],
        ["sport", site.get("sport"), "What you race, such as RC cars, karting, running or rowing. Lists your club under that sport."],
        ["language", site.get("language"), "English or Spanish: the language of your club's site. English if empty."],
        ["colour", site.get("colour"), "Your club's colour, such as #2a7de1. Used for headings and share images."],
        ["logo", site.get("logo"), "Optional: a link to your logo image (https://...), square works best."],
        ["web address", site.get("web address"), "Your club site's short name: lower-case letters, numbers and hyphens, such as riverside."],
        ["rule set", "default", "default: 1 point per racer beaten plus a podium bonus. classic-points: 25, 18, 15, 12..."],
        ["as of", None, "Leave empty for the latest race, or give a date to see the tables as they were then."],
        ["championship.max_counted", None, "How many results count at most (default 10). Any rule in the rule set can be changed this way."],
        ["championship.podium_bonus", None, "Extra points for the podium, such as [20, 10, 5]."],
    ]:
        ws.append(row)
    return wb


if __name__ == "__main__":
    with open(os.path.join(ROOT, "examples", "club_results.csv")) as f:
        rows = list(csv.reader(f))[1:]
    # one spelling slip, fixed by the Racers tab
    slip = next(i for i, r in enumerate(rows) if r[2] == "Greta Holm" and r[0] >= "2026")
    rows[slip][2] = "G. Holm"
    book(rows, {"name": "Riverside Racing Club", "sport": "RC cars", "language": "English", "colour": "#2a7de1",
                "web address": "riverside"}).save(os.path.join(ROOT, "examples", "racerank-example.xlsx"))
    print("examples/racerank-example.xlsx written")

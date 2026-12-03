"""Reading results from a spreadsheet (CSV).

One row per pilot per result, with these columns (a header row is required):

    date,class,result,place,pilot

- date: YYYY-MM-DD
- class: the category (any name; blank for a single class)
- result: "finish" or "speed" (the finishing order or the speed order), or
  "fastest" for the pilot with the race's fastest lap (place left blank)
- place: 1 for the winner; equal places are a tie
- pilot: the pilot's name, spelled the same way every time

Optional columns: "event" (to tell apart two events of one class on the same
day) and "practice" (yes/no). Rows of the same date, class and event make one
event.
"""
import csv
import json


def read_csv(path):
    """The events in a CSV file, in RaceRank's events format."""
    events = {}
    with open(path, newline="", encoding="utf-8-sig") as f:
        for row in csv.DictReader(f):
            row = {k.strip().lower(): (v or "").strip() for k, v in row.items() if k}
            key = (row["date"], row.get("class", ""), row.get("event", ""))
            ev = events.setdefault(key, {"date": row["date"], **({"class": row["class"]} if row.get("class") else {}),
                                         **({"event": row["event"]} if row.get("event") else {})})
            if row.get("practice", "").lower() in ("yes", "y", "true", "1"):
                ev["practice"] = True
            kind = row["result"].lower()
            if kind == "fastest":
                ev["fastest"] = row["pilot"]
                continue
            if kind not in ("finish", "speed"):
                raise ValueError(f"result must be finish, speed or fastest, not {row['result']!r}")
            ev.setdefault(kind, []).append([row["pilot"], int(row["place"])])
    for ev in events.values():
        for kind in ("finish", "speed"):
            if kind in ev:
                ev[kind].sort(key=lambda x: x[1])
    return sorted(events.values(), key=lambda e: (e["date"], e.get("class", ""), e.get("event", "")))


def read_events(path):
    """{"events": [...], "visitors": [...], "rules": ...} from a RaceRank events JSON or a CSV."""
    if path.lower().endswith(".csv"):
        return {"events": read_csv(path), "visitors": [], "rules": None}
    with open(path, encoding="utf-8") as f:
        data = json.load(f)
    return {"events": data["events"], "visitors": data.get("visitors", []), "rules": data.get("rules")}


def iso_date(v):
    """A spreadsheet date (text, date, or a serial day number) as YYYY-MM-DD."""
    import datetime
    import re
    if isinstance(v, (datetime.date, datetime.datetime)):
        return v.strftime("%Y-%m-%d")
    if isinstance(v, (int, float)) and 20000 < v < 80000:
        return (datetime.date(1899, 12, 30) + datetime.timedelta(days=round(v))).isoformat()
    s = str(v if v is not None else "").strip()
    m = re.match(r"^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})", s)
    return f"{m[1]}-{int(m[2]):02d}-{int(m[3]):02d}" if m else s


SITE_SETTINGS = {"club name": "name", "sport": "sport", "language": "language", "colour": "colour", "color": "colour",
                 "logo": "logo", "web address": "address"}


def read_tabs(tabs):
    """Events from a workbook: {tab name: rows (lists of cells)}. The same as readTabs in js/racerank.js.

    - Results tabs have a header row with date, pilot and finish (or qualifying); optional: fastest lap,
      class, division, subclass, car, race (or event), practice. The class is the tab's name without its year
      ("2026 Buggy" is Buggy) unless the tab has a class column.
      - class: what is ranked together, such as a vehicle type (Buggy, Mini-Z).
      - division: a skill or age group (Pro, Novice, Masters). Ranked with its class; championships also get a
        table per division. Divisions named in the "separate divisions" setting are ranked as their own class.
      - subclass: a separate result inside a class on the same day (nitro and electric buggy), ranked with its class.
      - car: what the racer drove that day (free text).
      - race: tells apart two races of one class on the same day.
    - The racer column may be called racer, pilot, driver, rider, runner, athlete or name.
    - A "Racers" tab (or Pilots, Drivers, Riders, Runners, Athletes): racer, visitor (x), also written as
      (other spellings, comma-separated).
    - A "Settings" tab: setting, value. "rule set", "as of", any rule such as championship.max_counted,
      and the club site's details (SITE_SETTINGS): club name, sport, language, colour, logo, web address.
    Returns {"events", "visitors", "rules", "as_of", "site", "tabs"}.
    """
    import re
    from . import rules as RULES
    low = lambda x: str(x if x is not None else "").strip().lower()  # noqa: E731
    yes = lambda x: x is True or bool(re.match(r"^(x|yes|y|1|true)$", str(x if x is not None else "").strip(), re.I))  # noqa: E731
    find = lambda *n: next((t for t in tabs if low(t) in n), None)  # noqa: E731
    WHO = ("racer", "pilot", "driver", "rider", "runner", "athlete", "name")
    who = lambda h: next((h.index(n) for n in WHO if n in h), -1)  # noqa: E731
    alias, visitors, settings = {}, [], {"rules": "default", "changes": {}, "site": {}, "separate": set()}
    pt = find("racers", "pilots", "drivers", "riders", "runners", "athletes")
    if pt and tabs[pt]:
        h = [low(x) for x in tabs[pt][0]]
        c = lambda n: h.index(n) if n in h else -1  # noqa: E731
        for r in tabs[pt][1:]:
            cell = lambda i: r[i] if 0 <= i < len(r) else None  # noqa: E731
            p = str(cell(who(h)) or "").strip()
            if not p:
                continue
            if c("visitor") >= 0 and yes(cell(c("visitor"))) and p not in visitors:
                visitors.append(p)
            for a in str(cell(c("also written as")) or "").split(","):
                if a.strip():
                    alias[a.strip().lower()] = p
    st = find("settings")
    for r in (tabs[st][1:] if st else []):
        k, v = (low(r[0]) if r else ""), (r[1] if len(r) > 1 else None)
        if not k or k.startswith("#") or v in ("", None):
            continue
        if k == "rule set":
            settings["rules"] = str(v).strip()
        elif k == "as of":
            settings["as_of"] = iso_date(v)
        elif k == "separate divisions":
            settings["separate"] = {x.strip().lower() for x in str(v).split(",") if x.strip()}
        elif k in SITE_SETTINGS:
            settings["site"][SITE_SETTINGS[k]] = str(v).strip()
        elif "." in k:
            if isinstance(v, str) and v.strip()[:1] in "[{":
                v = json.loads(v)
            o = settings["changes"]
            *path, last = k.split(".")
            for p in path:
                o = o.setdefault(p, {})
            o[last] = v
    events, read = {}, []
    for name, rows in tabs.items():
        hi = next((i for i, r in enumerate(rows) if r and any(low(x) == "date" for x in r) and who([low(x) for x in r]) >= 0), -1)
        if hi < 0:
            continue
        h = [low(x) for x in rows[hi]]
        c = lambda *n: next((h.index(x) for x in n if x in h), -1)  # noqa: E731
        cD, cP, cF, cQ, cL, cC, cE, cV = c("date"), who(h), c("finish"), c("qualifying", "speed"), c("fastest lap", "fastest"), c("class"), c("race", "event"), c("visitor")
        cDv, cS, cCar, cPr = c("division"), c("subclass"), c("car"), c("practice")
        if cF < 0 and cQ < 0:
            continue
        tab_class = re.sub(r"(^|\s)(19|20)\d\d(\s|$)", " ", str(name), count=1).strip()
        races, n = set(), 0
        for r in rows[hi + 1:]:
            cell = lambda i: r[i] if 0 <= i < len(r) else None  # noqa: E731
            date, pilot = iso_date(cell(cD)), str(cell(cP) or "").strip()
            if not re.match(r"^\d{4}-\d\d-\d\d$", date) or not pilot:
                continue
            pilot = alias.get(pilot.lower(), pilot)
            cls = str(cell(cC)).strip() if cC >= 0 and str(cell(cC) or "").strip() else tab_class
            ev = str(cell(cE) or "").strip() if cE >= 0 else ""
            div = str(cell(cDv) or "").strip() if cDv >= 0 else ""
            sub = str(cell(cS) or "").strip() if cS >= 0 else ""
            car = str(cell(cCar) or "").strip() if cCar >= 0 else ""
            if div and div.lower() in settings["separate"]:
                cls, div = f"{cls} {div}".strip(), ""  # its own class: no division table inside it
            key = (date, cls, ev, sub)
            e = events.setdefault(key, {"date": date, **({"class": cls} if cls else {}), **({"event": ev} if ev else {}),
                                        **({"subclass": sub} if sub else {})})
            if div:
                e.setdefault("divisions", {})[pilot] = div
            if car:
                e.setdefault("cars", {})[pilot] = car
            if cPr >= 0 and yes(cell(cPr)):
                e["practice"] = True
            for col, kind in ((cF, "finish"), (cQ, "speed")):
                try:
                    e.setdefault(kind, []).append([pilot, int(float(cell(col)))]) if col >= 0 and str(cell(col) or "").strip() else None
                except ValueError:
                    pass
            if cL >= 0 and yes(cell(cL)):
                e["fastest"] = pilot
            if cV >= 0 and yes(cell(cV)) and pilot not in visitors:
                visitors.append(pilot)
            races.add(key)
            n += 1
        read.append({"name": name, "class": tab_class, "races": len(races), "rows": n})
    for e in events.values():
        for kind in ("finish", "speed"):
            if kind in e:
                e[kind].sort(key=lambda x: x[1])
    out = [events[k] for k in sorted(events, key=lambda k: "\0".join(k))]
    return {"events": out, "visitors": visitors, "rules": RULES.merge(RULES.load(settings["rules"]), settings["changes"]),
            "as_of": settings.get("as_of"), "site": settings["site"], "tabs": read}


def read_xlsx(path):
    """read_tabs() for an Excel workbook (.xlsx). Needs openpyxl: pip install openpyxl."""
    import openpyxl
    wb = openpyxl.load_workbook(path, read_only=True, data_only=True)
    return read_tabs({ws.title: [list(r) for r in ws.iter_rows(values_only=True)] for ws in wb.worksheets})

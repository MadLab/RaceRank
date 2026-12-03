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

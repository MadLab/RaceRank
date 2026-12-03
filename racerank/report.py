"""Printing results as tables (Markdown, so they paste into a README or an issue)."""


def table(head, rows):
    """A Markdown table as text."""
    rows = [[("-" if x is None else x) for x in r] for r in rows]
    w = [max(len(str(x)) for x in col) for col in zip(head, *rows)]
    line = lambda r: "| " + " | ".join(str(x).ljust(n) for x, n in zip(r, w)) + " |"  # noqa: E731
    return "\n".join([line(head), "|" + "|".join("-" * (n + 2) for n in w) + "|"] + [line(r) for r in rows])


def ranking(rows):
    """A ranking list (Ranking.leaderboard) as a table."""
    return table(["#", "Pilot", "Score", "Rating", "Uncertainty", "Races"],
                 [[i, r["pilot"], r["score"], r["rating"], r["uncertainty"], r["events"]] for i, r in enumerate(rows, 1)])

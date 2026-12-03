"""The rules: every number RaceRank uses, in one place.

A rule set is a JSON file. `default.json` holds every rule; any other rule set
only lists what it changes, and the rest comes from the default. Load one by
name (a file in racerank/rulesets/), by path, or pass a dict of changes:

    rules = load("classic-points")
    rules = load("my-club.json")
    rules = load({"championship": {"max_counted": 8}})
"""
import copy
import json
import os

HERE = os.path.join(os.path.dirname(__file__), "rulesets")


def merge(base, changes):
    """base with changes laid over it, nested dicts merged key by key."""
    out = copy.deepcopy(base)
    for k, v in (changes or {}).items():
        out[k] = merge(out[k], v) if isinstance(v, dict) and isinstance(out.get(k), dict) else copy.deepcopy(v)
    return out


def _read(name):
    path = name if os.path.exists(name) else os.path.join(HERE, name if name.endswith(".json") else name + ".json")
    with open(path, encoding="utf-8") as f:
        return json.load(f)


DEFAULT = _read("default")


def load(rules=None, changes=None):
    """A complete rule set: the default, then `rules` (a name, path or dict), then `changes`."""
    if isinstance(rules, dict) and "rating" in rules and "championship" in rules and "awards" in rules:
        out = copy.deepcopy(rules)  # already complete
    else:
        out = merge(DEFAULT, _read(rules) if isinstance(rules, str) else rules)
    return merge(out, changes)


def available():
    """The names of the rule sets that come with RaceRank."""
    return sorted(f[:-5] for f in os.listdir(HERE) if f.endswith(".json"))

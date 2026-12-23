#!/usr/bin/env python3
"""Write made-up prices to data/prices.sample.json for local testing (open with ?sample=1)."""
import json
import random
from datetime import date, timedelta
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent / "data"
random.seed(1)
# Runs from 30 days ago to 60 days ahead, so new orders can fill and holds can expire.
days = [d for d in (date.today() + timedelta(n) for n in range(-30, 61)) if d.weekday() < 5]


every_day = [date.today() + timedelta(n) for n in range(-30, 61)]


def walk(start, dates=days):
    out = {}
    for d in dates:
        start *= 1 + random.gauss(0, 0.012)
        out[d.isoformat()] = round(start, 2)
    return out


symbols = json.loads((DATA / "symbols.json").read_text())
sample = {"updated": None, "source": "made up", "sample": True, "index": walk(25000),
          "closes": {s: walk(7_000_000, every_day) if s == "BTC" else walk(random.uniform(200, 4000)) for s in symbols}}
(DATA / "prices.sample.json").write_text(json.dumps(sample, separators=(",", ":")))
print("Wrote data/prices.sample.json")

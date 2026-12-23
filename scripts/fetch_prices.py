#!/usr/bin/env python3
"""Append end-of-day closes to data/prices.json. Standard library only.

Append-only: a date already stored is never overwritten, because the source rescales
history after splits and that would silently change past fills.
"""
import json
import sys
import time
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent / "data"
IST = timezone(timedelta(hours=5, minutes=30))
INDEX = "^NSEI"
BITCOIN = "BTC"  # priced in rupees as BTC-USD times USD/INR


def fetch_yahoo(ticker, period="3mo"):
    """Source adapter: return {date: close}. Yahoo's chart endpoint is unofficial."""
    url = (f"https://query1.finance.yahoo.com/v8/finance/chart/{urllib.parse.quote(ticker)}"
           f"?range={period}&interval=1d")
    request = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(request, timeout=20) as response:
        return parse_yahoo(json.load(response))


def parse_yahoo(payload):
    result = payload["chart"]["result"][0]
    closes = result["indicators"]["quote"][0]["close"]
    return {
        datetime.fromtimestamp(ts, IST).date().isoformat(): round(close, 2)
        for ts, close in zip(result["timestamp"], closes)
        if close is not None
    }


def final_only(series, now):
    """Drop today's bar until 16:00 IST: before that it is a live price, not the close."""
    today = now.astimezone(IST)
    last_final = today.date() if today.hour >= 16 else today.date() - timedelta(days=1)
    return {d: c for d, c in series.items() if d <= last_final.isoformat()}


def fund_code(symbol):
    """AMFI scheme code for a mutual fund symbol like MF123456, else None."""
    return symbol[2:] if symbol.startswith("MF") and symbol[2:].isdigit() else None


def parse_mfapi(payload, keep=70):
    """The latest `keep` NAVs from api.mfapi.in (newest first, dates as DD-MM-YYYY)."""
    return {
        datetime.strptime(row["date"], "%d-%m-%Y").date().isoformat(): round(float(row["nav"]), 4)
        for row in payload["data"][:keep]
        if float(row["nav"]) > 0
    }


def fetch_nav(code):
    request = urllib.request.Request(f"https://api.mfapi.in/mf/{code}", headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(request, timeout=30) as response:
        return parse_mfapi(json.load(response))


def bitcoin_inr(fetch, now):
    """Daily bitcoin closes in rupees, for days that have ended in UTC (05:30 IST the next day).

    At weekends there is no USD/INR rate, so the last one is used. A weekday with no rate yet waits.
    """
    today = now.astimezone(timezone.utc).date().isoformat()
    btc, fx = ({d: c for d, c in fetch(t).items() if d < today} for t in ("BTC-USD", "INR=X"))
    out = {}
    for day, usd in btc.items():
        earlier = [d for d in fx if d <= day]
        weekend = datetime.fromisoformat(day).weekday() >= 5
        if earlier and (day in fx or weekend or day < max(fx)):
            out[day] = round(usd * fx[max(earlier)], 2)
    return out


def append(existing, new):
    return dict(sorted({**new, **existing}.items()))


def update(prices, symbols, fetch, now, pause=0.0, nav=fetch_nav):
    """Return updated prices. Raises if any ticker fails, so nothing partial is written."""
    every = {*symbols, *prices["closes"]}
    wanted = {INDEX: None, **{f"{s}.NS": s for s in sorted(every - {BITCOIN}) if not fund_code(s)}}
    fetched, failed = {}, []
    for ticker, symbol in wanted.items():
        try:
            series = final_only(fetch(ticker), now)
            if not series:
                raise ValueError("no data")
            fetched[symbol] = series
        except Exception as error:  # report every failure together
            failed.append(f"{ticker}: {error}")
        time.sleep(pause)
    if failed:
        raise RuntimeError("Fetch failed:\n  " + "\n  ".join(failed))
    if BITCOIN in every:  # its own sources: a failure here must not hold back the stock prices
        try:
            fetched[BITCOIN] = bitcoin_inr(fetch, now)
        except Exception as error:
            print(f"::warning::Bitcoin not updated: {error}")
    for symbol in sorted(s for s in every if fund_code(s)):  # one fund failing holds back nothing else
        try:
            fetched[symbol] = nav(fund_code(symbol))
        except Exception as error:
            print(f"::warning::{symbol} not updated: {error}")
        time.sleep(pause)
    closes = {**prices["closes"], **{s: append(prices["closes"].get(s, {}), v) for s, v in fetched.items() if s}}
    index = append(prices.get("index", {}), fetched[None])
    if closes == prices["closes"] and index == prices.get("index"):
        return prices  # nothing new: avoid a pointless commit
    return {"updated": now.astimezone(IST).isoformat(timespec="seconds"), "source": "yahoo",
            "sample": False, "index": index, "closes": closes}


def main():
    path = DATA / "prices.json"
    prices = json.loads(path.read_text())
    symbols = json.loads((DATA / "symbols.json").read_text())
    try:
        updated = update(prices, symbols, fetch_yahoo, datetime.now(IST), pause=0.5)
    except RuntimeError as error:
        sys.exit(str(error))
    if updated is prices:
        print("No new closes.")
        return
    temp = path.with_suffix(".tmp")
    temp.write_text(json.dumps(updated, separators=(",", ":")))
    temp.replace(path)
    print(f"Wrote closes up to {max(updated['index'])}.")


if __name__ == "__main__":
    main()

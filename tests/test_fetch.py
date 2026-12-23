import sys
import unittest
from datetime import datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
import fetch_prices as fp  # noqa: E402


def now(hour):
    return datetime(2026, 12, 2, hour, tzinfo=fp.IST)


EMPTY = {"index": {}, "closes": {}}


class FetchTests(unittest.TestCase):
    def test_parse_skips_nulls(self):
        ts = int(datetime(2026, 12, 1, 9, 15, tzinfo=fp.IST).timestamp())
        payload = {"chart": {"result": [{"timestamp": [ts, ts + 86400],
                                         "indicators": {"quote": [{"close": [101.456, None]}]}}]}}
        self.assertEqual(fp.parse_yahoo(payload), {"2026-12-01": 101.46})

    def test_todays_bar_waits_for_the_close(self):
        series = {"2026-12-01": 1, "2026-12-02": 2}
        self.assertEqual(fp.final_only(series, now(11)), {"2026-12-01": 1})
        self.assertEqual(fp.final_only(series, now(17)), series)

    def test_stored_closes_are_never_rewritten(self):
        old = {"index": {"2026-12-01": 10}, "closes": {"X": {"2026-12-01": 100}}}
        new = fp.update(old, ["X"], lambda t: {"2026-12-01": 50, "2026-12-02": 51}, now(17))
        self.assertEqual(new["closes"]["X"], {"2026-12-01": 100, "2026-12-02": 51})

    def test_one_failure_writes_nothing(self):
        def fetch(ticker):
            if ticker == "Y.NS":
                raise OSError("boom")
            return {"2026-12-01": 1}
        with self.assertRaises(RuntimeError):
            fp.update(EMPTY, ["X", "Y"], fetch, now(17))

    def test_bitcoin_in_rupees(self):
        # 4 Dec 2026 is a Friday. Weekends use Friday's rate; an unfinished day is left out.
        series = {"BTC-USD": {"2026-12-04": 100, "2026-12-05": 110, "2026-12-07": 120, "2026-12-08": 130},
                  "INR=X": {"2026-12-04": 80}}
        when = datetime(2026, 12, 8, 17, tzinfo=fp.IST)
        self.assertEqual(fp.bitcoin_inr(series.get, when), {"2026-12-04": 8000, "2026-12-05": 8800})

    def test_bitcoin_failure_keeps_stock_prices(self):
        def fetch(ticker):
            if ticker in ("BTC-USD", "INR=X"):
                raise OSError("boom")
            return {"2026-12-01": 1}
        new = fp.update(EMPTY, ["X", "BTC"], fetch, now(17))
        self.assertEqual(new["closes"], {"X": {"2026-12-01": 1}})

    def test_funds_come_from_the_nav_source(self):
        payload = {"data": [{"date": "02-12-2026", "nav": "12.34567"}, {"date": "01-12-2026", "nav": "0"}]}
        self.assertEqual(fp.parse_mfapi(payload), {"2026-12-02": 12.3457})
        asked = []

        def fetch(ticker):
            asked.append(ticker)
            return {"2026-12-01": 1}
        new = fp.update(EMPTY, ["MF1", "MFSL"], fetch, now(17), nav=lambda code: {"2026-12-01": float(code)})
        self.assertEqual(new["closes"]["MF1"], {"2026-12-01": 1.0})
        self.assertEqual(asked, ["^NSEI", "MFSL.NS"])


if __name__ == "__main__":
    unittest.main()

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


if __name__ == "__main__":
    unittest.main()

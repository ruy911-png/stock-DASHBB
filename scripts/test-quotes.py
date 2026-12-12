import importlib.util
import unittest
from datetime import datetime, timezone
from pathlib import Path

spec = importlib.util.spec_from_file_location("quotes", Path(__file__).with_name("collect-quotes.py"))
q = importlib.util.module_from_spec(spec)
spec.loader.exec_module(q)

REG = [{"code": c, "market": m} for c, m in
       [("005930", "kospi"), ("036930", "kosdaq"), ("AMD", "us"), ("NVDA", "us")]]
NOW = datetime(2026, 12, 12, 8, tzinfo=timezone.utc)
BARS = [("2026-12-09", 125), ("2026-12-10", 100), ("2026-12-11", 110)]


class Quotes(unittest.TestCase):
    def test_scope(self):
        for mode, codes, expected in [
            ("one", "005930", ["005930.KS"]),
            ("selected", "AMD,036930,NVDA,AMD", ["AMD", "036930.KQ", "NVDA"]),
            ("all", "", ["005930.KS", "036930.KQ", "AMD", "NVDA"])
        ]:
            seen = []
            q.refresh(REG, {}, mode, codes, lambda s: seen.append(s) or BARS, NOW)
            self.assertEqual(seen, expected)

    def test_no_implicit_all_or_unknown(self):
        for mode, codes in [("selected", ""), ("selected", "AMD,BAD"), ("one", "AMD,AMD"),
                            ("all", "AMD"), ("one", ""), ("", "")]:
            with self.assertRaises(ValueError):
                q.refresh(REG, {}, mode, codes, None, NOW)

    def test_closes(self):
        self.assertEqual(q.quote(BARS, "us", NOW),
                         dict(as_of="2026-12-11", close=110, change_pct=10, currency="USD"))
        # 14:00 Seoul, 15:00 New York
        for market, hour in [("kospi", 5), ("us", 20)]:
            bar = q.quote(BARS, market, NOW.replace(day=11, hour=hour))
            self.assertEqual((bar["as_of"], bar["change_pct"]), ("2026-12-10", -20))
        self.assertEqual(q.quote(BARS, "kosdaq", NOW)["currency"], "KRW")

    def test_bad_price(self):
        for bad in [0, -2, float("nan"), float("inf"), None]:
            with self.assertRaises(ValueError):
                q.quote(BARS[:-1] + [("2026-12-11", bad)], "us", NOW)
        with self.assertRaises(ValueError):
            q.quote(BARS[:1], "us", NOW)

    def test_partial_preserves_old_and_unselected(self):
        old = {code: q.quote(BARS, "us", NOW) for code in ["NVDA", "AMD"]}
        def fetch(s):
            if s == "AMD":
                raise TimeoutError()
            return BARS[:-1] if s == "NVDA" else BARS
        result = q.refresh(REG, old, "selected", "005930,AMD,NVDA", fetch, NOW)
        self.assertEqual(set(result["errors"]), {"AMD", "NVDA"})
        self.assertEqual(result["items"], {**old, "005930": q.quote(BARS, "kospi", NOW)})
        self.assertEqual(set(old), {"AMD", "NVDA"})
        failed = q.refresh(REG, old, "one", "AMD", fetch, NOW)
        self.assertEqual(failed["items"], old)
        self.assertEqual(list(failed["errors"]), ["AMD"])


if __name__ == "__main__":
    unittest.main()

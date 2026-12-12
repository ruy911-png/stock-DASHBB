import importlib.util
import unittest
from unittest.mock import MagicMock, patch
import time
import sys
from datetime import datetime, timezone
from pathlib import Path

spec = importlib.util.spec_from_file_location("quotes", Path(__file__).with_name("collect-quotes.py"))
q = importlib.util.module_from_spec(spec)
sys.modules[spec.name] = q
spec.loader.exec_module(q)

REG = [{"code": c, "market": m} for c, m in
       [("005930", "kospi"), ("036930", "kosdaq"), ("AMD", "us"), ("NVDA", "us")]]
NOW = datetime(2026, 12, 12, 8, tzinfo=timezone.utc)
BARS = [("2026-12-09", 125), ("2026-12-10", 100), ("2026-12-11", 110)]


class Quotes(unittest.TestCase):
    def test_fallback_is_three_calendar_days_newest_first(self):
        stock = dict(code="005930", market="kospi", name="삼성전자")
        def filing(day):
            return dict(datetime=day+"T09:00",itemCode="005930",title="삼성전자 공시",disclosureId=101)
        def article(ts):
            return dict(datetime=ts, title="삼성전자 출시", officeId="123",articleId="0000000001")
        def select(filings, rows):
            def feed(path, page=1):
                return filings if path.endswith("disclosure") else [dict(items=rows)]
            with patch.object(q.news, "naver", feed):
                return q.news.lookup(stock, "2027-01-01", None)
        friday = article("202701011200")
        thursday = article("202612311100")
        wednesday = article("202612301130")
        self.assertEqual(select([filing("2026-12-31")],[friday])["date"], "2027-01-01")
        self.assertEqual(select([filing("2027-01-01")],[friday])["source"],"공시")
        self.assertEqual(select([], [wednesday,thursday])["date"],"2026-12-31")
        self.assertEqual(select([filing("2026-12-31")],[thursday])["source"],"공시")
        self.assertEqual(select([], [wednesday])["date"],"2026-12-30")
        self.assertIsNone(select([filing("2026-12-29")],[article("202612292359"),article("202701020000")]))

    def test_fallback_uses_new_york_day_and_keeps_source_date(self):
        stock = dict(code="NVDA",market="us",name="엔비디아")
        article = dict(datetime="202612101359", title="엔비디아 매출 증가",
                       officeId="123",articleId="0000000001")
        with patch.dict(sys.modules, {"yfinance":MagicMock()}) as modules:
            modules["yfinance"].Ticker.return_value.get_sec_filings.return_value = []
            with patch.object(q.news, "naver", return_value=[dict(items=[article])]):
                self.assertEqual(q.news.lookup(stock,"2026-12-11","NMS")["date"],"2026-12-09")
                self.assertIsNone(q.news.lookup(stock,"2026-12-12","NMS"))

    def test_previous_filing_survives_news_outage(self):
        stock = dict(code="005930",market="kospi",name="삼성전자")
        filing = dict(datetime="2026-12-10T09:00",itemCode="005930",title="삼성전자 공시",disclosureId=101)
        with patch.object(q.news,"naver",side_effect=[[filing],TimeoutError()]):
            self.assertEqual(q.news.lookup(stock,"2026-12-11",None)["date"],"2026-12-10")

    def test_news_date_name_and_priority(self):
        def article(ts, title):
            return dict(datetime=ts, title=title, officeName="언론사", officeId="123", articleId="0000000001")
        stock = dict(code="NVDA", market="us", name="엔비디아 (NVIDIA)")
        day = "2026-12-11"
        unrelated = [article("202612121400", "엔비디아, 계약 체결"),
                     article("202612111359", "엔비디아, 신제품 출시"),
                     article("202612111900", "다른 회사 실적 발표")]
        self.assertIsNone(q.news.pick_article(stock, day, unrelated))
        articles = unrelated + [article("202612121359", "엔비디아, AI 신제품 출시"),
                                article("202612120400", "엔비디아, 매출 20% 증가")]
        story = q.news.pick_article(stock, day, articles)
        self.assertEqual(story["date"], day)
        self.assertEqual(story["title"], "엔비디아, 매출 20% 증가")
        self.assertEqual(story["url"], "https://n.news.naver.com/mnews/article/123/0000000001")
        kr = dict(code="005930", name="삼성전자", market="kospi")
        self.assertIsNone(q.news.pick_article(kr, day, [article("202612120001", "삼성전자 실적 발표")]))
        self.assertIsNone(q.news.pick_article(kr, day, [article("202612110001", "삼성전자 회장 자녀 근황")]))

    def test_filings_have_correct_day_and_issuer(self):
        day = "2026-12-11"
        kr = dict(itemCode="005930", title="삼성전자 공급계약체결", datetime=day+"T10:00:00", disclosureId=123)
        self.assertIsNone(q.news.kr_filing("035420", day, [kr]))
        self.assertIsNone(q.news.kr_filing("005930", "2026-12-10", [kr]))
        self.assertEqual(q.news.kr_filing("005930", day, [kr])["title"],kr["title"])
        us = dict(type="10-Q",date=day,edgarUrl="https://finance.yahoo.com/sec-filing/NVDA/0000-26-123")
        self.assertIn("분기", q.news.us_filing("NVDA", day, [us])["title"])
        self.assertIsNone(q.news.us_filing("AMD", day, [us]))

    def test_news_failure_is_independent_of_prices(self):
        def broken(*args):
            raise TimeoutError()
        old = {"AMD":dict(as_of="2026-12-10", headline={"date":"2026-12-10"})}
        result = q.refresh(REG, old, "one", "AMD", lambda s:(BARS,None), NOW, broken)
        self.assertEqual(result["items"]["AMD"]["close"],110)
        self.assertNotIn("headline",result["items"]["AMD"])
        self.assertEqual(result["errors"],{})
        self.assertEqual(result["news_errors"],["AMD"])
        calls = []
        def story(stock, day, ticker):
            calls.append(stock["code"])
            return {"date":day,"title":"실적 발표"}
        result = q.refresh(REG, {}, "selected", "NVDA,AMD", lambda s:(BARS,None), NOW, story)
        self.assertEqual(calls,["NVDA","AMD"])
        self.assertEqual(result["items"]["AMD"]["headline"]["date"],"2026-12-11")

    def test_worker_serializes_vendor_errors_before_returning_to_pool(self):
        class MissingPrice(Exception):
            def __init__(self, code, debug_info):
                super().__init__(code)
        def broken():
            raise MissingPrice("AMD", "no price")
        result = q.worker(broken, ())
        self.assertIs(type(result), RuntimeError)
        self.assertEqual(str(result), "MissingPrice")
        result = q.parallel(int, {"invalid":("x",), "valid":("1",)}, 3)
        self.assertEqual(result["valid"], 1)
        self.assertIs(type(result["invalid"]), RuntimeError)

    def test_slow_news_cannot_block_completed_quotes(self):
        events = []
        def price(symbol):
            events.append("price")
            return BARS, None
        def story(*args):
            events.append("news")
        q.refresh(REG, {}, "all", "", price, NOW, story)
        self.assertEqual(events, ["price"] * 4 + ["news"] * 4)

    @unittest.skipUnless(__name__ == "__main__", "worker process test")
    def test_batch_deadline_keeps_finished_jobs(self):
        jobs = {"slow":(10,), **{str(i):(0,) for i in range(67)}}
        start = time.monotonic()
        results = q.parallel(time.sleep, jobs, 1)
        self.assertLess(time.monotonic() - start, 4)
        self.assertIsInstance(results["slow"],TimeoutError)
        self.assertEqual(sum(r is None for r in results.values()),67)

    def test_verified_exchange_for_transferred_stock(self):
        stock = [{"code":"090460", "market":"kosdaq"}]
        for saved, expected in [("090460.KS", "090460.KS"), ("005930.KS", "090460.KQ")]:
            seen = []
            q.refresh(stock, {}, "one", "090460", lambda s:seen.append(s) or (BARS,None), NOW,
                      technical={"090460":{"symbol":saved}})
            self.assertEqual(seen,[expected])

    def test_scope(self):
        for mode, codes, expected in [
            ("one", "005930", ["005930.KS"]),
            ("selected", "AMD,036930,NVDA,AMD", ["AMD", "036930.KQ", "NVDA"]),
            ("all", "", ["005930.KS", "036930.KQ", "AMD", "NVDA"])
        ]:
            seen = []
            q.refresh(REG, {}, mode, codes, lambda s: seen.append(s) or (BARS, None), NOW)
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
            return (BARS[:-1] if s == "NVDA" else BARS), None
        result = q.refresh(REG, old, "selected", "005930,AMD,NVDA", fetch, NOW)
        self.assertEqual(set(result["errors"]), {"AMD", "NVDA"})
        self.assertEqual(result["items"], {**old, "005930": q.quote(BARS, "kospi", NOW)})
        self.assertEqual(set(old), {"AMD", "NVDA"})
        failed = q.refresh(REG, old, "one", "AMD", fetch, NOW)
        self.assertEqual(failed["items"], old)
        self.assertEqual(list(failed["errors"]), ["AMD"])


if __name__ == "__main__":
    unittest.main()

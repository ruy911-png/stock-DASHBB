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
    def test_listing_exchange(self):
        for raw, expected in [('NMS','NASDAQ'),('NGM','NASDAQ'),('NCM','NASDAQ'),('NYQ','NYSE'),('ASE',None),(None,'NYSE')]:
            old = {'AMD': {'exchange':'NYSE'}}
            result = q.refresh(REG, old, 'one', 'AMD', lambda _: (BARS,raw), NOW)
            self.assertEqual(result['items']['AMD'].get('exchange'),expected)

    def test_fallback_is_three_calendar_days_newest_first(self):
        stock = dict(code="005930", market="kospi", name="삼성전자")
        def article(ts):
            return dict(datetime=ts, title="삼성전자 출시", officeId="123",articleId="0000000001")
        def select(rows):
            with patch.object(q.news,"naver",return_value=[dict(items=rows)]) as feed:
                story = q.news.lookup(stock, "2027-01-01", None)
                feed.assert_called_once_with("news/stock/005930",1)
                return story
        friday = article("202701011200")
        thursday = article("202612311100")
        wednesday = article("202612301130")
        self.assertEqual(select([thursday,friday])["date"], "2027-01-01")
        self.assertEqual(select([wednesday,thursday])["date"],"2026-12-31")
        self.assertEqual(select([wednesday])["date"],"2026-12-30")
        self.assertIsNone(select([article("202612292359"),article("202701020000")]))
        self.assertIsNone(select([dict(friday,title="[공시] 삼성전자 공급계약 체결")]))

    def test_fallback_uses_new_york_day_without_requesting_sec_filings(self):
        stock = dict(code="NVDA",market="us",name="엔비디아")
        article = dict(datetime="202612101359", title="엔비디아 매출 증가",
                       officeId="123",articleId="0000000001")
        yf = MagicMock()
        with patch.dict(sys.modules, {"yfinance":yf}):
            with patch.object(q.news, "naver", return_value=[dict(items=[article])]):
                self.assertEqual(q.news.lookup(stock,"2026-12-11","NMS")["date"],"2026-12-09")
                self.assertIsNone(q.news.lookup(stock,"2026-12-12","NMS"))
            yf.Ticker.assert_not_called()

    def test_failed_refresh_never_restores_a_legacy_filing(self):
        previous = q.quote(BARS,"us",NOW)
        legacy = dict(date=previous["as_of"], source="SEC 공시", title="보고서",
                      url="https://finance.yahoo.com/sec-filing/AMD/123")
        old = {"AMD":dict(previous, headline=legacy)}
        def broken(*args):
            raise TimeoutError()
        for prices in (broken,lambda s:(BARS,None)):
            result = q.refresh(REG,old,"one","AMD",prices,NOW,broken)
            self.assertEqual(result["items"]["AMD"],previous)
        self.assertIn("headline",old["AMD"])
        old["AMD"]["headline"] = dict(date=previous["as_of"], source="언론사",title="AMD 신제품 출시",
                                        url="https://n.news.naver.com/mnews/article/123/0000000001")
        result = q.refresh(REG,old,"one","AMD",lambda s:(BARS,None),NOW,broken)
        self.assertEqual(result["items"],old)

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
                         dict(as_of="2026-12-11", close=110, previous_close=100, change_pct=10, currency="USD"))
        # 14:00 Seoul, 15:00 New York
        for market, hour in [("kospi", 5), ("us", 20)]:
            bar = q.quote(BARS, market, NOW.replace(day=11, hour=hour))
            self.assertEqual((bar["as_of"], bar["previous_close"], bar["change_pct"]), ("2026-12-10", 125, -20))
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

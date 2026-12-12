"""Manual, registered-symbol-only regular session quotes."""
import argparse
import json
import math
import multiprocessing
from time import monotonic
import re
from datetime import date, datetime, time, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

import quote_news as news

ROOT = Path(__file__).resolve().parents[1] / "data"
MARKETS = {
    "kospi": (".KS", "Asia/Seoul", time(16), "KRW"),
    "kosdaq": (".KQ", "Asia/Seoul", time(16), "KRW"),
    "us": ("", "America/New_York", time(16, 30), "USD"),
}


def quote(bars, market, now):
    _, zone, cutoff, currency = MARKETS[market]
    local = now.astimezone(ZoneInfo(zone))
    # Keep today's bar out until 30 minutes after normal close.
    eligible = {}
    for day, value in bars:
        session = date.fromisoformat(day)
        if session.weekday() >= 5 or session > local.date():
            continue
        if session == local.date() and local.time() < cutoff:
            continue
        eligible[day] = value
    if len(eligible) < 2:
        raise ValueError("종가 2일 미만")
    prior, latest = sorted(eligible)[-2:]
    previous, close = eligible[prior], eligible[latest]
    for price in (previous, close):
        if not isinstance(price, (float, int)) or not math.isfinite(price) or price <= 0:
            raise ValueError("종가 오류")
    return dict(as_of=latest, close=round(close, 4), previous_close=round(previous, 4),
                change_pct=round((close / previous - 1) * 100, 2), currency=currency)


def listing_exchange(raw):
    return {"NMS":"NASDAQ", "NGM":"NASDAQ", "NCM":"NASDAQ", "NYQ":"NYSE"}.get(raw)


def history(symbol):
    import yfinance as yf
    ticker = yf.Ticker(symbol)
    frame = ticker.history(period="1mo", interval="1d", prepost=False,
                           auto_adjust=False, raise_errors=True, timeout=10)
    bars = [(d.date().isoformat(), value) for d, value in frame["Close"].items()]
    try:
        exchange = ticker.history_metadata.get("exchangeName")
    except Exception:
        exchange = None
    return bars, exchange


def worker(work, args):
    # yfinance exceptions can require constructor arguments lost during pickling.
    # Return only a built-in exception so one failed symbol cannot stop the pool.
    try:
        return work(*args)
    except Exception as exc:
        return RuntimeError(type(exc).__name__)


def parallel(work, jobs, budget):
    """One deadline for the entire batch. Terminate unfinished network calls."""
    if not jobs:
        return {}
    deadline = monotonic() + budget
    results = {}
    with multiprocessing.Pool(min(4, len(jobs))) as pool:
        pending = {code: pool.apply_async(worker, (work, args)) for code, args in jobs.items()}
        for code, job in pending.items():
            try:
                results[code] = job.get(timeout=max(0, deadline - monotonic()))
            except multiprocessing.TimeoutError:
                results[code] = TimeoutError("조회 시간 초과")
            except Exception as exc:
                results[code] = exc
    return results


def sequential(work, jobs, budget):
    """Deterministic runner for injected local data sources."""
    results = {}
    for code, args in jobs.items():
        try:
            results[code] = work(*args)
        except Exception as exc:
            results[code] = exc
    return results


def refresh(registry, old, mode, codes, fetch, now, headline=None, run=sequential, technical=None):
    stocks = {a["code"]: a for a in registry}
    if mode == "all" and not codes:
        targets = list(stocks)
    elif mode in ("one", "selected"):
        targets = [s.strip() for s in codes.split(",")]
        if mode == "one" and len(targets) != 1:
            raise ValueError("한 종목만 선택하세요")
    else:
        raise ValueError("갱신 범위 오류")
    if not targets or any(not c or c not in stocks for c in targets):
        raise ValueError("저장소에 등록된 종목을 선택하세요")

    items = {code: entry.copy() for code, entry in old.items()}
    for entry in items.values():
        if not news.is_article(entry.get("headline")):
            entry.pop("headline", None)
    errors, news_errors = {}, []
    prices, stories = {}, {}
    for code in dict.fromkeys(targets):
        market = stocks[code]["market"]
        pattern = r"[A-Z]+(?:[.-][A-Z]+)?" if market == "us" else r"[0-9]{6}"
        if market not in MARKETS or not re.fullmatch(pattern, code):
            errors[code] = "미지원 코드"
            continue
        symbol = code.replace(".", "-") + MARKETS[market][0]
        # A transferred KRX listing can retain its old market label in the analysis.
        verified = (technical or {}).get(code, {}).get("symbol")
        if market != "us" and verified in (code + ".KS", code + ".KQ"):
            symbol = verified
        prices[code] = (symbol,)

    for code, result in run(fetch, prices, min(120, 15 + len(prices) * 2)).items():
        try:
            if isinstance(result, Exception):
                raise result
            bars, exchange = result
            entry = quote(bars, stocks[code]["market"], now)
            if entry["as_of"] < old.get(code, {}).get("as_of", ""):
                raise ValueError("저장된 종가보다 과거")
            if stocks[code]["market"] == "us":
                listing = listing_exchange(exchange) if exchange else old.get(code, {}).get("exchange")
                if listing in ("NASDAQ", "NYSE"):
                    entry["exchange"] = listing
            items[code] = entry
            if headline:
                stock = stocks[code]
                info = {key:stock.get(key, "") for key in ("name", "code", "market")}
                stories[code] = (info, entry["as_of"], exchange)
        except Exception as exc:
            errors[code] = str(exc) if type(exc) in (ValueError, RuntimeError) else type(exc).__name__
            print(code, "조회 실패", errors[code])

    for code, story in run(headline, stories, min(30, 6 + len(stories))).items():
        entry = items[code]
        if isinstance(story, Exception):
            news_errors.append(code)
            print(code, "뉴스 조회 실패", type(story).__name__)
            previous = old.get(code, {})
            if previous.get("as_of") == entry["as_of"] and news.is_article(previous.get("headline")):
                entry["headline"] = previous["headline"]
        elif story:
            entry["headline"] = story
    return dict(items=items, errors=errors, news_errors=news_errors, requested=len(set(targets)))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--mode", required=True, choices=["one", "selected", "all"])
    parser.add_argument("--codes", default="")
    parser.add_argument("--request-id", default="manual")
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()
    path = ROOT / "quotes.json"
    registry = json.loads((ROOT / "analyses-backup.json").read_text())
    old = json.loads(path.read_text())["items"] if path.exists() else {}
    tech_path = ROOT / "technical" / "latest.json"
    tech = json.loads(tech_path.read_text())["items"] if tech_path.exists() else {}
    result = refresh(registry, old, args.mode, args.codes, history, datetime.now(timezone.utc),
                     news.lookup, parallel, tech)
    result["request_id"] = args.request_id
    output = json.dumps(result, ensure_ascii=False, indent=2, allow_nan=False) + "\n"
    failed = len(result["errors"])
    print(f'{result["requested"]}종목 중 {failed}건 실패')
    if failed == result["requested"]:
        raise SystemExit("전체 실패 — 기존 파일 유지")
    if args.dry_run:
        print(output)
    else:
        path.write_text(output)


if __name__ == "__main__":
    main()

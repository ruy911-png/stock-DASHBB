"""Manual, registered-symbol-only regular session quotes."""
import argparse
import json
import math
import re
from datetime import date, datetime, time, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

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
    return dict(as_of=latest, close=round(close, 4),
                change_pct=round((close / previous - 1) * 100, 2), currency=currency)


def history(symbol):
    import yfinance as yf
    frame = yf.Ticker(symbol).history(period="1mo", interval="1d", prepost=False,
                                      auto_adjust=False, raise_errors=True, timeout=10)
    return [(d.date().isoformat(), value) for d, value in frame["Close"].items()]


def refresh(registry, old, mode, codes, fetch, now):
    markets = {a["code"]: a["market"] for a in registry}
    if mode == "all" and not codes:
        targets = list(markets)
    elif mode in ("one", "selected"):
        targets = [s.strip() for s in codes.split(",")]
        if mode == "one" and len(targets) != 1:
            raise ValueError("한 종목만 선택하세요")
    else:
        raise ValueError("갱신 범위 오류")
    if not targets or any(not c or c not in markets for c in targets):
        raise ValueError("저장소에 등록된 종목을 선택하세요")

    items, errors = old.copy(), {}
    for code in dict.fromkeys(targets):
        market = markets[code]
        pattern = r"[A-Z]+(?:[.-][A-Z]+)?" if market == "us" else r"[0-9]{6}"
        if market not in MARKETS or not re.fullmatch(pattern, code):
            errors[code] = "미지원 코드"
            continue
        try:
            bars = fetch(code.replace(".", "-") + MARKETS[market][0])
            entry = quote(bars, market, now)
            if entry["as_of"] < old.get(code, {}).get("as_of", ""):
                raise ValueError("저장된 종가보다 과거")
            items[code] = entry
        except Exception as exc:
            errors[code] = str(exc) if type(exc) is ValueError else type(exc).__name__
            print(code, "조회 실패", errors[code])
    return dict(items=items, errors=errors, requested=len(set(targets)))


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
    result = refresh(registry, old, args.mode, args.codes, history, datetime.now(timezone.utc))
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

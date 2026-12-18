"""국장 종목의 PER·업종PER·PBR·BPS(사용자 요청 2026-12-18, 현재 값은 와이즈리포트로 통일) — 숫자는 코드만.

출처: 와이즈리포트(FnGuide) 종목 페이지 comp.wisereport.co.kr/company/c1010001.aspx?cmp_cd=<코드>
      시험(probe-kr-sector, 2026-12-17)에서 실행 서버로 3종목 모두 받아짐. 네이버 '동일업종 PER'·KRX(pykrx)는 실패, 업종 PBR은 없음.
출력: data/technical/sector.json — {"items": {코드: {per, sector_per, as_of, source}}}. 받기 실패하면 그 종목의 이전 값을 그대로 둔다.
      업종 분류 기준은 확인하지 못했다(원익IPS·삼성전자가 같은 21.10).
사용: python3 scripts/sector-per.py --tickers 005930,035420
"""
from __future__ import annotations

import argparse
import importlib.util
import json
import re
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "data" / "technical" / "sector.json"
URL = "https://comp.wisereport.co.kr/company/c1010001.aspx?cmp_cd={code}"
SOURCE = "와이즈리포트"
NOTE = "업종PER은 와이즈리포트(FnGuide) 종목 페이지 값. 업종 분류 기준은 미확인"
NUM = r"(-?\d[\d,]*\.?\d*)"

_spec = importlib.util.spec_from_file_location("probe", ROOT / "scripts" / "probe-kr-sector.py")
probe = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(probe)


def _num(pattern: str, page: str):
    m = re.search(pattern, page)
    return float(m.group(1).replace(",", "")) if m else None


def parse(page: str) -> dict:
    return {"per": _num(r"(?<![가-힣A-Za-z])PER\s+" + NUM, page),
            "sector_per": _num(r"업종\s*PER\s+" + NUM, page),
            "pbr": _num(r"(?<![가-힣A-Za-z])PBR\s+" + NUM, page),
            "bps": _num(r"(?<![가-힣A-Za-z])BPS\s+" + NUM, page)}


def korean_codes(codes) -> list[str]:
    return [c for c in codes if re.fullmatch(r"\d{6}", c)]


def merge(old: dict, fetched: dict, as_of: str) -> dict:
    items = dict((old or {}).get("items", {}))
    for code, v in fetched.items():
        if v and v.get("sector_per") is not None:
            items[code] = {"per": v["per"], "sector_per": v["sector_per"], "pbr": v.get("pbr"), "bps": v.get("bps"),
                           "as_of": as_of, "source": SOURCE}
    return {"source_note": NOTE, "items": items}


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--tickers", default="")
    ap.add_argument("--out", default=str(OUT))
    args = ap.parse_args()
    out = Path(args.out)
    codes = korean_codes([c.strip() for c in args.tickers.split(",") if c.strip()])
    if not codes:
        print("국장 종목 없음 — 업종 PER 수집 건너뜀")
    fetched = {}
    for code in codes:
        try:
            fetched[code] = parse(probe.text(probe.fetch(URL.format(code=code))))
        except Exception as e:  # 받기 실패는 그 종목만 건너뛴다(이전 값 유지)
            print(f"{code}: 실패 {type(e).__name__} {e}"[:200])
            fetched[code] = None
            continue
        print(f"{code}: PER {fetched[code]['per']} / 업종PER {fetched[code]['sector_per']} / PBR {fetched[code]['pbr']} / BPS {fetched[code]['bps']}")
    old = json.loads(out.read_text(encoding="utf-8")) if out.exists() else {}
    today = (datetime.now(timezone.utc) + timedelta(hours=9)).strftime("%Y-%m-%d")
    out.write_text(json.dumps(merge(old, fetched, today), ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

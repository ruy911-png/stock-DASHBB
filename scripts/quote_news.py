"""Choose one verifiable filing or company headline from the closing day or two preceding calendar days."""
import html
import re
from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

SEOUL = ZoneInfo("Asia/Seoul")
NEW_YORK = ZoneInfo("America/New_York")
US_FORMS = {"10-K": "연간 보고서", "10-Q": "분기 보고서", "8-K": "주요 사항 보고서",
            "20-F": "해외 기업 연간 보고서", "6-K": "해외 기업 주요 사항 보고서"}
EVENTS = (
    r"영업이익|매출|실적|순이익|흑자|적자|자사주|배당|증자|감자|수주|공급계약|합병|인수|가이던스",
    r"계약|공급|협력|승인|출시|양산|개발|특허|수출|규제|소송|상장|투자 유치|판매|임대|생산",
    r"급등|급락|상한가|하한가|신고가|신저가|주가|목표가|반등|하락|상승",
)


def kr_filing(code, day, rows):
    for row in rows:
        ident = str(row.get("disclosureId", ""))
        if (row.get("itemCode") == code and row.get("datetime", "")[:10] == day
                and ident.isdigit() and row.get("title")):
            return dict(date=day, title=html.unescape(row["title"]), source="공시",
                        url=f"https://m.stock.naver.com/domestic/stock/{code}/disclosure/{ident}")


def us_filing(code, day, rows):
    for row in rows:
        form = row.get("type")
        url = row.get("edgarUrl", "")
        if (str(row.get("date")) == day and form in US_FORMS
                and url.startswith(f"https://finance.yahoo.com/sec-filing/{code}/")):
            return dict(date=day, title=f"{US_FORMS[form]} 제출 ({form})", source="SEC 공시", url=url)


def published(row, zone):
    try:
        return datetime.strptime(row["datetime"], "%Y%m%d%H%M").replace(tzinfo=SEOUL).astimezone(zone)
    except (ValueError, TypeError, KeyError):
        return None


def pick_article(stock, day, articles):
    us = stock["market"] == "us"
    zone = NEW_YORK if us else SEOUL
    name = stock["name"].split("(")[0].strip()
    aliases = [name, stock["code"]] + {"GOOGL":["구글", "알파벳"], "005930":["삼전"]}.get(stock["code"], [])
    names = [re.escape(s) for s in aliases if s]
    subject = re.compile(r"(?<![a-z0-9])(?:" + "|".join(names) + r")(?![a-z0-9])", re.I)
    candidates = []
    for row in articles:
        timestamp = published(row, zone)
        if not timestamp or timestamp.date().isoformat() != day:
            continue
        title = html.unescape(row.get("titleFull") or row.get("title") or "").strip()
        office, article = row.get("officeId", ""), row.get("articleId", "")
        if not (re.fullmatch(r"\d{3}", office) and re.fullmatch(r"\d{10}", article) and subject.search(title)):
            continue
        priority = next((i for i, pattern in enumerate(EVENTS) if re.search(pattern, title)), None)
        if priority is None:
            continue
        item = dict(date=day, title=title, source=row.get("officeName") or "네이버 뉴스",
                    url=f"https://n.news.naver.com/mnews/article/{office}/{article}")
        candidates.append((priority, -timestamp.timestamp(), item))
    return min(candidates, key=lambda x:x[:2])[2] if candidates else None


def naver(path, page=1):
    import requests
    r = requests.get("https://m.stock.naver.com/api/" + path,
                     params={"pageSize":20, "page":page}, timeout=5)
    r.raise_for_status()
    return r.json()


def lookup(stock, day, exchange):
    code = stock["code"]
    us = stock["market"] == "us"
    close = date.fromisoformat(day)
    days = [(close - timedelta(days=i)).isoformat() for i in range(3)]
    # Fetch each feed once for the window. A newer article beats an older filing.
    filing_failed = False
    best = None
    try:
        if us:
            import yfinance as yf
            filings = yf.Ticker(code).get_sec_filings() or []
            pick_filing = us_filing
        else:
            filings = naver(f"stock/{code}/disclosure")
            pick_filing = kr_filing
        for candidate in days:
            best = pick_filing(code, candidate, filings)
            if best:
                if candidate == day:
                    return best
                break
    except Exception:
        filing_failed = True

    if us:
        suffix = {"NMS":"O", "NGM":"O", "NCM":"O", "NYQ":"N", "ASE":"A"}.get(exchange)
        if not suffix:
            if best:
                return best
            raise ValueError("미지원 거래소")
        code += "." + suffix
    zone = NEW_YORK if us else SEOUL
    for page in range(1, 5):
        try:
            groups = naver("news/stock/" + code, page)
        except Exception:
            if best:
                return best
            raise
        rows = [row for group in groups for row in group.get("items", [])]
        for candidate in days:
            if best and candidate <= best["date"]:
                break
            article = pick_article(stock, candidate, rows)
            if article:
                best = article
                break
        if len(groups) < 20 or (best and best["date"] == day):
            break
        # Groups are newest first. A nested related article can be much older.
        lead = groups[-1].get("items") or []
        oldest = published(lead[0], zone) if lead else None
        if oldest:
            last_day = oldest.date().isoformat()
            if last_day < days[-1] or (best and last_day <= best["date"]):
                break
    if not best and filing_failed:
        raise ValueError("공시 조회 실패")
    return best

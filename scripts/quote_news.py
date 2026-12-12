"""Choose one company news article from the closing day or two preceding calendar days."""
import html
import re
from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

SEOUL = ZoneInfo("Asia/Seoul")
NEW_YORK = ZoneInfo("America/New_York")
EVENTS = (
    r"영업이익|매출|실적|순이익|흑자|적자|자사주|배당|증자|감자|수주|공급계약|합병|인수|가이던스",
    r"계약|공급|협력|승인|출시|양산|개발|특허|수출|규제|소송|상장|투자 유치|판매|임대|생산",
    r"급등|급락|상한가|하한가|신고가|신저가|주가|목표가|반등|하락|상승",
)


def is_article(story):
    # Older snapshots can contain a disclosure instead of a press article.
    return bool(story and re.fullmatch(r"https://n\.news\.naver\.com/mnews/article/[0-9]{3}/[0-9]{10}", story.get("url", ""))
                and "공시" not in story.get("source", "")
                and "공시" not in story.get("title", ""))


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
        if not subject.search(title):
            continue
        priority = next((i for i, pattern in enumerate(EVENTS) if re.search(pattern, title)), None)
        if priority is None:
            continue
        item = dict(date=day, title=title, source=row.get("officeName") or "네이버 뉴스",
                    url=f"https://n.news.naver.com/mnews/article/{office}/{article}")
        if is_article(item):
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
    best = None
    if us:
        suffix = {"NMS":"O", "NGM":"O", "NCM":"O", "NYQ":"N", "ASE":"A"}.get(exchange)
        if not suffix:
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
    return best

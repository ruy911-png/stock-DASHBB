"""국장 업종 PER·PBR 출처 시험(사용자 요청 2026-12-17). 실행 서버에서 세 출처가 실제로 값을 주는지 표로 보여 준다.
커밋하지 않는다(시험용). 사용: python3 scripts/probe-kr-sector.py --codes 005930,035420
① 네이버 종목 페이지 '동일업종 PER' ② 와이즈리포트(FnGuide) 종목 페이지 업종 PER·PBR ③ 한국거래소(pykrx) 업종지수 PER·PBR
"""
import argparse
import html as htmllib
import re
from datetime import date, timedelta

NUM = r'(-?\d[\d,]*\.?\d*)'
NEAR = 40  # 라벨 뒤 이 글자 수 안의 첫 숫자만 그 라벨의 값으로 본다


def text(raw):
    t = re.sub(r'<(script|style)[^>]*>.*?</\1>', ' ', raw, flags=re.S | re.I)
    t = htmllib.unescape(re.sub(r'<[^>]+>', ' ', t))
    t = re.sub(r'\s+', ' ', t).strip()
    return re.sub(r' (?=[배%])', '', t)


def value_after(page, labels):
    for label in labels:
        for m in re.finditer(re.escape(label), page):
            tail = page[m.end():m.end() + NEAR]
            n = re.search(NUM, tail)
            if n:
                return float(n.group(1).replace(',', ''))
    return None


def context(page, label, width=60):
    i = page.find(label)
    return '' if i < 0 else page[max(0, i - width):i + len(label) + width]


def line(source, code, values, error):
    if error:
        return f'| {source} | {code} | - | 실패: {error} |'
    shown = ', '.join(f'{k} {"없음" if v is None else v}' for k, v in values.items())
    ok = values and all(v is not None for v in values.values())
    return f'| {source} | {code} | {shown} | {"성공" if ok else "값 없음"} |'


def fetch(url):
    import requests
    r = requests.get(url, timeout=20, headers={'User-Agent': 'Mozilla/5.0'})
    if r.status_code != 200:
        raise RuntimeError(f'HTTP {r.status_code}')
    r.encoding = r.apparent_encoding or r.encoding
    return r.text


def probe_page(source, url, labels, code, notes):
    try:
        page = text(fetch(url))
    except Exception as e:  # 시험 결과로 그대로 보고
        return line(source, code, {}, f'{type(e).__name__} {e}'[:120])
    values = {name: value_after(page, ls) for name, ls in labels.items()}
    for ls in labels.values():
        for lab in ls:
            c = context(page, lab)
            if c:
                notes.append(f'{source} {code} [{lab}] …{c}…')
                break
    notes.append(f'{source} {code} 페이지 글자 수 {len(page)}')
    return line(source, code, values, None)


def probe_krx(notes):
    try:
        from pykrx import stock
    except Exception as e:
        return [line('KRX(pykrx)', '-', {}, f'설치 실패 {e}'[:120])]
    rows = []
    for back in range(1, 8):
        d = (date.today() - timedelta(days=back)).strftime('%Y%m%d')
        try:
            df = stock.get_index_fundamental(d)
        except Exception as e:
            rows.append(line('KRX(pykrx)', d, {}, f'{type(e).__name__} {e}'[:120]))
            continue
        if df is None or df.empty:
            notes.append(f'KRX {d}: 빈 결과')
            continue
        notes.append(f'KRX {d} 열: {list(df.columns)} / 행 {len(df)}')
        notes.append('KRX 앞 5행:\n' + df.head().to_string())
        cols = {c: c for c in df.columns}
        per = 'PER' in cols and df['PER'].notna().any()
        pbr = 'PBR' in cols and df['PBR'].notna().any()
        rows.append(line('KRX(pykrx)', d, {'업종지수 PER': 'O' if per else None, '업종지수 PBR': 'O' if pbr else None}, None))
        return rows
    return rows or [line('KRX(pykrx)', '-', {}, '최근 7일 모두 빈 결과')]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--codes', default='005930,035420')
    codes = [c.strip() for c in ap.parse_args().codes.split(',') if c.strip()]
    rows, notes = [], []
    for code in codes:
        rows.append(probe_page('네이버', f'https://finance.naver.com/item/main.naver?code={code}',
                               {'업종 PER': ['동일업종 PER', '동일업종PER']}, code, notes))
        rows.append(probe_page('와이즈리포트', f'https://comp.wisereport.co.kr/company/c1010001.aspx?cmp_cd={code}',
                               {'업종 PER': ['업종PER', '업종 PER'], '업종 PBR': ['업종PBR', '업종 PBR']}, code, notes))
    rows += probe_krx(notes)
    print('| 출처 | 코드/날짜 | 값 | 결과 |\n|---|---|---|---|')
    print('\n'.join(rows))
    print('\n주변 글자(값을 제대로 집었는지 사람이 확인):')
    print('\n'.join(notes))


if __name__ == '__main__':
    main()

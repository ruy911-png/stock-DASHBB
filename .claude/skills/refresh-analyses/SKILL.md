---
name: refresh-analyses
description: 종목분석 모음의 지정 종목을 오늘 날짜 기준으로 다시 분석해 data/analyses-backup.json에 오늘자 분석을 추가한다. GitHub Actions(refresh-analyses.yml)와 PC에서 같은 절차로 쓴다. 인자 = 종목코드/티커 쉼표 구분(예: /refresh-analyses 005930,SCHW).
allowed-tools: Agent, Read, Write, Edit, Grep, Glob, WebSearch, WebFetch, Bash(npm run build), Bash(npm run check), Bash(node scripts/validate-analyses.mjs), Bash(node scripts/unconfirmed.mjs *), Bash(node scripts/show-analysis.mjs *), Bash(date *)
---

# 종목분석 오늘자 재분석

대상: `$ARGUMENTS` (종목코드/티커를 쉼표로 구분. 비어 있으면 중단하고 "대상 종목 없음"이라고 답한다)

## 절차
1. 대상 종목마다 `node scripts/show-analysis.mjs <코드>`로 기존 항목(name·market·tags·최신 분석)을 본다 — python·awk·cat으로 JSON을 뒤지지 않는다(권한 거부로 턴만 낭비, 2026-10-30 11번). 고칠 때만 Read·Edit로 파일을 연다.
   - **목록에 없는 코드는 신규 종목이다.** `data/technical/latest.json`의 `items[code]`에 `new: true`와 함께 코드가 판별한 `market`(일봉이 있는 쪽: kospi/kosdaq/us)과 `name_hint`(야후 회사명, 참고용)가 있다. 정식 회사명(국장은 한글 상호, 미국은 통용 한글 표기 + 티커)은 웹검색으로 확인한다. `items[code]`가 없으면(일봉 조회 실패 = 코드가 틀렸을 가능성) 그 종목은 만들지 않고 요약에 "코드/티커 확인 필요"라고 적는다.
2. `data/technical/latest.json`을 읽는다. 종목별 `items[code]`에 코드가 계산한 숫자(종가·이동평균 5/20/60/120·배열 상태·RSI(14)·거래량과 20일 평균 대비·52주 고저 대비·1/3/6개월 수익률, `as_of` 날짜)가 있다. **기술적분석의 숫자는 오직 이 파일의 값만 쓴다.** 없으면(`failed`에 있거나 항목 없음) 기술적분석은 `"• 미확인(일봉 조회 실패)"` 한 줄로 쓴다.
3. 종목마다 `company-analyst`, `fundamental-analyst`, `valuation-analyst` 서브에이전트를 **한 메시지에서 동시에, run_in_background: false로** 호출한다(technical-analyst는 차트가 없으니 호출하지 않는다). 여러 종목이면 종목×3을 모두 한 메시지에서 보낸다. 모든 결과가 돌아오기 전에는 다음 단계로 가지 않는다. 각 호출에 아래 한 줄을 그대로 붙인다:
   > "Sources: KR=네이버금융(DART는 웹검색 우회) / US=Yahoo Finance→Investing.com / 목표주가 컨센서스: US=StockAnalysis(1순위)→Yahoo Finance 분석 탭, KR=네이버금융 투자의견, Simply Wall St 금지, 인원·범위·기준일 함께 / Macro=FRED(미국)·ECOS(한국). Cite source+as-of date, say '미확인(이유)' instead of fabricating — but try one alternative source before giving up (see SKILL 대체 출처), and write not-yet-released results as '발표 예정(날짜)' not 미확인, no buy/sell recommendation. Keep it compact: max 3 bullets per section, one short parenthetical citation per bullet at most — this feeds a dashboard card, not a research report. 오늘 날짜: {오늘, YYYY-MM-DD}. 현금흐름(OCF·FCF·capex)과 PBR(BPS 포함)은 반드시 다룬다."
4. 결과로 CLAUDE.md의 '종목분석 리포트 컨벤션'대로 5개 섹션을 쓴다(섹션당 최대 3개 bullet, bullet은 `• `로 시작하고 `\n`으로 구분, bullet당 출처 괄호 최대 1개, 확인 불가는 `미확인(이유)` — 괄호를 띄우지 않고 바로 붙인다(예: `점유율은 미확인(공개 자료 없음)`). 아직 발표 전인 실적은 미확인이 아니라 `11월 6일 발표 예정`(날짜를 모르면 `발표 전`)으로 쓴다, 매수·매도 추천 금지, 컨센서스·목표주가는 사실 보고로만):
   - `overview` 기업개요 ← company-analyst
   - `moat` 경제적해자 ← company-analyst의 경쟁우위 + 그 우위를 위협하는 리스크. **3개 bullet = 강점 2개 + `리스크:` 1개**(사용자 지적 2026-11-24 포티넷·2026-11-27 모건스탠리: 강점 1개뿐이라 빈약). 강점은 해자 종류(전환비용·규모·네트워크·무형자산·원가)를 드러내고, 그중 1개 이상은 **숫자 근거**(점유율·고객 수·고객자산·재계약률·매출총이익률 등)를 담는다. 숫자를 못 찾으면 웹검색으로 보강하고, 끝내 없으면 다른 강점으로 바꾼다. 6단계 검사기가 `[해자 빈약]`으로 잡는다
   - `fundamental` 기본적분석 ← fundamental-analyst (현금흐름 bullet 필수). **첫 bullet(최근 분기 실적)에는 매출과 이익(영업이익·순이익·EPS 중 하나 이상) 각각의 전년 동기 대비 증감률을 부호와 함께 쓴다**(예: `순매출 203.4억 달러(+11.6%), 희석 EPS 3.03달러(+8.2%)`, 사용자 지적 2026-10-30: '전년 182억'만 쓰거나 매출 증감만 있으면 안 됨). `(전년 1.98)`처럼 전년 값을 쓴 항목엔 증감률도 함께. 적자는 `적자 전환`·`흑자 전환`·`적자 축소/확대`로 써도 된다. 회사 발표의 증감률을 우선 쓰고, 없으면 원문의 정확한 두 값(반올림 전)으로 계산한다. 발표 전이면 `M월 D일 발표 예정`, 끝내 없으면 `증감률은 미확인(이유)`
   - 용어: NII는 `순이자이익(NII)`, CET1은 쓰지 않음, TTM은 `최근 12개월`, GMV는 `총거래액(GMV)` (CLAUDE.md 작성 규칙). 낯선 해외 기관·제도 용어는 처음 나올 때 풀어 쓴다(예: 신협(신용협동조합), 사용자 지적 2026-12-17) — 6단계 검사기가 `[용어]`로 잡는다
   - `technical` 기술적분석 ← 2의 숫자로만 작성. 3개 bullet: ① 추세·이동평균(종가와 20/120일선 대비, 배열 상태) — `data/technical/profiles.json`의 `items[code].main_labels`(카드에 보이는 대표 유형 2개 이내, 없으면 `labels` 앞 2개. 예: 추세 지속형·고변동형)가 있으면 이 bullet 끝에 "종목 특성: …" 으로 덧붙인다 ② RSI(14)와 거래량(20일 평균 대비) ③ 52주 고저 대비 위치와 1/3/6개월 수익률. 각 bullet 끝에 `(코드 계산, yfinance 일봉, as_of 날짜)`를 붙인다. 과매수·과매도는 RSI 70/30 기준의 사실 서술만 하고 전망·권유는 쓰지 않는다. 유형의 근거 숫자는 카드의 '종목 특성' 블록이 따로 보여 주므로 여기서 반복하지 않는다
   - `valuation` 밸류에이션 ← valuation-analyst (PER과 PBR·BPS bullet 필수). 자체 과거평균과 동종 비교 둘 다(사용자 결정 2026-12-17 잭헨리). 3줄 배분 = ① 현재 PER·PBR(BPS) + 자체 과거 ② 동종 2~3곳 ③ 목표주가. 6단계 검사기가 `[동종 비교]`로 잡는다. 국장은 동종 비교 제외(사용자 결정 2026-12-17: 네이버 접속이 자주 막힘) — 업종 PER 비교를 쓴다(사용자 요청 2026-12-18, 아래 ①): `data/technical/sector.json`의 그 종목 `per`·`sector_per`·`as_of`를 그대로 옮겨 'PER A배, 업종 PER B배 (와이즈리포트, as_of)'. 숫자를 새로 찾지 않는다. 그 종목 값이 없으면 ②에 자체 과거를 더 쓴다. 6단계 검사기가 값이 있는데 빠지면 `[업종 PER]`로 잡는다. 국장 밸류에이션 3줄(사용자 결정 2026-12-18 코스맥스: 출처마다 PER이 달라 와이즈리포트로 통일) = ① 'PER A배·PBR B배(BPS C원), 업종 PER D배 (와이즈리포트, as_of)' — `data/technical/sector.json` 값 그대로 ② 자체 과거평균 ③ 목표주가. 첫 줄 값이 파일과 다르면 `[국장 현재 값]`으로 잡는다
   - 목표주가 컨센서스 출처(사용자 결정 2026-10-08): 미국 = StockAnalysis(S&P Global 집계, `stockanalysis.com/stocks/<티커>/forecast/`) 1순위, Yahoo Finance 분석 탭(LSEG) 2순위, MarketBeat 보조. 한국 = 네이버금융 종목 페이지 투자의견·목표주가(FnGuide). **Simply Wall St는 쓰지 않는다**(오래된 목표가가 섞여 평균이 낮게 나옴). 형식: `목표주가 평균 $195.57(31명, 범위 $80~255, 2026-09-30 기준, StockAnalysis)`처럼 **인원·범위·기준일**을 같이 적고, 평균 하나만 적지 않는다. 사실 보고이며 권유 아님
   - 문장 길이(사용자 결정 2026-10-08): bullet 하나는 **90자 이내, 문장 2개 이내**(출처 괄호 제외). 화면이 한 줄 40자라 2줄 안에 끝나게. 숫자를 더 넣어야 하면 bullet을 나눈다(섹션당 3개 한도 안에서)
   - `summary` 한 줄 요약(사용자 결정 2026-10-08, 카드 맨 위 노란 줄) ← 5개 섹션을 다 쓴 뒤 메인이 쓴다. **고정 기준**: 「이 종목의 실적·주가를 지금 가장 크게 움직이는 사실 1문장」 + 숫자 2~3개(① 최근 분기 실적 또는 그 증감 ② PER 또는 PBR 1개 ③ 52주 고점 대비 위치). 숫자는 위 섹션에 쓴 값을 그대로 옮기고 새로 만들지 않는다(검증기가 섹션에 없는 숫자를 막는다). 160자 이내 한 줄, 출처 괄호 없음, 매수·매도·전망 표현 금지. 확인 안 된 값은 넣지 않는다
5. 항목을 넣는다: `{ "ai": "claude", "date": "<오늘 월.일, 예: 10.5 — 앞자리 0 없이, 한국 시간 기준. `date +%-m.%-d`로 읽는다(워크플로는 TZ=Asia/Seoul)>", summary, overview, moat, fundamental, technical, valuation }`. 같은 `ai`·`date`가 이미 있으면 그 항목을 바꾸고, 아니면 `ais` 맨 앞에 넣고 최신 5개만 남긴다. `code`·`name`·`market`·`price`·`chg`는 그대로 두고, `tags`는 명백히 낡았을 때만 3개 이내로 고친다. 목록 화면에는 **첫 번째 태그 1개만** 보이므로 첫 태그는 업종(예: 반도체, 소프트웨어, 손해보험)으로 둔다(사용자 결정 2026-10-06). 다른 종목 항목은 건드리지 않는다.
   - **신규 종목**은 배열 맨 앞에 새 항목을 만든다: `{ "code": "<입력한 코드 — 국장 6자리, 미국은 대문자 티커>", "name": "<확인한 회사명>", "price": 0, "chg": 0, "market": "<latest.json의 market>", "tags": ["핵심 키워드 3개 이내"], "ais": [<오늘 항목>] }`.
   - JSON은 UTF-8, 들여쓰기 2칸, 파일 끝 줄바꿈 하나로 저장한다.
6. **미확인 다시 찾기**(사용자 요청 2026-10-29: 미확인이 너무 많다). `node scripts/unconfirmed.mjs <대상 종목 쉼표 구분>`을 돌린다. 각 종목의 최신 분석에서 ① 이유 없는 `미확인` ② 한 분석에 미확인 4개 이상 ③ 기본적분석 첫 bullet에 매출·이익 각각의 증감률 없음(전년 값만 쓴 항목 포함), ④ 해자 빈약(강점 2개 미만·숫자 근거 없음·리스크 없음)을 잡아 목록으로 보여 준다(종료 코드 1). 걸리면 **목록에 나온 항목만** 메인이 직접 WebSearch/WebFetch로 더 찾는다 — 서브에이전트를 다시 부르지 않는다. **분석 시간을 늘리지 않도록**(사용자 요청 2026-10-29: 분석 시간도 고려):
   - 다시 찾기는 **한 번만** 한다. 모든 종목·항목의 검색을 **한 메시지에서 동시에** 보낸다(항목마다 검색 1번 + 필요하면 페이지 1~2개)
   - 종목당 **최대 3개 항목**, 우선순위: ① 실적 발표일·연간 가이던스 ② 자체 과거·동종 PER·PBR ③ 점유율. '영향 규모'처럼 원래 수치가 드문 항목은 다시 찾지 않고 `미확인(수치 근거 없음)`으로 이유만 단다
   대체 출처(앞에서부터, 항목당 최대 2곳):
   - 연간 가이던스·실적 발표일: 회사 IR 보도자료·SEC 8-K(국장은 DART·회사 IR) → 실적 발표 일정 기사. 발표 전이면 `M월 D일 발표 예정`으로 쓴다
   - 자체 과거평균 PER·PBR: StockAnalysis `stockanalysis.com/stocks/<티커>/financials/ratios/`(연도별 PE·PB) → Macrotrends `price-book` 페이지. 국장은 네이버금융 종목 페이지 '기업실적분석' 표의 연도별 PER·PBR. 여러 해가 적자라 평균이 의미 없으면 그 사실을 쓴다(미확인 아님)
   - 동종 PER·PBR(미국 종목만, 국장은 동종 비교 제외): 같은 업종 경쟁사 2~3곳의 현재 값(StockAnalysis statistics)
   - 점유율: 회사 10-K·사업보고서의 경쟁 항목 → 업계 보고서·기사. 회사 단독 수치가 없고 상위 몇 개사 합산만 있으면 그걸 쓴다
   찾으면 값과 출처로 바꾸고, 끝내 없으면 `미확인(공개 자료 없음)`처럼 이유를 단다. 다시 `node scripts/unconfirmed.mjs`를 돌려 확인하고, 그래도 걸리면 더 찾지 않고 남은 항목을 요약에 적는다. 숫자는 이번에 찾은 출처가 있는 값만 쓴다(지어내지 않는다).
7. `node scripts/validate-analyses.mjs` → `npm run build` → `npm run check`를 차례로 돌리고, 실패하면 고친 뒤 다시 돌린다.
8. **git commit·push는 하지 않는다**(워크플로가 한다). 마지막에 요약만 쓴다: 처리한 종목, 건너뛴 종목(이유), 기술적분석을 미확인으로 둔 종목, **종목별 미확인 개수(다시 찾기 전 → 후)와 남은 미확인의 이유**, 신뢰도 자가체크(5점 만점).

## 금지
- **파일은 Read·Edit·Write 도구로만 읽고 고친다.** Bash는 `npm run build`, `npm run check`, `node scripts/validate-analyses.mjs`, `node scripts/unconfirmed.mjs <코드>`, `node scripts/show-analysis.mjs <코드>`, `date`만 허용되며(명령 하나씩 — `;`·`&&`로 잇거나 `| tail`을 붙이면 거부된다) 그 밖의 명령(python/node 스크립트로 JSON 고치기, cat, git 등)은 권한 거부로 실패한다 — 시도하지 말고, 거부되더라도 멈추지 말고 Edit/Write로 이어서 끝낸다. (2026-10-06 첫 실행이 스크립트 거부 뒤 아무것도 쓰지 않고 끝난 적 있음)
- 숫자를 지어내지 않는다. 기술적분석 숫자는 `data/technical/latest.json`만, 나머지 숫자는 서브에이전트가 출처와 함께 가져온 것만.
- 매수·매도·보유 권유, "지금 사라/팔아라" 류 표현 금지. 애널리스트 의견은 "~로 집계된다(사실 보고)"로만.
- `index.html`을 직접 고치지 않는다(`npm run build`가 만든다).

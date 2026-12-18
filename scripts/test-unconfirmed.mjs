// '미확인' 검사기 테스트(사용자 요청 2026-10-29: 실행할 때 미확인이 너무 많다 → TDD로 고친다).
// 새 분석은 ① 미확인마다 이유를 붙이고(미확인(이유)) ② 한 분석에 미확인이 MAX_UNCONFIRMED개를 넘지 않아야 한다.
// 걸리면 refresh-analyses 스킬이 그 항목만 다시 찾아본다. 예전 분석은 검사하지 않는다(종목을 지정해 최신 분석만 검사).
import assert from 'node:assert/strict';
import { findUnconfirmed, checkUnconfirmed, hasGrowth, growthProblems, moatProblems, peerProblems, sectorProblems, krCurrentProblems, termProblems, MAX_UNCONFIRMED } from './unconfirmed.mjs';

// 10/29 모더나(MRNA) 실제 분석(문장 일부 줄임) — 이유 없는 미확인 5개
const mrna = {
  ai: 'claude', date: '10.29',
  overview: '• mRNA 플랫폼으로 백신·치료제를 개발하는 미국 바이오기업 (Moderna 10-K)\n• 매출은 코로나 백신 편중 (Moderna 실적발표)\n• mRNA 상용화 선도지만 화이자·BioNTech 등과 경쟁. 3분기 실적과 연간 가이던스는 미확인',
  moat: '• 강점: mRNA 플랫폼과 승인 이력이 개발 속도의 진입장벽이다. 점유율 수치는 미확인\n• 리스크: 코로나 백신 계절성 수요 의존이 크다\n• 리스크: RSV·독감 시장은 대형 제약사가 선점해 후발 진입이다. 영향 규모는 미확인',
  fundamental: '• 2분기 매출 1.45억달러, 순손실 7.8억달러. 3분기 실적은 11월 초 예정이라 미확인 (Moderna 8-K)\n• 현금흐름: 2분기 OCF -5.3억 (StockAnalysis)\n• 8월 암백신 3상 1차 지표 충족 (BioPharma Dive)',
  technical: '• 종가 $214.17 (코드 계산, yfinance 일봉, 2026-10-28)',
  valuation: '• 최근 12개월 순손실이라 PER은 산정 불가다 (StockAnalysis)\n• PBR 12.6배(BPS $16.94). 자체 과거평균·동종 PBR은 미확인 (StockAnalysis)\n• 목표주가 평균 $138.37(23명, 범위 $45~251, 2026-10-27 기준, StockAnalysis)',
};

// 1) 섹션별 위치를 찾고, 이유가 없으면 reason이 null
const found = findUnconfirmed(mrna);
assert.deepEqual(found.map(f => f.section), ['overview', 'moat', 'moat', 'fundamental', 'valuation']);
assert.ok(found.every(f => f.reason === null));
assert.match(found[1].bullet, /점유율 수치는 미확인/); // 어느 bullet인지 보여 준다

// 2) 이유 없는 미확인이 있으면 실패, 문제 목록에 각 항목이 나온다
const bad = checkUnconfirmed(mrna);
assert.equal(bad.ok, false);
assert.equal(bad.problems.filter(p => p.kind === 'no-reason').length, 5);
assert.ok(bad.problems.some(p => p.kind === 'too-many')); // 5개 > 한도

// 3) 이유는 '미확인(…)' 바로 붙은 괄호. 출처처럼 띄어 쓴 괄호는 이유가 아니다
assert.equal(findUnconfirmed({ technical: '• 미확인(일봉 조회 실패)' })[0].reason, '일봉 조회 실패');
assert.equal(findUnconfirmed({ valuation: '• 동종 PBR은 미확인 (StockAnalysis, 2026-10-27)' })[0].reason, null);
assert.equal(findUnconfirmed({ moat: '• 점유율은 미확인()' })[0].reason, null); // 빈 괄호는 이유가 아님

// 4) 다시 찾아본 뒤의 모습 — 찾은 값은 채우고, 발표 전 실적은 '예정'으로, 끝내 없는 것만 이유를 달아 남김 → 통과
const fixed = {
  ...mrna,
  overview: mrna.overview.replace('3분기 실적과 연간 가이던스는 미확인', '연간 매출 가이던스 15억~22억달러'),
  // 2026-11-27 해자 규칙 강화(강점 2개·숫자 근거·리스크 1개)에 맞춰 강점 1개를 더함
  moat: mrna.moat.replace('점유율 수치는 미확인', '점유율 수치는 미확인(공개 자료 없음)').replace('• 리스크: RSV·독감 시장은 대형 제약사가 선점해 후발 진입이다. 영향 규모는 미확인', '• 강점: mRNA 파이프라인 45개로 플랫폼 재사용 폭이 넓다'),
  fundamental: mrna.fundamental.replace('3분기 실적은 11월 초 예정이라 미확인', '3분기 실적은 11월 6일 발표 예정').replace('2분기 매출 1.45억달러, 순손실 7.8억달러', '2분기 매출 1.45억달러(+2.1%), 순손실 7.8억달러(적자 축소)'),
  valuation: mrna.valuation.replace('자체 과거평균·동종 PBR은 미확인', '5년 평균 PBR 약 4배, 동종 BNTX PBR 1.1배'),
};
const good = checkUnconfirmed(fixed);
assert.deepEqual(good.problems, []);
assert.equal(good.ok, true);
assert.equal(findUnconfirmed(fixed).length, 1);

// 5) 이유가 있어도 한도를 넘으면 실패(다 미확인으로 두는 것을 막는다)
const many = { overview: Array.from({ length: MAX_UNCONFIRMED + 1 }, (_, i) => `• 항목${i} 미확인(공개 자료 없음)`).join('\n') };
const r = checkUnconfirmed(many);
assert.equal(r.ok, false);
assert.deepEqual(r.problems.map(p => p.kind), ['too-many']);
assert.equal(checkUnconfirmed({ overview: '• 확인된 값만 있음. PER은 순손실이라 산정 불가' }).ok, true); // '산정 불가'는 미확인이 아니다

// 6) 실적 증감률(사용자 지적 2026-10-30: MS '3Q26 순매출 203억 달러(전년 182억)' — 증감률이 안 보임)
//    기본적분석 첫 bullet(최근 실적)에 부호 있는 증감률(+11.6% / -3.2%)이 있어야 한다.
//    발표 전이면 '발표 예정', 끝내 없으면 '증감률은 미확인(이유)'도 허용
const msFund = '• 3Q26 순매출 203억 달러(전년 182억), 희석 EPS 3.03달러(전년 2.80)다 (MS 3Q26 8-K, 2026-10-14)\n• 현금흐름: OCF -156억 (StockAnalysis)';
assert.equal(hasGrowth(msFund), false);
assert.equal(hasGrowth('• 3Q26 순매출 203.4억 달러(전년 대비 +11.6%), 희석 EPS 3.03달러(+8.2%) (MS 8-K)'), true);
assert.equal(hasGrowth('• 3분기 매출 12.36억달러(+138.1%), 영업이익 2.25억달러 (SEC 8-K)'), false); // 7) 규칙: 이익 증감률도 필요(전엔 통과)
assert.equal(hasGrowth('• 3분기 매출 12.36억달러(+138.1%), 영업이익 2.25억달러(흑자 전환) (SEC 8-K)'), true);
assert.equal(hasGrowth('• 3분기 실적은 11월 6일 발표 예정 (Moderna)'), true); // 실적 숫자가 없고 발표 전이면 통과
assert.equal(hasGrowth('• 2분기 순손실 7.8억달러. 3분기 실적은 11월 6일 발표 예정 (Moderna)'), false); // 쓴 이익엔 증감률 필요(7) 규칙)
assert.equal(hasGrowth('• 3분기 매출 5,734억원. 증감률은 미확인(전년 비교 자료 없음)'), true);
assert.equal(hasGrowth('• 3분기 매출 5,734억원, 영업이익률 17.9% (MTN)'), false); // 부호 없는 비율은 증감률이 아님
const msBad = checkUnconfirmed({ fundamental: msFund });
assert.equal(msBad.ok, false);
assert.ok(msBad.problems.some(p => p.kind === 'no-growth'));
assert.equal(checkUnconfirmed({ fundamental: '• 매출 20억(+11.6%)\n• 현금흐름: OCF 1억' }).ok, true);
assert.equal(checkUnconfirmed({ overview: '• 기술지표만 있는 분석' }).ok, true); // 기본적분석이 없으면 검사하지 않음

// 7) 매출과 이익을 각각(사용자 지적 2026-10-30: '매출 증감만 있다' — WM·ISRG·WKC·BE·SHOP)
//    매출 항목이 있으면 매출 증감률, 이익(영업이익·순이익·EPS·손실) 항목이 있으면 이익 증감률이 각각 필요.
//    '(전년 1.98)'처럼 전년 값을 쓴 항목엔 증감률도 함께. 적자는 '적자 전환·흑자 전환·적자 축소/확대'도 증감으로 본다
const kinds = t => growthProblems(t).map(p => p.kind).sort();
// 실제 10.30 분석 첫 bullet들
assert.deepEqual(kinds('• 3Q26 순매출 203억 달러(전년 182억), 희석 EPS 3.03달러(전년 2.80)다 (MS 3Q26 8-K)'), ['no-profit-growth', 'no-revenue-growth', 'prior-without-growth']);
assert.deepEqual(kinds('• 3분기 매출 68.46억달러(+6.3%), 조정 EPS 2.15달러(전년 1.98)다. 연간 FCF 가이던스 유지 (WM 8-K)'), ['no-profit-growth', 'prior-without-growth']);
assert.deepEqual(kinds('• 3분기 매출 12.36억달러(+138.1%), GAAP 영업이익 2.25억달러, 비GAAP EPS 0.94달러 (SEC 8-K)'), ['no-profit-growth']);
assert.deepEqual(kinds('• 2Q26 매출 4,026억원(+52%), 영업이익 830억원(+59%)이다 (한국경제)'), []);
assert.deepEqual(kinds('• 2Q26 매출 4,142억원(+6.3%), 영업이익 79억원(-53.7%)이며 일회성 비용이 원인이다 (교보증권)'), []);
assert.deepEqual(kinds('• 2분기 연결 영업손실 430억원으로 적자 전환했다. 별도 영업이익은 256억원(+64%)이다 (보도)'), []);
assert.deepEqual(kinds('• 회계 3분기 매출 $305M은 전년비 -3.3%로 컨센서스에 못 미쳤다 (Nasdaq)'), []); // 이익 언급이 없으면 매출만
assert.deepEqual(kinds('• 2Q26 순손실은 9,120만 달러로 전년 2억850만 달러보다 줄었다 (SEC 8-K)'), ['no-profit-growth', 'prior-without-growth']);
assert.deepEqual(kinds('• 2Q26 순손실은 9,120만 달러로 적자 축소(전년 2억850만 달러)다 (SEC 8-K)'), []);
assert.deepEqual(kinds('• 3분기 매출 5,734억원. 증감률은 미확인(전년 비교 자료 없음)'), []); // 이유 단 미확인은 허용
assert.deepEqual(kinds('• 3분기 매출 5,734억원, 영업이익률 17.9% (MTN)'), ['no-profit-growth', 'no-revenue-growth']); // 부호 없는 비율은 증감률 아님
assert.deepEqual(kinds('• 강세 근거는 AI 수요다 (보도)'), ['no-growth']); // 실적 숫자도, 발표 예정도 없음
// checkUnconfirmed가 각 문제를 no-growth 종류로 묶어 보고한다
const wm = checkUnconfirmed({ fundamental: '• 3분기 매출 68.46억달러(+6.3%), 조정 EPS 2.15달러(전년 1.98)다 (WM)' });
assert.equal(wm.ok, false);
assert.ok(wm.problems.some(p => p.kind === 'no-growth' && /이익/.test(p.detail)));

console.log('미확인 검사기 테스트 통과');

// 8) 해자 섹션이 빈약함(사용자 지적 2026-11-24 포티넷, 2026-11-27 모건스탠리 "제대로 분석 못해"):
//    강점 bullet 2개 이상(그중 1개 이상은 점유율·고객 수·마진 같은 숫자 근거) + '리스크:' bullet 1개
const msMoat = '• 고객자산 기반의 반복 수수료와 대출·예금이 고객 이탈을 막는다. IB 점유율은 미확인(리그테이블 수치 없음) (Zacks/Nasdaq, 2026)\n• 리스크: WM 순신규자산 절반 이상이 IPO 관련이라 딜 사이클에 민감하다 (MS 3Q26 8-K, 2026-10-14)';
assert.deepEqual(moatProblems(msMoat).map(p => p.kind), ['few-strengths', 'no-number']);
const ftntMoat = '• 방화벽 출하량 점유율 약 55%로 1위(회사 발표)이며, 자체 ASIC과 단일 OS로 원가·성능 우위를 둔다. (Fortinet 4Q25)\n• 3Q26 GAAP 매출총이익률 79.0%로 높은 이익률을 지킨다. (Fortinet 3Q26)\n• 리스크: 보안이 클라우드 SASE로 옮겨 가면 이탈할 수 있다. (DeepVal, 2026)';
assert.deepEqual(moatProblems(ftntMoat), []);
assert.deepEqual(moatProblems('• 강점: 점유율 40%로 1위다 (A)\n• 강점: 고객 1만 곳이다 (B)').map(p => p.kind), ['no-risk']);
// 날짜·출처 괄호 속 숫자는 근거로 치지 않는다
assert.deepEqual(moatProblems('• 브랜드가 강하다 (회사 10-K, 2026)\n• 네트워크 효과가 있다 (기사, 2026-10-01)\n• 리스크: 규제다 (B)').map(p => p.kind), ['no-number']);
// checkUnconfirmed에도 나온다 → refresh-analyses 6단계가 다시 찾는다
const thin = checkUnconfirmed({ ...fixed, moat: msMoat });
assert.equal(thin.ok, false);
assert.ok(thin.problems.some(p => p.kind === 'thin-moat'));
assert.equal(checkUnconfirmed({ ...fixed, moat: ftntMoat }).ok, true);
console.log('해자 섹션 검사 테스트 통과');

// 9) 동종 비교 필수(사용자 결정 2026-12-17 잭헨리: 자체 과거만 쓰고 경쟁사는 '미확인(조회 범위 밖)'):
//    밸류에이션에 '동종' 경쟁사 값(숫자)이 있어야 한다. '동종 … 미확인'이나 출처 괄호 속 숫자는 안 친다
const jkhyOld = '• PER 20.4배, PBR 4.93배(BPS $30.12) (StockAnalysis, 2026-12-16)\n• 자체 비교: PER 28.8→19.5배 (StockAnalysis)\n• 목표주가 평균 $198.84(21명). 동종 PER·PBR은 미확인(조회 범위 밖)';
assert.deepEqual(peerProblems(jkhyOld).map(p => p.kind), ['no-peer']);
assert.deepEqual(peerProblems('• 동종 비교: FIS PER 3.9배·PBR 0.83배, Fiserv PER 9.2배 (Yahoo Finance, 2026-12-17)'), []);
assert.deepEqual(peerProblems('• 동종 비교는 아직이다 (StockAnalysis, 2026-12-17)').map(p => p.kind), ['no-peer']);
assert.deepEqual(peerProblems(''), [], '밸류에이션이 비면 다른 검사가 잡는다');
const noPeer = checkUnconfirmed({ ...fixed, valuation: jkhyOld });
assert.ok(noPeer.problems.some(p => p.kind === 'no-peer'));
console.log('동종 비교 검사 테스트 통과');

// 10) 낯선 약어 풀이(사용자 지적 2026-12-17 잭헨리 "신협이 머야?"): 용어집 단어가 나오면 같은 분석 어딘가에 풀이가 있어야 한다
assert.deepEqual(termProblems({ overview: '• 미국 은행·신협에 코어 뱅킹을 제공', moat: '• 신협 700곳+' }).map(p => p.term), ['신협']);
assert.deepEqual(termProblems({ overview: '• 은행·신협(신용협동조합, 조합원 소유 비영리 금융기관)', moat: '• 신협 700곳+' }), []);
assert.deepEqual(termProblems({ overview: '• 은행에 제공' }), []);
assert.ok(checkUnconfirmed({ ...fixed, overview: '• 신협 고객' }).problems.some(p => p.kind === 'term'));
console.log('용어 풀이 검사 테스트 통과');

// 11) 추측 검증(2026-12-17): 다시 찾기는 종목당 3항목이라, 문제가 많은 분석에서 [동종 비교]가 목록 끝(4번째 이후)에 있으면 밀린다.
//     실제 데이터 011070(10.12)은 문제 9개 중 동종 비교가 9번째였다 → 검사기가 우선순위 순으로 내보내 동종 비교가 앞 3개 안에 들게 한다
const crowded = checkUnconfirmed({
  overview: '• 매출 미확인', moat: '• 브랜드가 강하다 (A)',
  fundamental: '• 매출 100억 미확인 (B)', technical: '• 종가',
  valuation: '• PER 미확인\n• PBR 미확인\n• 목표주가 미확인',
});
assert.ok(crowded.problems.length > 3, '문제 4개 이상 상황');
assert.ok(crowded.problems.slice(0, 3).some(p => p.kind === 'no-peer'), '동종 비교가 앞 3개 안');
console.log('우선순위 테스트 통과');

// 12) 국장은 동종 비교 제외(사용자 결정 2026-12-17: 네이버 접속이 자주 막혀 미확인만 남음 — 로그 27회 중 12회 실패)
const krNoPeer = checkUnconfirmed({ ...fixed, valuation: jkhyOld }, MAX_UNCONFIRMED, { market: 'kr' });
assert.ok(!krNoPeer.problems.some(p => p.kind === 'no-peer'), '국장은 [동종 비교] 안 잡음');
assert.ok(checkUnconfirmed({ ...fixed, valuation: jkhyOld }, MAX_UNCONFIRMED, { market: 'us' }).problems.some(p => p.kind === 'no-peer'), '미장은 잡음');
for (const market of ['kospi', 'kosdaq']) assert.ok(!checkUnconfirmed({ ...fixed, valuation: jkhyOld }, MAX_UNCONFIRMED, { market }).problems.some(p => p.kind === 'no-peer'), `${market}도 제외(실제 데이터의 market 값)`);
console.log('국장 동종 제외 테스트 통과');

// 13) 국장 업종 PER 비교(사용자 요청 2026-12-18): 코드가 받은 업종PER(data/technical/sector.json)이 있는 국장 종목은
//     밸류에이션에 '업종 PER' 숫자가 있어야 한다. 값이 없는 종목(받기 실패)은 잡지 않는다 — 다시 찾아도 못 구하므로
const krVal = '• PER 26.51배, PBR 2.72배(BPS 63,997원). 2021~25년 평균 PBR 1.4배보다 높다. (네이버금융, 2026-12-18)\n• 목표주가 평균 20만원 (FnGuide)';
assert.deepEqual(sectorProblems(krVal).map(p => p.kind), ['no-sector']);
assert.deepEqual(sectorProblems('• PER 26.51배로 업종 PER 21.10배보다 높다. (와이즈리포트, 2026-12-18)'), []);
assert.deepEqual(sectorProblems('• 업종 PER은 미확인 (와이즈리포트)').map(p => p.kind), ['no-sector']);
assert.ok(checkUnconfirmed({ ...fixed, valuation: krVal }, MAX_UNCONFIRMED, { market: 'kospi', sectorPer: 21.1 }).problems.some(p => p.kind === 'no-sector'));
assert.ok(!checkUnconfirmed({ ...fixed, valuation: krVal }, MAX_UNCONFIRMED, { market: 'kospi' }).problems.some(p => p.kind === 'no-sector'), '업종PER 값이 없으면 안 잡음');
assert.ok(!checkUnconfirmed({ ...fixed, valuation: krVal }, MAX_UNCONFIRMED, { market: 'us', sectorPer: 21.1 }).problems.some(p => p.kind === 'no-sector'), '미장은 동종 비교로 본다');
console.log('국장 업종 PER 테스트 통과');

// 14) 국장 현재 값 통일(사용자 결정 2026-12-18 코스맥스: 첫 줄 PER 18.1배(StockAnalysis)와 둘째 줄 PER 32.51배(와이즈리포트)가
//     한 분석에 같이 있었음). 첫 bullet의 현재 PER·PBR·업종 PER은 sector.json(와이즈리포트) 값과 같아야 한다
const cosmax = { per: 32.51, sector_per: 16.87, pbr: 6.2, bps: 56279 };
const cosmaxOld = '• PER 18.1배·PBR 6.2배(BPS 56,279원). 자체 과거(2021~25) 평균은 PER 약 22.7배, PBR 약 2.8배. (StockAnalysis, 2026-12-17)\n• PER 32.51배, 업종 PER 16.87배. (와이즈리포트, 2026-12-18)\n• 목표주가 평균 347,000원';
assert.deepEqual(krCurrentProblems(cosmaxOld, cosmax).map(p => p.detail), ['첫 줄 현재 PER 18.1배 ≠ 와이즈리포트 32.51배', '첫 줄에 업종 PER 없음']);
const cosmaxNew = '• PER 32.51배·PBR 6.2배(BPS 56,279원), 업종 PER 16.87배. (와이즈리포트, 2026-12-18)\n• 자체 과거(2021~25) 평균 PER 약 22.7배, PBR 약 2.8배. (StockAnalysis)\n• 목표주가 평균 347,000원';
assert.deepEqual(krCurrentProblems(cosmaxNew, cosmax), []);
assert.deepEqual(krCurrentProblems('• PER 32.51배·PBR 5.0배, 업종 PER 16.87배 (와이즈리포트)', cosmax).map(p => p.detail), ['첫 줄 현재 PBR 5.0배 ≠ 와이즈리포트 6.2배']);
assert.deepEqual(krCurrentProblems('• 적자라 PER 산정 불가, PBR 6.2배, 업종 PER 16.87배 (와이즈리포트)', { ...cosmax, per: null }), [], 'PER 값이 없으면 PER은 안 본다');
assert.ok(checkUnconfirmed({ ...fixed, valuation: cosmaxOld }, MAX_UNCONFIRMED, { market: 'kospi', sector: cosmax }).problems.some(p => p.kind === 'kr-current'));
assert.ok(!checkUnconfirmed({ ...fixed, valuation: cosmaxNew }, MAX_UNCONFIRMED, { market: 'kospi', sector: cosmax }).problems.some(p => p.kind === 'kr-current' || p.kind === 'no-sector'));
console.log('국장 현재 값 통일 테스트 통과');

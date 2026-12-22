import assert from 'node:assert/strict';
import { titleKeywords } from './title-keywords.mjs';
import { addDays, alreadyCollected, mergeEntry, carryForwardUsIndices, extractBriefing, marketMood, selectClosingBriefing, usFromHistory, vixFromHistory, withEarlierBriefings, yieldFromHistory, yahooSymbols, YIELD_NAME, US_INDEX_NAMES } from './collect-market-data.mjs';

// 야후 일봉 → 직전에 끝난 정규장: 뉴욕 16시 전의 '오늘' 봉은 장중이라 빼고, now 뒤의 봉은 보지 않는다
const chartOf = (dates, closes) => ({ chart: { result: [{
  timestamp: dates.map(d => Date.parse(`${d}T13:30:00Z`) / 1000), // 09:30 EDT 개장 봉
  indicators: { quote: [{ close: closes }] },
}] } });
const chart = chartOf(['2026-09-28', '2026-09-29', '2026-09-30', '2026-10-01'], [6600, 6650.5, 6700.25, 6720]);
assert.deepEqual(usFromHistory('S&P500', chart, new Date('2026-10-01T15:00:00Z')), // 10/1 11:00 EDT 장중 → 9/30 종가
  { usDate: '2026-09-30', index: { name: 'S&P500', value: '6,700.25', chg: 0.75 } });
assert.equal(usFromHistory('S&P500', chart, new Date('2026-10-01T21:30:00Z')).usDate, '2026-10-01'); // 17:30 EDT 마감 뒤
assert.equal(usFromHistory('S&P500', chart, new Date('2026-09-30T14:00:00Z')).usDate, '2026-09-29'); // 백필: 9/30 장중 시점 → 9/29
assert.equal(usFromHistory('S&P500', chart, new Date('2026-10-03T12:00:00Z')).usDate, '2026-10-01'); // 주말 → 금요일 종가
assert.throws(() => usFromHistory('S&P500', chartOf(['2026-10-01'], [1]), new Date('2026-10-02T00:00:00Z')), /부족/);
assert.ok(alreadyCollected({ entries: [{ krDate: '2026-10-02' }] }, '2026-10-02'));
assert.ok(!alreadyCollected({ entries: [{ krDate: '2026-10-02' }] }, '2026-10-05'));
// 2026-11-25 버그: 16시 브리핑(수급 카드 없음)으로 먼저 저장되면 20시 이후 실행이 '이미 수집됨'으로 건너뛰어 수급이 끝까지 미확인
const nullFlows = [{ name: '외국인', amount: null }, { name: '기관', amount: null }, { name: '개인', amount: null }];
const fullFlows = [{ name: '외국인', amount: 10 }, { name: '기관', amount: -5 }, { name: '개인', amount: -5 }];
assert.ok(!alreadyCollected({ entries: [{ krDate: '2026-11-25', flows: nullFlows }] }, '2026-11-25'), '수급 미확인 항목은 다시 수집');
assert.ok(alreadyCollected({ entries: [{ krDate: '2026-11-25', flows: fullFlows }] }, '2026-11-25'));
{
  const old = { krDate: '2026-11-25', flows: nullFlows, keywords: ['a'] };
  const prev = { krDate: '2026-11-24', flows: fullFlows };
  // 새 수집에 수급이 있으면 같은 날짜 항목을 교체(맨 앞 자리 유지)
  const r1 = mergeEntry([old, prev], { krDate: '2026-11-25', flows: fullFlows, keywords: ['b'] });
  assert.equal(r1.changed, true);
  assert.deepEqual(r1.entries.map(e => [e.krDate, e.keywords?.[0]]), [['2026-11-25', 'b'], ['2026-11-24', undefined]]);
  // 새 수집도 수급이 없으면 그대로 둔다
  const r2 = mergeEntry([old, prev], { krDate: '2026-11-25', flows: nullFlows, keywords: ['c'] });
  assert.equal(r2.changed, false);
  assert.equal(r2.entries[0], old);
  // 새 날짜는 맨 앞에 추가
  const r3 = mergeEntry([prev], { krDate: '2026-11-25', flows: nullFlows });
  assert.equal(r3.changed, true);
  assert.deepEqual(r3.entries.map(e => e.krDate), ['2026-11-25', '2026-11-24']);
}


assert.equal(addDays('2026-07-31', 1), '2026-08-01');
assert.equal(addDays('2026-12-31', 1), '2027-01-01');

const briefingList = {
  result: {
    items: [
      { id: 3731, title: '미국 개장 전 브리핑', briefingDate: '2026-07-21', briefingHour: '22' },
      { id: 3730, title: '반도체 매수세 회복에 코스피 강세 마감', briefingDate: '2026-07-21', briefingHour: '20' },
    ],
  },
};
assert.equal(selectClosingBriefing(briefingList, '2026-07-21')[0].id, 3730);

// 20시 정각 브리핑도 없고 키워드 매치도 안 되면, 해당 날짜의 가장 늦은 시각 브리핑으로 폴백한다
const fallbackList = {
  result: {
    items: [
      { id: 4001, title: '오전 시황 요약', briefingDate: '2026-07-22', briefingHour: '09' },
      { id: 4002, title: '오후 시황 요약', briefingDate: '2026-07-22', briefingHour: '15' },
    ],
  },
};
assert.equal(selectClosingBriefing(fallbackList, '2026-07-22')[0].id, 4002);

// 해당 날짜 자체가 목록에 없으면, 에러 메시지에 실제 존재하는 날짜 목록을 포함해 진단을 돕는다
assert.throws(
  () => selectClosingBriefing(briefingList, '2099-01-01'),
  /2026-07-21/,
);

// 2026.8 이후 관측된 네이버 브리핑 라벨링 지연: 국장 마감일(targetDate)이 아니라
// 그 다음 날짜로 브리핑이 태깅되는 경우, targetDate+1일로 폴백해서 찾는다
const nextDayLabeledList = {
  result: {
    items: [
      { id: 5001, title: '코스피 반도체 대형주 급락에 하락 마감', briefingDate: '2026-08-13', briefingHour: '20' },
    ],
  },
};
assert.equal(selectClosingBriefing(nextDayLabeledList, '2026-08-12')[0].id, 5001);

// 정확한 날짜가 있으면 다음날 폴백보다 우선한다
const bothDatesList = {
  result: {
    items: [
      { id: 6001, title: '정확한 날짜 브리핑', briefingDate: '2026-08-12', briefingHour: '20' },
      { id: 6002, title: '다음날로 밀린 브리핑', briefingDate: '2026-08-13', briefingHour: '20' },
    ],
  },
};
assert.equal(selectClosingBriefing(bothDatesList, '2026-08-12')[0].id, 6001);

// 같은 날짜에 여러 브리핑이 있으면(20시 정각 우선, 그다음 제목매치, 그다음 최신순) 후보 전체를
// 순서대로 돌려준다 — 1순위 후보 상세에 코스피 수급이 없어도 호출측이 다음 후보로 재시도 가능
const multiCandidateList = {
  result: {
    items: [
      { id: 7001, title: '오전 시황 요약', briefingDate: '2026-08-13', briefingHour: '09' },
      { id: 7002, title: '미국 개장 전 브리핑', briefingDate: '2026-08-13', briefingHour: '22' },
      { id: 7003, title: '코스피 반도체 강세 마감', briefingDate: '2026-08-13', briefingHour: '20' },
    ],
  },
};
assert.deepEqual(selectClosingBriefing(multiCandidateList, '2026-08-13').map(c => c.id), [7003, 7002, 7001]);

const detail = {
  result: {
    id: 3730,
    title: '반도체 매수세 회복에 코스피 강세 마감',
    briefingDate: '2026-07-21',
    briefingHour: '20',
    briefingMeta: { generatedAt: '2026-07-21T20:01:27' },
    visuals: [
      {
        type: 'investor_flow_combined_bar',
        data: [{
          market: 'KOSPI',
          flows: [
            { actor: 'INDIVIDUAL', amount: '-1642100000000' },
            { actor: 'FOREIGN', amount: '295200000000' },
            { actor: 'INSTITUTIONAL', amount: '1374400000000' },
          ],
        }],
      },
      {
        type: 'keyword_tags',
        data: [{ keyword: '회생절차' }, { keyword: 'AI' }, { keyword: '환율' }, { keyword: '반도체' }],
      },
    ],
  },
};

const briefing = extractBriefing(detail, '2026-07-21');
assert.equal(briefing.title, '반도체 매수세 회복에 코스피 강세 마감');
assert.equal(briefing.comment, briefing.title);
assert.equal(briefing.publishedAt, '2026-07-21T20:01:27+09:00');
assert.deepEqual(briefing.keywords, ['회생절차', 'AI', '환율', '반도체']);
assert.deepEqual(briefing.flows, [
  { name: '외국인', amount: 2952 },
  { name: '기관', amount: 13744 },
  { name: '개인', amount: -16421 },
]);
// 2026-11-19~: 수급·키워드 카드가 없는 브리핑 → 실패하지 않고 수급 null(미확인)·키워드 빈 배열, complete=false
const noFlow = extractBriefing({ result: { id: 9001, title: '엔비디아 호실적에 반도체 강세, 코스피 5,067선 회복', briefingDate: '2026-11-20', briefingHour: '20',
  visuals: [{ type: 'index_card' }, { type: 'general_stock_card' }, { type: 'horizontal_indicator_card' }] } }, '2026-11-20');
assert.deepEqual(noFlow.flows, [
  { name: '외국인', amount: null }, { name: '기관', amount: null }, { name: '개인', amount: null },
]);
assert.deepEqual(noFlow.keywords, ['엔비디아 호실적', '반도체 강세', '코스피']);
assert.equal(noFlow.keywordsFrom, 'title');
assert.equal(briefing.keywordsFrom, 'naver');
assert.equal(noFlow.complete, false);
assert.equal(briefing.complete, true);
assert.deepEqual(vixFromHistory('DATE,OPEN,HIGH,LOW,CLOSE\n07/17/2026,18.01,19.50,17.68,18.77\n07/20/2026,18.90,18.94,17.41,18.65\n', '2026-07-20'), {
  name: 'VIX', value: '18.65', chg: -0.64,
});
assert.deepEqual(marketMood([
  { name: 'KOSPI', chg: 1 },
  { name: 'KOSDAQ', chg: 1 },
  { name: 'S&P500', chg: 1 },
  { name: '나스닥', chg: 1 },
]), { mood: '강세 · 위험선호', moodUp: true });

// 국장 마감 시점엔 미장이 아직 열려있는 경우가 흔하므로, 가장 최근 저장된 엔트리에서
// 미장 쪽 지표(S&P500/나스닥/VIX/필라델피아 반도체)만 그대로 이어받는다
const usIndexNames = ['S&P500', '나스닥', 'VIX', '필라델피아 반도체'];
const historyEntries = [
  {
    krDate: '2026-08-18', usDate: '2026-08-14',
    indices: [
      { name: 'KOSPI', value: '3,200.00', chg: 0.5 },
      { name: 'S&P500', value: '5,600.00', chg: 0.3 },
      { name: '나스닥', value: '18,000.00', chg: 0.4 },
      { name: 'VIX', value: '14.00', chg: -1.2 },
      { name: '필라델피아 반도체', value: '5,000.00', chg: 0.6 },
    ],
  },
  {
    krDate: '2026-08-14', usDate: '2026-08-14',
    indices: [
      { name: 'KOSPI', value: '3,190.00', chg: 0.1 },
      { name: 'S&P500', value: '5,600.00', chg: 0.3 },
      { name: '나스닥', value: '18,000.00', chg: 0.4 },
      { name: 'VIX', value: '14.00', chg: -1.2 },
      { name: '필라델피아 반도체', value: '5,000.00', chg: 0.6 },
    ],
  },
];
const carried = carryForwardUsIndices(historyEntries, usIndexNames);
assert.equal(carried.usDate, '2026-08-14');
assert.deepEqual(carried.usIndices.map(i => i.name), usIndexNames);
assert.equal(carried.usIndices.find(i => i.name === 'S&P500').value, '5,600.00');
// 이어받은 지표는 원본 엔트리와 별개 객체여야 한다(참조 공유 금지)
assert.notEqual(carried.usIndices[0], historyEntries[0].indices[1]);

assert.throws(
  () => carryForwardUsIndices([{ krDate: '2026-08-01', indices: [{ name: 'KOSPI', value: '1', chg: 0 }] }], usIndexNames),
  /참고할 이전 미장 데이터가 없습니다/,
);


// 새 목록은 '오늘' 글만 준다(2026-10-17 토요일 아침 실행 #102 실패) → 마감일 글을 id를 거슬러 올라가며 보탠다
{
  const details = {
    5194: { id: 5194, title: '미국 개장 전', briefingDate: '2026-10-16', briefingHour: '23' },
    5193: { id: 5193, title: '저녁 시황', briefingDate: '2026-10-16', briefingHour: '21' },
    5192: { id: 5192, title: '외국인 매수 전환에 코스피 반등 마감', briefingDate: '2026-10-16', briefingHour: '20' },
    5191: { id: 5191, title: '오후 시황', briefingDate: '2026-10-16', briefingHour: '19' },
    5150: { id: 5150, title: '전날', briefingDate: '2026-10-15', briefingHour: '20' },
  };
  const fetched = [];
  const fetchDetail = async id => { fetched.push(id); if (id === 5190) return { result: details[5150] }; if (!details[id]) throw new Error('404'); return { result: details[id] }; };
  const todayOnly = { result: { items: [
    { id: 5196, title: '나스닥 약세', briefingDate: '2026-10-17', briefingHour: '01' },
    { id: 5195, title: '나스닥 하락', briefingDate: '2026-10-17', briefingHour: '00' },
  ] } };
  const merged = await withEarlierBriefings(todayOnly, '2026-10-16', fetchDetail);
  assert.deepEqual(fetched, [5194, 5193, 5192, 5191, 5190]); // 마감일보다 앞선 날짜(5190 → 10/15)를 만나면 멈춘다
  assert.equal(selectClosingBriefing(merged, '2026-10-16')[0].id, 5192); // 20시 글이 1순위
  // 마감일 글이 이미 목록에 있으면 상세를 더 읽지 않는다
  const before = fetched.length;
  assert.equal(await withEarlierBriefings(merged, '2026-10-16', fetchDetail), merged);
  assert.equal(fetched.length, before);
  // 지워진 id(404)는 건너뛰고, 최대 횟수에서 멈춘다
  const gaps = await withEarlierBriefings({ result: { items: [{ id: 10, briefingDate: '2026-10-17', briefingHour: '01' }] } }, '2026-10-16', async () => { throw new Error('404'); }, 5);
  assert.equal(gaps.result.items.length, 1);
}

// 필라델피아 반도체 → 미국채 10년 금리(사용자 결정 2026-11-10: 교체, 등락은 %p)
{
  assert.equal(YIELD_NAME, '미국채 10년');
  assert.deepEqual(US_INDEX_NAMES, ['S&P500', '나스닥', 'VIX', '미국채 10년']);
  assert.ok(!('필라델피아 반도체' in yahooSymbols)); // 반도체지수는 더 받지 않는다
  const tnx = chartOf(['2026-11-05', '2026-11-06', '2026-11-09'], [4.21, 4.25, 4.32]);
  // 값은 금리(%) 그대로, 등락은 전 거래일과의 차이(%p). 미장 기준일까지의 마지막 봉을 쓴다
  assert.deepEqual(yieldFromHistory(tnx, '2026-11-09'), { name: '미국채 10년', value: '4.320', chg: 0.07, unit: '%p' });
  assert.deepEqual(yieldFromHistory(tnx, '2026-11-06'), { name: '미국채 10년', value: '4.250', chg: 0.04, unit: '%p' });
  // 채권시장만 쉬는 날(콜럼버스 데이 등: 주식은 열림)엔 그날 봉이 없다 → 직전 봉을 쓴다(기준일 불일치로 실패하지 않음)
  assert.equal(yieldFromHistory(tnx, '2026-11-10').value, '4.320');
  // 하루 변동이 작다(2026-11-09 실제: 4.859 → 4.864) → 소수 셋째 자리까지
  assert.deepEqual(yieldFromHistory(chartOf(['2026-11-06', '2026-11-09'], [4.859000205993652, 4.863999843597412]), '2026-11-09'), { name: '미국채 10년', value: '4.864', chg: 0.005, unit: '%p' });
  // 금리 하락은 음수
  assert.equal(yieldFromHistory(chartOf(['2026-11-05', '2026-11-06'], [4.30, 4.18]), '2026-11-06').chg, -0.12);
  // 빈 값(null) 봉은 건너뛴다
  assert.equal(yieldFromHistory(chartOf(['2026-11-05', '2026-11-06', '2026-11-09'], [4.21, null, 4.32]), '2026-11-09').chg, 0.11);
  assert.throws(() => yieldFromHistory(chartOf(['2026-11-09'], [4.32]), '2026-11-09'), /부족/);
  assert.throws(() => yieldFromHistory({}, '2026-11-09'), /읽지 못했습니다/);
}

// 검증기: 옛 항목(필라델피아 반도체)과 새 항목(미국채 10년, unit '%p') 둘 다 통과, 섞이거나 unit이 빠지면 실패
{
  const fs = await import('node:fs'), os = await import('node:os'), path = await import('node:path');
  const { execFileSync } = await import('node:child_process');
  const real = JSON.parse(fs.readFileSync(new URL('../data/market/index.json', import.meta.url), 'utf8'));
  const old = real.entries.find(e => e.indices.some(i => i.name === '필라델피아 반도체'));
  const fresh = { ...old, krDate: '2099-01-02', indices: old.indices.map(i => i.name === '필라델피아 반도체' ? { name: '미국채 10년', value: '4.32', chg: 0.07, unit: '%p' } : i) };
  const run = entries => {
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'mkt-')), 'index.json');
    fs.writeFileSync(file, JSON.stringify({ version: 1, entries }));
    try { execFileSync('node', [new URL('./validate-market-data.mjs', import.meta.url).pathname], { env: { ...process.env, MARKET_DATA_PATH: file }, stdio: 'pipe' }); return true; } catch { return false; }
  };
  assert.equal(run([fresh, old]), true);
  assert.equal(run([{ ...fresh, indices: fresh.indices.map(i => i.name === '미국채 10년' ? { ...i, unit: undefined } : i) }]), false); // %p 표시 빠짐
  assert.equal(run([{ ...fresh, indices: [...fresh.indices, old.indices.find(i => i.name === '필라델피아 반도체')] }]), false); // 둘 다 있으면 안 됨
}

console.log('시황 자동수집 파서 검증 완료');

// 제목 키워드 추출 규칙(scripts/title-keywords.mjs)
assert.deepEqual(titleKeywords('반도체는 버티는데 2차전지는 밀리며 지수 하락 유지'), ['반도체', '2차전지', '지수 하락']);
assert.deepEqual(titleKeywords('외국인·기관 동반 매도에 코스피 약세 마감'), ['외국인', '기관 동반 매도', '코스피 약세']);
assert.deepEqual(titleKeywords('주주환원 기대에 삼성은 올랐지만 코스닥 매도 사이드카 충격'), ['주주환원 기대', '삼성', '코스닥 매도 사이드카']);
assert.deepEqual(titleKeywords(''), []);
console.log('제목 키워드 추출 테스트 통과');

// 시황 자동수집 중단(사용자 결정 2026-12-18 "시황자동수집 필요없어", "수동업데이트는 되야지"):
// 예약(schedule)은 없고 '⚡ 시황 업데이트' 버튼용 workflow_dispatch만 남긴다
{
  const fs = await import('node:fs');
  const wf = fs.readFileSync(new URL('../.github/workflows/collect-market-data.yml', import.meta.url), 'utf8');
  const on = wf.slice(wf.indexOf('\non:'), wf.indexOf('\njobs:'));
  assert.ok(!/^\s*schedule:/m.test(on), '예약 실행 없음');
  assert.ok(!/cron:/.test(on), 'cron 없음');
  assert.ok(/workflow_dispatch:/.test(on), '수동 실행은 유지');
  console.log('시황 수동 실행만 테스트 통과');
}

// WTI 미확인(사용자 결정 2026-12-22 "2번"): 네이버 WTI가 401로 막혀(12/17·18·21) 시황 전체가 저장되지 않았다.
// WTI만 못 받으면 value·chg·wtiDate를 null(화면 '미확인')로 두고 나머지 시황은 저장한다.
{
  const { wtiIndex } = await import('./collect-market-data.mjs');
  const ok = await wtiIndex(async () => [{ localTradedAt: '2026-12-19T00:00:00', closePrice: '71.20', fluctuationsRatio: '-0.84' }]);
  assert.deepEqual(ok, { index: { name: 'WTI', value: '71.20', chg: -0.84 }, wtiDate: '2026-12-19', error: null });
  const blocked = await wtiIndex(async () => { throw new Error('데이터 요청 실패: … (401 Unauthorized)'); });
  assert.deepEqual(blocked.index, { name: 'WTI', value: null, chg: null });
  assert.equal(blocked.wtiDate, null);
  assert.match(blocked.error, /401/);
  const empty = await wtiIndex(async () => []);
  assert.equal(empty.index.value, null);
  assert.match(empty.error, /WTI/);

  // 검증기: WTI만 null 허용, wtiDate null은 WTI 값이 null일 때만
  const fs = await import('node:fs'); const os = await import('node:os'); const path = await import('node:path');
  const { execFileSync } = await import('node:child_process');
  const real = JSON.parse(fs.readFileSync(new URL('../data/market/index.json', import.meta.url), 'utf8'));
  // 실제 첫 항목이 WTI 미확인일 수 있다(2026-12-22 실행에서 이 가정 때문에 검증 실패) → WTI 값이 있는 항목을 기준으로
  const base = { ...real.entries.find(e => e.indices.some(i => i.name === 'WTI' && i.value !== null)), krDate: '2099-01-03' };
  const run = entry => {
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'mkt-')), 'index.json');
    fs.writeFileSync(file, JSON.stringify({ version: 1, entries: [entry] }));
    try { execFileSync('node', [new URL('./validate-market-data.mjs', import.meta.url).pathname], { env: { ...process.env, MARKET_DATA_PATH: file }, stdio: 'pipe' }); return true; } catch { return false; }
  };
  const nullWti = { ...base, wtiDate: null, indices: base.indices.map(i => i.name === 'WTI' ? { name: 'WTI', value: null, chg: null } : i) };
  assert.equal(run(nullWti), true, 'WTI 미확인 항목은 통과');
  assert.equal(run({ ...nullWti, wtiDate: base.wtiDate, indices: base.indices }), true);
  assert.equal(run({ ...base, wtiDate: null }), false, 'WTI 값이 있는데 날짜 null은 실패');
  assert.equal(run({ ...base, indices: base.indices.map(i => i.name === 'KOSPI' ? { ...i, value: null, chg: null } : i) }), false, 'WTI 외 null은 실패');
  console.log('WTI 미확인 테스트 통과');
}

// PR #200 리뷰(Codex): WTI만 미확인인 날도 '이미 수집됨'으로 보면 다시 돌려도 WTI가 끝까지 비어 있다.
// WTI 미확인 항목은 다시 수집하고, 뒤 실행이 잃는 것 없이 더 채우면 교체한다.
{
  const full = [{ name: '외국인', amount: 1 }, { name: '기관', amount: 2 }, { name: '개인', amount: -3 }];
  const nul = full.map(f => ({ ...f, amount: null }));
  const wtiOk = [{ name: 'WTI', value: '71.2', chg: -0.8 }];
  const wtiNull = [{ name: 'WTI', value: null, chg: null }];
  const e = (flows, indices, tag) => ({ krDate: '2026-12-22', flows, indices, keywords: [tag] });
  assert.ok(!alreadyCollected({ entries: [e(full, wtiNull, 'a')] }, '2026-12-22'), 'WTI 미확인이면 다시 수집');
  assert.ok(alreadyCollected({ entries: [e(full, wtiOk, 'a')] }, '2026-12-22'));
  const pick = (old, next) => mergeEntry([old], next);
  let r = pick(e(full, wtiNull, 'old'), e(full, wtiOk, 'new'));
  assert.equal(r.changed, true); assert.equal(r.entries[0].keywords[0], 'new');           // WTI 채움
  r = pick(e(full, wtiNull, 'old'), e(full, wtiNull, 'new'));
  assert.equal(r.changed, false);                                                          // 나아진 게 없음
  r = pick(e(full, wtiNull, 'old'), e(nul, wtiOk, 'new'));
  assert.equal(r.changed, false);                                                          // 수급을 잃으면 교체 안 함
  r = pick(e(nul, wtiOk, 'old'), e(full, wtiNull, 'new'));
  assert.equal(r.changed, false);                                                          // WTI를 잃으면 교체 안 함
  r = pick(e(nul, wtiNull, 'old'), e(full, wtiNull, 'new'));
  assert.equal(r.changed, true);                                                           // 수급만 채워도 교체
  console.log('WTI 미확인 재수집 테스트 통과');
}

import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import test from 'node:test'
// 주식공부 기본 노트(사용자 요청 2026-12-13): 마삼룰 노트를 코드 기본 노트로 넣고, 버전 키를 올려 모든 기기에 반영한다.
const src = readFileSync('src/dashboard.template.html','utf8')
const notesBlock = src.split('  study = {')[1].split('    rules: [')[0]
const titles = [...notesBlock.matchAll(/title: '([^']+)'/g)].map(m => m[1])
test('existing eight default study notes are kept',()=>{
  for (const t of ['SEPA 기반 종목추천 방법론','PER · PBR 빠르게 읽기','분할매수 · 분할매도','손절 라인 먼저 정하기','금리와 주가의 관계','공포 정점이 바닥이었나','수급 — 누가 사고 파는가','잭슨홀 미팅과 통화정책 시그널링'])
    assert.ok(titles.includes(t), t)
})
test('masam rule note is a default study note with all sections',()=>{
  assert.ok(titles.includes('마삼룰의 정의와 적용'))
  const body = notesBlock.split("title: '마삼룰의 정의와 적용'")[1]
  for (const h of ['## 1. 정의','## 2. 의의','## 3. 검증 결과','## 4. 문제점','## 5. 실제 적용 방법','## 6. 결론','## 출처'])
    assert.ok(body.includes(h), h)
  assert.ok(!/매수 추천|매도 추천|사세요|파세요/.test(body))
})
test('study upload key is bumped so browsers reload the defaults once',()=>{
  const key = src.match(/const studyUploadKey = '([^']+)'/)?.[1]
  assert.ok(key && !['stockking_study_upload_20261012_v6','stockking_study_upload_20261213_v7'].includes(key), key)
})
test('masam rule note is a visual report (inline charts, no external image files)',()=>{
  const body = notesBlock.split("title: '마삼룰의 정의와 적용', body: `")[1].split('` },')[0]
  assert.ok(body.trimStart().startsWith('한 줄 요약'), 'card preview starts with plain text')
  assert.ok((body.match(/<svg /g)||[]).length >= 2, 'timeline charts')
  assert.ok(body.includes('20년 최대 낙폭 (MDD)') && body.includes('20년 연수익'), 'bar charts')
  assert.ok(!/<img |!\[/.test(body), 'no external images')
})
// 사용자 요청 2026-12-14: 금리와 주가의 관계·SEPA 노트를 '기재된 내용만 가지고' 시각화. 새 숫자·사실은 넣지 않는다.
const bodyOf = t => notesBlock.split(`title: '${t}', body: \``)[1]?.split('` },')[0] || ''
test('rate note retains its diagrams and compares seven cycles inline',()=>{
  const b = bodyOf('금리와 주가의 관계')
  assert.ok(b.trimStart().startsWith('금리가 오르면'), 'card preview starts with plain text')
  for (const s of ['미래 이익의 현재가치','성장주','위험자산 선호','경기침체','2001·2007년','첫 인하','첫 인상','S&P 500','코스피'])
    assert.ok(b.includes(s), s)
  assert.ok(/<div style=/.test(b), 'visual blocks')
  assert.ok(!/<img |!\[/.test(b), 'no external images')
  assert.equal(titles.filter(t=>t==='금리와 주가의 관계').length,1)
  assert.doesNotMatch(b,/https?:|<a |<table|^\||연준 원문|시기별 흐름은/m)
  assert.doesNotMatch(b, /<input|<button|rate-switch|data-month/)
  assert.equal((b.match(/class="rate-plot"/g)||[]).length,7)
  assert.equal((b.match(/class="rate-period"/g)||[]).length,21)
  assert.equal((b.match(/style="height:/g)||[]).length,42)
  for (const label of ['단기 3개월','중기 6개월','장기 12개월']) assert.ok(b.includes(label))
  for (const [date, values] of Object.entries({
    '2001.01.03': [-17.9,-3.5,-8.4,14,-13.5,39.6],
    '2007.09.18': [-4.3,1.2,-12.4,-13.6,-20.6,-24.3],
    '2019.07.31': [1.9,2.9,8.2,4.7,9.8,11.1],
    '2024.09.18': [4.5,-3.7,-0.1,1.2,18,34.1],
    '2004.06.30': [-2.3,6.3,6.4,14,4.4,28.3],
    '2015.12.16': [-2.2,0.3,0.2,-0.9,8.9,3.7],
    '2022.03.16': [-15.9,-7.8,-11.1,-10.4,-9.1,-10.6]
  })) {
    const card=b.split(date)[1]?.split('</article>')[0]||''
    assert.deepEqual([...card.matchAll(/([+-]\d+\.\d+)%/g)].map(m=>Number(m[1])),values,date)
  }
})
test('SEPA note keeps every original rule and adds inline visuals',()=>{
  const b = bodyOf('SEPA 기반 종목추천 방법론')
  for (const s of ['## 1. 목표 및 평가 순서','## 2. SEPA 펀더멘털 및 Trend Template','## 3. Base / VCP 및 Pivot / Extension','## 4. Technical Stop / 손익비 및 최종 판정',
    '+25% 이상','+20% 이상','50·150·200일선','+30% 이상','25% 이내','RS) 70 이상','-20%','-10%','-5%','+5% 이상','2R 미만','2R 이상','3R 이상',
    'BUY CANDIDATE','WATCH','EXCLUDE','종목선정 ≠ 매수추천','좋은 종목보다 좋은 Entry를 우선한다'])
    assert.ok(b.includes(s), s)
  assert.ok((b.match(/<svg /g)||[]).length >= 1, 'VCP diagram')
  assert.ok(!/<img |!\[/.test(b), 'no external images')
})
test('study upload key moves past v8 so the new visuals reach every device',()=>{
  const key = src.match(/const studyUploadKey = '([^']+)'/)?.[1]
  assert.notEqual(key, 'stockking_study_upload_20261213_v8')
})
// 사용자 요청 2026-12-14: 잭슨홀 노트도 기재된 내용만으로 시각화. 원문에 없던 % 숫자는 넣지 않는다.
test('Jackson Hole note is visualized with only its original numbers and statements',()=>{
  const b = bodyOf('잭슨홀 미팅과 통화정책 시그널링')
  assert.ok(b.trimStart().startsWith('## 1. 잭슨홀 미팅의 성격과 역사적 의미'), 'card preview unchanged')
  for (const h of ['## 2. 잭슨홀과 미국 증시 변동성','## 3. 한국 금융시장으로의 전달 경로','## 4. 한국은행 통화정책에 미치는 영향','## 5. 자산시장 재평가 메커니즘','## 6. 투자 관점의 핵심 결론'])
    assert.ok(b.includes(h), h)
  for (const s of ['+0.62%','-2.59%','+0.17%','+0.88%','-3.37%','+1.15%','+1.52%','1.03%','QE2','QE3','FAIT','WACC','비공식 포워드 가이던스','시장에 이미 반영된 기대와 실제 메시지 사이의 차이'])
    assert.ok(b.includes(s), s)
  const allowed = new Set(['+0.62%','-2.59%','+0.17%','+0.88%','-3.37%','+1.15%','+1.52%','1.03%','3%'])
  const text = b.replace(/<[^>]+>/g,' ')
  for (const n of text.match(/[+-]?\d+(?:\.\d+)?%/g)||[]) assert.ok(allowed.has(n), 'new number: '+n)
  assert.ok(/<div style=/.test(b), 'visual blocks')
  assert.ok(!/<img |!\[/.test(b), 'no external images')
})
test('study upload key moves past v9 for the Jackson Hole visual',()=>{
  const key = src.match(/const studyUploadKey = '([^']+)'/)?.[1]
  assert.notEqual(key, 'stockking_study_upload_20261214_v9')
})

test('each rate chart ends with a highlighted takeaway before the overall conclusion',()=>{
  const b = bodyOf('금리와 주가의 관계')
  const cards = [...b.matchAll(/<article>(.*?)<\/article>/gs)]
  assert.equal(cards.length,7)
  for (const [,card] of cards) {
    assert.match(card, /class="rate-plot".*<footer><strong>[^<]+<\/strong>[^<]+<\/footer>$/s)
  }
  assert.ok(b.indexOf('<h3>종합 결론</h3>') > b.lastIndexOf('</article>'))
  assert.match(b, /종합 결론.*경기침체.*기업 이익/s)
})

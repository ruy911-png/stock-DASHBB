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

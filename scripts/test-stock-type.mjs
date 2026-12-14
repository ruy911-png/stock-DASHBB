import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import test from 'node:test'
// 사용자 요청 2026-12-14: 종목분석 목록 글자 크기를 다른 화면(주식공부·과거사례 카드)에 맞춘다.
// 기준 = 주식공부 노트 카드: 제목 15px, 미리보기 12px, 메타 11px.
const src = readFileSync('src/dashboard.template.html','utf8')
const css = sel => { const m = src.match(new RegExp('\\n\\s*' + sel.replace(/[.*+?^${}()|[\]\\]/g,'\\$&') + '\\s*\\{([^}]*)\\}')); return m ? m[1] : '' }
const px = (rule) => Number(rule.match(/font-size:\s*([\d.]+)px/)?.[1])
const study = src.split('{{ n.cat }}</div>')[1] || ''
const studyTitle = Number(study.match(/font-size:([\d.]+)px; font-weight:800[^>]*>\{\{ n.title \}\}/)?.[1])
const studyPreview = Number(study.match(/font-size:([\d.]+)px;[^>]*>\{\{ n.preview \}\}/)?.[1])
const studyMeta = Number(study.match(/font-size:([\d.]+)px;[^>]*>\{\{ n.meta \}\}/)?.[1])
test('reference sizes are read from the study note cards', () => {
  assert.deepEqual([studyTitle, studyPreview, studyMeta], [15, 12, 11])
})
test('stock row name, sub line and status match the study card scale', () => {
  assert.equal(px(css('.stock-name')), studyTitle, '.stock-name')
  assert.equal(px(css('.stock-note')), studyPreview, '.stock-note')
  assert.equal(px(css('.stock-asof')), studyMeta, '.stock-asof')
  assert.equal(px(css('.stock-name .stock-code')), studyPreview, '.stock-code')
  assert.equal(px(css('.stock-quote .stock-pct')), studyPreview, '.stock-pct')
})
test('stock price is not larger than the stock name', () => {
  const price = Number(src.match(/<div style="font-size:([\d.]+)px; font-weight:800;">\{\{ a.quotePrice \}\}/)?.[1])
  assert.ok(price <= px(css('.stock-name')), 'price ' + price)
})

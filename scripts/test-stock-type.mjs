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
// 사용자 결정 2026-12-14(시안 ②): 상단 시장 탭을 국장(🇰🇷 연보라)·미장(🇺🇸 연주황)으로 색과 국기로 구분.
// 탭 이름 글자는 따로 둔다(ui-shot이 'NASDAQ' 등 정확한 글자로 탭을 누름).
const lum = h => { const c=[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)/255).map(x=>x<=0.03928?x/12.92:((x+0.055)/1.055)**2.4); return 0.2126*c[0]+0.7152*c[1]+0.0722*c[2] }
const contrast = (a,b) => { const [x,y]=[lum(a),lum(b)].sort((p,q)=>q-p); return (x+0.05)/(y+0.05) }
test('market tabs show a flag and keep the label in its own element', () => {
  const tabs = src.split('<sc-for list="{{ marketTabs }}"')[1]?.split('</sc-for>')[0] || ''
  assert.ok(tabs.includes('{{ mt.flag }}'), 'flag slot')
  assert.match(tabs, /<span>\{\{ mt.label \}\}<\/span>/, 'label in its own span')
})
test('market tab groups: kospi/kosdaq = KR, nasdaq/nyse = US, readable colors', () => {
  const grp = src.match(/const MARKET_TAB_GROUP = (\{[^;]+\});/)?.[1]
  assert.ok(grp, 'MARKET_TAB_GROUP')
  const g = Function('return ' + grp)()
  for (const k of ['kospi','kosdaq']) assert.equal(g[k].flag, '🇰🇷', k)
  for (const k of ['nasdaq','nyse']) assert.equal(g[k].flag, '🇺🇸', k)
  assert.notEqual(g.kospi.bg, g.nasdaq.bg, 'KR and US tabs differ')
  for (const k of ['kospi','nasdaq']) assert.ok(contrast(g[k].col, g[k].bg) >= 4.5, k + ' contrast ' + contrast(g[k].col, g[k].bg).toFixed(2))
})

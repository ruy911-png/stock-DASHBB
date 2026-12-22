import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import test from 'node:test'
const src = readFileSync('src/dashboard.template.html','utf8')
test('home reuses the full market list',()=>{
  assert.match(src.match(/const homeIndices = .*;/)?.[0] || '', /^const homeIndices = indices;$/)
})
test('home navigation retains reset under settings, without portrait',()=>{
  assert.ok(!src.includes('id="sidebarArt"'))
  for(const label of ['설정','저장 데이터 초기화','과거사례 분석']) assert.ok(src.includes(label))
})
test('home and editable market indicators share the same eight-card responsive layout',()=>{
  const market = src.split('data-screen-label="시황분석"')[1].split('투자자 수급 (코스피)')[0]
  for (const key of ['indexColumns','indexCardPad','indexNumber']) {
    assert.equal(src.split('{{ '+key+' }}').length-1,2,key)
    assert.ok(market.includes('{{ '+key+' }}'))
  }
  assert.ok(market.includes('list="{{ indices }}"') && market.includes('onclick="{{ i.onEdit }}"'))
  assert.ok(market.includes('onclick="{{ onRefreshMarket }}"'))
  assert.ok(market.includes('data-market-card'))
})
test('sidebar labels including settings are bold without changing their size',()=>{
  assert.ok(src.includes("navFont: '15.5px'"))
  assert.ok(src.includes("weight: active ? '800' : '700'"))
  assert.ok(src.includes('font-size:{{ navFont }}; font-weight:700;'))
})
test('WTI 미확인(값 null)은 카드와 기준일 줄에 미확인으로 보인다',()=>{
  // 사용자 결정 2026-12-22: 네이버 WTI가 막히면 WTI만 null로 저장 → '—'가 아닌 '미확인'
  const map = src.split('const indices = this.market.indices.map(')[1].split('const homeIndices')[0]
  assert.match(map, /item\.value === null \? '미확인'/)
  assert.match(src, /' · WTI ' \+ \(mk\.wtiDate \|\| '미확인'\)/)
})

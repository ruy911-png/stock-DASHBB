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

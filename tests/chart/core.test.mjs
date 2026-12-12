import test from 'node:test'
import assert from 'node:assert/strict'
import {risk, report, validateFile, historyOf} from '../../chart/core.mjs'

test('only bounded chart uploads',()=>{
  validateFile({type:'image/png',size:512})
  for(const [type,size] of [['image/jpeg',0],['image/png',11e6],['image/svg+xml',99]])
    assert.throws(()=>validateFile({type,size}))
})
test('confirmed long levels only',()=>{
  assert.equal(risk(100,90,120),2)
  for(const values of [[100,0,110],[100,110,120],[100,90,80],[null,90,120],[100,90,Infinity]])
    assert.equal(risk(...values),null)
})
const sample={summary:'고점이 낮아져요',support:null,resistance:null,pattern:null,indicators:null,bull:'돌파',bear:'이탈'}
test('strict report, unknown readings and non-chart rejection',()=>{
  assert.equal(report(sample).indicators,null)
  for(const value of [null,{}, {...sample,image:'secret'}, {...sample,summary:''},{...sample,pattern:12}])
    assert.throws(()=>report(value))
})
test('history drops invalid entries, keeps latest 20 without raw images',()=>{
  assert.deepEqual(historyOf('invalid'),[])
  const row={at:123,report:sample,image:'test'}
  const saved=historyOf(JSON.stringify([{},...Array(23).fill(row)]))
  assert.equal(saved.length,20)
  assert.deepEqual(saved[0],{at:123,report:sample})
})

test('reject embedded image data even inside a permitted report field',()=>{
  const polluted={...sample, indicators:'차트 DATA:image/png;base64,AAAA'}
  assert.throws(()=>report(polluted))
  assert.deepEqual(historyOf(JSON.stringify([{at:123,report:polluted}])),[])
})

test('reject impossible timestamps but preserve adjacent valid history',()=>{
  const rows=[-1,1e20,123].map(at=>({at,report:sample}))
  assert.deepEqual(historyOf(JSON.stringify(rows)),[rows[2]])
})

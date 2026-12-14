import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import '../tests/chart/core.test.mjs'
import '../tests/chart/runner.test.mjs'
import {send} from '../chart/transport.mjs'
import test from 'node:test'
import {processChart} from './chart/runner.mjs'

test('sidebar gated behind chart feature flag',()=>{
  const src=readFileSync('src/dashboard.template.html','utf8')
  assert.ok(src.includes('showChartAnalysis ?? true'))
  assert.ok(!src.includes("window.location.assign('./chart/')"))
  assert.ok(src.includes('src="./chart/index.html"'))
  assert.ok(src.includes('onClick: () => this.go(n.key)'))
})
test('send confirmed crop and recover matching result without token disclosure',async()=>{
  const sample={summary:'약세',support:null,resistance:null,pattern:null,indicators:null,bull:null,bear:null}
  const image='data:image/jpeg;base64,/9j/AA=='
  let title,summary
  const api=async path=>{
    if(typeof path==='object') {
      assert.ok(path.payload===image)
      title='chart-'+path.id
      summary=await processChart(path.payload,async()=>JSON.stringify(sample))
      return
    }
    if(path.includes('/runs?')) return {workflow_runs:[{display_title:title,status:'completed',conclusion:'success',head_sha:'abc'}]}
    return {check_runs:[{name:title,output:{summary}}]}
  }
  assert.deepEqual(await send(image,api,async()=>{}),sample)
})

test('reject oversized chart requests before dispatch',async()=>{
  let calls=0
  await assert.rejects(send('x'.repeat(66000),async()=>{calls++;throw Error('unexpected dispatch')}),/차트 영역/)
  assert.equal(calls,0)
})

const example=JSON.parse(readFileSync('tests/chart/example.json','utf8'))
test('structured report, percentage math, missing and invalid readings',async()=>{
  const {report,distance,historyOf}=await import('../chart/core.mjs')
  assert.deepEqual(report(example),example)
  assert.deepEqual([33900,32000,31000].map(n=>distance(n,33150)),['+2.26%','−3.47%','−6.49%'])
  assert.equal(distance(10,null),'')
  const partial={...example,price:null,stock:null,asof:null,currency:null,support2:null,indicators:null}
  assert.deepEqual(report(partial),partial)
  for(const bad of [{price:-1},{indicators:[['RSI','data:image/png','x']]},{support:[0,'x']},{support2:[]},{raw:'x'}])
    assert.throws(()=>report({...example,...bad}))
  const row={at:123,report:example,crop:'data:image/jpeg;base64,/9j/AA=='}
  assert.deepEqual(historyOf(JSON.stringify([row])),[row])
  for(const crop of ['data:image/svg+xml;base64,AAAA','https://test','data:image/jpeg;base64,'+'a'.repeat(65000)])
    assert.equal(historyOf(JSON.stringify([{...row,crop}]))[0].crop,undefined)
})

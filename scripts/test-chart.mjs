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

import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import '../tests/chart/core.test.mjs'
import '../tests/chart/crypto.test.mjs'
import '../tests/chart/runner.test.mjs'
import {send} from '../chart/transport.mjs'
import test from 'node:test'
import {processChart} from './chart/runner.mjs'

test('sidebar gated behind chart feature flag',()=>{
  const src=readFileSync('src/dashboard.template.html','utf8')
  assert.ok(src.includes('showChartAnalysis ?? false'))
  assert.ok(src.includes("window.location.assign('./chart/')"))
})
test('send only ciphertext and recover matching result without token disclosure',async()=>{
  const keys=await crypto.subtle.generateKey({name:'ECDH',namedCurve:'P-256'},true,['deriveKey'])
  const pub=await crypto.subtle.exportKey('jwk',keys.publicKey)
  const priv=await crypto.subtle.exportKey('jwk',keys.privateKey)
  const sample={summary:'약세',support:null,resistance:null,pattern:null,indicators:null,bull:null,bear:null}
  const image='data:image/jpeg;base64,/9j/AA=='
  let title,summary
  const api=async path=>{
    if(typeof path==='object') {
      assert.ok(!JSON.stringify(path).includes(image))
      title='chart-'+path.id
      summary=await processChart(path.payload,priv,async()=>JSON.stringify(sample))
      return
    }
    if(path.includes('/runs?')) return {workflow_runs:[{display_title:title,status:'completed',conclusion:'success',head_sha:'abc'}]}
    return {check_runs:[{name:title,output:{summary}}]}
  }
  assert.deepEqual(await send(image,pub,api,async()=>{}),sample)
})

test('reject oversized encrypted requests before dispatch',async()=>{
  const pair=await crypto.subtle.generateKey({name:'ECDH',namedCurve:'P-256'},true,['deriveKey'])
  const pub=await crypto.subtle.exportKey('jwk',pair.publicKey)
  let calls=0
  await assert.rejects(send('x'.repeat(50000),pub,async()=>{calls++;throw Error('unexpected dispatch')}),/차트 영역/)
  assert.equal(calls,0)
})

import test from 'node:test'
import assert from 'node:assert/strict'
import {processChart} from '../../scripts/chart/runner.mjs'
import {seal} from '../../chart/crypto.mjs'

test('process exactly once, encrypted reply, fail closed on invalid model output',async()=>{
  const pair=await crypto.subtle.generateKey({name:'ECDH',namedCurve:'P-256'},true,['deriveKey'])
  const priv=await crypto.subtle.exportKey('jwk',pair.privateKey)
  const pub=await crypto.subtle.exportKey('jwk',pair.publicKey)
  const image='data:image/jpeg;base64,/9j/AA=='
  const {payload,decode}=await seal(image,pub)
  const data={summary:'테스트',pattern:null,support:null,resistance:null,indicators:null,bull:null,bear:null}
  let calls=0
  const result=await processChart(payload,priv,async msg=>{
    calls++
    assert.equal(msg.message.content[0].source.data,'/9j/AA==')
    return JSON.stringify(data)
  })
  assert.equal(calls,1)
  assert(!result.includes(data.summary))
  assert.deepEqual(JSON.parse(await decode(result)),data)
  await assert.rejects(processChart(payload,priv,async()=> '{}'))
})

import test from 'node:test'
import assert from 'node:assert/strict'
import {processChart} from '../../scripts/chart/runner.mjs'

test('process exactly once, validated reply, fail closed on invalid model output',async()=>{
  const image='data:image/jpeg;base64,/9j/AA=='
  const data={summary:'테스트',pattern:null,support:null,resistance:null,indicators:null,bull:null,bear:null}
  let calls=0
  const result=await processChart(image,async msg=>{
    calls++
    assert.equal(msg.message.content[0].source.data,'/9j/AA==')
    return JSON.stringify(data)
  })
  assert.equal(calls,1)
  assert.deepEqual(JSON.parse(result),data)
  await assert.rejects(processChart(image,async()=> '{}'))
})

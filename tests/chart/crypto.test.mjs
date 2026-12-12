import test from 'node:test'
import assert from 'node:assert/strict'
import {seal,open,answer} from '../../chart/crypto.mjs'

test('only intended runner and tab can read their messages',async()=>{
  const keys=await crypto.subtle.generateKey({name:'ECDH',namedCurve:'P-256'},true,['deriveKey'])
  const pub=await crypto.subtle.exportKey('jwk',keys.publicKey)
  const {payload,decode}=await seal('sample-image',pub)
  assert.ok(!payload.includes('sample-image'))
  const request=await open(payload,keys.privateKey)
  assert.equal(request.image,'sample-image')
  assert.equal(await decode(await answer('private report',request.key)),'private report')
  await assert.rejects(decode(payload))
  await assert.rejects(open(payload.slice(0,-6)+'AAAAAA',keys.privateKey))
  const other=await seal('other',pub)
  await assert.rejects(other.decode(await answer('another report',request.key)))
})

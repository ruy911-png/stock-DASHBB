// A fresh browser key for every request. Distinct authenticated contexts prevent reflection.
const curve = {name:'ECDH', namedCurve:'P-256'}
const utf8 = text => new TextEncoder().encode(text)
const encode = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes)))
const unpack = text => Uint8Array.from(atob(text), c=>c.charCodeAt(0))
const derive = (privateKey, pub) => crypto.subtle.deriveKey(
  {name:'ECDH',public:pub},privateKey,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])
async function encrypt(text,key,context) {
  const iv=crypto.getRandomValues(new Uint8Array(12))
  const data=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:utf8(context)},key,utf8(text))
  return encode(iv)+encode(data)
}
async function decrypt(text,key,context) {
  const iv=unpack(text.slice(0,16))
  const data=await crypto.subtle.decrypt({name:'AES-GCM',iv,additionalData:utf8(context)},key,unpack(text.slice(16)))
  return new TextDecoder().decode(data)
}
export async function seal(image,pub) {
  const pair=await crypto.subtle.generateKey(curve,false,['deriveKey'])
  const key=await derive(pair.privateKey,await crypto.subtle.importKey('jwk',pub,curve,false,[]))
  const header=encode(await crypto.subtle.exportKey('raw',pair.publicKey))
  const payload=header+await encrypt(image,key,'chart:v1')
  return {payload,decode:reply=>decrypt(reply,key,'report:v1')}
}
export async function open(payload,privateKey) {
  const pub=await crypto.subtle.importKey('raw',unpack(payload.slice(0,88)),curve,false,[])
  const key=await derive(privateKey,pub)
  return {key,image:await decrypt(payload.slice(88),key,'chart:v1')}
}
export const answer=(text,key)=>encrypt(text,key,'report:v1')

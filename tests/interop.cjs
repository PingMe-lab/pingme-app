const assert=require('node:assert/strict')
const test=require('node:test')
const source=process.argv[2]?require('node:fs').readFileSync(process.argv[2],'utf8'):require('../build.cjs')()
const members=['PM-AAAAAAAAAAAA','PM-BBBBBBBBBBBB','PM-CCCCCCCCCCCC'],keys={}
async function client(pin){
 const store=new Map(),bundle={},device={uid:pin,bundle}
 for(const [field,name,uses] of [['ex','ECDH',['deriveBits','deriveKey']],['sig','ECDSA',['sign','verify']]]){
  const pair=await crypto.subtle.generateKey({name,namedCurve:'P-256'},false,uses)
  device[field]=pair.privateKey
  bundle[field]=Buffer.from(await crypto.subtle.exportKey('raw',pair.publicKey)).toString('base64url')
 }
 keys[pin]=bundle
 store.set('device22:'+pin,device)
 const dbHistory=async(k,v)=>v===undefined?store.get(k):store.set(k,v)
 const rpcValue=async(method,op,data)=>{
  if(method==='pingme_handoff'&&op==='chain')return []
  assert.equal(method,'pingme_secure')
  if(op==='key')return keys[data.peer]
  assert.equal(op,'status')
  return {locked:true,keys,members,target:'room'}
 }
 const state={myPin:pin,contacts:[]}
 return new Function('window','state','account','dbHistory','rpcValue','saveState',source+';return window.P22')({},state,{uid:pin},dbHistory,rpcValue,()=>true)
}
test('encrypted three-member group without saved contacts, replies, membership and changed keys',async()=>{
 const [a,b,c]=await Promise.all(members.map(client))
 const room={shared:true,id:'room',members}
 const wire=await a.seal(room,{id:'1',text:'halo'},true)
 for(const recipient of [b,c])assert.equal((await recipient.read(wire,members[0],'room',1)).text,'halo')
 const reply=await b.seal(room,{id:'2',text:'balasan'},true)
 assert.equal((await a.read(reply,members[1],'room',2)).text,'balasan')
 await assert.rejects(b.read(wire,members[0],'other',1))
 await assert.rejects(a.seal({...room,members:members.slice(1)},{id:'3',text:'x'},true))
 await client(members[2])
 await assert.rejects(b.seal(room,{id:'4',text:'x'},true),{code:'KEY_CHANGED'})
})

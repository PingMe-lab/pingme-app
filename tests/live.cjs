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
  if(data.room)return {locked:true,keys,members,target:data.room}
  return {locked:true,keys,members:members.slice(0,2),target:members.slice(0,2).join(':')}
 }
 const state={myPin:pin,contacts:[]}
 return new Function('window','state','account','dbHistory','rpcValue','saveState',source+';return window.P22')({},state,{uid:pin},dbHistory,rpcValue,()=>true)
}

// Disposable clients on a unique topic. No account login, device GPS or chat writes.
test('signed synthetic fixes via private and three-member group broadcasts',{timeout:35000},async()=>{
 const html=require('node:fs').readFileSync('index.html','utf8')
 const config=name=>html.split("const "+name+" = '")[1].split("'")[0]
 const sdk=require('@supabase/supabase-js')
 const [a,b]=await Promise.all(members.slice(0,2).map(client))
 const token=crypto.randomUUID()
 const point={lat:0,lon:0,accuracy:123,at:Date.now()}
 const wire=await a.seal({pin:members[1]},{id:token,text:'Jaga',point,until:Date.now()+900000},true)
 assert.ok(!wire.includes('accuracy'))
 const channels=[]
 const join=async (fn,topic='jaga-'+token)=>{
   const c=sdk.createClient(config('SB_URL'),config('SB_KEY'),{auth:{autoRefreshToken:false,persistSession:false}})
   const ch=c.channel(topic,{config:{broadcast:{ack:true}}})
   channels.push([c,ch])
   if(fn)ch.on('broadcast',{event:'point'},fn)
   await new Promise((ok,no)=>ch.subscribe(status=>status==='SUBSCRIBED'?ok():no(Error(status))))
   return ch
 }
 let notify
 const received=new Promise(r=>notify=r)
 try{
   await join(e=>notify(e.payload.wire))
   const sender=await join()
   assert.equal(await sender.send({type:'broadcast',event:'point',payload:{wire}}),'ok')
   const incoming=await received
   assert.deepEqual((await b.read(incoming,members[0],null,token)).point,point)
   await assert.rejects(b.read(incoming,members[0],null,crypto.randomUUID()))

   // Deliver a group fix from the second participant to two other clients.
   const third=await client(members[2]),id=crypto.randomUUID(),group={id,shared:true,members}
   const session=crypto.randomUUID(),topic='jaga-grup-'+session
   const fix={id:session,post:1,text:'PingMe Jaga',kind:'fix',point,at:point.at,until:Date.now()+900000}
   const payload={sender:1,wire:await b.seal(group,fix,true)}
   assert(!payload.wire.includes('accuracy'))
   const listeners=[a,third].map(async receiver=>{
     let deliver
     const received=new Promise(r=>deliver=r)
     await join(e=>deliver(e.payload),topic)
     return {receiver,received}
   })
   const recipients=await Promise.all(listeners)
   const publisher=await join(null,topic)
   assert.equal(await publisher.send({type:'broadcast',event:'point',payload}),'ok')
   for(const {receiver,received} of recipients){
     const packet=await received
     const msg=await receiver.read(packet.wire,members[packet.sender],id,1)
     assert.equal(msg.id,session)
     assert.deepEqual(msg.point,point)
     assert.deepEqual(msg.members,members)
   }
 }finally{
   for(const [c,ch] of channels){await c.removeChannel(ch);c.realtime.disconnect()}
 }
})

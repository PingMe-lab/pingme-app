const assert=require('node:assert/strict')
const test=require('node:test')
const source=process.argv[2]?require('node:fs').readFileSync(process.argv[2],'utf8'):require('../build.cjs')()
const members=['PM-AAAAAAAAAAAA','PM-BBBBBBBBBBBB','PM-CCCCCCCCCCCC'],keys={}
let locked=true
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
  return {locked,keys,members,target:'room'}
 }
 const state={myPin:pin,contacts:[]}
 return new Function('window','state','account','dbHistory','rpcValue','saveState',source+';return window.P22')({},state,{uid:pin},dbHistory,rpcValue,()=>true)
}
test('encrypted three-member group without saved contacts, replies, membership and changed keys',async()=>{
 const [a,b,c]=await Promise.all(members.map(client))
 const room={shared:true,id:'room',members}
 const saved=keys[members[2]]
 delete keys[members[2]]
 await assert.rejects(a.seal(room,{id:'1',text:'pending'}),{code:'GROUP_PENDING'})
 keys[members[2]]=saved
 locked=false
 await assert.rejects(b.seal({...room,secured:false},{id:'1',text:'plain'}),/Perlindungan grup/)
 locked=true
 const wire=await a.seal(room,{id:'1',text:'halo'})
 const file=await b.protect(new Blob(['file in group']),'test/path')
 const attachment=await b.seal(room,{id:'file',text:'foto',file:{info:file.info}})
 const opened=await c.read(attachment,members[1],'room',2)
 assert.equal(await (await c.reveal(file.blob,'test/path',opened.file.info)).text(),'file in group')
 for(const recipient of [b,c])assert.equal((await recipient.read(wire,members[0],'room',1)).text,'halo')
 const reply=await b.seal(room,{id:'2',text:'balasan'},true)
 assert.equal((await a.read(reply,members[1],'room',2)).text,'balasan')
 await assert.rejects(b.read(wire,members[0],'other',1))
 await assert.rejects(a.seal({...room,members:members.slice(1)},{id:'3',text:'x'},true))
 await client(members[2])
 await assert.rejects(b.seal(room,{id:'4',text:'x'},true),{code:'KEY_CHANGED'})
})
test('automatic enrollment stores one device, registers its public key and rejects replacement',async()=>{
 const pin=members[0],store=new Map(),uid='fixture',id=crypto.randomUUID()
 let sealed,key=null
 const dbHistory=async(k,v,only)=>{
   if(v===undefined)return store.get(k)
   if(only&&store.has(k))throw Error('duplicate')
   store.set(k,v)
 }
 const rpcValue=async(method,op,data)=>{
   if(op==='put'){sealed=data.sealed;return id}
   if(op==='get')return sealed
   if(op==='key'||op==='public_key')return key
   assert.equal(op,'register');assert.equal(key,null);key=data.bundle;return true
 }
 const api=new Function('window','state','account','dbHistory','rpcValue','saveState',source+';return window.P22')({},{myPin:pin},{uid},dbHistory,rpcValue,()=>true)
 const fresh=await api.prepareFile()
 await api.restore(fresh.backup,null,null,true)
 assert.equal(await api.localMatch(uid),true)
 assert.equal((await api.load()).ex.extractable,false)
 await assert.rejects(api.restore(fresh.backup,null,null,true))
 assert.equal(await api.localMatch(uid),true)
})
test('resume approved handoff after restart and install only with a matching receipt',async()=>{
 const uid='fixture',pin=members[0],owner={uid,pin},old=new Map(),dest=new Map(),secrets=new Map()
 let registered,request,receipt=false,installed,offline=false
 function device(store){
   const state={myPin:pin,contacts:[],groups:[]},win={state}
   const dbHistory=async(k,v)=>v===undefined?structuredClone(store.get(k)):store.set(k,structuredClone(v))
   const rpcValue=async(method,op,data)=>{
     if(offline)throw Error('offline')
     if(method==='pingme_portable'){
       if(op==='put'){const id=crypto.randomUUID();secrets.set(id,data.sealed);return id}
       if(op==='get')return secrets.get(data.id)
     }
     if(method==='pingme_secure'){
       if(op==='key')return registered||null
       if(op==='register'){registered=data.bundle;return true}
     }
     assert.equal(method,'pingme_handoff')
     if(op==='start'){request={id:data.id,candidate:data.candidate,prev:registered};return registered}
     if(op==='receipt')return receipt&&request.id===data.id
     if(op==='collect')return request?.id===data.id?structuredClone(request):null
     if(op==='approve'){Object.assign(request,data);return true}
     if(op==='finish'){assert.equal(request.proof,data.proof);receipt=true;return true}
     throw Error('unexpected '+op)
   }
   const storage={removeItem(){},setItem(){}}
   return new Function('window','state','account','dbHistory','rpcValue','saveState','combineData','verifiedPin','localStorage','sessionStorage',source+';return window.P22')(
     win,state,owner,dbHistory,rpcValue,()=>{installed=win.state;return true},d=>d,/^PM-/,storage,storage)
 }
 const a=device(old)
 const fresh=await a.prepareFile()
 await a.restore(fresh.backup,null,null,true)
 const first=await device(dest).beginMove(owner)
 const slot='pairing:'+uid
 assert.equal(dest.get(slot).code,undefined)
 assert.equal(dest.get(slot).key.ex.extractable,false)
 assert.equal(await device(dest).collectMove(owner,first),false)
 const data={contacts:[{name:'Test',messages:[]}],myName:'Simulasi',groups:[],vault:[]}
 await assert.rejects(a.approveMove(request,'invalid',data))
 await a.approveMove(request,first.code,data)
 offline=true;await assert.rejects(device(dest).resumeMove(owner),/offline/)
 assert.equal(dest.get(slot).id,first.id)
 offline=false
 const b=device(dest),pending=await b.resumeMove(owner)
 assert.equal(pending.code,first.code);assert.equal(pending.until,first.until)
 assert.equal(await b.collectMove(owner,pending),true)
 const incoming='incoming:'+uid,staged=dest.get(incoming)
 assert.equal(staged.data,undefined)
 assert.equal(staged.trusts,undefined)
 assert.equal(staged.ex.extractable,false)
 assert.equal(staged.parcel,request.parcel)
 assert.ok(!JSON.stringify(staged).includes('Simulasi'))
 await b.installMove();assert.equal(installed,undefined)
 await b.handoff('finish',{id:pending.id,proof:pending.proof})
 await device(dest).installMove()
 assert.deepEqual(installed,data)
 assert.equal(dest.get(incoming),null)
 installed=undefined
 dest.set(incoming,{id:pending.id,key:staged.key,data,trusts:[]})
 await device(dest).installMove()
 assert.deepEqual(installed,data)
 assert.equal(dest.get(incoming),null)
 assert.deepEqual(dest.get('device22:'+uid).bundle,registered)
 assert.equal(dest.get(slot),null)
 await b.beginMove(owner)
 dest.get(slot).until=Date.now()-1
 assert.equal(await device(dest).resumeMove(owner),null)
 assert.equal(dest.get(slot),null)
})

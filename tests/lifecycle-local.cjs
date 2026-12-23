// Disposable local Supabase and local mail catcher only.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm')
const {webcrypto,randomUUID}=require('node:crypto')
const api='http://127.0.0.1:54321',site='http://127.0.0.1:3000/'
const html=fs.readFileSync('index.html','utf8'),mail=fs.readFileSync('tests/supabase.cjs','utf8')
const wait=ms=>new Promise(r=>setTimeout(r,ms))
const confirm=vm.runInNewContext('('+mail.slice(mail.indexOf('async function confirm('),mail.indexOf('async function device('))+')',{fetch,URL,site,wait})
const code=html.slice(html.indexOf('    const proofKey='),html.indexOf('    async function enrolReturn('))
function device(apk){
 const store=new Map(),localStorage={getItem:k=>store.get(k)||null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)}
 const sdk=require('@supabase/supabase-js'),key=process.env.LOCAL_ANON
 assert(key)
 const main=sdk.createClient(api,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}})
 const ctx={nativeEntry:()=>apk,isSecureContext:true,crypto:webcrypto,localStorage,SB_URL:api,SB_KEY:key,bindingKey:'owner',client:()=>main,supabase:{createClient:(url,key,options)=>sdk.createClient(url,key,{...options,global:{fetch:async(url,init)=>{
   if(String(url).includes('/signup')){
     const body=JSON.parse(init.body)
     assert.equal(body.code_challenge_method?.toLowerCase(),'s256')
     assert.equal(body.code_challenge?.length,43)
     assert(!body.code_verifier)
     console.log('PASS S256 challenge')
   }
   return fetch(url,init)
 }}})}}
 ctx.window=ctx
 vm.runInNewContext(code,ctx)
 return ctx
}
async function run(apk){
 const d=device(apk),email=randomUUID()+'@example.com',password=randomUUID()+'AA7!'
 const r=await d.enrolAuth(email).signUp({email,password,options:{emailRedirectTo:site,data:{signup_target:apk?'apk':'web'}}})
 assert.equal(r.error?.code,undefined);assert(!r.data.session)
 const entry=d.pendingProof();assert(entry)
 d.localStorage.setItem('pingme_pending_email',email)
 const callback=new URL(await confirm(email)),code=callback.searchParams.get('code')
 assert(code&&!callback.hash)
 const other=device(false)
 assert(!other.pendingProof())
 assert(!(await other.client().auth.getSession()).data.session)
 if(apk){
  const login=await d.client().auth.signInWithPassword({email,password})
  assert(login.data.session?.user.email_confirmed_at)
 }else{
  assert(await d.finishEnrolment(code,entry))
  assert(!d.pendingProof())
  assert.equal((await d.client().auth.getUser()).data.user.email,email)
  assert(!await d.finishEnrolment(code,entry))
  await lifecycle(d.client(),email,password)
 }
 console.log('PASS',apk?'isolated browser + original Android sign-in':'PKCE exchange + replay refusal')
}

// Exercise the application bundle with separate per-device memory stores.
function checked(result){
 if(result.error)throw result.error
 return result.data
}
function app(client,owner){
 const box={state:{myPin:owner.pin,contacts:[],groups:[],vault:[],bots:[],channels:[]}}
 const storage=new Map()
 const dbHistory=async(k,...v)=>v.length?storage.set(k,structuredClone(v[0])):structuredClone(storage.get(k))
 const rpcValue=async(name,op,data)=>checked(await client.rpc(name,{op,data}))
 const merge=html.slice(html.indexOf('    function combineData('),html.indexOf('    async function restoreTransfer('))
 const source=require('../build.cjs')()
 const memory={removeItem(){},setItem(){}}
 new Function('window','state','account','dbHistory','rpcValue','saveState','localStorage','sessionStorage','verifiedPin','sixPin',merge+'\n'+source)(
  box,box.state,owner,dbHistory,rpcValue,async()=>true,memory,memory,/^PM-[A-F0-9]{12}$/,/^[0-9]{6}$/)
 return box
}
async function lifecycle(src,email,password){
 const uid=checked(await src.auth.getUser()).user.id
 checked(await src.from('pingme_accounts').insert({owner_id:uid}))
 const identity=async c=>checked(await c.from('pingme_accounts').select('pin,contact_pin').eq('owner_id',uid).single())
 const original=await identity(src),owner={uid,pin:original.pin}
 assert.match(original.contact_pin,/^[0-9]{6}$/)
 assert.equal(checked(await src.rpc('pingme_activate',{take_over:false})),true)
 const first=app(src,owner).P22
 const file=(await first.prepareFile()).backup
 const fp=await first.restoreFile(file,'')
 assert(first.modern(file))
 console.log('PASS fresh PIN and modern file without manual code')
 const dst=device(true).client()
 checked(await dst.auth.signInWithPassword({email,password}))
 assert.equal(checked(await dst.rpc('pingme_activate',{take_over:false})),false)
 const box=app(dst,owner),next=box.P22
 const cancel=await next.beginMove(owner)
 await next.handoff('cancel',{id:cancel.id})
 assert.equal(await first.handoff('pending'),null)
 assert.equal(checked(await src.rpc('pingme_current')),true)
 console.log('PASS cancelled move leaves source active')
 const move=await next.beginMove(owner),pending=await first.handoff('pending')
 assert.equal(await next.collectMove(owner,move),false)
 const fixture={myName:'Fixture',contacts:[],groups:[],vault:[{title:'test',secret:'synthetic'}]}
 await first.approveMove(pending,move.code,fixture)
 assert.equal(await next.collectMove(owner,move),true)
 assert.equal(await next.handoff('finish',{id:move.id,proof:move.proof}),true)
 await next.installMove()
 assert.deepEqual(box.state.vault,fixture.vault)
 assert.equal(await next.fp((await next.load()).bundle),fp)
 assert.deepEqual(await identity(dst),original)
 assert.equal(checked(await src.rpc('pingme_current')),false)
 assert.equal(checked(await dst.rpc('pingme_current')),true)
 console.log('PASS approved handoff preserves PIN, key and vault, old app session inactive')
 await wait(1800)
 checked(await dst.auth.resetPasswordForEmail(email,{redirectTo:site}))
 const fragment=new URLSearchParams(new URL(await confirm(email,true)).hash.slice(1))
 assert.equal(fragment.get('type'),'recovery')
 const reset=device(false).client(),newPass=randomUUID()+'Zz9!'
 checked(await reset.auth.setSession({access_token:fragment.get('access_token'),refresh_token:fragment.get('refresh_token')}))
 assert.equal(checked(await reset.auth.getUser()).user.id,uid)
 checked(await reset.auth.updateUser({password:newPass}))
 checked(await reset.auth.signOut({scope:'local'}))
 const recovered=device(true).client()
 checked(await recovered.auth.signInWithPassword({email,password:newPass}))
 assert.deepEqual(await identity(recovered),original)
 assert.equal(checked(await recovered.rpc('pingme_activate',{take_over:true})),true)
 assert.equal(await app(recovered,owner).P22.restoreFile(file,''),fp)
 console.log('PASS recovery mail, new password, original PIN and original modern file restore')
}

// Three synthetic accounts on the ephemeral local stack. Never contact external providers.
async function member(n){
 const d=device(false),email=randomUUID()+'@example.com',password=randomUUID()+'Aa9!'
 checked(await d.enrolAuth(email).signUp({email,password,options:{emailRedirectTo:site}}))
 d.localStorage.setItem('pingme_pending_email',email)
 assert(await d.finishEnrolment(new URL(await confirm(email)).searchParams.get('code'),d.pendingProof()))
 const c=d.client(),uid=checked(await c.auth.getUser()).user.id
 checked(await c.from('pingme_accounts').insert({owner_id:uid}))
 const {pin,contact_pin}=checked(await c.from('pingme_accounts').select('pin,contact_pin').eq('owner_id',uid).single())
 assert(checked(await c.rpc('pingme_activate',{take_over:false})))
 const owner={uid,pin},box=app(c,owner),p=box.P22
 await p.restoreFile((await p.prepareFile()).backup,'')
 const token=String(n).repeat(48)
 checked(await c.rpc('pingme_chat',{op:'subscribe',data:{sealed:token}}))
 return {c,owner,p,box,token,pin,contactPin:contact_pin,name:'Fixture '+n,messages:[]}
}
function sender(a,others){
 const code=(start,end)=>{const i=html.indexOf(start),j=html.indexOf(end,i+1);assert(i>=0&&j>i);return html.slice(i,j)}
 const parts=[
 code('    async function resolveContact(', '    const savedRaw'),
 code('    async function dmWire(', '    let sendingQueue='),
 code('    let roomVersion=', '    function recipientLabel('),
 code('    async function sendAttachment(', '    async function reconcileSent('),
 code('    async function uploadConfirmed(', '    let shopView=')
 ]
 const alerts=[],uploads=[],noop=()=>{},state=a.box.state
 state.contacts=others;state.myName='A'
 const hooks={phase:'',switch:noop}
 const client=()=>({rpc:a.c.rpc.bind(a.c),auth:a.c.auth,storage:{from:bucket=>({upload:async(path,...args)=>{
   const r=await a.c.storage.from(bucket).upload(path,...args)
   checked(r);uploads.push(path)
   if(hooks.phase==='upload')hooks.switch()
   return r
 }})}})
 const context={client,state,account:a.owner,SB_URL:api,SB_KEY:process.env.LOCAL_ANON,P22:a.p,
  verifiedPin:/^PM-[A-F0-9]{12}$/,sixPin:/^[0-9]{6}$/,currentChat:()=>others.find(t=>t.pin===state.activeChatId),
  privateFiles:true,fileBucket:'pingme-files',document:{getElementById:()=>({classList:{add:noop}})},fileNote:noop,renderMessages:noop,
  mayPost:()=>true,reviewRecipient:async()=>true,saveState:async()=>true,
  pushApi:async({op,...data})=>{const r=a.c.rpc('pingme_alert',{op,data}).then(checked);alerts.push(r);return r},
  fetch:async(url,opt)=>{assert.equal(url,api+'/rest/v1/pingme_inbox');if(hooks.phase==='post')hooks.switch();const res=await fetch(url,opt);if(hooks.phase==='lost'&&res.ok){hooks.lost=true;throw Error('simulated lost acknowledgement')}return res}
 }
 const methods=new Function(...Object.keys(context),parts.join('\n')+'\nlet photoDraft=null;return {draft(){photoDraft={route:destination()};return photoDraft},go(t){roomVersion++;state.activeChatId=t.pin},destination,sendAttachment}')(...Object.values(context))
 return {...methods,hooks,alerts,uploads}
}
async function groupAudit(a,b,c,photo){
 const chat=async(x,op,data={})=>checked(await x.c.rpc('pingme_chat',{op,data}))
 const room=await chat(a,'create',{text:'Fixture',members:[b.pin,c.pin]})
 const sync=async x=>(await chat(x,'sync')).find(g=>g.id===room)
 const act=(x,op,more={})=>chat(x,op,{room,...more})
 const group=async x=>({shared:true,id:room,members:(await sync(x)).members})
 const notice=async()=>checked(await a.c.rpc('pingme_alert',{op:'group',data:{room}}))
 const storage=x=>x.c.storage.from('pingme-files')
 const read=async(x,post)=>x.p.read(post.body,post.author,room,post.id)
 const post=async(x,label)=>{const wire=await x.p.seal(await group(x),{id:randomUUID(),text:label},true);return act(x,'post',{text:wire})}
 const publish=async label=>{
   const path=a.pin+'/'+room+'/'+randomUUID()
   const {blob,info}=await a.p.protect(photo,path)
   checked(await storage(a).upload(path,blob,{contentType:blob.type}))
   const wire=await a.p.seal(await group(a),{id:randomUUID(),text:label,file:{path,info,name:photo.name,kind:'image'}},true)
   await act(a,'post',{text:wire,object_path:path})
   return (await sync(a)).posts.at(-1)
 }
 const verify=async(x,row,label)=>{
   const body=await read(x,row)
   assert.equal(body.text,label)
   const raw=checked(await storage(x).download(body.file.path))
   const clear=await x.p.reveal(raw,body.file.path,body.file.info)
   assert.deepEqual(Buffer.from(await clear.arrayBuffer()),Buffer.from(await photo.arrayBuffer()))
   return body.file.path
 }
 const ok=label=>console.log('GROUP PASS '+label)
 await a.p.status(await group(a),'lock')
 // Previous client omits object_path. Reproduce its exact chat RPC shape.
 const oldPath=a.pin+'/'+room+'/'+randomUUID()
 const oldFile=await a.p.protect(photo,oldPath)
 checked(await storage(a).upload(oldPath,oldFile.blob,{contentType:oldFile.blob.type}))
 const oldWire=await a.p.seal(await group(a),{id:randomUUID(),text:'Legacy caption',file:{path:oldPath,info:oldFile.info,name:photo.name,kind:'image'}},true)
 await act(a,'post',{text:oldWire})
 const oldBody=await read(b,(await sync(b)).posts.at(-1))
 assert.equal(oldBody.text,'Legacy caption')
 assert.equal(oldBody.file.path,oldPath)
 assert((await storage(b).download(oldPath)).error)
 const source=html.slice(html.indexOf('    async function repairGroupFiles('),html.indexOf('    function openGroupManageModal('))
 const safe=html.slice(html.indexOf('    function safePath('),html.indexOf('    const previewFiles='))
 const repair=new Function('account','state','currentRoom','chatOp','P22',safe+source+';return repairGroupFiles')(true,{myPin:a.pin},()=>({id:room}),(op,data)=>chat(a,op,data),a.p)
 const oldRow=(await sync(a)).posts.at(-1)
 const link={id:oldRow.id,rev:oldRow.rev,path:oldPath,members:oldBody.members}
 await assert.rejects(act(b,'bind_attachment',link))
 await assert.rejects(act(a,'bind_attachment',{...link,members:[a.pin,b.pin]}))
 await assert.rejects(act(a,'bind_attachment',{...link,rev:oldRow.rev+1}))
 await assert.rejects(act(a,'bind_attachment',{...link,path:b.pin+'/'+room+'/'+randomUUID()}))
 assert.deepEqual(await repair({id:room}),{fixed:1,failed:0})
 assert.deepEqual(await repair({id:room}),{fixed:0,failed:0})
 assert.equal(await verify(b,(await sync(b)).posts.at(-1),'Legacy caption'),oldPath)
 assert.equal(await verify(c,(await sync(c)).posts.at(-1),'Legacy caption'),oldPath)
 assert.equal((await sync(a)).posts.length,1)
 ok('legacy sender repair, bytes match B and C, repeat safe, invalid bindings denied')
 await notice()
 const prior=await publish('Before')
 const priorPath=await verify(c,prior,'Before')
 assert.equal(await verify(b,prior,'Before'),priorPath)
 ok('B and C open original encrypted attachment')
 assert.deepEqual((await notice()).targets.sort(),[b.token,c.token].sort())
 ok('initial alerts only B and C')
 await assert.rejects(act(b,'remove',{peer:c.pin}),e=>e.message==='Admin required')
 ok('ordinary member cannot remove another')
 const draft=await b.p.seal(await group(b),{id:randomUUID(),text:'Before change'},true)
 await act(a,'remove',{peer:c.pin})
 assert.equal(await sync(c),undefined)
 ok('C no longer receives group history')
 assert((await storage(c).download(priorPath)).error)
 ok('C loses server download for prior file')
 await assert.rejects(act(b,'post',{text:draft}),e=>e.message==='Membership changed')
 ok('old roster draft requires refresh')
 const gapPath=a.pin+'/'+room+'/'+randomUUID()
 const gapFile=await a.p.protect(photo,gapPath)
 checked(await storage(a).upload(gapPath,gapFile.blob,{contentType:gapFile.blob.type}))
 const gapWire=await a.p.seal(await group(a),{id:randomUUID(),text:'Gap old',file:{attachment:1,path:gapPath,info:gapFile.info,name:photo.name,kind:'image'}},true)
 await act(a,'post',{text:gapWire})
 const gapRow=(await sync(a)).posts.at(-1)
 await notice()
 const during=await publish('During')
 const duringPath=await verify(b,during,'During')
 assert((await storage(c).download(duringPath)).error)
 ok('B opens new file and former C has no download')
 assert.deepEqual((await notice()).targets,[b.token])
 assert.equal(await notice(),null)
 ok('only B selected without duplicate')
 await act(a,'add',{peer:c.pin})
 assert.deepEqual(await repair({id:room}),{fixed:1,failed:0})
 assert.equal(await verify(b,(await sync(b)).posts.find(p=>p.id===gapRow.id),'Gap old'),gapPath)
 assert((await storage(c).download(gapPath)).error)
 assert(!(await sync(c)).posts.some(p=>p.id===gapRow.id))
 await act(a,'delete',{id:gapRow.id})
 assert((await storage(b).download(gapPath)).error)
 assert.deepEqual(await repair({id:room}),{fixed:0,failed:0})
 ok('repair respects original audience after rejoin and cannot revive deleted file')
 const back=await sync(c)
 assert.equal(await verify(c,back.posts.find(p=>p.id===prior.id),'Before'),priorPath)
 ok('rejoined C can read prior membership history')
 const downloadState=async(x,path)=>{
   const result=await storage(x).download(path)
   if(result.error)return 'unavailable'
   assert(result.data.size>0)
   return 'downloaded'
 }
 assert.equal(await downloadState(c,duringPath),'unavailable');ok('blocked gap encrypted object after rejoin')
 const gap=back.posts.find(p=>p.id===during.id)
 assert.equal(gap,undefined)
 assert(!('audience' in prior || 'object_key' in prior))
 ok('C cannot open encrypted gap content')
 const after=await publish('After')
 const afterPath=await verify(c,after,'After')
 await verify(b,after,'After')
 ok('both recipients open next photo after rejoin')
 await act(a,'lock',{locked:true})
 await assert.rejects(post(b,'Ordinary'),e=>e.message==='Admins only')
 ok('admin-only posting enforced')
 await act(a,'promote',{peer:b.pin})
 await post(b,'Admin post')
 const last=(await sync(c)).posts.at(-1)
 assert.equal((await read(c,last)).text,'Admin post')
 ok('promoted B publishes')
 await act(a,'demote',{peer:b.pin})
 await assert.rejects(post(b,'After demotion'),e=>e.message==='Admins only')
 ok('demoted B loses posting permission')
 await act(a,'delete',{id:last.id})
 assert.equal((await sync(c)).posts.find(p=>p.id===last.id).body,'[Pesan dihapus]')
 ok('admin deletion synchronized')
 await act(a,'delete',{id:after.id})
 assert.equal((await sync(b)).posts.find(p=>p.id===after.id).body,'[Pesan dihapus]')
 assert.equal(await downloadState(b,afterPath),'unavailable');ok('blocked encrypted object after post deletion')
 // Control group without the optional encrypted-group setting.
 assert.equal(await downloadState(a,afterPath),'unavailable')
 ok('deleted attachment also denied to sender')
 const plain=await chat(a,'create',{text:'History control',members:[b.pin]})
 await chat(a,'post',{room:plain,text:'Earlier fixture'})
 const earlierPath=a.pin+'/'+plain+'/'+randomUUID()
 checked(await storage(a).upload(earlierPath,photo,{contentType:photo.type}))
 assert.equal(await downloadState(b,earlierPath),'unavailable')
 assert.equal(await downloadState(c,earlierPath),'unavailable')
 const linked=a.pin+'/'+plain+'/'+randomUUID()
 checked(await storage(a).upload(linked,photo,{contentType:photo.type}))
 await chat(a,'post',{room:plain,text:'Linked',attachment:{path:linked}})
 assert.equal(await downloadState(b,linked),'downloaded')
 await chat(a,'add',{room:plain,peer:c.pin})
 assert.equal(await downloadState(c,linked),'unavailable')
 ok('prior plaintext file restricted to original audience')
 assert.equal(await downloadState(c,earlierPath),'unavailable');ok('blocked plain unlinked object with known path after joining')
 const visible=async()=> (await chat(c,'sync')).find(g=>g.id===plain)?.posts||[]
 assert(!(await visible()).some(p=>p.body==='Earlier fixture'));ok('hidden Earlier fixture')
 await chat(a,'remove',{room:plain,peer:c.pin})
 await chat(a,'post',{room:plain,text:'Gap fixture'})
 assert.equal((await visible()).length,0)
 assert.equal(await downloadState(c,earlierPath),'unavailable')
 ok('unlinked object remains blocked while removed')
 ok('plain history absent while removed')
 await chat(a,'add',{room:plain,peer:c.pin})
 assert(!(await visible()).some(p=>p.body==='Gap fixture'));ok('hidden Gap fixture')
}

async function media(){
 const [a,b,c]=[await member(1),await member(2),await member(3)]
 const s=sender(a,[b,c])
 const data=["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ACSpdG9vAAAAHGRhdGEAAAABAAAAAExhdmY2MS43LjEwMw==","JVBERi0xLjMKJZOMi54gUmVwb3J0TGFiIEdlbmVyYXRlZCBQREYgZG9jdW1lbnQgKG9wZW5zb3VyY2UpCjEgMCBvYmoKPDwKL0YxIDIgMCBSCj4+CmVuZG9iagoyIDAgb2JqCjw8Ci9CYXNlRm9udCAvSGVsdmV0aWNhIC9FbmNvZGluZyAvV2luQW5zaUVuY29kaW5nIC9OYW1lIC9GMSAvU3VidHlwZSAvVHlwZTEgL1R5cGUgL0ZvbnQKPj4KZW5kb2JqCjMgMCBvYmoKPDwKL0NvbnRlbnRzIDcgMCBSIC9NZWRpYUJveCBbIDAgMCA1OTUuMjc1NiA4NDEuODg5OCBdIC9QYXJlbnQgNiAwIFIgL1Jlc291cmNlcyA8PAovRm9udCAxIDAgUiAvUHJvY1NldCBbIC9QREYgL1RleHQgL0ltYWdlQiAvSW1hZ2VDIC9JbWFnZUkgXQo+PiAvUm90YXRlIDAgL1RyYW5zIDw8Cgo+PiAKICAvVHlwZSAvUGFnZQo+PgplbmRvYmoKNCAwIG9iago8PAovUGFnZU1vZGUgL1VzZU5vbmUgL1BhZ2VzIDYgMCBSIC9UeXBlIC9DYXRhbG9nCj4+CmVuZG9iago1IDAgb2JqCjw8Ci9BdXRob3IgKGFub255bW91cykgL0NyZWF0aW9uRGF0ZSAoRDoyMDI2MTIyMzIwNTAyOCswNycwMCcpIC9DcmVhdG9yIChhbm9ueW1vdXMpIC9LZXl3b3JkcyAoKSAvTW9kRGF0ZSAoRDoyMDI2MTIyMzIwNTAyOCswNycwMCcpIC9Qcm9kdWNlciAoUmVwb3J0TGFiIFBERiBMaWJyYXJ5IC0gXChvcGVuc291cmNlXCkpIAogIC9TdWJqZWN0ICh1bnNwZWNpZmllZCkgL1RpdGxlICh1bnRpdGxlZCkgL1RyYXBwZWQgL0ZhbHNlCj4+CmVuZG9iago2IDAgb2JqCjw8Ci9Db3VudCAxIC9LaWRzIFsgMyAwIFIgXSAvVHlwZSAvUGFnZXMKPj4KZW5kb2JqCjcgMCBvYmoKPDwKL0ZpbHRlciBbIC9BU0NJSTg1RGVjb2RlIC9GbGF0ZURlY29kZSBdIC9MZW5ndGggMTAxCj4+CnN0cmVhbQpHYXBRaDBFPUYsMFVcSDNUXHBOWVReUUtrP3RjPklQLDtXI1UxXjIzaWhQRU1fP0NXNEtJU2k7OmJYW1o6XkcwQ2NqN186OUQ7LlwjXiJRcSNnI3NNZC9wOkhodVdvM1ciSU1+PmVuZHN0cmVhbQplbmRvYmoKeHJlZgowIDgKMDAwMDAwMDAwMCA2NTUzNSBmIAowMDAwMDAwMDYxIDAwMDAwIG4gCjAwMDAwMDAwOTIgMDAwMDAgbiAKMDAwMDAwMDE5OSAwMDAwMCBuIAowMDAwMDAwNDAyIDAwMDAwIG4gCjAwMDAwMDA0NzAgMDAwMDAgbiAKMDAwMDAwMDczMSAwMDAwMCBuIAowMDAwMDAwNzkwIDAwMDAwIG4gCnRyYWlsZXIKPDwKL0lEIApbPDNmOGQ2MmNhZGM5NDA1MGMyNDQ1MmRjZjZlNjUwNDUxPjwzZjhkNjJjYWRjOTQwNTBjMjQ0NTJkY2Y2ZTY1MDQ1MT5dCiUgUmVwb3J0TGFiIGdlbmVyYXRlZCBQREYgZG9jdW1lbnQgLS0gZGlnZXN0IChvcGVuc291cmNlKQoKL0luZm8gNSAwIFIKL1Jvb3QgNCAwIFIKL1NpemUgOAo+PgpzdGFydHhyZWYKOTgxCiUlRU9GCg==","GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibUKHgQRChYECGFOAZwEAAAAAAAUpEU2bdLpNu4tTq4QVSalmU6yBoU27i1OrhBZUrmtTrIHWTbuMU6uEElTDZ1OsggFATbuMU6uEHFO7a1OsggUT7AEAAAAAAABZAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAVSalmsCrXsYMPQkBNgIxMYXZmNjEuNy4xMDNXQYxMYXZmNjEuNy4xMDNEiYhAdmAAAAAAABZUrmvlrgEAAAAAAABc14EBc8WIF+urQRSjWBucgQAitZyDdW5kiIEAhoZBX09QVVNWqoNjLqBWu4QExLQAg4EC4ZGfgQG1iEDncAAAAAAAYmSBEGOik09wdXNIZWFkAQE4AYC7AAAAAAASVMNn/HNzn2PAgGfImUWjh0VOQ09ERVJEh4xMYXZmNjEuNy4xMDNzc9djwItjxYgX66tBFKNYG2fIokWjh0VOQ09ERVJEh5VMYXZjNjEuMTkuMTAxIGxpYm9wdXNnyKFFo4hEVVJBVElPTkSHkzAwOjAwOjAwLjM1ODAwMDAwMAAfQ7Z1Q0zngQCjv4EAAIBIggH8AN9D0CYGjpw+U7H5yH4HmuRVAa3T4DJAGm2Re7ZGv16wWBxY7wkpR9bwbrF7hB+559g5UtukQKOmgQAVgEikiFc9NIsNX1uTHdW6ZkOgU7qXZnXSdzNrCwRCHFXMNm6jq4EAKYBInBtSVtG5FGkWrk6R2NmrSqK5d/ipWb/YqcK/RTDCfL090Az4sICjuIEAPYBInBtSVtG5LHkXimqVroq6lgUtL/J0xC9BTD+Xq3plIjAOrU+NAOUnnCwtbvPoz9K0xwxho7GBAFGASJwbUlbRuS0eJQRlZ3kh+3iM09Rqjx7dJS7w1GSoRzIFEOmdR5pqbAklW20go6qBAGWASJwbUlbRuocFPIMBvoO9NPbjTCfU1hcmnGJhgpgv9mzgJCINZGijqoEAeYBInBtSVtG5O1WONgqwiXDFqXhbY/f8EcR5OF0sDf6azGetf8XtRaOvgQCNgEicG1JW0bktFabnEb47EBsNJmTrISl4wHvUWKcdFKdGf0W45FzZ0FetpICjrIEAoYBInBtSVtG5PCKCj1evSMiUDLe8Xp8v/fQottXwDDRWDNHnRL1RhcFwo6uBALWASJwbUlbRtv4Z7QgFQfTs35hstP2q85XKkB+2OM0hScw1wObpw4n8o6uBAMmASJwbUlbRuob996TNaOcN/JcFsUyhV9nd4A+KK54dc4dD1oTE6F/Ro7GBAN2ASJyTklbRuTwc8ULEGKLjicJN9QFrV3Xo05HDfd8yQxJXJiCEE3hXR2tMAr/Ko6aBAPGASJyTklbRuoegQFj9+q4c5z87c+6IEq5UKoW5yEwB1buTBKOugQEFgEick5JTs7m+4IV2TCFj0wtMo0K00cIPDKuc82f6U7mh0H+MXwxN9MNvkqOsgQEZgEick5JW0bbotsq5dqda+svfJz+FT2iSmUYnvNZfm+iYcGsIyCP8GaCjpIEBLYBInJOSVtG6h6AUiuocgNAyJwh3Pf6CqWtPVCE+onmGwKOegQFBgEick5JW0bk7XSIZDq1CoC9qnc0ccseLVvgpoLShrIEBVQBInvIQBBgXgiOHwZNHhFxGqE7OZQ4LmWDg7c+IR5mN19WjHIAxA4DAdaKDNWfgHFO7a5G7j7OBALeK94EB8YIBwfCBAw=="]
 const rows=async x=>checked(await x.c.from('pingme_inbox').select('client_key,text,sender_pin,receiver_pin'))
 const history=async x=>checked(await a.c.rpc('pingme_sent_page',{peer:x.pin,after_id:0}))
 const download=(x,path)=>x.c.storage.from('pingme-files').download(path)
 let count=0;const abandonedPaths=[]
 for(const [i,[kind,mime,ext]] of [['image','image/png','png'],['video','video/mp4','mp4'],['file','application/pdf','pdf'],['audio','audio/webm','webm']].entries()){
  const bytes=Buffer.from(data[i],'base64'),file=new File([bytes],'sample.'+ext,{type:mime})
  for(const [to,other] of [[b,c],[c,b]]){
   const label='Sample '+kind+' '+to.name
   s.go(to);const route=s.destination()
   s.go(other);s.go(to)
   const prior=s.uploads.length
   assert(!await s.sendAttachment(file,kind,label,null,route))
   assert.equal(s.uploads.length,prior)
   console.log('PASS stale selection cancelled',kind,to.name)
   s.hooks.switch=()=>s.go(other)
   s.hooks.phase='upload'
   assert(!await s.sendAttachment(file,kind,label))
   assert.equal(s.uploads.length,prior+1)
   assert.equal(s.alerts.length,count)
   const abandoned=s.uploads.at(-1);abandonedPaths.push(abandoned)
   assert((await download(other,abandoned)).error)
   assert.equal(checked(await download(a,abandoned)).size,file.size)
   console.log('OBS encrypted upload persists at cancellation',kind,to.name)
   assert.equal((await history(to)).length+(await history(other)).length,count)
   console.log('PASS switch after upload stops dispatch',kind,to.name)
   s.go(to);s.hooks.phase='post'
   assert(await s.sendAttachment(file,kind,label))
   assert.equal(a.box.state.activeChatId,other.pin)
   assert.equal(s.alerts.length,++count)
   assert.deepEqual((await s.alerts.at(-1)).targets,[to.token])
   const sent=to.messages.at(-1),key=sent.clientKey,path=sent.filePath
   const match=x=>x.client_key===key
   const inbox=(await rows(to)).filter(match)
   assert.equal(inbox.length,1);assert.equal(inbox[0].sender_pin,a.pin);assert.equal(inbox[0].receiver_pin,to.pin)
   assert.equal((await rows(other)).filter(match).length,0)
   assert.equal((await history(to)).filter(match).length,1)
   assert.equal((await history(other)).filter(match).length,0)
   const body=await to.p.read(inbox[0].text,a.pin,null,key)
   assert.equal(body.text,label);assert.equal(body.file.kind,kind);assert.equal(body.file.path,path)
   assert.equal(body.file.name,file.name)
   const stored=checked(await download(to,path))
   assert.notDeepEqual(Buffer.from(await stored.arrayBuffer()),bytes)
   const plain=await to.p.reveal(stored,path,body.file.info)
   assert.deepEqual(Buffer.from(await plain.arrayBuffer()),bytes)
   assert((await download(other,path)).error)
   console.log('PASS post switch correct inbox, bytes, history and push target',kind,to.name)
  }
 }
 assert.equal((await rows(b)).length,4);assert.equal((await rows(c)).length,4)
 assert.equal((await history(b)).length,4);assert.equal((await history(c)).length,4)
 console.log('PASS exact totals across both recipients')
 // Simulate one lost HTTP acknowledgement after the database committed.
 s.go(b)
 const photo=new File([Buffer.from(data[0],'base64')],'retry.png',{type:'image/png'})
 const draft=s.draft(),caption='📷 Uji kirim ulang',before=s.uploads.length
 s.hooks.phase='lost'
 assert(!await s.sendAttachment(photo,'image',caption,draft))
 assert(s.hooks.lost&&draft.uploaded)
 const path=draft.uploaded.meta.filePath
 const match=x=>x.client_key===draft.key
 assert.equal((await rows(b)).filter(match).length,1)
 assert.equal(s.alerts.length,8)
 s.hooks.phase=''
 assert(await s.sendAttachment(photo,'image',caption,draft))
 assert.equal(s.uploads.length,before+1)
 assert.equal(s.alerts.length,9)
 assert.deepEqual((await s.alerts.at(-1)).targets,[b.token])
 const selected=(await rows(b)).filter(match)
 assert.equal(selected.length,1)
 const decoded=await b.p.read(selected[0].text,a.pin,null,draft.key)
 assert.equal(decoded.text,caption);assert.equal(decoded.file.path,path)
 assert.equal((await history(b)).filter(match).length,1)
 assert.equal((await rows(c)).filter(match).length,0)
 assert((await download(c,path)).error)
 assert.equal(b.messages.filter(m=>m.clientKey===draft.key&&m.status==='[D]').length,1)
 console.log('PASS photo retry after lost acknowledgement: 1 upload, 1 captioned message, 1 history entry, 1 push target')
 await groupAudit(a,b,c,photo)
 // Read-only reconciliation restricted to this run's direct message fixtures.
 const referenced=new Set()
 for(const peer of [b,c])for(const m of await history(peer)){
   const body=await a.p.read(m.body,a.pin,null,m.client_key,peer.pin)
   referenced.add(body.file.path)
 }
 const unlinked=s.uploads.filter(p=>!referenced.has(p))
 assert.deepEqual(unlinked.sort(),abandonedPaths.sort())
 assert.equal(referenced.size,9);assert(referenced.has(path))
 // Simulated ages and local state only. No storage mutation or production listing.
 const day=86400000, now=Date.now()
 const inventory=s.uploads.map(path=>({path,at:now-2*day}))
 const candidates=(rows,complete,drafts,retries,refs=referenced)=>!complete?[]:
   rows.filter(({path,at})=>Number.isFinite(at)&&now-at>=day&&abandonedPaths.includes(path)
     &&!refs.has(path)&&!drafts.has(path)&&!retries.has(path)).map(r=>r.path)
 const empty=new Set()
 assert.deepEqual(candidates(inventory,false,empty,empty),[])
 assert.deepEqual(candidates(inventory,true,empty,empty).sort(),unlinked)
 const [d,q,fresh,unknown,linked,...eligible]=unlinked
 const changed=inventory.map(r=>r.path===fresh?{...r,at:now-day+1}:r.path===unknown?{...r,at:null}:r)
 const held=candidates(changed,true,new Set([d]),new Set([q]),new Set([...referenced,linked]))
 assert.deepEqual(held.sort(),eligible)
 console.log('GROUP PASS simulated 24h review: incomplete 0, complete 8, protected 5 leaving 3 candidates')
 for(const p of unlinked)assert(checked(await download(a,p)).size>0)
 console.log('GROUP PASS fixture inventory before cleanup: 9 references, 8 cancelled uploads')
 // Disposable, single-writer fixtures only. Never enumerate or delete arbitrary objects.
 assert.equal(api,'http://127.0.0.1:54321')
 const cwd='/tmp/pm-test'
 assert(fs.readFileSync(cwd+'/supabase/config.toml','utf8').includes('project_id = "pingme-pkce"'))
 const env=require('node:child_process').execFileSync('supabase',['status','-o','env'],{cwd,encoding:'utf8',stdio:['ignore','pipe','ignore']})
 const value=k=>env.split('\n').find(l=>l.startsWith(k+'='))?.slice(k.length+1).replaceAll('"','')
 assert.equal(value('API_URL'),api)
 assert.equal(value('ANON_KEY'),process.env.LOCAL_ANON)
 const admin=require('@supabase/supabase-js').createClient(api,value('SERVICE_ROLE_KEY'),{auth:{persistSession:false,autoRefreshToken:false}})
 const latest=new Set()
 for(const peer of [b,c])for(const m of await history(peer)){
   const body=await a.p.read(m.body,a.pin,null,m.client_key,peer.pin)
   latest.add(body.file.path)
 }
 assert.deepEqual(latest,referenced)
 assert.equal(held.length,3)
 for(const key of held){
   const parts=key.split('/')
   assert(parts.length===3&&parts[0]===a.pin&&[b.pin,c.pin].includes(parts[1])&&/^[a-f0-9-]{36}$/.test(parts[2]))
   assert(abandonedPaths.includes(key)&&s.uploads.includes(key)&&!latest.has(key))
 }
 const bucket=admin.storage.from('pingme-files')
 assert.equal(checked(await bucket.remove(held)).length,3)
 for(const key of s.uploads){
   if(held.includes(key))assert((await bucket.download(key)).error)
   else assert(checked(await download(a,key)).size>0)
 }
 console.log('CLEANUP PASS 3 synthetic cancellations removed, 5 held, 9 referenced retained including retry')
 await require('./release-local.cjs')([a,b,c])
}

run(false).then(()=>run(true)).then(media).then(()=>process.exit(0)).catch(e=>{console.error(e.name,e.code,(e.stack||'').replaceAll('lifecycle-local.cjs','pkce-local.cjs').split('\n').filter(l=>l.includes('pkce-local.cjs')||l.includes('release-local.cjs')).slice(0,3));process.exit(1)})

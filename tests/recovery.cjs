const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),test=require('node:test')
const html=fs.readFileSync('index.html','utf8'),sec=fs.readFileSync('secure.js','utf8')
const extract=(a,b,source=html)=>{
 const start=source.indexOf(a),end=source.indexOf(b,start+1)
 assert(start>=0&&end>start,a)
 return source.slice(start,end)
}
const noop=()=>{}
function setup(code,extras={}){
 const ctx={account:{uid:'test'},state:{myPin:'self',groups:[],contacts:[]},document:{hidden:false,getElementById:()=>({})},currentChat:()=>null,window:{},saveState:noop,renderChatList:noop,updateAppBadgeCount:noop,call:null,crypto,...extras}
 vm.runInNewContext(code,ctx)
 return ctx
}
test('parse application and worker',()=>{
 for(const m of html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g))new vm.Script(m[1])
 new vm.Script(fs.readFileSync('sw.js','utf8'))
})
test('refresh preserves aliases, rejects changed identity and late response',async()=>{
 const c={pin:'peer',name:'Alias',contactPin:'111111'}
 let result={pin:'peer',contact_pin:'222222'}
 const ctx=setup(extract('async function refreshPin(','function showQuota'),{resolveContact:async()=>result})
 ctx.state.contacts.push(c)
 await ctx.refreshPin(c)
 assert.equal(c.contactPin,'222222');assert.equal(c.name,'Alias')
 result={pin:'other',contact_pin:'333333'};await ctx.refreshPin(c);assert.equal(c.contactPin,'222222')
 result.pin='peer';const wait=ctx.refreshPin(c);ctx.account.uid='other';await wait;assert.equal(c.contactPin,'222222')
})
test('changed key without verified handoff remains blocked',async()=>{
 const ctx=setup(extract('async function check(','async function verify(',sec),{fp:async()=> 'new',dbHistory:async()=>({hash:'old'}),handoff:async()=>[],validate:assert.ok})
 await assert.rejects(ctx.check('peer',{ex:true,sig:true}),{code:'KEY_CHANGED'})
})
test('retry keeps sent recipient and ignores deleted or replaced messages',async()=>{
 const locked={from:'self',sentTo:'peer',id:'1',wire:'abc'},m={unreadable:locked}
 const ctx=setup(extract('async function secureReceive(','async function dmWire('),{P22:{read:async(...args)=>{assert.equal(args[4],'peer');return {text:'recovered'}}}})
 ctx.state.contacts.push({messages:[m]})
 const wait=ctx.restoreUnread();m.unreadable={...locked};await wait;assert.equal(m.text,undefined)
 await ctx.restoreUnread();assert.equal(m.text,'recovered');assert(!m.unreadable)
})
test('group sender outside contacts, unchanged ciphertext, edit and hidden post',async()=>{
 let reads=0
 const post={id:1,author:'peer',body:'P22.{a}',sent:new Date().toISOString()}
 const ctx=setup(extract('const verifiedPosts=', 'async function changeGroup('),{chatOp:async()=>[{id:'room',rev:1,posts:[post]}],nameOf:()=> 'peer',secureReceive:async(m,w)=>{reads++;m.encrypted=true;m.text=w},notifyMessage:noop})
 await ctx.syncRooms();await ctx.syncRooms();assert.equal(reads,1)
 post.body='P22.{b}';await ctx.syncRooms();assert.equal(reads,2)
 const g=ctx.state.groups[0];assert.equal(g.messages.length,1);assert.equal(g.messages[0].text,post.body)
 g.messages=[];g.hiddenPosts={1:true};await ctx.syncRooms();assert.equal(g.messages.length,0)
})
test('accepted post remains successful if sync fails, server rejection propagates',async()=>{
 let posted=0
 const ctx=setup(extract('async function changeGroup(','async function createNewGroup('),{P22:{seal:async()=> 'P22.{}'},chatOp:async()=>{posted++},pushApi:async()=>{},syncRooms:async()=>{throw Error()},showToast:noop})
 await ctx.changeGroup({id:1},'post',{text:'a'});assert.equal(posted,1)
 ctx.chatOp=async()=>{throw Error('rejected')}
 await assert.rejects(ctx.changeGroup({id:1},'post',{text:'b'}),/rejected/)
})
test('push wakeups during polling coalesce into a follow-up fetch',async()=>{
 let jobs=[],polls=0
 const ctx=setup(extract('function dmKey(','} finally {\n        polling=false;')+extract('} finally {\n        polling=false;','\n    }\n')+'\n}',{polling:false,inboxRows:async()=>{polls++;return []},setTimeout:fn=>jobs.push(fn)})
 await Promise.all([ctx.pollCloudIncoming(),ctx.pollCloudIncoming(true),ctx.pollCloudIncoming(true)])
 assert.equal(jobs.length,1);jobs[0]();assert.equal(polls,2)
 ctx.account=null;await ctx.pollCloudIncoming();assert.equal(polls,2)
})
test('Android shows missing registration, retries and ignores stale account responses',async()=>{
 const events=[],jobs=[],ui={}
 let result=false
 const ctx=setup(extract('async function checkAndroidRegistration','async function requestNotifPerm'),{
   registering:false,lastRegistration:0,retryAt:0,retryIndex:0,clearTimeout:noop,setTimeout:fn=>jobs.push(fn),
   pushStatus:(msg,ready=false)=>events.push(ready),byId:id=>ui[id]??={},limitPush:x=>x,
   client:()=>({rpc:async op=>{assert.equal(op,'pingme_push_ready');return {data:result}}})
 })
 await ctx.checkAndroidRegistration(false);assert.deepEqual(events,[false]);assert.equal(jobs.length,1)
 result=true;await ctx.checkAndroidRegistration(false);assert.deepEqual(events,[false,true])
 const pending=ctx.checkAndroidRegistration(true);ctx.account.uid='other';await pending
 assert.deepEqual(events,[false,true]);assert.equal(ctx.registering,false)
})

test('Notification setup stays visible when deferred and requires explicit confirmation',async()=>{
 const ui={},session=new Map(),byId=id=>ui[id]??={}
 let sent=0,android=false,asked=0
 const ctx=setup(extract('let quickReady=', 'let pushReady,'),{byId,nativeEntry:()=>android,
  sessionStorage:{getItem:k=>session.get(k),setItem:(k,v)=>session.set(k,v),removeItem:k=>session.delete(k)},
  showToast:noop,window:{Notification:{},PushManager:{}},navigator:{serviceWorker:{}},
  pushApi:async()=>{sent++;return {submitted:true}},requestNotifPerm:async()=>asked++})
 ctx.pushStatus('Notifikasi nonaktif',false,true)
 await ctx.quickPush()
 assert.match(byId('push-summary').textContent,/browser/)
 ctx.pushStatus('Aktifkan')
 ctx.dismissPush()
 assert.equal(byId('push-prompt').hidden,false);assert.equal(byId('push-summary').hidden,true)
 await ctx.quickPush();assert.equal(asked,1)
 ctx.pushStatus('Terdaftar',true)
 assert.equal(sent,0);assert.equal(byId('push-prompt').hidden,false)
 await ctx.quickPush();assert.equal(sent,1);assert.equal(byId('push-later').textContent,'Belum')
 ctx.dismissPush();assert.equal(byId('push-prompt').hidden,false)
 await ctx.quickPush();await ctx.quickPush()
 assert.equal(byId('push-prompt').hidden,true)
 ctx.pushStatus('Terdaftar',true);assert.equal(byId('push-prompt').hidden,true)
 android=true;ctx.window.PushManager=null;ctx.pushStatus('APK belum terdaftar')
 await ctx.quickPush();assert.match(byId('push-summary').textContent,/Info aplikasi/)
 assert.equal(byId('push-prompt').hidden,false)
})
test('only old compact backups reveal the legacy code input',async()=>{
 const ctx=setup(extract('function linkBackup(','async function transferAccount('),{P22:{modern:s=>s.startsWith('PM23|')}})
 const field={},note={},input={}
 ctx.linkBackup(input,field,note)
 for(const [head,legacy] of [['eyJhbGciOiJkaXIifQ..abc.def.ghi',true],['  PM23|data',false],['bad',false]]){
   input.files=[new Blob([head])]
   await input.onchange()
   assert.equal(field.required,legacy)
   assert.equal(field.hidden,!legacy)
 }
})
test('sync never accepts an unproven change or creates trust for strangers',async()=>{
 let trust={hash:'old',verified:true},chain=[],requests=0
 const key={ex:true,sig:true,hash:'new'}
 const ctx=setup(extract('async function refreshTrusted(','async function verify(',sec),{fp:async k=>k.hash,api:async()=>{requests++;return key},dbHistory:async(k,v)=>v?(trust=v):trust,handoff:async()=>chain,verifyMove:async(p,l)=>assert.equal(l.valid,true),validate:assert.ok})
 await assert.rejects(ctx.refreshTrusted('peer','test'),{code:'KEY_CHANGED'})
 assert.equal(trust.hash,'old')
 chain=[{prev:trust,candidate:key,valid:true}]
 assert.equal(await ctx.refreshTrusted('peer','test'),true)
 assert.equal(trust.hash,'new');assert.equal(trust.verified,true)
 trust=null
 assert.equal(await ctx.refreshTrusted('peer','test'),false)
 assert.equal(requests,2)
})
test('photo batch id survives metadata parsing only on valid image paths',()=>{
 const ctx=setup(extract('function storedMetadata(','async function repairMedia('),{safePath:()=>true})
 const album=crypto.randomUUID()
 const parse=(kind,path)=>ctx.storedMetadata({extra_html:JSON.stringify({attachment:1,kind,path,name:'pic',album})},'a','b')
 assert.equal(parse('image','a/b/photo').album,album)
 assert.equal(parse('image','c/b/photo'),undefined)
 assert.equal(parse('file','a/b/photo').album,undefined)
})

function enrollment({remote=null,device=null,offline=false}={}){
 const buttons={},events=[],timers=[]
 const key={uid:'test',bundle:'A',ex:{},sig:{}}
 const ctx=setup(extract('function completeSetup()', 'async function threadSettings('),{
   navigator:{},byId:id=>buttons[id]??={},draftKeys:null,restoreUnread:()=>events.push('read'),
   setTimeout:fn=>timers.push(fn),clearTimeout:noop,
   P22:{
     api:async(op,data)=>{
       if(offline){offline=false;throw Error('offline')}
       if(op==='register'){events.push(op);remote=data.bundle;return true}
       return remote
     },
     fp:async b=>b,
     load:async()=>{if(device)return device;throw Object.assign(Error(),{code:'LOCAL_KEY_MISSING'})},
     prepareFile:async()=>{events.push('prepare');return {backup:'local'}},
     restore:async(b,c,p,initial)=>{assert.equal(initial,true);device=key;remote=key.bundle;events.push('restore')}
   }})
 return {ctx,events,buttons,timers}
}
test('auto-setup covers returning accounts and moves and shares concurrent attempts',async()=>{
 for(const moved of [true,false]){
   const {ctx,events}=enrollment()
   const a=ctx.prepareNewAccount(moved),b=ctx.prepareNewAccount(moved)
   assert.equal(a,b);assert.equal(await a,true)
   assert.equal(await ctx.prepareNewAccount(),true)
   assert.deepEqual(events,['prepare','restore'])
 }
})
test('resume interrupted registration with original device after network recovery',async()=>{
 const {ctx,timers,events}=enrollment({offline:true,device:{uid:'test',bundle:'A',ex:{},sig:{}}})
 assert.equal(await ctx.prepareNewAccount(),false)
 assert.equal(timers.length,1)
 timers[0]();assert.equal(await ctx.prepareNewAccount(),true)
 assert.deepEqual(events,['register'])
})
test('never replace missing or mismatched keys when a public identity exists',async()=>{
 for(const device of [null,{uid:'test',bundle:'B'}]){
   const {ctx,events}=enrollment({remote:'A',device})
   assert.equal(await ctx.prepareNewAccount(),false)
   assert.equal(ctx.state.restoreNeeded,true)
   assert.deepEqual(events,[])
 }
})
test('matching device retries unreadable chat locally without file import',async()=>{
 const {ctx,events}=enrollment({remote:'A',device:{uid:'test',bundle:'A'}})
 ctx.state.restoreNeeded=true
 ctx.state.contacts.push({messages:[{unreadable:{}}]})
 assert.equal(await ctx.prepareNewAccount(),true)
 assert.deepEqual(events,['read']);assert.equal(ctx.state.restoreNeeded,undefined)
})
test('minimal handoff omits chat, media, vault and other private settings without clearing source',()=>{
 const ctx=setup(extract('function portableData(', 'function combineData('))
 Object.assign(ctx.state,{myName:'Me',myPhoto:'secret',contacts:[{name:'A',pin:'id',photo:'secret',messages:[{text:'secret'}]}],vault:['secret'],bots:['secret']})
 const light=ctx.portableData(true)
 assert.equal(light.contacts[0].pin,'id')
 assert.doesNotMatch(JSON.stringify(light),/secret/)
 assert.equal(ctx.portableData().contacts[0].messages[0].text,'secret')
})
test('persist corrected group PIN even when the direct contact was current',async()=>{
 const c={pin:'peer',name:'Alias',contactPin:'123456'},group={members:['peer'],shared:true,numbers:{peer:'111111'}}
 let writes=0
 const ctx=setup(extract('async function refreshPin(','function showQuota'),{resolveContact:async()=>({pin:'peer',contact_pin:c.contactPin}),saveState:()=>writes++})
 ctx.state.contacts.push(c);ctx.state.groups.push(group)
 await ctx.refreshPin(c);await ctx.refreshPin(c)
 assert.equal(group.numbers.peer,c.contactPin);assert.equal(writes,1)
})
test('voice and video calls ring once and peer acknowledgements stay bound to the call',async()=>{
 for(const mode of ['voice','video']){
   const events=[],id='a'.repeat(36),ui={}
   const ctx=setup(extract('async function handleSignal(','function peerLabel('),{
     verifiedPin:/^peer$/,peerLabel:()=> 'Alias',document:{visibilityState:'visible'},
     beginCall:(peer,mode,id,offer)=>ctx.call={peer,mode,id,offer},callNetwork:()=>({}),
     clearTimeout:noop,setTimeout:noop,signal:(c,a)=>events.push(a),ringPhone:c=>events.push(c.mode),
     $call:k=>ui[k]??={classList:{remove:noop}},stopRingback:()=>events.push('stop'),applyRemote:async()=>events.push('answer')
   })
   const offer={id,mode,action:'offer',description:{type:'offer'}}
   await ctx.handleSignal('peer',offer);await ctx.handleSignal('peer',offer)
   assert.deepEqual(events,['ringing',mode])
   ctx.call={id,peer:'peer',phase:'waiting'}
   await ctx.handleSignal('peer',{id:'b'.repeat(36),action:'ringing'})
   assert.equal(ctx.call.ack,undefined)
   await ctx.handleSignal('peer',{id,action:'ringing'})
   assert.equal(ctx.call.ack,true)
   await ctx.handleSignal('peer',{id,action:'answer',description:{type:'answer'}})
   assert.deepEqual(events.slice(2),['stop','answer'])
 }
})

const cid='aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee'
function signalRow(id,action,age=0){
 return {id,text:'__CALL_SIGNAL__',sender_pin:'peer',created_at:new Date(Date.now()-age).toISOString(),
 extra_html:JSON.stringify({id:cid,action,mode:'video',description:{type:'offer'}})}
}
function signals(rows){
 const seen=[],missed=[],queries=[]
 const ctx=setup(extract('let signalQueue=', 'let pollPending='),{
  seenIds:new Set(),verifiedPin:/^peer$/,pendingAction:null,handleSignal:async(p,s)=>seen.push(s.action),
  recordCall:c=>missed.push(c.id),inboxRows:async(pin,q)=>{queries.push([pin,q]);return rows.slice()}
 })
 ctx.state.inbox={pin:'self',lastId:10}
 return {ctx,seen,missed,queries}
}
test('priority calls stay ordered and do not skip unread media or ring twice',async()=>{
 const rows=[signalRow(102,'candidate'),signalRow(101,'offer')]
 const {ctx,queries,seen}=signals(rows)
 await Promise.all([ctx.checkLatestCalls(),ctx.checkLatestCalls()])
 assert.equal(queries.length,1)
 assert.equal(queries[0][0],'self')
 assert.match(queries[0][1],/^id=gt.10&text=eq.__CALL_SIGNAL__&created_at=gte\./)
 await ctx.processSignals([{id:11,text:'photo'},...rows.reverse()],'test','self')
 assert.deepEqual(seen,['offer','candidate'])
 assert.equal(ctx.state.inbox.lastId,10)
})
test('closed and expired calls do not ring and account changes discard pending reads',async()=>{
 const {ctx,seen,missed}=signals([signalRow(99,'offer')])
 await ctx.processSignals([signalRow(20,'offer'),signalRow(21,'end')],'test','self')
 await ctx.processSignals([signalRow(22,'offer',47000)],'test','self')
 const check=ctx.checkLatestCalls()
 ctx.account=null
 await check
 assert.deepEqual(seen,['end'])
 assert.deepEqual(missed,[cid,cid])
})
function worker(){
 const listeners={},notices=[],cache=new Map(),messages=[],opened=[]
 const policy={url:'https://pingme.test/privasi.html',focused:true,visibilityState:'visible',postMessage:()=>assert.fail('policy received action')}
 const app={url:'https://pingme.test/index.html?home',focus:async()=>{},postMessage:m=>messages.push(m)}
 const tabs=[policy]
 const self={location:new URL('https://pingme.test/sw.js'),navigator:{},addEventListener:(k,f)=>(listeners[k]??=[]).push(f),
  clients:{matchAll:async()=>tabs,openWindow:async url=>opened.push(url)},
  registration:{showNotification:async(title,opts)=>notices.push({...opts,close(){this.closed=true}}),
   getNotifications:async({tag}={})=>notices.filter(n=>!n.closed&&(!tag||n.tag===tag))}}
 vm.runInNewContext(fs.readFileSync('sw.js','utf8'),{self,URL,Response,caches:{open:async()=>({
  match:async k=>cache.get(k)?.clone(),put:async(k,v)=>cache.set(k,v),delete:async k=>cache.delete(k)})}})
 async function emit(k,e){
  const waits=[]
  for(const fn of listeners[k])fn({...e,waitUntil:p=>waits.push(p)})
  await Promise.all(waits)
 }
 const push=kind=>emit('push',{data:{json:()=>({kind,id:cid,until:Date.now()+40000})}})
 const read=(source=app)=>emit('message',{source,data:{type:'PM_ACTION'}})
 return {emit,push,read,app,policy,tabs,notices,messages,opened}
}
test('policy tab cannot suppress a call or consume the cold-start answer',async()=>{
 const w=worker()
 await w.push('ring')
 await w.emit('notificationclick',{notification:w.notices[0],action:'accept'})
 assert.deepEqual(w.opened,['./'])
 await w.read(w.policy)
 await Promise.all([w.read(),w.read()])
 assert.equal(w.messages.length,1)
 assert.equal(w.messages[0].action,'accept')
 assert.equal(w.messages[0].id,cid)
})
test('existing app receives reject once, never replays expired or cleared actions',async()=>{
 const w=worker()
 w.tabs.push(w.app)
 await w.push('ring')
 const tap=action=>w.emit('notificationclick',{notification:w.notices[0],action})
 await tap('reject')
 assert.ok(w.messages.some(m=>m.type==='PM_ACTION_READY'))
 await w.read()
 await tap('accept')
 await w.emit('message',{data:{type:'PM_CLEAR'}})
 await w.read()
 w.notices[0].data.until=Date.now()-1
 await tap('accept')
 await w.read()
 assert.deepEqual(w.messages.filter(m=>m.action).map(m=>m.action),['reject'])
})
test('missed call replaces ringing and badge updates preserve the test notice',async()=>{
 const w=worker()
 await w.push('ring')
 await w.push('missed')
 assert.ok(w.notices[0].closed)
 await w.push('test')
 await w.emit('message',{data:{type:'PM_BADGE',total:0,dm:0,calls:[],groups:{}}})
 assert.ok(!w.notices.find(n=>n.tag==='pm-test').closed)
})
test('ring routes Android and web through separate mocked transports',async()=>{
 const src=fs.readFileSync('api/ring.js','utf8')
 const code=extract("    const queue=op==='ring'",'  }catch(_){return res.status(503)',src)
 const deliveries=[]
 for(const result of [{android:'dummy'},{endpoint:'dummy'}]){
  const context={result,op:'ring',call:cid,mode:'video',req:{body:{}},key:null,authorization:'test',config:{},
   unseal:x=>x,allowed:()=>true,res:{json:x=>x},androidSend:async(d,op,id,mode)=>deliveries.push([op,id,mode]),
   push:{sendNotification:async(d,p,o)=>deliveries.push([JSON.parse(p).id,JSON.parse(p).video,o.urgency,o.TTL])}}
  assert.ok((await vm.runInNewContext('(async()=>{'+code+'})()',context)).submitted)
 }
 assert.deepEqual(deliveries,[['ring',cid,'video'],[cid,true,'high',40]])
})

function jagaFixture(){
 const elements={},sent=[],callbacks=[],item={pin:'peer',contactPin:'123456',name:'Teman',messages:[]}
 const byId=id=>elements[id]??={removeAttribute(k){delete this[k]},style:{},classList:{add:noop},showModal(){this.open=true},close(){this.open=false},value:''}
 const ctx=setup(extract('let jagaDraft=', 'function toggleAttachDrawer(')+extract('function destination(', 'function recipientLabel(')+extract('async function dmWire(', 'async function dmSend('),{
   setTimeout:noop,clearTimeout:noop,window:{addEventListener:noop},familyGet:()=>null,byId,blockOp:async()=>false,nativeEntry:()=>false,roomVersion:1,mayPost:()=>true,currentChat:()=>item,
   navigator:{geolocation:{getCurrentPosition:(ok,fail,options)=>callbacks.push({ok,fail,options})}},
   resolveContact:async()=>({pin:item.pin,contact_pin:item.contactPin}),showToast:noop,
   setupJob:null,setupFailures:0,P22:{seal:async(i,p,required)=>required?'P22.test':null},
   boundedSend:fn=>fn(),cloudSendRow:async(...args)=>sent.push(args),renderMessages:noop
 })
 Object.assign(ctx.state,{contacts:[item],activeChatId:'peer'})
 ctx.openJaga()
 return {ctx,item,sent,callbacks,byId}
}
const fix={coords:{latitude:-6.123,longitude:107.045,accuracy:25},timestamp:Date.now()}
test('location requires opt-in, preview, confirmation and an encrypted private envelope',async()=>{
 const {ctx,item,sent,callbacks,byId}=jagaFixture()
 assert.equal(callbacks.length,1)
 assert.equal(callbacks[0].options.enableHighAccuracy,true)
 assert.equal(callbacks[0].options.maximumAge,0)
 callbacks[0].ok(fix)
 assert.match(byId('jaga-note').textContent,/±25 m/)
 assert.equal(sent.length,0)
 await Promise.all([ctx.sendJaga(),ctx.sendJaga()])
 assert.equal(sent.length,1)
 assert.deepEqual(sent[0].slice(0,4),['peer','P22.test',false,''])
 assert.match(item.messages[0].text,/maps\?q=-6.12300,107.04500/)
 assert.equal(byId('jaga').open,false)
})
test('location rejects fallback, recipient changes, groups and delayed GPS after cancellation',async()=>{
 for(const change of [c=>c.P22.seal=async()=>null,c=>c.roomVersion++,c=>c.state.activeIsGroup=true,c=>c.account=null,c=>c.clearJaga(),c=>c.resolveContact=async()=>({pin:'peer',contact_pin:'000000'})]){
   const {ctx,item,sent,callbacks}=jagaFixture()
   callbacks[0].ok(fix)
   change(ctx)
   await ctx.sendJaga()
   assert.equal(sent.length+item.messages.length,0)
 }
 const {ctx,callbacks,byId}=jagaFixture()
 ctx.clearJaga();ctx.openJaga()
 callbacks[0].ok(fix)
 assert.ok(byId('jaga-send').disabled)
 callbacks[1].fail({code:1})
 assert.ok(byId('jaga-send').disabled)
})
test('manual location only allows valid points or Google Maps links and drops tracking parameters',async()=>{
 const {ctx,byId,item}=jagaFixture()
 for(const value of ['91,0','-7,181','https://maps.app.goo.gl.evil.test/abcde','javascript:alert(1)']){
   byId('jaga-input').value=value;ctx.manualJaga();assert.ok(byId('jaga-send').disabled)
 }
 byId('jaga-input').value='https://maps.app.goo.gl/abcde123?g_st=aw'
 ctx.manualJaga();await ctx.sendJaga()
 assert.ok(item.messages[0].text.endsWith('/abcde123'))
})
test('automatic location warns about approximate fixes and blocks stale and superseded positions',async()=>{
 const {ctx,callbacks,byId,sent}=jagaFixture()
 callbacks[0].ok({...fix,coords:{...fix.coords,accuracy:800}})
 assert.match(byId('jaga-note').textContent,/perkiraan/)
 ctx.findJaga()
 callbacks[0].ok(fix)
 assert.equal(byId('jaga-send').disabled,true)
 callbacks[1].ok({...fix,timestamp:Date.now()-61000})
 assert.equal(byId('jaga-send').disabled,true)
 ctx.findJaga()
 callbacks[2].ok({...fix,timestamp:Date.now()})
 vm.runInNewContext('jagaDraft.at=Date.now()-61000',ctx)
 await ctx.sendJaga()
 assert.equal(sent.length,0)
 assert.match(byId('jaga-note').textContent,/satu menit/)
})

function sessionFixture(){
 const w=jagaFixture(),events=[],timers=[],sealed=[]
 const channel={subscribe(fn){this.ready=fn},send:async packet=>{events.push(packet);return 'ok'},on(_,__,fn){this.receive=fn}}
 Object.assign(w.ctx,{performance,setTimeout:()=>1,clearTimeout:noop,setInterval:(fn,ms)=>{fn.interval=ms;timers.push(fn);return timers.length},clearInterval:noop,
  blockOp:async()=>false,dmEdit:async()=>true,client:()=>({channel:()=>channel,removeChannel:async()=>{channel.closed=true}})})
 w.ctx.P22.seal=async(_,p,required)=>{assert.ok(required);sealed.push(p);return 'P22.simulation'}
 w.callbacks[0].ok({...fix,timestamp:Date.now()})
 return {...w,events,timers,sealed,channel}
}
const settle=()=>new Promise(done=>setImmediate(done))
test('live durations require consent, only one invitation is stored and late fixes are ignored',async()=>{
 for(const minutes of [15,60,480]){
  const {ctx,byId,channel,events,sent,callbacks,item,sealed}=sessionFixture()
  byId('jaga-duration').value=String(minutes)
  await ctx.sendJaga()
  assert.equal(sent.length,1)
  assert.ok(Math.abs(sealed[0].until-Date.now()-minutes*60000)<2000)
  assert.ok(!JSON.stringify(item.messages).includes('-6.123'))
  assert.equal(events.length,0)
  channel.ready('SUBSCRIBED');await settle()
  assert.equal(events.length,1)
  assert.equal(events[0].payload.wire,'P22.simulation')
  assert.equal(sealed[1].id,sealed[0].jaga)
  assert.equal(sealed[1].point.lat,-6.123)
  const pending=vm.runInNewContext('publishLive(liveJaga)',ctx)
  ctx.endLive()
  callbacks[1].ok(fix);await pending
  assert.equal(events.length,1)
  assert.ok(channel.closed&&byId('live-panel').hidden)
 }
})
test('expiry, leaving the chat and changed identities end sharing before any further send',async()=>{
 for(const invalidate of ['liveJaga.until=Date.now()-1','document.hidden=true','roomVersion++','account=null']){
  const {ctx,byId,timers,channel,events}=sessionFixture()
  byId('jaga-duration').value='15';await ctx.sendJaga()
  vm.runInNewContext(invalidate,ctx);timers[0]();channel.ready('SUBSCRIBED');await settle()
  assert.equal(events.length,0)
  assert.ok(channel.closed)
 }
})
test('viewer only links a verified fresh point for this session, cleared on close',async()=>{
 const {ctx,item,byId,channel}=sessionFixture()
 ctx.clearJaga()
 const until=Date.now()+900000
 item.messages.push({mine:false,encrypted:true,jaga:cid,until})
 ctx.viewLive(0);channel.ready('SUBSCRIBED')
 const send=async age=>{
  ctx.P22.read=async(w,p,r,id)=>{assert.equal(id,cid);assert.equal(p,'peer');return {until,point:{lat:1,lon:2,accuracy:10,at:Date.now()-age}}}
  channel.receive({payload:{wire:'P22.test'}});await settle()
 }
 await send(90000);assert.equal(byId('live-map').hidden,true)
 await send(0);assert.match(byId('live-map').href,/1.00000,2.00000/)
 ctx.endLive();assert.equal(byId('live-map').href,undefined)
})

function familyFixture(){
 const store=new Map(),sent=[],payloads=[]
 const item={pin:'peer',name:'Saudara',contactPin:'112233',messages:[]}
 const ctx=setup(extract('const familyBusy=', 'let jagaDraft=')+extract('function destination(', 'function recipientLabel(')+extract('async function dmWire(', 'async function dmSend('),{
  liveJaga:null,verifiedPin:/^peer$/,roomVersion:1,mayPost:()=>true,currentChat:()=>item,
  confirm:()=>true,showToast:noop,closeModal:noop,labelPin:i=>i.contactPin,renderMessages:noop,
  localStorage:{getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)},
  resolveContact:async()=>({pin:item.pin,contact_pin:item.contactPin}),blockOp:async()=>false,
  setupJob:null,setupFailures:0,P22:{seal:async(i,p,required)=>{assert.ok(required);payloads.push(p);return 'P22.mock'}},
  boundedSend:f=>f(),cloudSendRow:async(...args)=>sent.push(args)
 })
 Object.assign(ctx.state,{contacts:[item],activeChatId:'peer'})
 const get=()=>ctx.familyGet('peer')
 const send=op=>ctx.familySend(item,op,get())
 const receive=(op,token,at=Date.now())=>ctx.familyReceive('peer',{op,token},at)
 return {ctx,item,store,sent,payloads,get,send,receive}
}
test('family invitations use encrypted envelopes, require a matching acceptance and never send GPS',async()=>{
 const a=familyFixture(),b=familyFixture()
 await a.send('invite')
 const token=a.payloads[0].family.token
 assert.equal(a.get().status,'outgoing')
 a.receive('accept',crypto.randomUUID());assert.equal(a.get().status,'outgoing')
 await a.send('ask');assert.equal(a.sent.length,1)
 b.receive('invite',token);assert.equal(b.get().status,'incoming')
 await b.send('accept')
 a.receive('accept',b.payloads[0].family.token)
 for(const w of [a,b])assert.equal(w.get().status,'active')
 await a.send('ask')
 assert.equal(a.payloads[1].family.op,'ask')
 for(const args of [...a.sent,...b.sent])assert.deepEqual(args.slice(0,4),['peer','P22.mock',false,''])
 assert.ok(!JSON.stringify(a.payloads).includes('maps?q'))
 await b.send('remove')
 a.receive('remove',b.payloads[1].family.token)
 for(const w of [a,b])assert.equal(w.get(),null)
 a.receive('accept',token);assert.equal(a.get(),null)
})
test('family ignores expired invitations, account switches and denied or unencrypted requests',async()=>{
 const a=familyFixture()
 a.receive('invite',cid,Date.now()-8*86400000)
 assert.equal(a.get(),null)
 a.receive('invite',cid)
 a.ctx.account.uid='another'
 assert.equal(a.get(),null)
 for(const change of [c=>c.confirm=()=>false,c=>c.blockOp=async()=>true,c=>c.P22.seal=async()=>null,c=>c.resolveContact=async()=>({pin:'changed'})]){
  const b=familyFixture()
  change(b.ctx);await b.send('invite')
  assert.equal(b.sent.length,0)
  assert.equal(b.get(),null)
 }
})
test('family removal is local first, including offline and stops sharing',async()=>{
 const a=familyFixture()
 await a.send('invite');a.receive('accept',a.get().token)
 a.ctx.liveJaga={route:{id:'peer'}}
 a.ctx.endLive=()=>{a.ctx.liveJaga=null}
 a.ctx.cloudSendRow=async()=>false
 await a.send('remove')
 assert.equal(a.get(),null);assert.equal(a.ctx.liveJaga,null)
})
test('Android background sharing only works with opt-in and ignores late or unrelated native fixes',async()=>{
 const {ctx,byId,channel,events,callbacks,item}=sessionFixture()
 let stopped=false,armed=false
 ctx.window.pmPrepareLive=(token,minutes)=>()=>{armed=minutes===15;return true}
 ctx.window.pmStopLive=()=>{stopped=true}
 byId('jaga-duration').value='15';ctx.liveLabel()
 assert.ok(!byId('jaga-bg').checked)
 byId('jaga-bg').checked=true
 await ctx.sendJaga()
 const id=item.messages[0].jaga
 assert.ok(armed)
 channel.ready('SUBSCRIBED')
 ctx.document.hidden=true
 ctx.window.pmLiveEvent('jaga:ready:'+cid)
 assert.equal(events.length,0)
 ctx.window.pmLiveEvent('jaga:ready:'+id);await settle()
 assert.equal(events.length,1)
 vm.runInNewContext('liveJaga.next=0',ctx)
 const update='jaga:fix:'+id+':'+JSON.stringify({lat:0,lon:2,accuracy:5,at:Date.now()+10})
 ctx.window.pmLiveEvent(update);await settle()
 assert.equal(events.length,2)
 assert.equal(callbacks.length,1)
 ctx.window.pmLiveEvent('jaga:end:'+id)
 assert.ok(stopped&&channel.closed)
 ctx.window.pmLiveEvent(update);await settle()
 assert.equal(events.length,2)
})

test('help covers registration, owner, latest release, downloads and family follow-up before sign-in',()=>{
 const ctx=setup(extract('function initGuide()', 'function renderHeader()'),{account:null,URL,deskFAQ:[],byId:id=>({textContent:id==='about-creator'?extract('<p id="about-creator"','</p>').split('>')[1]:'PingMe v23.8.67',getAttribute:()=>'/PingMe-23.0.18.apk'})})
 const ask=ctx.guideAnswer
 for(const title of JSON.parse(extract("for(const title of ['Apa itu PingMe?'",']){').split('of ')[1].replaceAll("'",'"')+']'))assert.doesNotMatch(ask(title).text,/belum menemukan/,title)
 assert.match(ask('Bagaimana cara menggunakan menu keluarga terpercaya ?').text,/Undang kontak/)
 assert.match(ask('Kalau layar tidur?', 'keluarga').text,/Tetap berbagi/)
 assert.match(ask('Apakah itu PingMe?').text,/PIN/)
 assert.match(ask('untuk apa fungsinya?').text,/PIN/)
 assert.match(ask('Bagaimana memulai mendaftar?').text,/email/)
 for(const q of ["Siapa pembuat dan pengembang PingMe?", "Apa itu Q'DD?", "Siapa Q’yuz?", "PingMe dibuat siapa?", "Apa itu QDD?", "Kapan PingMe didirikan?", "Di mana PingMe dibuat?", "Siapa Encep Yuyus?", "Pendiri PingMe siapa?"]){
  assert.equal(ask(q).text,"PingMe dibuat dan didirikan oleh Encep Yuyus Syamsul Firdaus, Sarjana Sosial Islam (S.Sos.I), pada 12 Desember 2026 di Garut, Jawa Barat, Indonesia. PingMe dikembangkan oleh Tim Q'DD (Q'yuz Digital Developer) dengan bantuan teknologi ChatGPT.")
 }
 assert.ok(ask('Minta ling aplikasi PingMe').links)
 assert.match(ctx.guideApk(),/^https:\/\/pingme-app.vercel.app\/PingMe-.*apk$/)
 ctx.window.pmGuideNotes='Catatan uji'
 assert.match(ask('pitur terbaru').text,/Catatan uji/)
})
test('viewer survives sleep and wake, expires without requesting GPS',()=>{
 const {ctx,item,channel,timers,callbacks}=sessionFixture()
 ctx.clearJaga()
 item.messages.push({mine:false,encrypted:true,jaga:cid,until:Date.now()+900000})
 ctx.viewLive(0);channel.ready('SUBSCRIBED')
 ctx.pollCloudIncoming=noop
 vm.runInNewContext('peta={session:liveJaga,map:{resize(){}}}',ctx)
 ctx.document.hidden=true;ctx.jagaVisibility();timers[0]()
 assert.ok(!channel.closed)
 ctx.document.hidden=false;ctx.jagaVisibility()
 assert.ok(!channel.closed);assert.equal(callbacks.length,1)
 vm.runInNewContext('peta=null;liveJaga.until=0',ctx);ctx.jagaVisibility()
 assert.ok(channel.closed)
})
test('SOS needs current consent and encryption, no GPS by default',async()=>{
 const a=familyFixture()
 await a.send('invite')
 assert.equal(a.ctx.sosTargets().length,0)
 a.receive('accept',a.get().token)
 const t=a.ctx.sosTargets()[0]
 assert.match(await a.ctx.sosDeliver(t,null),/Diterima server/)
 assert.ok(a.payloads.at(-1).sos);assert.doesNotMatch(a.payloads.at(-1).text,/maps/)
 const n=a.sent.length
 a.ctx.blockOp=async()=>true
 assert.match(await a.ctx.sosDeliver(t,null),/Tidak dikirim/)
 a.ctx.blockOp=async()=>false
 a.ctx.P22.seal=async()=>null
 await a.ctx.sosDeliver(t,null).catch(noop)
 a.store.clear();assert.ok(!a.ctx.sosAllowed(t));assert.equal(a.sent.length,n)
})

test('private and group calls expose native output only when supported and release it on hangup',()=>{
 for(const room of [null,'group'])for(const mode of ['voice','video']){
  const control={hidden:true},events=[],ctx=setup(extract('function callAudio(', 'function signal(c,'),{
   call:{room,mode},$call:id=>{assert.equal(id,room?'conference-output':'call-output');return control},
   setInterval:()=>55,clearInterval:n=>assert.equal(n,55),showToast:noop
  })
  ctx.openCallAudio(ctx.call)
  assert.equal(control.hidden,true)
  ctx.window.pmCallAudio=m=>events.push(m)
  ctx.openCallAudio(ctx.call)
  assert.equal(control.hidden,false)
  ctx.window.pmCallRoute('headset');assert.equal(control.value,'headset')
  for(const output of ['ear','speaker','system']){
    control.value=output;control.onchange();assert.equal(control.value,'check')
    ctx.window.pmCallRoute(output);assert.equal(control.value,output)
  }
  ctx.closeCallAudio(ctx.call)
  assert.equal(control.hidden,true)
  assert.deepEqual(events,[mode,'ear','speaker','system','stop'])
 }
})

test('battery option spaces fixes, uses lower accuracy after preview and resets on next session',async()=>{
 const {ctx,byId,callbacks,channel,timers}=sessionFixture()
 byId('jaga-duration').value='480';ctx.liveLabel()
 byId('jaga-save').checked=true
 await ctx.sendJaga();channel.ready('SUBSCRIBED');await settle()
 const next=vm.runInNewContext('liveJaga.next',ctx)
 assert.ok(next-Date.now()>42000&&next-Date.now()<=45000)
 channel.ready('SUBSCRIBED');timers[0]();assert.equal(callbacks.length,1)
 vm.runInNewContext('liveJaga.next=0',ctx);timers[0]()
 assert.equal(callbacks[1].options.enableHighAccuracy,false)
 assert.equal(callbacks[1].options.maximumAge,5000)
 ctx.endLive();ctx.openJaga()
 assert.equal(byId('jaga-save').checked,false)
})
test('offline sender releases Android location, rejects reconnect and never auto-restarts',async()=>{
 const {ctx,byId,channel,timers,events}=sessionFixture()
 let stopped=0
 ctx.window.pmPrepareLive=()=>()=>true
 ctx.window.pmStopLive=()=>stopped++
 byId('jaga-duration').value='60';byId('jaga-bg').checked=true;ctx.liveLabel()
 assert.equal(byId('jaga-save-row').hidden,true)
 await ctx.sendJaga();channel.ready('CHANNEL_ERROR')
 vm.runInNewContext('liveJaga.lastTick-=120001',ctx)
 timers[0]();channel.ready('SUBSCRIBED');await settle()
 assert.equal(stopped,1);assert.ok(channel.closed);assert.equal(events.length,0)
})
test('blocked recipient cannot receive one-time location or live invite',async()=>{
 for(const duration of ['0','15']){
  const {ctx,byId,sent}=sessionFixture()
  ctx.blockOp=async()=>true;byId('jaga-duration').value=duration
  await ctx.sendJaga();assert.equal(sent.length,0)
 }
})
test('revocation during invitation delivery prevents GPS startup and retires invitation',async()=>{
 const {ctx,byId,item,events}=sessionFixture()
 let resolve,started=false
 ctx.window.pmPrepareLive=()=>()=>{started=true;return true}
 ctx.cloudSendRow=()=>new Promise(done=>resolve=done)
 byId('jaga-duration').value='60';byId('jaga-bg').checked=true
 const job=ctx.sendJaga();await settle()
 ctx.cancelJagaFor('peer');resolve(true);await job
 assert.equal(started,false);assert.equal(events.length,0)
 assert.ok(!item.messages[0].jaga);assert.match(item.messages[0].text,/dibatalkan/)
})
test('simulated eight-hour location budget',async()=>{
 for (const saving of [true,false]){
  const {ctx,byId,channel,events,callbacks,timers}=sessionFixture()
  let now=Date.now(),start=now
  ctx.Date=class extends Date{static now(){return now}}
  ctx.performance={now:()=>now-start}
  byId('jaga-duration').value='480';byId('jaga-save').checked=saving
  await ctx.sendJaga()
  channel.ready('SUBSCRIBED');await settle()
  assert.equal(timers[0].interval,5000)
  for(let tick=timers[0].interval/1000;tick<=28800;tick+=timers[0].interval/1000){
   now=start+tick*1000
   const n=callbacks.length
   timers[0]()
   if(callbacks.length!==n){callbacks.at(-1).ok({...fix,timestamp:now});await settle()}
  }
  assert.equal(events.length,saving?640:960)
  assert.ok(channel.closed)
  assert.equal(callbacks.length,events.length)
 }
})
test('owner lookup only opens fixed Android links after a click, including before sign-in',()=>{
 const panel=extract('<dialog id="find-phone"', '</dialog>')
 assert.deepEqual(Array.from(panel.matchAll(/href="([^"]+)"/g),m=>m[1]),['https://www.android.com/find/','https://support.google.com/android/answer/3265955?hl=id'])
 assert.doesNotMatch(panel,/geolocation|localStorage|<iframe|fetch\(/i)
 assert.equal(html.match(/onclick="showFindPhone\(\)"/g).length,2)
 const details={open:true},dialog={querySelectorAll:()=>[details],removeAttribute:noop,showModal(){this.open=true}}
 const ctx=setup(extract('function showFindPhone()', 'function renderHeader()'),{account:null,deskFAQ:[],clearTimeout,byId:()=>dialog})
 for(const q of ['HP saya hilang','Temukan HP Saya','ponsel dicuri','Hub Pencari','lokasi terakhir','mode kehilangan','bunyikan HP'])assert.equal(ctx.guideAnswer(q).topic,'find')
 assert.notEqual(ctx.guideAnswer('lacak hp tanpa izin').topic,'find')
 assert.ok(!dialog.open);ctx.showFindPhone();assert.ok(dialog.open&&!details.open)
})
test('private point exports one position, rejects invalid locations and imports on another device',async()=>{
 const device=()=>setup(extract('async function pointKey(', 'function clearPointResult('),{TextEncoder,TextDecoder,Blob})
 const p={lat:1.23,lon:4.56,accuracy:12,at:Date.now()},secret='frasa uji berkas panjang'
 const a=device(),b=device()
 const blob=await a.packPoint({...p,pin:'ignored'},secret)
 const restored=await b.unpackPoint(blob,secret)
 assert.deepEqual({...restored},p)
 await assert.rejects(()=>b.unpackPoint(blob,'frasa lain yang salah'))
 await assert.rejects(()=>a.packPoint({...p,at:Date.now()-99000},secret))
 await assert.rejects(()=>a.packPoint({...p,lat:110},secret))
 await assert.rejects(()=>b.unpackPoint(new Blob(['x'.repeat(1025)]),secret))
})

test('family location review never starts GPS on open, dismiss or revocation',async()=>{
 const a=familyFixture(),buttons={}
 await a.send('invite')
 const token=a.get().token
 a.receive('accept',token)
 const m={familyAction:'ask',familyToken:token,encrypted:true,mine:false,sentAt:Date.now()}
 const idx=a.item.messages.push(m)-1
 let gps=0
 Object.assign(a.ctx,{settingScreen:()=>({}),shopText:noop,actionButton:(_,title,fn)=>buttons[title]=fn,openJaga:()=>gps++})
 a.ctx.familyReview(idx)
 assert.equal(gps,0)
 buttons['Abaikan tanpa membalas']()
 assert.equal(a.sent.length,1);assert.equal(gps,0);assert.ok(!m.familyAction)
 Object.assign(m,{familyAction:'ask',familyToken:token})
 a.ctx.familyReview(idx);buttons['Pratinjau lokasi']()
 assert.equal(gps,1);assert.equal(a.sent.length,1)
 a.receive('remove',token);buttons['Pratinjau lokasi']()
 assert.equal(gps,1)
})
test('family request needs matching active membership, fresh timestamp and private chat',async()=>{
 const a=familyFixture()
 await a.send('invite')
 const token=a.get().token
 const m={familyAction:'ask',familyToken:token,encrypted:true,mine:false,sentAt:Date.now()}
 const valid=change=>a.ctx.familyRequestValid(a.item,{...m,...change})
 assert.ok(!valid({}));a.receive('accept',token)
 assert.ok(valid({}))
 for(const patch of [{mine:true},{encrypted:false},{familyToken:cid},{sentAt:Date.now()-86400001},{sentAt:Date.now()+90000}])assert.ok(!valid(patch))
 a.ctx.state.activeIsGroup=true;assert.ok(!valid({}))
})

const dmSource=extract('function dmKey(', 'function updateAppBadgeCount(')+extract('function messageStatus(', 'function renderMessages(')
test('private delivery waits for recipient storage, matches only its peer and key, never downgrades R',async()=>{
 const keys=[crypto.randomUUID(),crypto.randomUUID()]
 const a={pin:'A',messages:[]},b={pin:'B',messages:keys.map(clientKey=>({mine:true,clientKey,status:'[X]'}))}
 const mailbox=[],sent=[]
 function device(peer){
  const ctx=setup(dmSource,{polling:false,processSignals:noop,seenIds:new Set(),earlySignals:new Set(),storedMetadata:noop,
   boundedSend:f=>f(),saveState:()=>true,notifyMessage:noop,showToast:assert.fail,
   inboxRows:async()=>mailbox.splice(0),cloudSendRow:async(...args)=>{sent.push(args);return true}})
  ctx.state.myPin='SELF';ctx.state.contacts=[peer]
  return ctx
 }
 const sender=device(b),receiver=device(a),status=()=>b.messages.map(sender.messageStatus)
 assert.deepEqual(status(),['[X]','[X]'])
 assert.equal(sender.messageStatus({status:'[D]'}),'…')
 sender.state.activeIsGroup=true;assert.equal(sender.messageStatus({status:'[D]'}),'Di grup');sender.state.activeIsGroup=false
 mailbox.push({id:1,sender_pin:'A',text:'test',client_key:keys[0],created_at:new Date().toISOString()})
 receiver.saveState=()=>false
 await receiver.pollCloudIncoming();await settle()
 assert.equal(sent.length,0)
 receiver.saveState=()=>true
 await receiver.flushDmAcks()
 assert.equal(sent.length,1)
 assert.equal(sent[0][0],'A')
 assert.equal(sent[0][1],'__CHANGE__')
 const ack=JSON.parse(sent[0][3])
 assert.deepEqual(ack,{op:'dm_ack',level:'D',keys:[keys[0]]})
 const deliver=async(id,pin,evt,text='__CHANGE__')=>{
  mailbox.push({sender_pin:pin,id,text,created_at:new Date().toISOString(),extra_html:JSON.stringify(evt)})
  await sender.pollCloudIncoming()
 }
 await deliver(1,'C',ack)
 assert.deepEqual(status(),['[X]','[X]'])
 await deliver(2,'B',ack)
 assert.deepEqual(status(),['[D]','[X]'])
 await deliver(3,'B',null,'__RECEIPT_READ__')
 assert.deepEqual(status(),['[D]','[X]'])
 await deliver(4,'B',{...ack,level:'R'})
 await deliver(5,'B',ack)
 assert.deepEqual(status(),['[R]','[X]'])
 assert.equal(sent.length,1)
})
test('private read requires visible readable matching bubble, failed acknowledgments retry',async()=>{
 const c={pin:'B',messages:[1,2,3].map(cloudId=>({cloudId,clientKey:crypto.randomUUID(),awaitView:true}))}
 c.messages[2].unreadable=true
 const els=c.messages.map((m,i)=>({dataset:{readIndex:i,cloud:String(m.cloudId)}}))
 let online=false
 const sent=[]
 const ctx=setup(dmSource+extract('async function recordViews()', 'let viewTimer'),{
  currentChat:()=>c,checkingViews:false,navigator:{onLine:true},onScreen:el=>el!==els[1],saveState:()=>true,
  byId:id=>({classList:{contains:()=>id==='status-viewer-modal'},querySelectorAll:()=>els}),
  boundedSend:f=>f(),cloudSendRow:async(...args)=>{sent.push(JSON.parse(args[3]));return online}
 })
 ctx.state.contacts=[c];ctx.document.hidden=true
 await ctx.recordViews();assert.equal(sent.length,0)
 ctx.document.hidden=false;await ctx.recordViews();await settle()
 assert.equal(c.messages[0].pendingAck,'R')
 online=true;await ctx.flushDmAcks()
 assert.equal(sent.length,2)
 assert.deepEqual(sent[1],{op:'dm_ack',level:'R',keys:[c.messages[0].clientKey]})
 assert.equal(c.messages[0].pendingAck,undefined)
})
test('cross-tab family removal stops live GPS before a late fix, even before storage event dispatch',async()=>{
 for(const dispatch of [true,false]){
  const a=familyFixture(),b=sessionFixture()
  await a.send('invite');a.receive('accept',a.get().token)
  Object.assign(b.ctx,{familyGet:a.ctx.familyGet,familyKey:a.ctx.familyKey})
  b.ctx.openJaga();b.callbacks.at(-1).ok({...fix,timestamp:Date.now()})
  b.byId('jaga-duration').value='15'
  await b.ctx.sendJaga();b.channel.ready('SUBSCRIBED');await settle()
  assert.equal(b.events.length,1)
  vm.runInNewContext('liveJaga.next=0',b.ctx)
  b.timers[0]()
  const late=b.callbacks.at(-1)
  await a.send('remove')
  assert.equal(a.get(),null)
  if(dispatch)b.ctx.familyStorageChanged({key:a.ctx.familyKey('peer'),newValue:null})
  late.ok({...fix,timestamp:Date.now()});await settle()
  b.timers[0]();await settle()
  assert.equal(b.events.length,1)
  assert.equal(vm.runInNewContext('liveJaga',b.ctx),null)
 }
})
test('fast acknowledgment reaches an SOS still waiting for its HTTP response',async()=>{
 const peer={pin:'B',messages:[]},msg={mine:true,clientKey:crypto.randomUUID()}
 const ctx=setup(dmSource+extract('async function cloudSendRow(', 'async function boundedSend('),{
  verifiedPin:/^B$/,messageEndpoint:()=>'/test',sessionHeaders:async()=>({}),pushApi:async()=>{},
  fetch:async()=>{
   assert.equal(ctx.applyDmAck(peer,{level:'D',keys:[msg.clientKey]}),true)
   return {ok:true}
  }
 })
 ctx.state.contacts=[peer]
 assert.equal(await ctx.cloudSendRow('B','test',true,'',msg.clientKey,false,undefined,msg),true)
 msg.status='[X]'
 assert.equal(ctx.messageStatus(msg),'[D]')
 assert.equal(ctx.applyDmAck(peer,{level:'R',keys:[msg.clientKey]}),false)
})
test('old room marker matches only latest preceding server message, never a newer message or another peer',async()=>{
 const keys=[crypto.randomUUID(),crypto.randomUUID(),crypto.randomUUID()]
 const c={pin:'A',messages:keys.map(clientKey=>({clientKey,mine:true,status:'[X]'}))}
 const ctx=setup(dmSource,{client:()=>({rpc:(name,args)=>{
  assert.equal(name,'pingme_sent_page');assert.equal(args.peer,'A')
  return {select:async()=>({data:keys.map((client_key,i)=>({client_key,id:[1,5,10][i]}))})}
 }})})
 ctx.state.contacts=[c]
 await ctx.legacyDmRead(c,7)
 assert.deepEqual(c.messages.map(ctx.messageStatus),['[X]','[R]','[X]'])
 await ctx.legacyDmRead(c,1)
 assert.deepEqual(c.messages.map(ctx.messageStatus),['[X]','[R]','[X]'])
})
test('opening conversation replays missing keyed receipts and resends saved pre-upgrade delivery',async()=>{
 const keys=[crypto.randomUUID(),crypto.randomUUID()]
 const c={pin:'A',messages:[{clientKey:keys[0],mine:true,status:'[X]'},{clientKey:keys[1],cloudId:7}]}
 const sent=[]
 const ctx=setup(dmSource,{saveState:()=>true,boundedSend:f=>f(),cloudSendRow:async(...a)=>{sent.push(JSON.parse(a[3]));return true},
  inboxRows:async()=>['R','D'].map(level=>({text:'__CHANGE__',extra_html:JSON.stringify({op:'dm_ack',keys:[keys[0]],level})}))})
 ctx.state.contacts=[c]
 await ctx.repairDm(c);await settle()
 assert.equal(ctx.messageStatus(c.messages[0]),'[R]')
 assert.deepEqual(sent,[{op:'dm_ack',level:'D',keys:[keys[1]]}])
 assert.equal(c.messages[1].awaitView,true)
})
test('authenticated reply recovers visible keys only, no blanket read from a reply',async()=>{
 const keys=[crypto.randomUUID(),crypto.randomUUID()]
 const c={pin:'A',messages:keys.map(clientKey=>({mine:true,clientKey,status:'[X]'}))}
 const ctx=setup(dmSource+extract('async function secureReceive(', 'async function restoreUnread('),{P22:{read:async()=>({text:'reply',seenKeys:[keys[0]]})}})
 ctx.state.contacts=[c]
 await ctx.secureReceive({},'wire','A',null,crypto.randomUUID())
 assert.deepEqual(c.messages.map(ctx.messageStatus),['[R]','[X]'])
 assert.equal(ctx.messageStatus({status:'[X]',sentAt:Date.now()}),'…')
 assert.equal(ctx.messageStatus({status:'[X]',sentAt:Date.now()-31000}),'[X]')
 assert.equal(ctx.messageStatus({status:'[X]',peerResponded:true}),'…')
})

test('paired session sends no viewer GPS before consent and returns a second independent point only to the inviter',async()=>{
 const a=sessionFixture(),b=sessionFixture()
 a.byId('jaga-duration').value='15'
 await a.ctx.sendJaga()
 assert.equal(a.sealed[0].together,true)
 a.channel.ready('SUBSCRIBED');await settle()
 b.ctx.clearJaga()
 const {jaga,until}=a.sealed[0]
 b.item.messages.push({mine:false,jaga,until,together:true,encrypted:true})
 b.ctx.viewLive(0);b.channel.ready('SUBSCRIBED');await settle()
 assert.ok(b.sealed[0].request&&!b.sealed[0].point)
 assert.equal(b.callbacks.length,1)
 b.ctx.P22.read=async()=>a.sealed[1]
 b.channel.receive(a.events[0]);await settle()
 assert.equal(b.byId('live-choice').hidden,false)
 assert.equal(b.callbacks.length,1)
 b.ctx.joinTogether();b.ctx.joinTogether()
 assert.equal(b.callbacks.length,2)
 b.callbacks[1].ok({coords:{latitude:1,longitude:2,accuracy:8},timestamp:Date.now()});await settle()
 assert.equal(b.sealed[1].returnPoint,true)
 assert.equal(b.sealed[1].id,jaga)
 a.ctx.P22.read=async()=>b.sealed[1]
 a.channel.receive(b.events.at(-1));await settle()
 assert.equal(vm.runInNewContext('liveJaga.second',a.ctx),'1.00000,2.00000')
 assert.equal(vm.runInNewContext('liveJaga.point',b.ctx),'-6.12300,107.04500')
 assert.ok(!JSON.stringify(a.item.messages).includes('107.045'))
 assert.ok(!JSON.stringify(b.item.messages).includes('107.045'))
 vm.runInNewContext('liveJaga.secondAt=Date.now()-61000',a.ctx)
 a.timers[0]();assert.equal(vm.runInNewContext('liveJaga.second',a.ctx),null)
 b.ctx.document.hidden=true;b.ctx.jagaVisibility();assert.ok(b.channel.closed)
 a.ctx.P22.read=async()=>({stop:true,until});a.channel.receive({payload:{wire:'P22.stop'}});await settle()
 assert.ok(a.channel.closed)
})
test('viewer cannot share on legacy invitation, after refusal, or with an expired sender fix',async()=>{
 for(const kind of ['legacy','refused','expired','revoked']){
  const b=sessionFixture(),until=Date.now()+900000
  b.ctx.clearJaga()
  b.item.messages.push({mine:false,jaga:cid,until,together:kind!=='legacy',encrypted:true})
  b.ctx.viewLive(0);b.channel.ready('SUBSCRIBED');await settle()
  b.ctx.P22.read=async()=>({until,point:{lat:1,lon:2,accuracy:1,at:Date.now()}})
  b.channel.receive({payload:{wire:'P22.sender'}});await settle()
  if(kind==='refused')vm.runInNewContext('liveJaga.declined=true',b.ctx)
  if(kind==='expired')vm.runInNewContext('liveJaga.last=Date.now()-65000',b.ctx)
  b.ctx.joinTogether()
  if(kind==='revoked'){
   b.ctx.endLive()
   b.callbacks.at(-1).ok(fix);await settle()
  }else assert.equal(b.callbacks.length,1)
  assert.equal(b.sealed.filter(p=>p.point).length,0)
 }
})
test('mic constraints are soft, permission denial is final and old devices keep video',async()=>{
 const requests=[],mic={kind:'audio',contentHint:'',readyState:'live'},camera={facingMode:'user'}
 const stream={getAudioTracks:()=>[mic]}
 let fail='OverconstrainedError'
 const ctx=setup(extract('async function speechCapture(', 'function speechChain('),{navigator:{mediaDevices:{getUserMedia:async request=>{
  requests.push(request)
  if(fail){const name=fail;fail=null;throw Object.assign(Error(),{name})}
  return stream
 }}}})
 assert.equal(await ctx.speechCapture(camera),stream)
 for(const key of ['echoCancellation','noiseSuppression','autoGainControl'])assert.equal(requests[0].audio[key].ideal,true)
 assert.equal(requests[0].audio.channelCount.ideal,1)
 assert.equal(requests[1].video,camera)
 assert.equal(requests[1].audio,true)
 assert.equal(mic.contentHint,'speech')
 fail='NotAllowedError'
 await assert.rejects(ctx.speechCapture(),{name:'NotAllowedError'})
 assert.equal(requests.length,3)
})
test('suspended audio processor falls back to the original microphone, without leaking context',()=>{
 let closed=0
 class AudioContext {state='suspended';async close(){closed++}}
 class MediaRecorder {constructor(stream,opts){this.stream=stream;this.opts=opts}}
 const ctx=setup(extract('function releaseSpeech(', 'function micWarning('),{window:{AudioContext},MediaRecorder})
 const raw={},job={},rec=ctx.speechRecorder(job,raw)
 assert.equal(rec.stream,raw);assert.equal(rec.opts.audioBitsPerSecond,96000)
 assert.equal(closed,1);assert.equal(job.fx,null)
})

test('cleanup isolates expired invitations from other accounts, active consent and history',()=>{
 const {ctx,store}=familyFixture()
 const prefix=ctx.familyKey('peer')
 const expired=JSON.stringify({status:'incoming',until:Date.now()-1})
 store.set(prefix,expired)
 store.set(prefix+'2',JSON.stringify({status:'outgoing',until:Date.now()-1}))
 store.set(prefix+'3',JSON.stringify({status:'active',until:1}))
 store.set(prefix+'4',JSON.stringify({status:'incoming',until:Date.now()+60000}))
 store.set('pm-family-v1:another:peer',expired)
 store.set('pingme_verified_x',expired)
 store.set(prefix+'5','{')
 Object.defineProperty(ctx.localStorage,'length',{get:()=>store.size})
 ctx.localStorage.key=i=>[...store.keys()][i]
 ctx.sweepFamily()
 assert.equal(store.size,5)
 assert.ok(!store.has(prefix)&&!store.has(prefix+'2'))
})

test('group posts and edits never fall back to plain text, quotes or attachment metadata',async()=>{
 const sent=[],room={shared:true,id:'room',messages:[]}
 let wire
 const ctx=setup(extract('async function changeGroup(','async function createNewGroup('),{
  P22:{seal:async(g,p,required)=>{assert.equal(required,true);return wire}},
  chatOp:async(op,data)=>sent.push(data),pushApi:async()=>{},syncRooms:async()=>{}
 })
 for(const op of ['post','edit']){
  for(wire of [null,'plain']){
   await assert.rejects(ctx.changeGroup(room,op,{text:'test',quote:'private'}),/Enkripsi grup wajib/)
  }
  wire='P22.{}'
  await assert.rejects(ctx.changeGroup(room,op,{text:'test',attachment:{path:'raw'}}),/Kirim ulang/)
  await ctx.changeGroup(room,op,{text:'test',quote:'secret',attachment:{info:{}}})
 }
 assert.equal(sent.length,2)
 for(const data of sent)assert.equal(JSON.stringify(data),'{"room":"room","text":"P22.{}"}')
})

test('stale preview clears coordinates and cannot clear a newer GPS request',()=>{
 const {ctx,callbacks,byId}=jagaFixture(),jobs=[]
 ctx.setTimeout=fn=>jobs.push(fn)
 callbacks[0].ok({...fix,timestamp:Date.now()})
 ctx.findJaga()
 callbacks[1].ok({...fix,timestamp:Date.now()})
 jobs[0]()
 assert.equal(byId('jaga-send').disabled,false)
 jobs[1]()
 assert.ok(byId('jaga-send').disabled&&byId('jaga-preview-map').hidden)
 assert.ok(vm.runInNewContext('!jagaDraft.fix&&!jagaDraft.at&&!jagaDraft.text',ctx))
})
test('delayed confirmation cannot restart a timed-out sender',async()=>{
 const {ctx,byId,channel}=sessionFixture()
 let finish
 channel.send=()=>new Promise(resolve=>finish=resolve)
 byId('jaga-duration').value='15'
 await ctx.sendJaga();channel.ready('SUBSCRIBED');await settle()
 vm.runInNewContext('liveJaga.lastTick-=120001',ctx)
 finish('ok');await settle()
 assert.ok(channel.closed)
 assert.equal(byId('live-map').href,undefined)
})
test('GPS watch is released once on fix, stop, disconnection or timeout and late fixes are ignored',async()=>{
 for(const op of ['fix','stop','offline','timeout']){
  const {ctx,byId,channel,timers,events}=sessionFixture()
  let success,timeout,cleared=0
  Object.assign(ctx.navigator.geolocation,{watchPosition:ok=>{success=ok;return 0},clearWatch:id=>{assert.equal(id,0);cleared++}})
  ctx.setTimeout=(fn,ms)=>{if(ms===18000)timeout=fn;return 1}
  byId('jaga-duration').value='15'
  await ctx.sendJaga();channel.ready('SUBSCRIBED');await settle()
  vm.runInNewContext('liveJaga.next=0',ctx);timers[0]()
  if(op==='stop')ctx.endLive()
  if(op==='offline')channel.ready('CHANNEL_ERROR')
  if(op==='timeout')timeout()
  if(op!=='fix')assert.equal(cleared,1)
  success({...fix,timestamp:Date.now()});await settle()
  assert.equal(cleared,1)
  assert.equal(events.length,op==='fix'?2:1)
  ctx.endLive()
 }
})
test('explicit session deadline works independently of polling',async()=>{
 const {ctx,byId,channel}=sessionFixture()
 let deadline
 ctx.setTimeout=(fn,ms)=>{if(ms>890000)deadline=fn;return 1}
 byId('jaga-duration').value='15'
 await ctx.sendJaga();channel.ready('SUBSCRIBED');await settle()
 deadline()
 assert.ok(channel.closed)
 assert.equal(byId('live-map').href,undefined)
})

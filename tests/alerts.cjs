// Offline simulation. No external push requests or access to production data.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict')
const {randomUUID,randomBytes}=require('node:crypto')
async function worker(){
  const data=new Map(),events=[],shown=new Map(),opened=[],handlers={}
  let count=0
  const cache={put:async(k,r)=>data.set(k,r),match:async k=>data.get(k)?.clone(),delete:async k=>data.delete(k)}
  const self={location:{href:'https://pingme.test/sw.js'},addEventListener:(key,fn)=>(handlers[key]??=[]).push(fn),
    navigator:{setAppBadge:async n=>count=n,clearAppBadge:async()=>count=0},
    clients:{matchAll:async()=>[],openWindow:async s=>opened.push(s)},
    registration:{getNotifications:async({tag}={})=>[...shown.values()].filter(n=>!tag||n.tag===tag),
      showNotification:async(title,n)=>shown.set(n.tag,{...n,title,close:()=>shown.delete(n.tag)})}}
  vm.runInNewContext(fs.readFileSync('sw.js','utf8'),{self,URL,Response,caches:{open:async()=>cache}})
  async function fire(name,arg){
    const p=[]
    for(const fn of handlers[name])fn({...arg,source:{postMessage:m=>events.push(m)},waitUntil:x=>p.push(x)})
    await Promise.all(p)
  }
  const until=Date.now()+45000,id=randomUUID(),room=randomUUID()
  const push=(kind,more={})=>fire('push',{data:{json:()=>({kind,until,...more})}})
  const notify=data=>fire('message',{data})
  const sync={type:'PM_BADGE',total:0,dm:0,groups:{},unreadDM:[],unreadGroups:[],missed:[],calls:[]}
  await notify(sync)
  delete self.navigator.setAppBadge; await notify({...sync,total:1});await notify({type:"PM_BACKGROUND"});assert(shown.has("pm-summary"));await notify(sync);assert.equal(shown.size,0);self.navigator.setAppBadge=async n=>count=n
  await push('message',{seq:5});await push('message',{seq:5})
  await push('group',{room,seq:7})
  assert.equal(count,2)
  await push('ring',{id,video:true})
  const n=shown.get('call-'+id)
  assert.equal(n.actions[0].title,'Angkat')
  await push('missed',{id})
  await push('ring',{id})
  assert(!shown.has('call-'+id));assert.equal(count,3)
  await notify({...sync,dm:5,total:1,groups:{[room]:7},calls:[id],missed:[id]})
  assert.equal(count,1);assert.equal(shown.size,1)
  await notify({...sync,dm:5,groups:{[room]:7},calls:[id]})
  assert.equal(count,0);assert.equal(shown.size,0)
  const next=randomUUID()
  await push('ring',{id:next})
  await fire('notificationclick',{action:'accept',notification:shown.get('call-'+next)})
  assert.equal(opened[0],'./')
  await notify({type:'PM_ACTION'});await notify({type:'PM_ACTION'})
  assert.equal(events.length,1);assert.equal(events[0].id,next);assert.equal(events[0].action,'accept')
  await push('test')
  assert.equal(count,0);assert(shown.has('pm-test'))
  await notify({type:'PM_CLEAR'});assert.equal(shown.size,0)
  console.log('PASS closed PWA push, dedup, voice/video actions, badge merge and clear')
}
async function api(){
  const sent=[],config={seal:randomBytes(32).toString('base64url')}
  let sealed
  const box={module:{},Buffer,AbortSignal,URL,console,process:{env:{PINGME_WEBPUSH:JSON.stringify(config)}},
    require:id=>id==='web-push'?{sendNotification:async(dest,body)=>sent.push(JSON.parse(body))}:require(id),
    fetch:async(url,opt)=>{
      const {op,data}=JSON.parse(opt.body)
      if(op==='subscribe')sealed=data.sealed
      return {ok:true,json:async()=>op==='ring'?sealed:{targets:[sealed],seq:1}}
    }}
  vm.runInNewContext(fs.readFileSync('api/ring.js','utf8'),box)
  const run=async body=>{
    let status=200,response
    await box.module.exports({method:'POST',headers:{authorization:'Bearer test'},body},{
      setHeader(){},status(n){status=n;return this},end(){},json(x){response=x}})
    return {status,response}
  }
  const sub={endpoint:'https://fcm.googleapis.com/fcm/send/test',keys:{p256dh:'dummy',auth:'dummy'}}
  assert.equal((await run({op:'subscribe',sub})).status,200)
  assert(!sealed.includes('googleapis'))
  const alternate='https://jmt17.google.com/fcm/send/'
  for(const url of [alternate,alternate+'../admin',alternate+'x?a=1',alternate+'x#secret','http://jmt17.google.com/fcm/send/x','https://jmt17.google.com.example.org/fcm/send/x','https://jmt17.google.com/other/x']){
    assert.equal((await run({op:'subscribe',sub:{...sub,endpoint:url}})).status,400)
  }
  assert.equal((await run({op:'subscribe',sub:{...sub,endpoint:alternate+'test:abc-123_xyz'}})).status,200)
  assert(!sealed.includes('jmt17'))
  assert((await run({op:'test'})).response.submitted)
  console.log('PASS Chromium alternate FCM URL, encrypted storage and mocked test delivery, deny unrelated URLs')
  for(const [bad,error] of [[{...sub,keys:{}},'KEYS'],[{...sub,endpoint:'bad'},'ENDPOINT'],[{...sub,endpoint:'https://fcm.googleapis.com.example.org/private'},'PROVIDER']]){
    const result=await run({op:'subscribe',sub:bad})
    assert.equal(result.status,400)
    assert.equal(result.response.error,error)
  }
  for(const op of ['message','group','ring','missed','test']){
    const r=await run({op,peer:'PM-ABCDEF123456',mode:'voice',call:randomUUID(),key:randomUUID(),room:randomUUID(),text:'SECRET'})
    assert(r.response.submitted);assert.equal(sent.at(-1).kind,op)
    assert(!JSON.stringify(sent).includes('SECRET'))
  }
  assert.equal((await run({op:'subscribe',sub:{...sub,endpoint:'https://untrusted.example'}})).status,400)
  console.log('PASS encrypted destination, private push payloads, mock web-push delivery')
}
worker().then(api).catch(e=>{console.error(e);process.exitCode=1})

async function registration(){
  const src=fs.readFileSync('index.html','utf8').split('  <script>')[1].split('</script>')[0]
  const els={},el=id=>els[id]??={classList:{add(){},remove(){}}}
  let removed=0,renewed=0
  const current={endpoint:'https://other.example/private-token',unsubscribe:async()=>{removed++;return true}}
  const pm={getSubscription:async()=>current,subscribe:async()=>{
    renewed++
    return {endpoint:'https://fcm.googleapis.com/wp/test',toJSON:()=>({}),getKey:()=>new Uint8Array([255,254]).buffer}
  }}
  const ctx={navigator:{serviceWorker:{register:async()=>({active:true,pushManager:pm}),addEventListener(){}}},document:{getElementById:el},atob,btoa,URL,Notification:{permission:'granted'},PushManager:class{},addEventListener(){},localStorage:{getItem(){return null},setItem(){}},clearTimeout(){},setTimeout(){return 1}}
  ctx.window=ctx
  ctx.mock=async b=>{
    if(b.op==='key')return {key:Buffer.alloc(65).toString('base64url')}
    if(b.sub.endpoint===current.endpoint)throw Object.assign(Error(),{status:400,reason:'PROVIDER'})
    assert.equal(b.sub.keys.auth,'__4')
    assert.equal(b.sub.keys.p256dh,'__4')
    return {ok:true}
  }
  vm.runInNewContext(src+';account={};pushApi=mock',ctx)
  const prefs=new Map()
  ctx.localStorage={setItem:(k,v)=>prefs.set(k,v),getItem:k=>prefs.get(k),removeItem:k=>prefs.delete(k)}
  vm.runInNewContext("account.uid='viewer-a';switchTab=t=>window.tab=t;showToast=()=>{}",ctx)
  ctx.Notification.permission='denied'
  await ctx.requestNotifPerm(false)
  assert.equal(el('push-prompt').hidden,false)
  assert.match(el('push-entry').textContent,/Lihat cara/)
  assert(!ctx.tab)
  await ctx.requestNotifPerm(true)
  assert.equal(ctx.tab,'privasi')
  assert(el('push-guide').open)
  assert.equal(renewed,0)
  ctx.dismissPush()
  await ctx.requestNotifPerm(false)
  assert(el('push-prompt').hidden)
  vm.runInNewContext("account.uid='viewer-b'",ctx)
  await ctx.requestNotifPerm(false)
  assert(!el('push-prompt').hidden)
  vm.runInNewContext("account.uid='viewer-a'",ctx)
  ctx.Notification.permission='granted'
  await ctx.requestNotifPerm(false)
  assert.equal(removed,0)
  assert.match(el('push-entry').textContent,/other.example/)
  assert(!el('push-entry').textContent.includes('private-token'))
  assert.equal(el('repair-push').hidden,false)
  await ctx.requestNotifPerm(true,true)
  assert.equal(removed,1);assert.equal(renewed,1)
  assert(el('push-entry').hidden)
  assert(!el('push-guide').open)
  assert(!prefs.has('pm_notif_later:viewer-a'))
  console.log('PASS denied, user guide, dismiss per account, re-enable and test')
  assert.equal(el('test-push').hidden,false)
  console.log('PASS push provider diagnosis, key fallback and manual resubscribe')
}
registration().catch(e=>{console.error(e);process.exitCode=1})

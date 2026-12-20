const vm=require('vm'),assert=require('node:assert/strict'),fs=require('fs')
const src=fs.readFileSync('index.html','utf8').split('  <script>')[1].split('</script>')[0]
let data={pingme_user_pin:'TEST-2222',pingme_seen_ids_v2:'[1,2]'}, fail=false, count=0, posts=0
let rows=Array.from({length:1083},(_,i)=>({id:i+1,text:i>=50&&i<100?'__CALL_SIGNAL__':'hello <3',sender_pin:'AAAA-2222',sender_name:'A',created_at:'2025-05-05T00:00:00Z',extra_html:i===101?'<img src="data:image/png;base64,QQ==" />':'{"action":"invite"}'}))
function boot(){
 let ctx={setTimeout:()=>1,clearTimeout(){},AbortController,localStorage:{getItem:k=>data[k]||null,setItem:(k,v)=>data[k]=v},document:{getElementById:()=>({classList:{add(){},remove(){}}}),createElement:tag=>({tag})},addEventListener(){},navigator:{},fetch:async(url,opts)=>{
 count++;if(opts.method==='POST'){posts++;throw Error()}
 if(fail)return {ok:false,status:503}
 const p=new URL(url).searchParams;assert.equal(p.get('receiver_pin'),'eq.TEST-2222')
 let id=p.get('id')
 return {ok:true,json:async()=>id.startsWith('eq.')?rows.filter(r=>r.id==id.slice(3)):rows.filter(r=>r.id>Number(id.slice(3))).slice(0,50)}
 }}
 ctx.window=ctx
 vm.runInNewContext(src+'\nrenderAll()',ctx)
 assert.equal(ctx.state.myPin,'TEST-2222')
 return ctx
}
;(async()=>{
 let c=boot()
 await Promise.all([c.pollCloudIncoming(),c.pollCloudIncoming()])
 assert.equal(count,1);assert.equal(c.state.contacts[0].messages.length,48)
 fail=true;await c.pollCloudIncoming();assert.equal(c.state.inbox.lastId,50)
 fail=false;await c.pollCloudIncoming();assert.equal(c.state.inbox.lastId,100)
 assert.equal(c._incomingCallerPin,undefined)
 c=boot()
 for(let j=0;j<20;j++)await c.pollCloudIncoming()
 assert.equal(c.state.inbox.lastId,1083)
 assert.equal(c.state.contacts[0].messages.length,1031)
 assert(!data.pingme_state_v1.includes('base64'))
 let tag;await c.loadAttachment({isConnected:true,replaceWith:el=>tag=el.tag},102);assert.equal(tag,'img')
 c=boot();await c.pollCloudIncoming();assert.equal(c.state.contacts[0].messages.length,1031)
 rows.push({...rows[0],id:1100});await c.pollCloudIncoming();assert.equal(c.state.contacts[0].messages.length,1032)
 const vibrations=[], sounds=[]
 c.navigator.vibrate=p=>{vibrations.push(Array.from(p));return true}
 c.playTone=type=>sounds.push(type)
 async function receive(ping=true, age=0){
   rows.push({...rows[0],id:rows.at(-1).id+1,is_ping:ping,created_at:new Date(Date.now()-age).toISOString()})
   await c.pollCloudIncoming()
 }
 await receive(false);await receive(true,60000)
 assert.equal(vibrations.length,0)
 await receive();await c.pollCloudIncoming()
 assert.deepEqual(vibrations,[[220,110,220]])
 c.state.pingVibrate=false;await receive()
 assert.equal(vibrations.length,1)
 assert.equal(c.vibratePing(true),true)
 c.state.pingVibrate=true;c.document.hidden=true;await receive()
 assert.equal(vibrations.length,2)
 c.document.hidden=false;c.navigator.vibrate=()=>{throw Error('blocked')}
 await receive()
 delete c.navigator.vibrate;await receive()
 assert.equal(sounds.length,6)
 assert.equal(c.state.inbox.lastId,rows.at(-1).id)
 console.log('PASS: fresh PING vibration, sound, no replays, settings, test button, unsupported or blocked device')
 assert.equal(posts,0)
 console.log('PASS: 1083 rows, overlap, failure/retry, stale calls, legacy IDs, reload, media, new ID after gap, no sends')
})()

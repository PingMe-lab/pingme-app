// Three isolated browser profiles. Real group encryption and MapLibre, local GPS,
// broadcast transport, tiles and group posts. No actual coordinates are collected.
const assert=require('node:assert/strict')
const {chromium}=require('playwright-core')
const {device,alice,bob,errors}=require('./browser.cjs')
const css=require('node:fs').readFileSync('public/app.css','utf8')
const members=[alice,bob,'PM-333333333333']
const room={id:'ff226017-9c53-493a-b9e5-aac168ad5cdd',title:'Keluarga',members,admins:[alice],creator:alice,numbers:Object.fromEntries(members.map(pin=>[pin,pin.slice(3,9)]))}
async function run(){
 const browser=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']})
 const pages=[],posts=[],packets=[]
 try{
  for(const [i,pin] of members.entries()){
    const p=await device(browser,pin,css)
    pages.push(p)
    p.setDefaultTimeout(15000)
    assert(await p.evaluate(()=>prepareNewAccount()))
    await p.context().grantPermissions(['geolocation'],{origin:'https://pingme.test'})
    await p.route('https://tiles.openfreemap.org/**',r=>r.fulfill({json:{version:8,sources:{},layers:[{id:'base',type:'background'}]}}))
    await p.addStyleTag({path:'public/maplibre-gl.css'})
    await p.addScriptTag({path:'public/maplibre-gl.js'})
    await p.exposeFunction('testChat',(op,data)=>{
      if(op==='post'){
        const id=posts.length+1
        posts.push({id,rev:id+1,author:pin,body:data.text,sent:new Date().toISOString()})
        return true
      }
      if(op==='edit'){
        const m=posts.find(m=>m.id===data.id)
        assert.equal(m.author,pin)
        m.body=data.text;m.rev++;m.edited=true
        return true
      }
      if(op==='sync')return [{...room,rev:2+posts.length,posts}]
      return true
    })
    await p.exposeFunction('relayPacket',async(name,payload)=>{
      assert.equal(payload.sender,i)
      assert(payload.wire.startsWith('P22.{'))
      packets.push({i,name,payload})
      await Promise.all(pages.filter(page=>page!==p).map(page=>page.evaluate(({name,payload})=>{
        if(window.stream?.name===name)window.stream.receiver({payload})
      },{name,payload})))
      return 'ok'
    })
    await p.evaluate(({i,room})=>{
      window.geoReads=0;window.gpsBlocked=false
      Object.defineProperty(navigator,'geolocation',{value:{
        getCurrentPosition(ok,no){
          geoReads++
          if(gpsBlocked)return no({code:1})
          ok({coords:{latitude:-6.124+i*.015,longitude:107.284+i*.01,accuracy:12+i},timestamp:Date.now()})
        }
      }})
      const api=client(),rpc=api.rpc.bind(api)
      api.rpc=async(name,args)=>{
        if(name==='pingme_chat')return {data:await testChat(args.op,args.data)}
        if(name==='pingme_secure'&&args.data?.room===room.id){
          const r=await testKeys('status',{peer:room.members[0]})
          return {data:{...r,target:room.id,members:room.members}}
        }
        return rpc(name,args)
      }
      api.channel=name=>window.stream={name,
        on(_,__,receiver){this.receiver=receiver;return this},
        subscribe(fn){this.connection=fn;fn('SUBSCRIBED')},
        send(packet){return relayPacket(name,packet.payload)}
      }
      api.removeChannel=async ch=>{if(window.stream===ch)window.stream=null}
    },{i,room})
  }
  const [A,B,C]=pages
  await B.setViewportSize({width:320,height:640})
  await Promise.all(pages.map(p=>p.evaluate(async id=>{await syncRooms();openChatRoom(id,true)},room.id)))
  const markers=(p,n)=>p.waitForFunction(n=>document.querySelectorAll('#peta-canvas .maplibregl-marker').length===n,n)
  const start=async()=>{
    await A.click('#composer button:first-child')
    await A.click('#choose-location')
    await A.selectOption('#jaga-duration','15')
    assert(!await A.isVisible('#jaga-bg-row'))
    assert.match(await A.innerText('#jaga-explain'),/Semua anggota/)
    await A.click('#jaga-send')
    await markers(A,1)
    await Promise.all([B,C].map(p=>p.evaluate(()=>syncRooms())))
  }
  await start()
  const invitation=await B.evaluate(()=>currentRoom().messages[0])
  assert(invitation.encrypted&&invitation.groupJaga)
  assert(!invitation.text.includes('maps?'))
  assert(Math.abs(invitation.until-Date.now()-900000)<30000)
  assert.equal(await A.evaluate(()=>geoReads),1)
  assert(!JSON.stringify(posts).includes(invitation.groupJaga))
  for(const p of [B,C]){
    await p.locator('[data-group-map]').last().click()
    await markers(p,1)
    assert.equal(await p.evaluate(()=>geoReads),0)
    assert.match(await p.innerText('#peta-question'),/Keluarga/)
    assert(!await p.isVisible('#peta-external'))
  }
  await C.click('#peta-decline')
  assert.equal(await C.evaluate(()=>geoReads),0)
  assert.match(await C.innerText('#peta-question'),/hanya melihat/)
  console.log('PASS encrypted invitation, three viewers, no GPS for viewers and explicit decline')
  await B.click('#peta-join')
  await Promise.all(pages.map(p=>markers(p,2)))
  assert.equal(await B.evaluate(()=>geoReads),1)
  assert.equal(await C.evaluate(()=>geoReads),0)
  await C.click('#peta-join')
  assert.equal(await C.evaluate(()=>geoReads),0)
  await C.click('#peta-join')
  await Promise.all(pages.map(p=>markers(p,3)))
  assert.equal(await C.evaluate(()=>geoReads),1)
  assert.match(await A.innerText('#peta-people'),/PIN 222222/)
  assert.match(await B.innerText('#peta-people'),/Saya/)
  assert.equal(await B.evaluate(()=>byId('peta').scrollWidth<=byId('peta').clientWidth),true)
  await B.locator('#peta-people button').last().click()
  await B.locator('#peta-people button').first().click()
  assert(await B.evaluate(()=>!peta.focus))
  await B.waitForFunction(()=>!peta.map.isMoving()&&[...peta.pins.values()].every(pin=>peta.map.getBounds().contains(pin.getLngLat())))
  if(process.env.PM_SHOTS)await B.screenshot({path:'/tmp/jaga63.png'})
  assert.equal(posts.length,1)
  assert(!JSON.stringify(packets).includes('107.28'))
  assert(await A.evaluate(()=>!JSON.stringify(state).includes('107.28')))
  console.log('PASS all three opt in, separate named markers, small-screen map controls and no coordinates in history')
  const before=await A.evaluate(()=>liveJaga.fixes.get(state.myPin))
  await A.evaluate(async p=>receiveGroupPoint(liveJaga,{...p,sender:2}),packets.find(row=>row.i===1).payload)
  assert.deepEqual(await A.evaluate(()=>liveJaga.fixes.get(state.myPin)),before)
  await C.click('#peta-stop')
  await Promise.all([A,B].map(p=>markers(p,2)))
  assert(await C.evaluate(()=>!liveJaga&&!peta))
  await A.evaluate(()=>{const s=liveJaga;s.fixes.get(s.members[1]).at-=65000;groupLiveTick(s)})
  await markers(A,1)
  await B.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,value:true});jagaVisibility()})
  assert(await B.evaluate(()=>!liveJaga&&!peta))
  await A.click('#peta-stop')
  await A.waitForFunction(()=>!liveJaga&&!currentRoom().messages[0].groupJaga)
  assert.equal(posts.length,1)
  console.log('PASS stop removes only that participant, stale marker expiry, hidden screen and host closure')
  await B.evaluate(()=>delete document.hidden)
  await start()
  await B.locator('[data-group-map]').last().click()
  await markers(B,1)
  await B.evaluate(()=>{window.gpsBlocked=true})
  await B.click('#peta-join')
  await B.waitForFunction(()=>liveJaga&&!liveJaga.sharing)
  assert(await B.isVisible('#peta'))
  assert.match(await B.innerText('#peta-question'),/hanya melihat/)
  assert.equal(await A.evaluate(()=>liveJaga.fixes.size),1)
  await B.evaluate(()=>{liveJaga.deadline=performance.now()-1;groupLiveTick(liveJaga)})
  assert(await B.evaluate(()=>!liveJaga&&!peta))
  await A.evaluate(()=>{currentRoom().members.pop();groupLiveTick(liveJaga)})
  assert(await A.evaluate(()=>!liveJaga&&!peta))
  assert.deepEqual(errors,[])
  console.log('PASS denied GPS keeps view-only, deadline and member change close sessions')
 }catch(err){
   for(const p of pages)console.error(await p.evaluate(()=>[document.hidden,byId('toast-box').textContent,byId('live-note').textContent,byId('peta-note').textContent,liveJaga?.fixes?.size,window.geoReads]))
   throw err
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})

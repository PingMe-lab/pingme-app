// Two independent Chrome profiles. Real browser WebRTC, synthetic devices,
// local-only ICE, simulated Auth/REST. Network requests are intercepted.
const { chromium } = require('playwright-core')
const fs = require('node:fs')
const assert = require('node:assert/strict')
const releaseId='a'.repeat(64)
const html = fs.readFileSync('index.html','utf8').replace('<head>','<head><meta name="pingme-release" content="'+releaseId+'">')
const bundle22=require('../build.cjs')()
const messages = [], errors = []
const alice = 'PM-111111111111', bob = 'PM-222222222222'
async function device(browser,pin) {
  const ctx = await browser.newContext({serviceWorkers:'block',viewport:{width:390,height:844}})
  await ctx.route('**/*', route => {
    const req = route.request()
    const u = new URL(req.url())
    if (u.href === 'https://pingme.test/') return route.fulfill({contentType:'text/html',body:html})
    if(u.pathname==='/release.json')return route.fulfill({json:{id:pin===alice?'b'.repeat(64):releaseId}})
    if(u.pathname==='/pingme.mp3')return route.fulfill({contentType:'audio/mpeg',body:fs.readFileSync('android/res/raw/pingme.mp3')})
    if(u.pathname==='/secure.js')return route.fulfill({contentType:'text/javascript',body:bundle22})
    if(u.pathname.endsWith('/jsQR.js')) return route.fulfill({contentType:'text/javascript',body:fs.readFileSync('node_modules/jsqr/dist/jsQR.js')})
    if(u.pathname.endsWith('/qrcode.js')) return route.fulfill({contentType:'text/javascript',body:fs.readFileSync('node_modules/qrcodejs/qrcode.js')})
    if (req.resourceType()==='script') return route.fulfill({contentType:'text/javascript',body:''})
    if (u.pathname !== '/rest/v1/pingme_inbox') return route.abort()
    assert.equal(req.headers().authorization, 'Bearer fake-'+pin)
    const headers = {'access-control-allow-origin':'*'}
    if (req.method()==='POST') {
      const row = req.postDataJSON()
      assert.equal(row.sender_pin,pin)
      messages.push({...row,id:messages.length+1,created_at:new Date().toISOString()})
      return route.fulfill({status:201,headers,body:''})
    }
    assert.equal(u.searchParams.get('receiver_pin'),'eq.'+pin)
    const cursor = Number(u.searchParams.get('id').slice(3))
    return route.fulfill({headers,json:messages.filter(m=>m.receiver_pin===pin && m.id>cursor).slice(0,50)})
  })
  await ctx.addInitScript(pin=>{
    localStorage.setItem('pingme_verified_mode','1')
    const user={id:pin,email_confirmed_at:'2026-01-01'}
    window.supabase={createClient:()=>({
      rpc:async(name,args)=> {
        if(name==='pingme_chat'&&args.op==='sync')return {data:Object.keys(args.data).map(id=>({id}))}
        if(name==='pingme_secure')return {data:{target:[pin,args.data.peer].sort().join(':'),members:[pin,args.data.peer],keys:{},locked:false}}
        if(name!=='pingme_contact') return {data:true}
        const n=args.code.startsWith('PM-')?args.code.slice(3,9):args.code
        return {data:{pin:'PM-'+n+n,contact_pin:n}}
      },
    auth:{getUser:async()=>sessionStorage.getItem('test-auth-offline')?({data:{user:null},error:Object.assign(new Error('Failed to fetch'),{name:'AuthRetryableFetchError',status:0})}):({data:{user}}),onAuthStateChange(){},
        getSession:async()=>({data:{session:{user,access_token:'fake-'+pin}}})},
      from:()=>({select:()=>({eq:()=>({maybeSingle:async()=>({data:{pin,contact_pin:pin.slice(3,9)}})})})})
    })}
    window.testVibrations=[]
    Object.defineProperty(navigator,'vibrate',{value:pattern=>{testVibrations.push(pattern);return true}})
    window.testPeers=[]
    window.RTCPeerConnection=class extends RTCPeerConnection {
      constructor(){super({iceServers:[]});window.testPeers.push(this)}
    }
  },pin)
  const p=await ctx.newPage()
  p.on('console',m=>{if(m.text().startsWith('QR decoder'))console.log(m.text())})
  p.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
  await p.goto('https://pingme.test/')
  await p.addStyleTag({content:'.hidden{display:none!important}'})
  await p.waitForFunction(pin=>document.querySelector('#header-pin').textContent===pin,pin.slice(3,9))
  return p
}
async function verifyMedia(page,test,mode,{timeout}){
  const until=Date.now()+timeout
  while(Date.now()<until){
    if(await page.evaluate(test,mode)===true)return
    await page.waitForTimeout(150)
  }
  const stats=await page.evaluate(()=>[call?.phase,...testPeers.map(pc=>pc.connectionState)])
  throw Error('Timeout receiving '+mode+' streams '+JSON.stringify(stats))
}
async function media(page,mode){
  await verifyMedia(page,async mode=>{
    const pc=window.testPeers.at(-1)
    if(!pc || pc.connectionState!=='connected')return false
    const inbound=[...(await pc.getStats()).values()].filter(s=>s.type==='inbound-rtp')
    return inbound.some(s=>s.kind==='audio'&&s.packetsReceived>3) &&
      (mode==='voice'||inbound.some(s=>s.kind==='video'&&s.framesDecoded>1))
  },mode,{timeout:30000})
}
async function main(){
  const browser=await chromium.launch({channel:'chrome',headless:true,args:[
    '--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream',
    '--autoplay-policy=no-user-gesture-required','--disable-background-timer-throttling'
  ]})
  try {
    const A=await device(browser,alice),B=await device(browser,bob)
    await A.locator('#pwa-update').waitFor({state:'visible'})
    assert(await B.locator('#pwa-update').isHidden())
    console.log('PASS release fingerprint detects newer build without forced reload')
    await A.evaluate(()=>sessionStorage.setItem('test-auth-offline','1'))
    await A.reload()
    await A.getByText('Koneksi sementara terganggu.',{exact:false}).waitFor()
    assert(await A.locator('#account-form').isHidden())
    assert.equal(await A.evaluate(()=>localStorage.getItem('pingme_verified_mode')),'1')
    await A.evaluate(()=>sessionStorage.removeItem('test-auth-offline'))
    await A.getByText('Coba sambungkan kembali',{exact:true}).click()
    await A.waitForFunction(()=>document.querySelector('#header-pin').textContent==='111111')
    console.log('PASS temporary Auth failure retains verified mode and reconnects without login')
    await A.locator('[onclick="openQRModal()"]').click()
    const qr=await A.locator('#qr-canvas-box canvas').evaluate(canvas=>canvas.toDataURL())
    await A.locator('[onclick="closeModal(\'qr-modal\')"]').click()
    await B.evaluate(async data=>{
      const img=new Image();img.src=data;await img.decode()
      const c=document.createElement('canvas')
      c.width=640;c.height=480
      const ctx=c.getContext('2d')
      ctx.fillStyle='white';ctx.fillRect(0,0,640,480);ctx.drawImage(img,200,120)
      window.testQrCanvas=c
      navigator.mediaDevices.getUserMedia=async()=>{
        window.testStream=c.captureStream(10)
        const timer=setInterval(()=>{
          if (!testStream.active) clearInterval(timer)
          else ctx.drawImage(img,200,120)
        },90)
        return testStream
      }
      console.log('QR decoder:',typeof jsQR,'source:',jsQR(ctx.getImageData(0,0,640,480).data,640,480)?.data)
      window.BarcodeDetector=class { detect(){ window.hungDetector=true; return new Promise(()=>{}) } }
    },qr)
    await B.locator('[onclick="openAddPinModal()"]').click()
    await B.locator('#tab-pin-qr').click()
    await B.waitForFunction(pin=>document.querySelector('#new-contact-pin').value===pin,alice.slice(3,9),{timeout:8000}).catch(async err=>{
      console.log(await B.evaluate(()=>[document.querySelector('#qr-scan-status').textContent,document.querySelector('#qr-cam-preview').readyState,document.querySelector('#new-contact-pin').value]))
      throw err
    })
    assert(await B.evaluate(()=>window.hungDetector))
    assert(await B.evaluate(()=>testStream.getTracks().every(t=>t.readyState==='ended')))
    await B.locator('#form-add-pin-manual button').click()
    await B.evaluate(()=>{
      window.BarcodeDetector=undefined
      delete navigator.mediaDevices.getUserMedia
      openAddPinModal()
      switchAddPinTab('qr')
    })
    await B.locator('#panel-add-pin-qr input[type=file]:not([capture])').setInputFiles({
      name:'pin.png',mimeType:'image/png',buffer:Buffer.from(qr.split(',')[1],'base64')
    })
    await B.waitForFunction(pin=>state.activeChatId===pin,alice)
    assert.equal(await B.evaluate(()=>state.contacts.length),1)
    await B.evaluate(()=>closeChatRoom())
    console.log('PASS QR camera, PNG upload, existing contact and camera release')
    await A.evaluate(pin=>{
      document.querySelector('#new-contact-pin').value=pin
      document.querySelector('#new-contact-name').value='Bob'
      document.querySelector('#form-add-pin-manual').requestSubmit()
    },bob)
    await A.locator('#chat-list > div').first().click()
    await A.locator('#chat-input').fill('Halo PingMe')
    await A.locator('#chat-input').press('Enter')
    await B.getByText('Halo PingMe',{exact:true}).first().waitFor()
    await B.reload()
    await B.addStyleTag({content:'.hidden{display:none!important}'})
    await B.locator('#chat-list > div').first().click()
    assert.equal(await B.locator('#chat-messages').getByText('Halo PingMe').count(),1)
    console.log('PASS message and reload')
    await B.evaluate(async()=>{
      const original=saveState,button=byId('pwa-update');
      try{
        saveState=()=>false;
        await applyAppUpdate();
        if(button.disabled||!account)throw Error('failed save update guard');
      }finally{saveState=original;}
      byId('pwa-update').hidden=false;
    })
    await B.waitForFunction(()=>!polling&&!sendingQueue&&!call)
    await Promise.all([B.waitForEvent('framenavigated'),B.locator('#pwa-update').click()])
    await B.waitForFunction(()=>document.querySelector('#header-pin').textContent==='222222')
    await B.addStyleTag({content:'.hidden{display:none!important}'})
    await B.locator('#chat-list > div').first().click()
    assert.equal(await B.locator('#chat-messages').getByText('Halo PingMe').count(),1)
    console.log('PASS guarded update retains account and chat history')

    const arrow=B.locator('#chat-messages button[aria-label="Tindakan pesan"]').first()
    await arrow.click()
    await B.locator('#action-list').getByText('Balas',{exact:true}).waitFor()
    await B.locator('#action-list').getByText('Salin',{exact:true}).waitFor()
    await B.evaluate(()=>closeModal('msg-actions'))
    console.log('PASS stage14 incoming message arrow opens permitted actions')
    assert.deepEqual(await B.evaluate(()=>{
      const contact=currentChat(),messages=contact.messages,groups=state.groups;
      const today=new Date(),y=new Date(today);y.setDate(y.getDate()-1);
      const old=new Date(2020,0,1,13,40);
      const result=[document.querySelector('.chat-day')?.innerText,!!messages[0].sentAt];
      try{
        contact.messages=[{sentAt:+today,text:'terbaru'},{sentAt:+old,text:'lama'},{sentAt:+y,text:'kemarin'},{sentAt:+y,text:'lagi'}];
        state.groups=[{id:'g',name:'Grup uji',messages:[{sentAt:+y,text:'grup'}]}];
        renderChatList();renderMessages();
        result.push(byId('chat-list').firstElementChild.innerText.includes('terbaru'),...[...document.querySelectorAll('.chat-day')].map(x=>x.textContent));
        state.groups[0].messages[0].sentAt=+today+1;
        renderChatList();
        result.push(byId('chat-list').firstElementChild.innerText.includes('Grup uji'));
        result.push(chatStamp(+new Date(2025,11,31,23,59),new Date(2026,0,1,0,1)).day);
        return result;
      }finally{contact.messages=messages;state.groups=groups;renderChatList();renderMessages();}
    }),['Hari ini',true,true,'Rabu, 1 Januari 2020','Kemarin','Hari ini',true,'Kemarin'])
    await B.evaluate(async()=>{
      if(state.tones.msg!=='pingme'||!byId('security-faq').textContent.includes("Q'DD"))throw Error('sound or credit')
      const audio=await pingSample(unlockedTone)
      if(!audio||audio.duration<0.4||audio.duration>2)throw Error('sample decoding')
      const buttons=[...document.querySelectorAll('#room-head .call-action')]
      if(buttons.length!==2||buttons.some(b=>!b.querySelector('svg')||getComputedStyle(b).backgroundColor!=='rgb(52, 238, 153)'))throw Error('call actions')
      const contact=currentChat(),messages=contact.messages
      try{
        contact.messages=Array.from({length:260},(_,i)=>({text:'entry_'+i,sentAt:Date.now()+i}))
        renderedRoom=null;renderMessages()
        const count=()=>byId('chat-messages').querySelectorAll('button[aria-label="Tindakan pesan"]').length
        if(count()!==100)throw Error('first page')
        olderMessages();olderMessages()
        if(count()!==260||!byId('chat-messages').textContent.includes('entry_0'))throw Error('older messages')
      }finally{contact.messages=messages;renderedRoom=null;renderMessages()}
    })
    console.log('PASS green call controls, credit, decoded sound and 260 messages paged')
    console.log('PASS chronological group and private chats, date separators, midnight and reload')
    await A.locator('#room-options summary').click()
    await A.locator('[onclick="sendPingAlert()"]').click()
    await B.waitForFunction(()=>window.testVibrations.length===1)
    assert.deepEqual(await B.evaluate(()=>testVibrations),[[220,110,220]])
    assert.equal(await A.evaluate(()=>testVibrations.length),0)
    console.log('PASS PING vibrates only on recipient')
    for (const mode of ['voice','video']){
      await A.locator('[onclick="startCall(\''+mode+'\')"]').click()
      await B.locator('#incoming-call-banner button').first().waitFor()
      assert(await B.evaluate(()=>!!call.network&&!call.stream))
      const answered=Date.now()
      await B.locator('#incoming-call-banner button').first().click()
      await Promise.all([media(A,mode),media(B,mode)])
      console.log('PASS two-way '+mode+' inbound RTP ms',Date.now()-answered)
      await B.locator('#call-modal [onclick="rejectOrEndCall()"]').click()
      for(const p of [A,B]) await p.waitForFunction(()=>testPeers.at(-1).connectionState==='closed')
    }
    const charlie='PM-333333333333',C=await device(browser,charlie)
    const group={id:'ff226017-9c53-493a-b9e5-aac168ad5cdd',name:'Tiga anggota',members:[alice,bob,charlie],admins:[alice],shared:true,messages:[],rev:1,unread:0}
    const all=[A,B,C]
    for(const p of all)await p.evaluate(g=>{
      if(state.activeChatId)closeChatRoom()
      state.groups=[g];openChatRoom(g.id,true)
    },group)
    assert.equal(await C.evaluate(g=>groupValid(g,g.members[0],[...g.members,'PM-999999999999']),group),false)
    for(const mode of ['voice','video']){
      await A.locator('[onclick="startCall(\''+mode+'\')"]').click()
      await A.locator('#start-group-call').click()
      await Promise.all([B,C].map(async p=>{
        await p.locator('#incoming-call-banner button').first().click()
      }))
      await Promise.all(all.map(p=>verifyMedia(p,async mode=>{
        if(!call?.links||call.links.size!==2)return false
        for(const l of call.links.values()){
          if(l.pc.connectionState!=='connected')return false
          const rows=[...(await l.pc.getStats()).values()].filter(s=>s.type==='inbound-rtp')
          if(!rows.some(s=>s.kind==='audio'&&s.packetsReceived>3))return false
          if(mode==='video'&&!rows.some(s=>s.kind==='video'&&s.framesDecoded>1))return false
        }
        return true
      },mode,{timeout:40000})))
      for(const p of all){
        const status=await p.evaluate(()=>[call.links.size,!!call.connectedAt,state.callRecords?.find(r=>r.id===call.id)?.result])
        console.log('group progress',mode,all.indexOf(p),status)
        assert.deepEqual(status,[2,true,'Terhubung'])
      }
      await B.locator('#conference-mic').click()
      assert.equal(await B.evaluate(()=>call.stream.getAudioTracks()[0].enabled),false)
      if(mode==='video'){
        await C.locator('#conference-camera').click()
        assert.equal(await C.evaluate(()=>call.stream.getVideoTracks()[0].enabled),false)
      }
      await C.locator('#conference-leave').click()
      await B.waitForFunction(()=>call?.links.size===1)
      await A.locator('#conference-leave').click()
      for(const p of all)await p.waitForFunction(()=>!call&&testPeers.every(pc=>pc.connectionState==='closed'))
      for(const p of all){
        const row=await p.evaluate(()=>state.callRecords[0])
        assert.equal(row.outgoing,p===A)
        assert.equal(row.groupName,group.name)
        assert.equal(row.result,'Terhubung',mode+' user '+all.indexOf(p)+' got '+row.result)
        assert.equal(row.mode,mode)
      }
      console.log('PASS 3-way '+mode+', real inbound RTP on all six links, controls, participant leave and host hangup')
    }
    await A.evaluate(async()=>{
      closeChatRoom()
      const canvas=document.createElement('canvas')
      canvas.width=250;canvas.height=300
      const photo=canvas.toDataURL('image/jpeg')
      state.myPhoto=photo
      const st={id:'thumb-check',pin:state.myPin,author:'Alice',text:'Foto saya',hasImage:true,ts:Date.now()}
      const saved=rpcValue
      try{
        rpcValue=async()=>[{img:photo.split(',')[1]}]
        await storyThumbnail(st)
      }finally{rpcValue=saved}
      stories=[st];renderStatusBar()
    })
    await A.waitForFunction(()=>document.querySelector('.story-preview img')?.naturalWidth===144&&document.querySelector('.story-avatar img')?.naturalWidth===250)
    console.log('PASS photo status thumbnail and profile portrait')
    const ts=Date.now()
    const sample=[1,2,3].map(i=>({id:'read-'+i,ts:ts+i,pin:bob,author:'Bob',text:'story '+i}))
    const render=async n=>A.evaluate(async rows=>{
      const old=rpcValue
      try{rpcValue=async()=>rows;await refreshStories()}finally{rpcValue=old}
      return stories.map(s=>s.seen)
    },sample.slice(0,n))
    const seenRing=()=>A.evaluate(()=>document.querySelectorAll('#status-bar .story-ring')[1].classList.contains('border-slate-600'))
    assert.deepEqual(await render(2),[false,false])
    await A.evaluate(async()=>{await viewStatus(0);closeModal('status-viewer-modal')})
    assert(!await seenRing())
    await A.reload()
    await A.waitForFunction(()=>document.querySelector('#header-pin').textContent==='111111')
    assert.deepEqual(await render(2),[true,false])
    await A.evaluate(async()=>{await viewStatus(1);closeModal('status-viewer-modal')})
    assert(await seenRing())
    await A.reload()
    await A.waitForFunction(()=>document.querySelector('#header-pin').textContent==='111111')
    assert.deepEqual(await render(2),[true,true])
    assert(await seenRing())
    assert.deepEqual(await render(3),[true,true,false])
    assert(!await seenRing())
    assert(await A.evaluate(()=>{
      const original=account.uid
      try{account.uid='different';return !readStoryMarks().size}finally{account.uid=original}
    }))
    assert(await A.evaluate(()=>{
      localStorage.setItem(storyReadKey(),JSON.stringify([['expired',Date.now()-10]]))
      return !readStoryMarks().size&&!localStorage.getItem(storyReadKey())
    }))
    console.log('PASS partial/full story reads survive reload, new story reopens ring, scoped to viewer, expired marks removed')
    assert.deepEqual(errors,[])
  } finally {await browser.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1})

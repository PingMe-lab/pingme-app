// Run after node build.cjs. Two isolated browser profiles with fake media and local ICE.
const assert=require('node:assert/strict')
const {chromium}=require('playwright-core')
const {device,media,groupCalls,alice,bob,errors}=require('./browser.cjs')
const css=require('node:fs').readFileSync('public/app.css','utf8')
async function sendPicture(A,B,label,retry=false){
  const data=await A.evaluate(text=>{
    const canvas=document.createElement('canvas')
    canvas.width=140;canvas.height=80
    const ctx=canvas.getContext('2d')
    ctx.fillStyle='#5cc9cc';ctx.fillRect(0,0,140,80)
    ctx.fillStyle='black';ctx.fillText(text,10,35)
    return canvas.toDataURL().split(',')[1]
  },label)
  const [picker]=await Promise.all([A.waitForEvent('filechooser'),A.click('#call-photo')])
  await picker.setFiles({name:'tes.png',mimeType:'image/png',buffer:Buffer.from(data,'base64')})
  await A.waitForSelector('#confirm-photo:enabled')
  assert.equal(await A.inputValue('#caption'),'')
  assert.match(await A.innerText('#photo-to'),/Bob/)
  await A.fill('#caption',label)
  if(retry){
    await A.evaluate(()=>window.failUpload=true)
    await A.click('#confirm-photo')
    await A.waitForFunction(()=>byId('photo-result').textContent.includes('Unggah foto gagal'))
    assert.equal(await A.inputValue('#caption'),label)
    await A.evaluate(()=>window.failUpload=false)
  }
  await A.click('#confirm-photo')
  await A.waitForSelector('#photo-review',{state:'hidden'})
  assert(await A.isVisible('#call-modal'))
  assert.equal(await A.inputValue('#chat-input'),'Draf tes')
  await B.waitForFunction(text=>currentChat().messages.some(m=>!m.mine&&m.text.includes(text)&&m.cryptoFile),label)
  const received=await B.evaluate(async text=>{
    const m=currentChat().messages.find(m=>!m.mine&&m.text.includes(text))
    const {data}=await client().storage.from(fileBucket).download(m.filePath)
    const file=await P22.reveal(data,m.filePath,m.cryptoFile)
    const img=await createImageBitmap(file)
    return [img.width,img.height,(await asData(file)).split(',')[1]]
  },label)
  assert.deepEqual(received,[140,80,data])
  console.log('PASS received and decoded image with caption',label)
}
async function switchVideo(A,B){
  for(const p of [A,B]){
    await p.waitForSelector('#call-video:enabled')
    await p.evaluate(()=>{window.firstCall=call.id;window.firstMic=call.stream.getAudioTracks()[0]})
  }
  await A.click('#call-video')
  await B.click('#video-cancel')
  await A.waitForFunction(()=>!call.switching)
  for(const p of [A,B])assert(await p.evaluate(()=>!call.stream.getVideoTracks().length&&call.pc.connectionState==='connected'))
  await B.evaluate(()=>{
    navigator.mediaDevices.getUserMedia=async()=>{throw new DOMException('Denied','NotAllowedError')}
  })
  await A.click('#call-video')
  await B.click('#video-accept')
  await A.waitForFunction(()=>!call.switching)
  await B.evaluate(()=>{delete navigator.mediaDevices.getUserMedia})
  await A.click('#call-mute')
  await B.click('#call-video')
  await A.click('#video-accept')
  for(const p of [A,B]){
    await p.waitForFunction(()=>call.mode==='video'&&byId('call-remote-video').videoWidth>0)
    assert(await p.evaluate(()=>call.id===firstCall&&call.stream.getAudioTracks()[0]===firstMic&&testPeers.length===1))
  }
  assert.equal(await A.evaluate(()=>firstMic.enabled),false)
  await A.click('#call-mute')
  await Promise.all([media(A,'video'),media(B,'video')])
  await sendPicture(A,B,'Video aktif')
  await A.click('#call-voice')
  for(const p of [A,B]){
    await p.waitForFunction(()=>call.mode==='voice'&&!call.switching)
    assert(await p.evaluate(()=>call.id===firstCall&&!call.stream.getVideoTracks().length&&firstMic.readyState==='live'&&!byId('call-remote-audio').paused))
  }
  console.log('PASS reject, camera denial, upgrade both streams, mute preserved and back to voice')
}
async function main(){
  const browser=await chromium.launch({channel:'chrome',args:[
    '--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream',
    '--autoplay-policy=no-user-gesture-required','--disable-background-timer-throttling'
  ]})
  try{
    const A=await device(browser,alice,css), B=await device(browser,bob,css)
    for(const [p,pin,name] of [[A,bob,'Bob'],[B,alice,'Alice']]){
      p.setDefaultTimeout(12000)
      assert(await p.evaluate(()=>prepareNewAccount()))
      await p.evaluate(({pin,name})=>{
        const photo=name==='Bob'?document.createElement('canvas').toDataURL():''
        state.contacts.push({pin,name,photo,unread:0,messages:[]})
        openChatRoom(pin,false)
      },{pin,name})
    }
    await A.evaluate(()=>{
      window.routes=[]
      window.pmCallAudio=mode=>{routes.push(mode);pmCallRoute?.(mode==='voice'?'ear':mode)}
    })
    for(const mode of ['voice','video']){
      await A.click('[onclick="startCall(\''+mode+'\')"]')
      await B.waitForSelector('#incoming-call-banner')
      assert(await B.evaluate(()=>!call.stream))
      assert(!await A.isVisible('#call-duration'))
      await B.locator('#incoming-call-banner button').first().click()
      await Promise.all([media(A,mode),media(B,mode)])
      console.log('PASS two-way inbound RTP',mode)
      if(mode==='voice'){
        await A.waitForFunction(()=>byId('call-duration').textContent>='00:01'&&!byId('call-duration').hidden)
        await A.waitForSelector('#voice-avatar img')
        await A.waitForSelector('#call-video:enabled')
        assert(await B.isDisabled('#voice-avatar'))
        assert(await B.isEnabled('#call-photo'))
        assert.equal(await B.innerText('#voice-avatar'),'AL')
        assert(await B.isVisible('#call-system'))
        assert(!await B.isVisible('#call-output'))
        for(const [width,height] of [[320,568],[640,360],[390,844]]){
          await A.setViewportSize({width,height})
          const boxes=await A.locator('#call-panel > :visible').evaluateAll(els=>els.map(el=>el.getBoundingClientRect().toJSON()))
          assert.equal(boxes.length,6)
          assert(boxes.every(b=>b.x>=0&&b.right<=width&&b.y>=0&&b.bottom<=height&&b.height>=44),JSON.stringify(boxes))
          assert.equal(boxes[0].y,boxes[2].y)
          assert(boxes[3].y>boxes[2].y)
        }
        await A.click('#voice-avatar')
        assert(await A.isVisible('#lightbox-img'))
        await A.keyboard.press('Escape')
        assert(!await A.isVisible('#image-viewer-modal'))
        for(const route of ['speaker','ear','system']){
          await A.selectOption('#call-output',route)
          assert.equal(await A.inputValue('#call-output'),route)
        }
        for(const enabled of [false,true]){
          await A.click('#call-mute')
          assert.equal(await A.evaluate(()=>call.stream.getAudioTracks()[0].enabled),enabled)
          assert.equal(await A.getAttribute('#call-mute','aria-pressed'),String(!enabled))
        }
        for(const p of [A,B]){
          await p.click('#call-chat')
          await p.fill('#chat-input','Draf tes')
          assert.equal(await p.evaluate(()=>currentChat().pin===call.peer&&call.pc.connectionState==='connected'&&!byId('call-remote-audio').paused),true)
          await p.click('#call-return')
          assert(await p.isVisible('#call-modal'))
          assert.equal(await p.inputValue('#chat-input'),'Draf tes')
        }
        await sendPicture(A,B,'Telepon aktif',true)
        await switchVideo(A,B)
        await A.click('#call-chat')
        console.log('PASS layout, avatar, duration, audio controls, chat and return')
      }else{
        assert.equal(await A.locator('#call-panel .voice-only:visible').count(),0)
        assert(await A.isVisible('#call-remote-video'))
      }
      await B.click('#call-end')
      for(const p of [A,B]){
        await p.waitForFunction(()=>!call&&testPeers.at(-1).connectionState==='closed')
        assert(!await p.isVisible('#call-return'))
        assert(!await p.isVisible('#call-duration'))
        assert(!await p.isVisible('#call-modal'))
      }
      assert.equal(await A.evaluate(()=>routes.at(-1)),'stop')
    }
    await A.evaluate(()=>startCall('voice'))
    await B.locator('#incoming-call-banner button').last().click()
    await A.waitForFunction(()=>!call)
    assert(!await A.isVisible('#call-modal'))
    console.log('PASS remote hangup, cleanup and rejection')
    await groupCalls(browser,A,B)
    assert.deepEqual(errors,[])
  }finally{await browser.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1})

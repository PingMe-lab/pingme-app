// Run after node build.cjs. Two isolated browser profiles with fake media and local ICE.
const assert=require('node:assert/strict')
const {chromium}=require('playwright-core')
const {device,media,groupCalls,alice,bob,errors}=require('./browser.cjs')
const css=require('node:fs').readFileSync('public/app.css','utf8')
async function main(){
  const browser=await chromium.launch({channel:'chrome',args:[
    '--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream',
    '--autoplay-policy=no-user-gesture-required','--disable-background-timer-throttling'
  ]})
  try{
    const A=await device(browser,alice,css), B=await device(browser,bob,css)
    for(const [p,pin,name] of [[A,bob,'Bob'],[B,alice,'Alice']]){
      p.setDefaultTimeout(12000)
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
        assert(await A.isDisabled('#call-panel .voice-only[title]'))
        assert(await B.isDisabled('#call-photo'))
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
        await A.click('#call-photo')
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

// Two independent Chrome profiles. Real browser WebRTC, synthetic devices,
// local-only ICE, simulated Auth/REST. Network requests are intercepted.
const { chromium } = require('playwright-core')
const fs = require('node:fs')
const assert = require('node:assert/strict')
const html = fs.readFileSync('index.html','utf8')
const messages = [], errors = []
const alice = 'PM-111111111111', bob = 'PM-222222222222'
async function device(browser,pin) {
  const ctx = await browser.newContext({serviceWorkers:'block',viewport:{width:390,height:844}})
  await ctx.route('**/*', route => {
    const req = route.request()
    const u = new URL(req.url())
    if (u.href === 'https://pingme.test/') return route.fulfill({contentType:'text/html',body:html})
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
      auth:{getUser:async()=>({data:{user}}),onAuthStateChange(){},
        getSession:async()=>({data:{session:{user,access_token:'fake-'+pin}}})},
      from:()=>({select:()=>({eq:()=>({maybeSingle:async()=>({data:{pin}})})})})
    })}
    window.testVibrations=[]
    Object.defineProperty(navigator,'vibrate',{value:pattern=>{testVibrations.push(pattern);return true}})
    window.testPeers=[]
    window.RTCPeerConnection=class extends RTCPeerConnection {
      constructor(){super({iceServers:[]});window.testPeers.push(this)}
    }
  },pin)
  const p=await ctx.newPage()
  p.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
  await p.goto('https://pingme.test/')
  await p.addStyleTag({content:'.hidden{display:none!important}'})
  await p.waitForFunction(pin=>document.querySelector('#header-pin').textContent===pin,pin)
  return p
}
async function media(page,mode){
  await page.waitForFunction(async mode=>{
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
    await A.locator('[onclick="sendPingAlert()"]').click()
    await B.waitForFunction(()=>window.testVibrations.length===1)
    assert.deepEqual(await B.evaluate(()=>testVibrations),[[220,110,220]])
    assert.equal(await A.evaluate(()=>testVibrations.length),0)
    console.log('PASS PING vibrates only on recipient')
    for (const mode of ['voice','video']){
      await A.locator('[onclick="startCall(\''+mode+'\')"]').click()
      await B.locator('#incoming-call-banner button').first().click()
      await Promise.all([media(A,mode),media(B,mode)])
      console.log('PASS two-way '+mode+' inbound RTP')
      await B.locator('#call-modal [onclick="rejectOrEndCall()"]').click()
      for(const p of [A,B]) await p.waitForFunction(()=>testPeers.at(-1).connectionState==='closed')
    }
    assert.deepEqual(errors,[])
  } finally {await browser.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1})

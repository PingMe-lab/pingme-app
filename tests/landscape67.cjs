// Android WebView layout in an isolated touch browser. Resize for rotation and
// adjustResize keyboard geometry. All accounts, messages and status data are fixtures.
const assert=require('node:assert/strict')
const {chromium}=require('playwright-core')
const {device,alice,bob,errors}=require('./browser.cjs')
const css=require('node:fs').readFileSync('public/app.css','utf8')
const userAgent='Mozilla/5.0 (Linux; Android 14; Phone; wv) AppleWebKit/537.36 Version/4.0 Chrome/130.0.0.0 Mobile Safari/537.36 PingMeAndroid/23.0.18 (23019)'
async function run(){
  const browser=await chromium.launch({channel:'chrome'})
  try{
    const a=await device(browser,alice,css,{userAgent,isMobile:true,hasTouch:true,deviceScaleFactor:2.33})
    a.setDefaultTimeout(12000)
    const size=(width,height)=>a.setViewportSize({width,height})
    const tab=t=>a.tap('[data-tab="'+t+'"]')
    const back=async()=>assert(await a.evaluate(()=>window.pmAndroidBack()))
    const fits=async selector=>assert(await a.evaluate(selector=>{
      const el=document.querySelector(selector),rect=el.getBoundingClientRect()
      return rect.left>=-1&&rect.top>=-1&&rect.right<=innerWidth+1&&rect.bottom<=innerHeight+1&&rect.width>1&&rect.height>1
    },selector),selector)
    await a.evaluate(async pin=>{
      await prepareNewAccount()
      state.myName='Pengguna dengan nama panjang'
      const api=client(),rpc=api.rpc.bind(api)
      api.rpc=(name,args)=>args?.op==='count'?Promise.resolve({data:0}):rpc(name,args)
      await checkHelp();await warningCount()
      quickReady=true;quickStep='';rememberQuick('yes');drawQuick()
      state.contacts=Array.from({length:18},(_,i)=>({
        name:i?'Teman '+i:'Dina',pin:i?'PM-'+String(400000000000+i):pin,
        contactPin:String(400000+i),messages:[{text:'Kabar '+i,sentAt:Date.now()-i*60000}],unread:i===0?1:0
      }))
      stories=state.contacts.map((c,i)=>({pin:c.pin,id:i+1,author:c.name,text:'Kabar hari ini',ts:Date.now()-i*60000}))
      state.appearance={size:'sedang',theme:'laut'}
      applyLook();renderHeader();renderStatusBar();renderChatList();updateAppBadgeCount()
    },bob)
    const portrait=async()=>{
      assert(await a.evaluate(()=>document.documentElement.classList.contains('pm-android')&&
        document.querySelector('nav').getBoundingClientRect().bottom===innerHeight&&
        byId('home-status').getBoundingClientRect().bottom<=byId('search-chat').getBoundingClientRect().top))
    }
    await portrait()
    for(const [width,height,font] of [[540,300,'besar'],[640,320,'besar'],[1024,600,'kecil'],[810,361,'sedang']]){
      await size(width,height)
      await a.evaluate(font=>{state.appearance.size=font;applyLook()},font)
      for(const selector of ['#app-shell>header','nav [data-tab=privasi]','#home-status','#status-bar','#chat-list','#search-chat'])await fits(selector)
      const geometry=await a.evaluate(()=>{
        const box=s=>document.querySelector(s).getBoundingClientRect()
        const nav=box('nav'),left=box('#home-status'),right=box('#chat-list')
        const rows=[...document.querySelectorAll('#status-bar button')].map(b=>b.getBoundingClientRect())
        return {
          left:nav.width<=96&&nav.height>nav.width&&nav.right<=left.left+1,
          right:left.right<=right.left+1&&Math.abs(right.right-innerWidth)<1&&right.top<65,
          full:byId('app-shell').clientWidth===innerWidth&&document.documentElement.scrollWidth<=innerWidth,
          separate:rows.every((r,i)=>rows.slice(0,i).every(prev=>prev.right<=r.left||prev.bottom<=r.top)),
          fits:['#contact-pane','#status-bar','nav','header'].every(s=>document.querySelector(s).scrollWidth<=document.querySelector(s).clientWidth+1),
          rows:[...document.querySelectorAll('[data-chat]')].filter(el=>el.getBoundingClientRect().bottom<=innerHeight+1).length
        }
      })
      assert(geometry.left&&geometry.right&&geometry.full&&geometry.separate&&geometry.fits,JSON.stringify({width,geometry}))
      assert(geometry.rows>=(width===810?5:3),JSON.stringify({width,geometry}))
    }
    assert(await a.evaluate(()=>{
      byId('status-bar').scrollTop=500
      return byId('status-bar').scrollTop>0&&byId('chat-list').scrollTop===0
    }))
    console.log('PASS Android rotation, independent status and contact scrolling, five rows at 810 x 361')
    await a.tap('header button:has-text("QR")')
    await fits('#qr-canvas-box')
    await fits('#qr-modal button:last-child')
    await a.tap('#qr-modal button:has-text("Tutup")')
    await a.tap('header button:has-text("Bantuan")')
    await a.fill('#ai-prompt-input','APK landscape bagaimana?')
    await a.press('#ai-prompt-input','Enter')
    assert.match(await a.innerText('#ai-chat-box'),/kiri.*tengah.*kanan.*layar penuh/)
    await a.tap('#ai-modal button:has-text("✕")')
    await a.tap('.contact-tools button:has-text("Grup")')
    await fits('#new-group-modal>div')
    await a.tap('#new-group-modal button:has-text("✕")')
    await a.tap('#home-status button:has-text("Buat Status")')
    await fits('#status-creator-modal>div')
    await a.tap('#status-creator-modal button:has-text("✕")')
    for(const name of ['etalase','kanal','pintasan','privasi']){
      await tab(name)
      await fits('#tab-'+name)
      assert(!await a.isVisible('#home-status'))
      if(name==='pintasan')await fits('#refresh-rooms')
      await back()
    }
    console.log('PASS QR, help, new group, status, other tabs and Android Back')
    await a.fill('#search-chat','Dina')
    await size(810,165)
    await fits('#search-chat')
    await a.waitForFunction(()=>document.querySelectorAll('[data-chat]').length===1)
    await fits('[data-chat]')
    await size(810,361)
    await a.tap('[data-chat]')
    assert(!await a.isVisible('nav'))
    assert.equal(await a.innerText('#room-title'),'Dina')
    assert(await a.evaluate(()=>byId('chat-room-view').clientWidth===innerWidth))
    await a.tap('#composer button:first-child')
    await fits('#choose-location')
    await fits('#send-chat')
    await a.tap('#composer button:first-child')
    await a.fill('#chat-input','Draf\ndua baris')
    for(const [w,h] of [[810,160],[390,265],[390,844],[810,361]]){
      await size(w,h)
      await fits('#chat-input')
      await fits('#send-chat')
      assert.equal(await a.inputValue('#chat-input'),'Draf\ndua baris')
    }
    await back()
    assert.equal(await a.inputValue('#search-chat'),'Dina')
    await size(390,844)
    await portrait()
    await a.tap('[data-chat]')
    assert.equal(await a.inputValue('#chat-input'),'Draf\ndua baris')
    assert.deepEqual(errors,[])
    console.log('PASS chat, attachments and draft through multiple rotations and keyboard-sized viewports')
  }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})

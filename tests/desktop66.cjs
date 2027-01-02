// Two isolated accounts. No external chat, profile or location data is used.
const {chromium}=require('playwright-core')
const {device,alice,bob,errors}=require('./browser.cjs')
const assert=require('node:assert/strict')
const css=require('node:fs').readFileSync('public/app.css','utf8')
async function run(){
  const browser=await chromium.launch({channel:'chrome'})
  try{
    const A=await device(browser,alice,css),B=await device(browser,bob,css)
    for(const [page,pin] of [[A,bob],[B,alice]]){
      page.setDefaultTimeout(13000)
      assert(await page.evaluate(()=>prepareNewAccount()))
      await page.evaluate(pin=>{
        state.contacts.push({pin,name:'Dina',messages:[],unread:0})
        renderChatList()
      },pin)
    }
    await A.bringToFront()
    await A.route('**/pingme-192.png',r=>r.fulfill({path:'public/pingme-192.png',contentType:'image/png'}))
    await A.evaluate(pin=>{
      state.groups.push({id:'keluarga',name:'Keluarga',members:[state.myPin,pin],admins:[state.myPin],shared:true,rev:1,unread:0,messages:[]})
      state.myName='Nama Pengguna Panjang'
      renderHeader();renderChatList()
    },bob)
    const tab=name=>A.click('nav [data-tab="'+name+'"]')
    const contact=pin=>A.locator('[data-chat="'+pin+'"]')
    const visible=selector=>A.isVisible(selector)
    async function columns(center){
      const layout=await A.evaluate(selector=>{
        const bounds=s=>document.querySelector(s).getBoundingClientRect()
        const nav=bounds('#app-shell>nav'),mid=bounds(selector),side=bounds('#tab-chats'),profile=bounds('#app-shell>header')
        const fits=['#app-shell>nav','#app-shell>header','#tab-chats',selector].every(s=>{
          const box=document.querySelector(s)
          return box.clientWidth&&box.scrollWidth<=box.clientWidth+1
        })
        return {left:nav.width>=90&&nav.left===0&&nav.height>nav.width,mid:mid.width>=480&&mid.height>0&&mid.left>=nav.right-.5,
          right:side.left>=mid.right-.5&&side.right===innerWidth&&profile.left===side.left&&side.top===profile.bottom,
          fits:fits&&document.documentElement.scrollWidth<=innerWidth}
      },center)
      assert.deepEqual(layout,{left:true,mid:true,right:true,fits:true},center+' '+JSON.stringify(layout))
      assert(await visible('#search-chat')&&await visible('#status-bar'))
    }
    await A.setViewportSize({width:1366,height:688})
    await columns('#room-idle')
    await A.waitForFunction(()=>document.querySelector('.desktop-brand img').naturalWidth>0)
    await contact(bob).click()
    await columns('#chat-room-view')
    assert(!await visible('#room-idle'))
    assert.equal(await contact(bob).getAttribute('aria-current'),'true')
    await A.fill('#chat-input','Pesan untuk Dina')
    await A.click('#composer button:first-child')
    await contact('keluarga').click()
    assert.equal(await A.innerText('#room-title'),'Keluarga')
    assert.equal(await A.inputValue('#chat-input'),'')
    assert(!await visible('#attach-drawer'))
    await A.fill('#chat-input','Draf untuk keluarga')
    await A.fill('#search-chat','Dina')
    await contact('keluarga').waitFor({state:'detached'})
    await contact(bob).press('Enter')
    assert.equal(await A.inputValue('#chat-input'),'Pesan untuk Dina')
    await A.click('#send-chat')
    await A.fill('#search-chat','')
    await contact('keluarga').click()
    assert.equal(await A.inputValue('#chat-input'),'Draf untuk keluarga')
    await B.waitForFunction(()=>state.contacts[0].messages.some(m=>m.encrypted&&m.text==='Pesan untuk Dina'))
    assert.equal(await A.evaluate(()=>state.groups[0].messages.length),0)
    console.log('PASS three columns, search, keyboard, independent drafts and encrypted private delivery')
    for(const [width,height,size] of [[960,600,'besar'],[1920,1080,'kecil'],[1280,720,'sedang']]){
      await A.setViewportSize({width,height})
      await A.evaluate(size=>{state.appearance={size,theme:'laut'};applyLook()},size)
      await columns('#chat-room-view')
      assert(await A.evaluate(()=>byId('send-chat').getBoundingClientRect().bottom<=innerHeight))
    }
    await A.setViewportSize({width:390,height:844})
    assert(!await visible('#app-shell>nav')&&!await visible('#app-shell>header'))
    assert(await visible('#chat-input'))
    await A.setViewportSize({width:1366,height:688})
    await columns('#chat-room-view')
    assert.equal(await A.inputValue('#chat-input'),'Draf untuk keluarga')
    await A.evaluate(()=>document.documentElement.classList.add('pm-android'))
    assert(!await visible('#app-shell>nav'))
    assert(await A.evaluate(()=>byId('chat-room-view').clientWidth===innerWidth))
    await A.evaluate(()=>document.documentElement.classList.remove('pm-android'))
    await A.keyboard.press('Escape')
    await A.waitForSelector('#room-idle')
    await A.waitForFunction(()=>!returningFromRoom)
    assert.equal(await A.locator('[data-chat][aria-current=true]').count(),0)
    for(const t of ['etalase','kanal','pintasan','privasi']){
      await tab(t)
      await columns('#tab-'+t)
      assert(!await visible('#room-idle'))
    }
    await contact('keluarga').click()
    assert(await visible('#chat-room-view')&&!await visible('#tab-privasi'))
    assert.equal(await A.inputValue('#chat-input'),'Draf untuk keluarga')
    assert.equal(await A.getAttribute('nav [aria-current=page]','data-tab'),'chats')
    await tab('privasi')
    await A.click('#pingme-about summary')
    await A.evaluate(()=>byId('pingme-about').scrollIntoView({block:'center'}))
    assert(await A.evaluate(()=>{
      const panel=byId('tab-privasi').getBoundingClientRect(),tabs=byId('prefs-nav').getBoundingClientRect()
      return tabs.top-panel.top<=16.5&&byId('about-creator').getBoundingClientRect().top>=tabs.bottom
    }))
    const about=await A.innerText('#about-creator')
    assert.match(about,/Encep Yuyus Syamsul Firdaus, Sarjana Sosial Islam \(S\.Sos\.I\).*12 Desember 2026 di Garut, Jawa Barat, Indonesia/)
    assert.match(about,/Tim Q'DD \(Q'yuz Digital Developer\).*teknologi ChatGPT/)
    await A.click('header button:has-text("Bantuan")')
    async function ask(q){
      await A.fill('#ai-prompt-input',q)
      await A.press('#ai-prompt-input','Enter')
      return A.locator('#ai-chat-box>p').last().innerText()
    }
    for(const q of ['Siapa pendiri PingMe?','Kapan?','Di mana lokasi pendirian PingMe?', "Siapa Tim Q'DD?"])assert.equal(await ask(q),about)
    assert.match(await ask('Bagaimana tampilan web di laptop?'),/kiri.*tengah.*kanan/)
    await A.evaluate(()=>closeModal('ai-modal'))
    await tab('chats')
    await A.setViewportSize({width:959,height:700})
    assert(!await visible('#room-idle'))
    assert(await A.evaluate(()=>document.querySelector('nav').getBoundingClientRect().bottom===innerHeight))
    assert.deepEqual(errors,[])
    console.log('PASS wide web, Android fallback, resizing, all tabs, About and assistant')
  }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})

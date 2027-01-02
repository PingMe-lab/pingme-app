// Isolated accounts, genuine P22 encryption and a simulated inbox. No real messages.
const {chromium}=require('playwright-core')
const {device,alice,bob,errors}=require('./browser.cjs')
const assert=require('node:assert/strict')
const css=require('node:fs').readFileSync('public/app.css','utf8')
const html=require('node:fs').readFileSync('index.html','utf8')
async function guide(){
  const ctx={account:null,window:{},deskFAQ:[],URL,byId:()=>({textContent:'PingMe v23.8.67',getAttribute:()=>'/PingMe-23.0.18.apk'})}
  require('node:vm').runInNewContext(html.slice(html.indexOf('function initGuide()'),html.indexOf('function renderHeader()')),ctx)
  const ask=(q,topic)=>ctx.guideAnswer(q,topic).text
  for(const [q,re] of [
    ['Cara ganti tema?',/Warna tema/],['pitur baru cara ganti tema',/Rimba/],['mengubah temanya di mana?',/Tampilan dan ukuran tulisan/],
    ['Ganti wallpaper chat',/Pilih gambar latar chat/],['Bagaimana memperbesar tulisan?',/Kecil, Sedang/],
    ['Bot otomatis PIN ada di kanal?',/Pengaturan → Bot Otomatis PIN/],['balasan otomatis tidak jalan',/sekali per menit/],
    ['cara tempel gambar',/Ctrl\+V/],['edit gambar sebelum dikirim',/Selesai/],['Cara pindah ke video saat telepon',/Terima/],
    ['mengapa terhubung lewat Turnix',/server penerus/],['Buat baris baru',/Enter/],['Lokasi grup',/Buka peta grup/],
    ['grup apakah anggota baru melihat pesan lama',/terakhir bergabung/],['apa yang baru',/Bot Otomatis PIN/],
    ['cara menambah teman',/PIN/],['cara pindah hp',/Pindah dari perangkat aktif/]
  ])assert.match(ask(q),re,q)
  assert.match(ask('kalau pakai foto sendiri?', 'tampilan'),/gambar latar chat/)
  assert.match(ask('kalau layar terkunci?', 'lokasi-grup'),/menghentikan berbagi di grup/)
  console.log('PASS assistant feature questions, follow-up, PIN and transfer routing')
}
async function run(){
  await guide()
  const browser=await chromium.launch({channel:'chrome'})
  try{
    const A=await device(browser,alice,css),B=await device(browser,bob,css)
    for(const [p,pin] of [[A,bob],[B,alice]]){
      p.setDefaultTimeout(14000)
      assert(await p.evaluate(()=>prepareNewAccount()))
      await p.evaluate(peer=>{
        state.contacts.push({pin:peer,name:'Teman',messages:[],unread:0})
        const api=client(),rpc=api.rpc.bind(api)
        api.rpc=async(name,args)=>name==='pingme_blocks'?{data:!!window.blocked}:rpc(name,args)
      },pin)
    }
    await A.evaluate(pin=>openChatRoom(pin,false),bob)
    await B.setViewportSize({width:320,height:640})
    assert.equal(await B.locator('#tab-kanal #bot-toggle').count(),0)
    assert.equal(await B.locator('#settings-body #bot-toggle').count(),1)
    async function ask(q){
      await B.click('header button:has-text("Bantuan")')
      await B.fill('#ai-prompt-input',q)
      await B.press('#ai-prompt-input','Enter')
      return B.locator('#ai-chat-box>p').last()
    }
    const theme=await ask('cara ganti tema')
    assert.match(await theme.textContent(),/Warna tema/)
    await theme.locator('button').click()
    await B.waitForSelector('#settings-body #appearance[open]')
    const bot=await ask('Bot otomatis PIN di mana?')
    await bot.locator('button').click()
    await B.waitForSelector('#settings-body #bot-settings[open]')
    assert(!await B.isChecked('#bot-toggle'))
    await B.fill('#bot-test','HALO')
    assert.match(await B.innerText('#bot-result'),/Halo! Terima kasih/)
    await B.click('#bot-add')
    await B.fill('#bot-keyword','JAM  BUKA')
    await B.fill('#bot-reply','Setiap hari')
    await B.click('#new-bot-modal [type=submit]')
    await B.click('#bot-list button:text-is("Edit")')
    await B.fill('#bot-reply','Setiap hari pukul 08.00')
    await B.click('#new-bot-modal [type=submit]')
    await B.fill('#bot-test','Jam buka kapan?')
    assert.match(await B.innerText('#bot-result'),/Tidak ada aturan/)
    await B.fill('#bot-test',' jam buka ')
    assert.match(await B.innerText('#bot-result'),/08.00/)
    assert.equal(await B.evaluate(()=>state.contacts[0].messages.length),0)
    await B.check('#bot-toggle')
    assert.equal(await B.innerText('#bot-status'),'Aktif')
    assert(await B.evaluate(()=>byId('bot-settings').scrollWidth<=byId('bot-settings').clientWidth))
    if(process.env.PM_SHOTS)await B.screenshot({path:'/tmp/bot64.png'})
    console.log('PASS real assistant navigation and local rule preview, add, edit and activation at 320px')
    const posts=[]
    B.on('request',req=>{
      if(req.method()==='POST'&&new URL(req.url()).pathname==='/rest/v1/pingme_inbox')posts.push(req.postDataJSON())
    })
    await A.evaluate(()=>{
      state.bots=[{keyword:'🤖 setiap hari pukul 08.00',reply:'loop'}]
      toggleBot({checked:true})
    })
    async function send(text){
      await A.fill('#chat-input',text)
      await A.click('#send-chat')
      await B.waitForFunction(text=>state.contacts[0].messages.some(m=>!m.mine&&m.encrypted&&m.text===text),text)
    }
    await send('Jam   Buka')
    await A.waitForFunction(()=>currentChat().messages.some(m=>!m.mine&&m.bot&&m.encrypted&&m.text==='🤖 Setiap hari pukul 08.00'))
    const outgoing=posts.filter(row=>row.text.startsWith('P22.{'))
    assert.equal(outgoing.length,1)
    assert.equal(outgoing[0].extra_html,null)
    assert(!JSON.stringify(posts).includes('Setiap hari'))
    await send('HALO')
    await B.waitForFunction(()=>!botBusy.has(state.contacts[0]))
    assert.equal(await B.evaluate(()=>state.contacts[0].messages.filter(m=>m.mine).length),1)
    assert.equal(await A.evaluate(()=>currentChat().messages.filter(m=>m.bot).length),1)
    console.log('PASS encrypted private keyword, protected reply, loop prevention and per-contact cooldown')
    await B.evaluate(()=>{state.contacts[0].botLast=0;window.blocked=true})
    await send('HaLo')
    await B.waitForFunction(()=>!botBusy.has(state.contacts[0]))
    assert.equal(await B.evaluate(()=>state.contacts[0].botLast),0)
    await B.evaluate(()=>{window.blocked=false;window.originalSeal=P22.seal;P22.seal=async()=>null})
    await send('halO')
    await B.waitForFunction(()=>!botBusy.has(state.contacts[0]))
    assert.equal(await B.evaluate(()=>state.contacts[0].botLast),0)
    assert(!JSON.stringify(posts).includes('Terima kasih'))
    await B.evaluate(()=>{P22.seal=originalSeal})
    await send('hAlo')
    await A.waitForFunction(()=>currentChat().messages.some(m=>m.bot&&m.encrypted&&m.text.includes('Terima kasih')))
    await B.uncheck('#bot-toggle')
    await B.evaluate(()=>state.contacts[0].botLast=0)
    await send('halO!')
    await send('Jam Buka')
    assert.equal(await B.evaluate(()=>state.contacts[0].messages.filter(m=>m.mine).length),2)
    console.log('PASS blocked contact, no plaintext fallback, recovery after failed encryption and toggle off')
    await B.evaluate(()=>historyWrite)
    await B.reload()
    await B.waitForFunction(()=>document.querySelector('#bot-list')?.textContent.includes('08.00'))
    assert(!await B.isChecked('#bot-toggle'))
    assert.deepEqual(errors,[])
    console.log('PASS saved settings and rules after reload')
  }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})

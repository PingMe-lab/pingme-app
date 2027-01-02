// Real UI and encryption in two isolated browsers. Network, GPS and group RPC are fixtures.
const assert=require('node:assert/strict')
const {chromium}=require('playwright-core')
const {device,alice,bob,errors}=require('./browser.cjs')
const css=require('node:fs').readFileSync('public/app.css','utf8')
const room={id:'ff226017-9c53-493a-b9e5-aac168ad5cdd',name:'Keluarga',members:[alice,bob],admins:[alice],creator:alice,numbers:{[alice]:'111111',[bob]:'222222'},shared:true,messages:[],rev:1,unread:0}
async function run(){
 const browser=await chromium.launch({channel:'chrome'})
 try{
  const A=await device(browser,alice,css), B=await device(browser,bob,css)
  for(const [p,pin] of [[A,bob],[B,alice]]){
    p.setDefaultTimeout(12000)
    assert(await p.evaluate(()=>prepareNewAccount()))
    await p.evaluate(pin=>{
      state.contacts.push({pin,name:'Teman',unread:0,messages:[]})
      openChatRoom(pin,false)
    },pin)
  }
  await A.bringToFront()
  async function multiline(first){
    await A.fill('#chat-input',first)
    await A.press('#chat-input','Enter')
    await A.keyboard.type('Baris kedua')
    assert.equal(await A.inputValue('#chat-input'),first+'\nBaris kedua')
    assert.equal(await A.evaluate(()=>currentChat().messages.length),0)
    await A.click('#send-chat')
    await A.waitForSelector('.message-bubble span br',{state:'attached'})
  }
  await multiline('Baris pertama')
  await B.waitForFunction(()=>currentChat().messages.some(m=>m.encrypted&&m.text==='Baris pertama\nBaris kedua'))
  console.log('PASS Enter inserts a newline and only Kirim sends both lines to the recipient')
  await A.setViewportSize({width:320,height:640})
  await A.evaluate(()=>switchTab('privasi'))
  await A.click('#settings-tab')
  await A.click('#appearance summary')
  for(const [size,pixels] of [['kecil',14],['sedang',16],['besar',22]]){
    await A.click('#appearance [data-size='+size+']')
    assert.equal(await A.evaluate(()=>getComputedStyle(byId('chat-input')).fontSize),pixels+'px')
    assert.equal(await A.evaluate(()=>getComputedStyle(byId('theme-preview')).fontSize),pixels+'px')
  }
  const colors=new Set()
  for(const theme of ['rimba','senja','pingme','laut']){
    await A.click('#appearance [data-theme='+theme+']')
    colors.add(await A.evaluate(()=>getComputedStyle(byId('room-head')).backgroundColor))
  }
  assert.equal(colors.size,4)
  const image=await A.evaluate(()=>{
    const c=document.createElement('canvas');c.width=130;c.height=300
    const ctx=c.getContext('2d');ctx.fillStyle='#287a89';ctx.fillRect(0,0,130,300)
    return c.toDataURL().split(',')[1]
  })
  await A.setInputFiles('#wallpaper-file',{name:'local.png',mimeType:'image/png',buffer:Buffer.from(image,'base64')})
  await A.waitForSelector('#remove-wallpaper:visible')
  assert(await A.evaluate(()=>byId('appearance').scrollWidth<=byId('appearance').clientWidth))
  await A.evaluate(()=>{byId('tab-privasi').scrollTop=0})
  assert(await A.evaluate(()=>byId('header-name').clientWidth>=110))
  if(process.env.PM_SHOTS)await A.screenshot({path:'/tmp/look62.png'})
  await A.evaluate(()=>historyWrite)
  await A.reload()
  await A.waitForSelector('#app-shell.has-wallpaper[data-theme=laut][data-size=besar]')
  assert(await A.evaluate(()=>getComputedStyle(byId('chat-messages')).backgroundImage.includes('data:image/jpeg')))
  // An admin with several notices must be able to scroll to the first conversation.
  assert(await A.evaluate(()=>byId('chat-list').clientHeight>=150&&byId('tab-chats').scrollWidth<=byId('tab-chats').clientWidth))
  if(process.env.PM_SHOTS)await A.screenshot({path:'/tmp/list62.png'})
  await A.click('[data-chat="'+bob+'"]')
  assert.equal(await A.evaluate(()=>getComputedStyle(document.querySelector('.message-bubble')).fontSize),'22px')
  await A.fill('#chat-input','Satu\nDua\nTiga')
  assert(await A.evaluate(()=>byId('composer').scrollWidth<=byId('composer').clientWidth&&byId('chat-input').clientHeight>=80))
  if(process.env.PM_SHOTS)await A.screenshot({path:'/tmp/chat62.png'})
  await A.evaluate(()=>switchTab('privasi'))
  await A.click('#settings-tab')
  await A.click('#appearance summary')
  await A.click('#remove-wallpaper')
  await A.waitForSelector('#remove-wallpaper',{state:'hidden'})
  assert(await A.evaluate(()=>!getComputedStyle(byId('chat-messages')).backgroundImage.includes('data:')))
  console.log('PASS sizes, themes, local photo, reload, removal and 320px screen')
  await A.evaluate(group=>{
    switchTab('chats')
    const api=client(),base=api.rpc.bind(api)
    window.posts=[]
    window.afterPost=0
    api.rpc=async(name,args)=>{
      if(name==='pingme_secure'&&args.data?.room===group.id){
        const r=await testKeys('status',{peer:group.members[1]})
        return {data:{...r,target:group.id}}
      }
      if(name==='pingme_chat'&&args.op==='post'){
        const n=posts.length+1
        posts.push({id:n,rev:n+1,author:state.myPin,body:args.data.text,sent:new Date().toISOString()})
        return {data:true}
      }
      if(name==='pingme_chat'&&args.op==='sync'){
        return {data:[{...group,rev:posts.length+1,title:'Keluarga',after_post:afterPost,quote_after:afterPost,posts}]}
      }
      return base(name,args)
    }
    state.groups=[structuredClone(group)]
    openChatRoom(group.id,true)
    Object.defineProperty(navigator,'geolocation',{value:{getCurrentPosition:ok=>ok({coords:{latitude:-6.1,longitude:107.27,accuracy:12},timestamp:Date.now()})}})
  },room)
  await multiline('Halo grup')
  async function preview(){
    await A.click('#composer button:first-child')
    await A.click('#choose-location')
    await A.waitForSelector('#jaga-send:enabled')
    assert.match(await A.innerText('#jaga-to'),/Keluarga · 2 anggota/)
    assert.equal(await A.isVisible('#jaga-mode'),false)
  }
  await preview()
  assert.equal(await A.evaluate(()=>posts.length),1)
  await A.click('#jaga-send')
  await A.waitForSelector('#jaga',{state:'hidden'})
  const posted=await A.evaluate(()=>posts.map(p=>p.body))
  assert.equal(posted.length,2)
  assert(posted.every(w=>w.startsWith('P22.{')&&!w.includes('107.27')))
  const received=await B.evaluate(async({posted,room})=>Promise.all(posted.map((w,i)=>P22.read(w,room.creator,room.id,i+1))),{posted,room})
  assert.equal(received[0].text,'Halo grup\nBaris kedua')
  assert.match(received[1].text,/maps[?]q=-6.10000,107.27000/)
  assert(!received[1].jaga)
  await preview()
  await A.click('#jaga-other summary')
  await A.fill('#jaga-input','1.01,2.02')
  await A.click('#jaga-send')
  await A.waitForSelector('#jaga',{state:'hidden'})
  assert(await A.evaluate(()=>currentChat().messages.some(m=>m.text.includes('1.01000,2.02000'))))
  await preview()
  await A.evaluate(async()=>{currentRoom().members.push('PM-333333333333');await sendJaga();currentRoom().members.pop()})
  assert.equal(await A.evaluate(()=>posts.length),3)
  for (const mode of ['stale','cancel','noEncryption','revoked','quote']){
    await preview()
    assert.equal(await A.evaluate(async mode=>{
      const seal=P22.seal
      const g=currentRoom()
      try{
        if(mode==='quote'){
          clearJaga()
          g.quoteAfter=1
          try{await changeGroup(g,'post',{text:'tes',quote:'lama',quoteId:1})}catch{}
        }else{
          P22.seal=async(...args)=>{
            if(mode==='noEncryption')return null
            const wire=await seal(...args)
            if(mode==='stale')jagaDraft.at-=62000
            if(mode==='cancel')clearJaga()
            if(mode==='revoked'){g.locked=true;g.admins=[]}
            return wire
          }
          await sendJaga()
        }
      }finally{P22.seal=seal;g.locked=false;g.admins=[state.myPin];g.quoteAfter=0}
      return posts.length
    },mode),3,mode)
    console.log('PASS group send blocked for '+mode)
  }
  await A.evaluate(()=>{currentRoom().locked=true;currentRoom().admins=[];roomHeader()})
  assert.equal(await A.isVisible('#composer'),false)
  assert(await A.evaluate(()=>byId('choose-location').hidden))
  await A.evaluate(async()=>{
    currentRoom().locked=false
    afterPost=2
    await syncRooms()
  })
  assert.deepEqual(await A.evaluate(()=>currentRoom().messages.map(m=>m.postId)),[3])
  assert.doesNotMatch(await A.innerText('#chat-messages'),/Halo grup|107.27000/)
  assert.match(await A.innerText('#chat-messages'),/sejak Anda bergabung/)
  assert.deepEqual(errors,[])
  console.log('PASS group GPS and manual point with recipient decryption, changed members, admin-only and rejoin cache')
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})

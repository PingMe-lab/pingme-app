const assert=require('node:assert/strict')
const {chromium}=require('playwright-core')
const html=require('node:fs').readFileSync('index.html','utf8')
function extract(a,b){
 const start=html.indexOf(a),end=html.indexOf(b,start)
 assert(start>=0&&end>start)
 return html.slice(start,end)
}
async function run(){
 const browser=await chromium.launch({channel:'chrome'})
 try{
  const page=await browser.newPage({hasTouch:true,isMobile:true,viewport:{width:360,height:740}})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.setContent('<meta name="viewport" content="width=device-width,initial-scale=1"><style>.flex{display:flex}.justify-end{justify-content:flex-end}.message-bubble{padding:8px 12px;max-width:78%;font-size:15px;line-height:1.45;min-width:100px}.message-bubble>div:last-child{font-size:11px;text-align:right}img{width:32px;height:32px}</style><div id="chat-messages"></div>')
  await page.addStyleTag({content:html.split('\n').filter(l=>l.trim().startsWith('#chat-messages ')).join('\n')+' *{box-sizing:border-box}.message-bubble:has(.photo-grid){width:78%}'})
  await page.addScriptTag({content:`
    const events=[],state={},noop=()=>{},empty=()=>''
    let renderedRoom,roomWindow,previousCount,item
    const currentChat=()=>item,groupAvatar=empty,thumbSlot=empty,productCard=empty,
      nameOf=()=>"Member",chatStamp=empty,scheduleViews=noop,observeChatThumbs=noop,escapeText=${html.split('const escapeText = ')[1].split('\n')[0].trim().slice(0,-1)},
      safePath=Boolean,isAdmin=()=>false,mayPost=()=>true,
      settingScreen=title=>events.push(title),actionButton=(box,label)=>events.push(label),
      openPretty=id=>events.push('pin'+id),openAdminServerModal=id=>events.push('ad'+id),
      threadSettings=()=>events.push('keys'),openStored=(el,path,type)=>events.push(type),
      openImageLightbox=()=>events.push('photo')
    ${extract('const messageList=document.getElementById(','async function sendTextMessage(')}
    ${extract('function selectMsgAction(idx)','let recording=null')}
    function setup(group){
      item={shared:group,id:'x',pin:'x',messages:[
       {mine:true,postId:2,text:'Sent',sentAt:2},{mine:false,text:'Received',time:'08.00',sentAt:1},
       {numberOrder:3},{adOrder:4},{unreadable:true},{text:'[Pesan dihapus]'},
       {mediaType:'image',mediaUrl:'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw=='},
       {mediaType:'video',filePath:'clip'},{mediaType:'file',filePath:'document'}
      ]}
      Object.assign(state,{activeChatId:'x',activeIsGroup:group,contacts:[item],groups:[item]})
      renderMessages()
    }
  `})
  const take=()=>page.evaluate(()=>events.splice(0))
  for(const group of [false,true]){
   await page.evaluate(g=>setup(g),group)
   const bubble=i=>page.locator('[data-read-index="'+i+'"]')
   if(group){
    const marked=i=>bubble(i).locator('small[title="Terenkripsi ujung ke ujung"]').count()
    assert.equal(await marked(0),0)
    await page.evaluate(()=>{
     Object.assign(item.messages[0],{encrypted:true})
     Object.assign(item.messages[1],{encrypted:true,postId:3})
     Object.assign(item.messages[4],{encrypted:true,postId:4})
     Object.assign(item.messages[7],{encrypted:true,postId:5,mine:true})
     renderMessages()
    })
    assert.equal(await marked(0),1)
    assert.equal(await marked(1),1)
    assert.equal(await marked(4),0)
    assert.match(await bubble(0).innerText(),/Di grup/)
    assert.match(await bubble(7).innerText(),/🔒/)
    await page.evaluate(()=>{item.messages[0].queued=true;renderMessages()})
    assert.equal(await marked(0),0)
    await page.evaluate(()=>setup(true))
   }
   for(const i of [0,1]){
    const b=bubble(i)
    const height=(await b.boundingBox()).height
    assert.ok(height<(group&&i===1?70:54),JSON.stringify({group,i,height}))
    await b.tap({position:{x:3,y:3}})
    assert.deepEqual(await take(),[],'blank corner')
    const bounds=await b.getByRole('button',{name:'Tindakan pesan'}).boundingBox()
    await page.touchscreen.tap(bounds.x-6,bounds.y+20)
    assert.deepEqual(await take(),[],'outside button')
    await b.getByText(i?'Received':'Sent',{exact:true}).tap()
    assert.deepEqual(await take(),[],'text')
    await b.locator('div').last().tap()
    assert.deepEqual(await take(),[])
    const arrow=b.getByRole('button',{name:'Tindakan pesan'})
    await arrow.tap()
    const actions=await take()
    assert.equal(actions.filter(x=>x==='Tindakan pesan').length,1)
    assert.equal(actions.includes('Dibaca oleh'),group&&i===0)
    assert.equal(actions.includes('Laporkan pesan'),i===1)
    assert.equal(actions.includes('Balas dengan stiker'),i===1)
    await arrow.press('Enter')
    assert.deepEqual(await take(),actions)
   }
   for(const i of [2,3,4,7,8])await bubble(i).locator('button:not([data-message-menu])').tap()
   await bubble(6).locator('img').tap()
   await bubble(5).tap()
   assert.deepEqual(await take(),['pin3','ad4','keys','video','file','photo'])
   await page.evaluate(()=>{
     for(const author of ['alice','alice','alice','bob'])item.messages.push({text:'🖼️ Foto',album:'a',mediaType:'image',filePath:'img',sentAt:3,author:state.activeIsGroup?author:undefined})
     renderMessages()
   })
   const grid=page.locator('.photo-grid')
   assert.equal(await grid.count(),1)
   assert.equal(await grid.locator('[data-read-index]').count(),group?3:4)
   await bubble(10).locator('[data-album-thumb]').tap()
   assert.deepEqual(await take(),['image'])
   await bubble(10).locator('[data-message-menu]').tap()
   assert.ok((await take()).length>0)
   await page.evaluate(()=>{
     item.messages.push({text:'Tes <img onerror=alert(1)>\\n(https://pingme-app.vercel.app/api/iklan?id=test&x=2). www.example.org! javascript:alert(1) https://a@b.test',sentAt:4})
     renderMessages()
     document.addEventListener('click',e=>{if(e.target.matches('[data-chat-link]')){e.preventDefault();events.push(e.target.href)}},{once:true})
   })
   const links=bubble(13).locator('a')
   assert.equal(await links.count(),2)
   assert.equal(await bubble(13).locator('img').count(),0)
   assert.equal(await links.last().getAttribute('href'),'https://www.example.org/')
   await links.last().tap()
   assert.deepEqual(await take(),['https://www.example.org/'])
  }
  for(const group of [false,true]){
   await page.evaluate(g=>{
    const box=messageList
    box.style.cssText='height:320px;overflow-y:auto;width:335px;padding:10px'
    setup(g)
    item.messages=Array.from({length:40},(_,i)=>({text:'Pesan '+i,sentAt:i+1,mine:true}))
    for(const i of [4,37])Object.assign(item.messages[i],{filePath:'image'+i,mediaType:'image'})
    renderMessages()
    window.gap=()=>box.scrollHeight-box.clientHeight-box.scrollTop
    window.row=i=>box.querySelector('[data-read-index="'+i+'"]')
    window.loadTall=async i=>{
     const canvas=document.createElement('canvas')
     canvas.width=220;canvas.height=460
     const img=new Image()
     row(i).querySelector('[data-visual]').replaceChildren(img)
     img.src=canvas.toDataURL()
     await img.decode()
     await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))
    }
   },group)
   assert.ok(await page.evaluate(()=>gap()<=1))
   const growth=await page.evaluate(async()=>{
    const before=messageList.scrollHeight
    await loadTall(37)
    return messageList.scrollHeight-before
   })
   assert.ok(growth>25,'thumbnail must change the room height')
   assert.ok(await page.evaluate(()=>gap()<=1),'last message after delayed image')
   await page.evaluate(()=>{messageList.style.height='210px'})
   await page.waitForFunction(()=>gap()<=1)
   await page.evaluate(()=>{messageList.scrollTop+=row(17).getBoundingClientRect().top-messageList.getBoundingClientRect().top-12})
   await page.waitForFunction(()=>!chatViewport.follow)
   const y=await page.evaluate(()=>row(17).getBoundingClientRect().top)
   await page.evaluate(()=>loadTall(4))
   assert.ok(Math.abs(await page.evaluate(()=>row(17).getBoundingClientRect().top)-y)<2,'reading anchor')
   await page.evaluate(()=>{item.messages.push({text:'Terakhir',sentAt:55});renderMessages()})
   assert.ok(Math.abs(await page.evaluate(()=>row(17).getBoundingClientRect().top)-y)<2,'reading across refresh')
   await page.evaluate(()=>{messageList.scrollTop=messageList.scrollHeight})
   await page.waitForFunction(()=>chatViewport.follow)
   await page.evaluate(()=>loadTall(37))
   assert.ok(await page.evaluate(()=>gap()<=1),'resume following')
  }
  const report=await browser.newPage()
  report.on('pageerror',e=>errors.push(e.message))
  await report.setContent('<div id="box"></div>')
  await report.addScriptTag({content:`
    const box=document.querySelector('#box'),state={},calls=[],account={},showToast=()=>{},currentChat=()=>chat,
      settingScreen=()=>box,closeModal=()=>box.replaceChildren(),warnOp=async(op,data)=>calls.push({op,...data})
    let chat,msg
    ${extract('function actionButton(parent','function settingScreen(title)')}
    ${extract('function shopText(parent','async function receiptPhoto(')}
    ${extract('function deskField(box','async function deskScreen(admin')}
    function start(group,media=false){
      state.activeIsGroup=group
      msg={author:'internal',text:'<img src=x>private',replyText:'secret',mediaType:media?'image':null}
      chat={messages:[msg,{text:'other'}],contactPin:'123456',numbers:{internal:'654321'}}
      reportMessage(chat,msg)
    }
  `})
  const click=name=>report.getByRole('button',{name,exact:true}).click({timeout:3000})
  for(const group of [false,true]){
    await report.evaluate(g=>start(g),group)
    await report.fill('textarea','Spam')
    await click('Tinjau laporan')
    assert.ok(!(await report.innerText('#box')).includes('private'))
    await click('Ubah laporan')
    if(group)await report.check('input')
    await click('Tinjau laporan')
    assert.equal(await report.locator('img').count(),0)
    assert.equal(await report.evaluate(()=>calls.length),Number(group))
    await click('Kirim laporan')
    const data=await report.evaluate(()=>calls.at(-1))
    assert.equal(data.op,'report')
    assert.ok(data.body.includes(group?'654321':'123456'))
    assert.equal(data.body.includes('private'),group)
    assert.doesNotMatch(data.body,/secret|internal|other/)
  }
  await report.evaluate(()=>start(true,true))
  assert.equal(await report.locator('input').count(),0)
  await click('Batal')
  await report.evaluate(()=>start(false))
  await report.fill('textarea','Spam')
  await click('Tinjau laporan')
  await report.evaluate(()=>msg.text='changed')
  await click('Kirim laporan')
  assert.equal(await report.evaluate(()=>calls.length),2)
  await report.addScriptTag({content:`
    const verifiedPin=/^PM-/,labelPin=()=> '111111'
    let blocked=false,liveJaga={route:{id:'PM-A'}}
    function endLive(){liveJaga=null}
    window.confirm=()=>true
    async function rpcValue(name,op,{peer}){
      if(name!=='pingme_blocks')throw Error()
      if(op==='list')return blocked?[{pin:'PM-A',number:'111111'}]:[]
      if(peer!=='PM-A')throw Error()
      if(op!=='status')blocked=op==='block'
      return blocked
    }
    ${extract('const blockOp=', 'function renameContact()')}
  `})
  await report.evaluate(()=>{box.replaceChildren();chat={name:'A',pin:'PM-A'};state.contacts=[chat];return contactProtection()})
  await click('Blokir · A · 111111')
  assert.equal(await report.evaluate(()=>blocked),true)
  assert.equal(await report.evaluate(()=>liveJaga),null)
  await report.evaluate(()=>contactProtection(true))
  await click('Buka blokir · A · PIN 111111')
  assert.equal(await report.evaluate(()=>blocked),false)
  const warning=await browser.newPage()
  warning.on('pageerror',e=>errors.push(e.message))
  await warning.setContent('<button id="warning-alert"></button><div id="box"></div>')
  await warning.addScriptTag({content:`
    const account={},byId=id=>document.getElementById(id),box=byId('box'),sent=[],
      settingScreen=()=>{box.replaceChildren();return box},showToast=()=>{},confirm=()=>true
    async function rpcValue(name,op,data){
      sent.push(op)
      if(op==='check')return {number:'222222'}
      if(op==='mine')return [{reason:'spam',ticket:'test',issued:1,appealed:sent.includes('appeal')}]
      if(op==='reviews')return sent.includes('review')?[]:[{body:'Report',appeal:'Response',ticket:'test',reason:'spam',issued:1}]
      return true
    }
    ${extract('function actionButton(parent','function settingScreen(title)')}
    ${extract('function shopText(parent','async function receiptPhoto(')}
    ${extract('function deskField(box','function reportMessage(')}
    ${extract('const warnOp=', 'async function refreshDesk(')}
  `})
  await warning.evaluate(()=>warningOptions(box,'test'))
  await warning.getByText('Tinjau peringatan').click()
  await warning.getByText(/Hindari mengirim/).click()
  await warning.evaluate(()=>warningPage())
  await warning.getByText('Ajukan keberatan').click()
  await warning.fill('textarea','Response')
  await warning.getByText('Kirim keberatan').click()
  await warning.getByText(/menunggu tinjauan/).waitFor()
  await warning.evaluate(()=>warningPage(true))
  await warning.getByText('Cabut peringatan').click()
  assert.deepEqual(await warning.evaluate(()=>sent.filter(x=>['issue','appeal','review'].includes(x))),['issue','appeal','review'])
  const policy=await browser.newPage({viewport:{width:320,height:680}})
  policy.on('pageerror',e=>errors.push(e.message))
  const links=html.match(/<button type="button" onclick="openPolicy\(\)"[^>]*>[^<]*<\/button>/g)
  assert.equal(links.length,2)
  await policy.setContent(links.join('')+extract('<template id="pingme-policy">','<!-- MODAL TAMBAH KONTAK PIN -->'))
  await policy.addScriptTag({content:`
    const byId=id=>document.getElementById(id),openModal=id=>byId(id).hidden=false,closeModal=id=>byId(id).hidden=true
    ${extract('function actionButton(parent','function nameOf(g,pin)')}
  `})
  for(const link of await policy.locator('button[onclick="openPolicy()"]').all()){
    await link.click()
    assert.equal(await policy.locator('article').count(),1)
    assert.equal(await policy.locator('article details').count(),7)
    await policy.getByText('Pelaporan, blokir dan keberatan',{exact:true}).click()
    assert.match(await policy.innerText('article'),/Ajukan keberatan/)
    assert.ok(await policy.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
    await policy.getByText('Tutup',{exact:true}).click()
  }
  await policy.evaluate(()=>openPolicy('retensi'))
  assert.ok(await policy.locator('#retensi[open]').isVisible())
  assert.match(await policy.innerText('article'),/100 catatan/)
  assert.equal(await policy.locator('#amanah').count(),0)
  await policy.evaluate(()=>openPolicy('amanah'))
  assert.equal(await policy.locator('#amanah li').count(),10)
  assert.equal(await policy.locator('#retensi').count(),0)
  assert.ok(await policy.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  const st=await browser.newPage({hasTouch:true,isMobile:true,viewport:{width:320,height:650}})
  st.setDefaultTimeout(5000)
  st.on('pageerror',e=>errors.push(e.message))
  await st.route('https://sticker.test/**',r=>r.fulfill({contentType:'text/html',body:'<meta name="viewport" content="width=device-width, initial-scale=1"><style>*{box-sizing:border-box}'+extract('#sticker-drawer{','#app-shell:has(')+'</style><div id="attach-drawer"></div><input id="chat-input" value="Draf">'+extract('<dialog id="sticker-drawer"','<div hidden id="record-panel">')}))
  await st.goto('https://sticker.test/')
  await st.addScriptTag({content:[
    'const byId=id=>document.getElementById(id),state={myPin:"me",activeChatId:"peer"},account={uid:"user"},item={name:"Teman",pin:"peer",messages:[{text:"Halo!",author:"peer"}]},roomVersion=0,currentChat=()=>item,mayPost=()=>true,showToast=()=>{},nameOf=()=>"Teman",sent=[];',
    'const sendAttachment=async(file,kind,title,draft,route)=>{sent.push({name:file.name,size:file.size,quote:route.stickerQuote,kind,title});return true};',
    extract('var historyHandle,','function storageNote('),
    extract('function destination(', 'async function verifiedDestination('),
    extract('async function readPhoto(file)', 'async function productDetail('),
    extract('const stickerPacks=', 'let viewerTimer;')
  ].join('\n')})
  await st.evaluate(()=>toggleStickerDrawer(item.messages[0]))
  for(const label of ['Salam','Jawaban','Ekspresi','Dukungan']){
    await st.getByRole('button',{name:label,exact:true}).tap()
    assert.equal(await st.locator('#st-grid canvas').count(),16)
  }
  await st.locator('#st-grid button').first().tap()
  await st.tap('#st-send')
  await st.waitForFunction(()=>sent.length===1)
  assert.equal(await st.evaluate(()=>sent[0].quote),'Halo!')
  assert.equal(await st.inputValue('#chat-input'),'Draf')
  const data=await st.evaluate(()=>{
    item.id='room';item.shared=true;state.activeChatId='room'
    toggleStickerDrawer(item.messages[0])
    const c=document.createElement('canvas');c.width=640;c.height=320
    const g=c.getContext('2d');g.fillStyle='orange';g.fillRect(0,0,640,320)
    return c.toDataURL().split(',')[1]
  })
  await st.setInputFiles('#st-file',{name:'sample.png',mimeType:'image/png',buffer:Buffer.from(data,'base64')})
  await st.fill('#st-label','Mantap!')
  await st.selectOption('#st-shape','box')
  assert.ok(await st.evaluate(()=>{
    const c=stickerPad.getContext('2d')
    return c.getImageData(0,0,1,1).data[3]===0&&c.getImageData(192,160,1,1).data[3]===255&&byId('sticker-drawer').scrollWidth<=byId('sticker-drawer').clientWidth
  }))
  await st.tap('#st-save')
  await st.waitForFunction(()=>byId('st-save').hidden)
  await st.tap('#st-send')
  await st.waitForFunction(()=>sent.length===2)
  assert.ok(await st.evaluate(()=>sent[1].quote==='Teman · Halo!'&&sent[1].size>200&&sent[1].kind==='image'))
  await st.evaluate(()=>toggleStickerDrawer(item.messages[0]))
  await st.getByText('Milik saya',{exact:true}).tap()
  await st.waitForFunction(()=>byId('st-grid').querySelector('img')?.naturalWidth===384)
  await st.tap('#st-grid button')
  await st.evaluate(()=>{item.messages[0].text='[Pesan dihapus]';return sendSticker()})
  assert.equal(await st.evaluate(()=>sent.length),2)
  await st.evaluate(()=>{closeStickers();account.uid='other';toggleStickerDrawer();return stickerTab(4)})
  assert.equal(await st.locator('#st-grid img').count(),0)
  await st.close()
  assert.deepEqual(errors,[])
  console.log('Direct and group menu checks passed')
 }finally{await browser.close()}
}
run().catch(error=>{console.error(error);process.exitCode=1})

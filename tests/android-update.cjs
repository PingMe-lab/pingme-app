const assert=require('node:assert/strict'),fs=require('node:fs'),{chromium}=require('playwright-core')
const html=fs.readFileSync('index.html','utf8')
function part(a,b){const i=html.indexOf(a),j=html.indexOf(b,i);assert(i>=0&&j>i,a);return html.slice(i,j)}
async function run(){
 const browser=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']})
 try{
 const mapPage=await browser.newPage({viewport:{width:360,height:700}})
 await mapPage.route('https://fixture.test/**',r=>r.fulfill({contentType:'text/html',body:part('<dialog id="peta"','<dialog id="jaga"')}))
 await mapPage.goto('https://fixture.test/')
 await mapPage.addStyleTag({path:'node_modules/maplibre-gl/dist/maplibre-gl.css'})
 await mapPage.addScriptTag({path:'node_modules/maplibre-gl/dist/maplibre-gl.js'})
 await mapPage.addScriptTag({content:"const byId=id=>document.getElementById(id);"+part('let peta=null','window.pmLiveEvent=')+part('function jagaPoint(','function manualJaga(')})
 await mapPage.route('https://tiles.openfreemap.org/**',r=>r.fulfill({json:{version:8,sources:{},layers:[{id:'base',type:'background'}]}}))
 await mapPage.evaluate(()=>showPeta('https://www.google.com/maps?q=-6.12300,107.00000'))
 const size=await mapPage.locator('#peta').boundingBox()
 assert.equal(size.width,360);assert.equal(size.height,700)
 await mapPage.waitForSelector('.maplibregl-marker',{timeout:8000})
 await mapPage.click('.maplibregl-ctrl-zoom-in')
 await mapPage.waitForFunction(()=>peta.map.getZoom()>16)
 await mapPage.evaluate(()=>updatePeta('-6.11,107.01'))
 assert.equal(await mapPage.evaluate(()=>peta.marker.getLngLat().lng),107.01)
 await mapPage.click('#peta button:text("Tutup")')
 assert.equal(await mapPage.isVisible('#peta'),false)
 await mapPage.evaluate(async()=>{
   window.state={myName:'Pengguna A'};window.account={number:'123456'}
   await showPeta('https://www.google.com/maps?q=-6.12300,107.00000',{msg:{mine:false},route:{item:{name:'Kontak B',contactPin:'654321'}},point:'-6.12300,107.00000',second:'-6.14200,107.02100'})
 })
 const pins=mapPage.locator('.maplibregl-marker')
 assert.equal(await pins.count(),2)
 assert.match(await pins.nth(0).textContent(),/Kontak B · PIN 654321/)
 assert.match(await pins.nth(1).textContent(),/Saya · Pengguna A · PIN 123456/)
 await mapPage.waitForFunction(()=>peta.map.getBounds().contains(peta.other.getLngLat())&&peta.map.getBounds().contains(peta.marker.getLngLat()),null,{timeout:6000})
 await mapPage.evaluate(()=>{peta.session.second=null;syncPairMap(peta)})
 assert.equal(await pins.count(),1)
 await mapPage.close()
 const f=await browser.newPage({viewport:{width:320,height:650}})
 await f.route('https://fixture.test/**',r=>r.fulfill({contentType:'text/html',body:'<div id="list"></div>'}))
 await f.goto('https://fixture.test/')
 await f.addScriptTag({content:[
  "const account={uid:'user'},state={myPin:'me',contacts:[{pin:'peer',name:'Orang tua'}]},verifiedPin=/^(peer|friend)$/,labelPin=i=>i.contactPin||'123456',settingScreen=()=>{list.replaceChildren();return list},list=document.querySelector('#list'),liveJaga=null",
  part('function shopText(parent','async function receiptPhoto('),
  part('function actionButton(parent','function openPolicy('),
  part('const familyBusy=', 'let jagaDraft='),
  "familyScreen()"
 ].join(';')})
 assert.ok(await f.getByRole('button',{name:'Undang',exact:true}).isVisible())
 await f.evaluate(()=>{familyReceive('peer',{op:'invite',token:crypto.randomUUID()},Date.now());familyScreen()})
 assert.ok(await f.getByText('Terima',{exact:true}).isVisible())
 assert.ok(await f.getByText('Tolak',{exact:true}).isVisible())
 assert.equal(await f.getByText('Minta lokasi',{exact:true}).count(),0)
 await f.evaluate(()=>{const token=familyGet('peer').token;localStorage.setItem(familyKey('peer'),JSON.stringify({token,status:'active'}));familyScreen()})
 assert.ok(await f.getByText('Minta lokasi',{exact:true}).isVisible())
 assert.ok(await f.getByText('Bagikan lokasi saya',{exact:true}).isVisible())
 await f.evaluate(()=>{state.contacts.push({pin:'friend',name:'Kakak',contactPin:'654321',messages:[]});familyScreen()})
 await f.fill('input[type=search]','654321')
 assert.ok(await f.getByText('Kakak · PIN 654321').isVisible())
 assert.equal(await f.getByText('Orang tua · PIN 123456').isVisible(),false)
 await f.fill('input[type=search]','orang')
 assert.ok(await f.getByText('Orang tua · PIN 123456').isVisible())
 await f.getByText('🆘 Buka SOS keluarga').click()
 assert.ok(await f.getByText('Tahan 3 detik untuk kirim SOS').isDisabled())
 assert.equal(await f.locator('input:checked').count(),0)
 await f.addScriptTag({content:"let count=0;const resolveContact=async pin=>({pin}),blockOp=async()=>false,dmWire=async()=> 'P22.mock',boundedSend=fn=>fn(),cloudSendRow=()=>++count,saveState=()=>{},renderChatList=()=>{},currentChat=()=>null;state.contacts[0].messages=[];sosScreen()"})
 await f.locator('input').first().check()
 assert.match(await f.locator('#list').innerText(),/Orang tua .*Tanpa lokasi/)
 await f.locator('input').last().check()
 assert.match(await f.locator('#list').innerText(),/Lokasi sekali jika tersedia/)
 await f.locator('input').last().uncheck()
 const button=f.getByText('Tahan 3 detik untuk kirim SOS',{exact:true})
 await button.hover();await f.mouse.down();await f.waitForTimeout(250);await f.mouse.up()
 assert.equal(await f.evaluate(()=>count),0)
 await button.hover();await f.mouse.down()
 await f.waitForFunction(()=>count===1,null,{timeout:5500})
 await f.mouse.up()
 assert.match(await f.locator('#list').innerText(),/Diterima server/)
 await f.close()
 const help=await browser.newPage({viewport:{width:320,height:650}})
 await help.setContent(part('<dialog id="find-phone"', '<!-- TAMBAH PRODUK ETALASE -->')+part('<a hidden id="apk-direct"', '</a>')+'</a>'+part('<p id="about-creator"','</p>')+'</p>')
 await help.addScriptTag({content:"const byId=id=>document.getElementById(id),deskFAQ=[],account=null;"+part('function shopText(parent','async function receiptPhoto(')+part('function showFindPhone()', 'function renderHeader()')+";initGuide()"})
 await help.fill('#ai-prompt-input','Bagaimana cara menggunakan menu keluarga terpercaya ?')
 await help.click('button:text-is("Tanya")')
 assert.match(await help.locator('#ai-chat-box').innerText(),/Undang kontak/)
 await help.getByText('Link aplikasi',{exact:true}).click()
 assert.equal(await help.locator('#ai-chat-box a').count(),2)
 assert.match(await help.locator('#ai-chat-box a').last().getAttribute('href'),/^https:\/\/pingme-app.vercel.app\/PingMe-.*apk$/)
 await help.getByRole('button',{name:'Pembuat PingMe'}).click()
 assert.equal(await help.locator('#ai-chat-box > :last-child').textContent(),await help.locator('#about-creator').textContent())
 await help.getByRole('button',{name:'Temukan HP Saya',exact:true}).click()
 await help.getByText('Buka Temukan HP Saya',{exact:true}).click()
 assert.ok(await help.isVisible('#find-phone'))
 assert.equal(await help.locator('#find-phone a').first().getAttribute('href'),'https://www.android.com/find/')
 await help.getByText('🔒 Mode kehilangan',{exact:true}).click()
 assert.ok(await help.isVisible('#finder-text'))
 assert.ok(!await help.isVisible('#point-create'))
 await help.click('#find-phone button:text-is("Buka berkas")')
 assert.ok(await help.isVisible('#point-file'))
 assert.ok(!await help.isVisible('#point-repeat'))
 await help.click('#find-phone button:text-is("Tutup")')
 assert.equal(await help.isVisible('#find-phone'),false)
 await help.close()
 const point=await browser.newPage({viewport:{width:320,height:650}})
 await point.route('https://fixture.test/**',r=>r.fulfill({contentType:'text/html',body:part('<dialog id="find-phone"','<div id="ai-modal"')}))
 await point.goto('https://fixture.test/')
 await point.addScriptTag({content:"const byId=id=>document.getElementById(id);let account={uid:'mock'}; Object.defineProperty(navigator,'geolocation',{value:{getCurrentPosition:ok=>ok({coords:{latitude:2,longitude:1,accuracy:4},timestamp:Date.now()})}});"+part('function showFindPhone()', 'function initGuide()')+';showFindPhone()'})
 await point.evaluate(()=>{
  const later=window.setTimeout
  window.setTimeout=(fn,ms,...args)=>ms===120000?(window.expirePoint=fn,123):later(fn,ms,...args)
 })
 await point.click('#point-create')
 for(const field of ['#point-secret','#point-repeat'])await point.fill(field,'contoh untuk simulasi')
 await point.click('#point-go')
 await point.waitForSelector('#point-link:visible',{timeout:5000})
 const bytes=await point.evaluate(async()=>Array.from(new Uint8Array(await (await fetch(byId('point-link').href)).arrayBuffer())))
 await point.evaluate(()=>expirePoint())
 assert.equal(await point.getAttribute('#point-link','href'),null)
 await point.click('#find-phone button:text-is("Tutup")')
 await point.waitForFunction(()=>!byId('point-link').hasAttribute('href'))
 await point.evaluate(()=>{account=null;showFindPhone()})
 await point.click('#find-phone button:text-is("Buka berkas")')
 await point.setInputFiles('#point-file',{name:'test.pmj',mimeType:'application/octet-stream',buffer:Buffer.from(bytes)})
 await point.fill('#point-secret','contoh untuk simulasi')
 await point.click('#point-go')
 await point.waitForSelector('#point-link:visible',{timeout:5000})
 assert.equal(await point.getAttribute('#point-link','href'),'https://www.google.com/maps?q=2.00000,1.00000')
 assert.equal(await point.inputValue('#point-secret'),'')
 await point.evaluate(()=>expirePoint())
 assert.equal(await point.getAttribute('#point-link','href'),null)
 await point.click('#find-phone button:text-is("Tutup")')
 await point.waitForFunction(()=>!byId('point-link').hasAttribute('href')&&!byId('point-file').files.length)
 await point.close()

 for(const version of [0,23016,23019]){
   const j=await browser.newPage({viewport:{width:320,height:640}})
   await j.setContent('<div id="attach-drawer">'+part('<button id="choose-location"','</button>')+'</button></div>'+part('<dialog id="jaga"','</dialog>')+'</dialog>')
   await j.addScriptTag({content:[
     "const byId=id=>document.getElementById(id),account={},state={},familyGet=()=>null,destination=()=>({name:'Teman',number:'123456',item:{}}),sameDestination=()=>true,nativeEntry=()=>"+!!version+",installedApk=[0,0,"+version+"]",
     "Object.defineProperty(navigator,'geolocation',{value:{getCurrentPosition:ok=>ok({coords:{latitude:1,longitude:2,accuracy:32},timestamp:Date.now()})}})",
     part('let jagaDraft=','function toggleAttachDrawer(')
   ].join(';')})
   await j.click('#choose-location',{timeout:2500})
   assert.equal(await j.isVisible('#jaga-find'),version!==23016)
   assert.equal(await j.isVisible('#jaga-input'),false)
   assert.equal(await j.isVisible('#jaga-update'),version===23016)
   if(version===23016){
     assert.equal(await j.isDisabled('#jaga-send'),true)
     await j.click('#jaga-other summary')
     await j.fill('#jaga-input','-6.001,107.022')
   }else assert.match(await j.innerText('#jaga-note'),/±32 m/)
   if(version!==23016){
     await j.selectOption("#jaga-duration","15")
     assert.ok(await j.isVisible("#jaga-explain"))
     await j.check('#jaga-save')
     if(version===23019){
       await j.evaluate(()=>{window.pmPrepareLive=()=>{};liveLabel()})
       await j.check('#jaga-bg')
       assert.equal(await j.isVisible('#jaga-save'),false)
       assert.equal(await j.isChecked('#jaga-save'),false)
     }
     assert.match(await j.innerText("#jaga-send"),/Mulai berbagi/)
   }
   assert.equal(await j.isEnabled('#jaga-send'),true)
   assert.equal(await j.evaluate(()=>byId('jaga').scrollWidth<=byId('jaga').clientWidth),true)
   await j.click('#jaga button:text("Batal")')
   assert.equal(await j.isVisible('#jaga'),false)
   await j.close()
 }
 for(const modern of [true,false]){
   const page=await browser.newPage({userAgent:'Android; wv)'+(modern?' PingMeAndroid/23.0.18 (23019)':''),viewport:{width:360,height:740}})
   const errors=[]
   page.on('pageerror',e=>errors.push(e.message))
   await page.route('https://fixture.test/**',route=>route.fulfill({contentType:'text/html',body:
      '<style>.hidden{display:none}'+html.split('\n').filter(l=>l.includes('#composer{')).join('\n')+'</style>'+
      '<div id="app-shell"><section id="tab-chats">'+part('<span id="pingme-version"','</span>')+'</span>'+part('<div id="apk-notice"','<div id="push-prompt"')+'</section>'+
      part('<details id="pingme-about"','<details class="rounded-2xl bg-slate-900 p-4 space-y-2"')+
      '<div id="chat-room-view" class="hidden"><details id="room-options"></details><form id="composer"><input></form></div></div>'}))
   await page.goto('https://fixture.test/')
   await page.addScriptTag({content:`
     const noop=()=>{},byId=id=>document.getElementById(id),account={},state={},fileLocks=new Set(),events=[]
     let roomVersion=0,call=null,photoDraft=null,cameraTarget=null,recording=null,renderedRoom=null
     const saveRoomDraft=noop,stopChatThumbs=noop,cancelReply=noop,cancelVoice=noop,clearProduct=noop,discardClip=noop
     function switchTab(tab){events.push(tab);byId('tab-chats').classList.toggle('hidden',tab!=='chats')}
     window.pmAndroidUpdate=cmd=>{events.push(cmd);return true}
     ${part('function nativeEntry()','function prefsPage(')}
     ${part('let returningFromRoom=', 'let productDraft=null;')}
     const info={code:23019,version:'23.0.18',sha256:'a'.repeat(64)}
     Object.defineProperty(navigator,'connection',{configurable:true,value:{type:'cellular'}})
     const current='c'.repeat(64),release={id:current,version:'23.8.60',android:info}
     apkReady();systemRelease(release,current)
   `})
   assert.equal(await page.locator('#apk-start').textContent(),modern?'Aktifkan':'Unduh pembaruan')
   assert.equal(await page.evaluate(()=>getComputedStyle(byId('composer')).paddingBottom),'6px')
   assert.equal(await page.locator('#about-version').textContent(),'PingMe v23.8.60')
   assert.equal(await page.locator('#system-status').textContent(),'Terbaru')
   assert.equal(await page.locator('#component-status').textContent(),modern?'Terbaru':'Perlu diperbarui')
   assert.ok(!(await page.locator('#tab-chats').innerText()).includes('23.0.18'))
   assert.ok((await page.locator('#android-installed').textContent()).includes('23.0.18'))
   await page.evaluate(()=>systemRelease({...release,id:'d'.repeat(64),version:'23.8.61',notes:['Perubahan uji']},current))
   assert.equal(await page.locator('#apk-notice').isVisible(),false)
   assert.equal(await page.locator('#update-notes').textContent(),'Perubahan uji')
   assert.equal(await page.locator('#update-version').textContent(),'PingMe v23.8.61 tersedia')
   await page.evaluate(()=>systemRelease(release,current))
   assert.equal(await page.locator('#pwa-update').isVisible(),false)
   if(modern){
     await page.click('#apk-start')
     assert.equal(await page.evaluate(()=>events.at(-1)),'enable')
     await page.evaluate(()=>{pmUpdateStatus(true,true);offerApk({...info,code:23020,version:'23.0.19'})})
     assert.equal(await page.evaluate(()=>events.at(-1)),'auto')
     assert.equal(await page.locator('#auto-status').textContent(),'Aktif')
     for(const group of [false,true]){
       const result=await page.evaluate(g=>{
         events.length=0;state.activeChatId='x';state.activeIsGroup=g;byId('chat-room-view').classList.remove('hidden')
         rememberRoom();offerApk({...info,code:23020,version:'23.0.19'})
         const handled=pmAndroidBack()
         return [handled,state.activeChatId,byId('chat-room-view').classList.contains('hidden'),events.slice(),pmAndroidBack()]
       },group)
       assert.deepEqual(result,[true,null,true,['chats'],false])
     }
   }else{
     const bytes=fs.readFileSync('android/PingMe-23.0.18.apk')
     const sha256=require('node:crypto').createHash('sha256').update(bytes).digest('hex')
     await page.route('https://fixture.test/PingMe-23.0.18.apk',r=>r.fulfill({body:bytes}))
     await page.evaluate(async meta=>{
       await saveApk(info);if(!byId('apk-save').hidden)throw Error('bad digest accepted')
       navigator.connection.type='wifi';offerApk({...info,...meta},true)
     },{sha256,bytes:bytes.length})
     await page.waitForSelector('#apk-save:visible')
     assert.equal(await page.locator('#apk-save').getAttribute('download'),'PingMe-23.0.18.apk')
   }
   assert.deepEqual(errors,[])
   await page.close()
 }
 const context=await browser.newContext({viewport:{width:360,height:740}})
 await context.route('https://push.test/**',route=>route.fulfill({contentType:'text/html',body:part('<div id="push-prompt"','<button id="missed-calls"')}))
 async function launch(uid,apk){
   const page=await context.newPage()
   await page.goto('https://push.test/')
   await page.addScriptTag({content:`
     const account={uid:${JSON.stringify(uid)}},nativeEntry=()=>${apk},showToast=()=>{},extras={}
     if(nativeEntry())Object.defineProperty(window,'PushManager',{value:undefined})
     const byId=id=>document.getElementById(id)||(extras[id]??={})
     const pushApi=async()=>({submitted:true})
     ${part('let quickReady=', 'let pushReady,')}
     pushStatus('Terdaftar',true)
   `})
   return page
 }
 for(const apk of [false,true]){
   for(const action of ['later','confirmed','ignored','help']){
     let p=await launch(action,apk)
     assert.equal(await p.isVisible('#push-prompt'),true)
     if(action==='later')await p.click('#push-later')
     if(action==='confirmed'||action==='help'){
       await p.click('#push-entry')
       await p.click(action==='help'?'#push-later':'#push-entry')
     }
     await p.close()
     p=await launch(action,apk)
     assert.equal(await p.isVisible('#push-prompt'),action==='help')
     await p.evaluate(()=>pushStatus('Izin nonaktif',false,true))
     assert.equal(await p.isVisible('#push-prompt'),true)
     await p.close()
   }
 }
 await context.close()
 console.log('PASS unified version, status, Wi-Fi preparation, old APK verified download, Wi-Fi opt-in, chat guard, composer and system Back')
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})

const assert=require('node:assert/strict'),fs=require('node:fs'),{chromium}=require('playwright-core')
const html=fs.readFileSync('index.html','utf8')
function part(a,b){const i=html.indexOf(a),j=html.indexOf(b,i);assert(i>=0&&j>i,a);return html.slice(i,j)}
async function run(){
 const browser=await chromium.launch({channel:'chrome'})
 try{
 for(const modern of [true,false]){
   const page=await browser.newPage({userAgent:'Android; wv)'+(modern?' PingMeAndroid/23.0.15 (23016)':''),viewport:{width:360,height:740}})
   const errors=[]
   page.on('pageerror',e=>errors.push(e.message))
   await page.route('https://fixture.test/**',route=>route.fulfill({contentType:'text/html',body:
      '<style>.hidden{display:none}'+html.split('\n').filter(l=>l.includes('#composer{')).join('\n')+'</style>'+
      '<div id="app-shell"><section id="tab-chats">'+part('<div id="apk-notice"','<div hidden id="pwa-update"')+'</section>'+
      part('<div id="android-updates"','<div id="privacy-apk-download"')+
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
     const info={code:23016,version:'23.0.15',sha256:'a'.repeat(64)}
     apkReady();offerApk(info)
   `})
   assert.equal(await page.locator('#apk-start').textContent(),modern?'Aktifkan':'Unduh APK')
   assert.equal(await page.evaluate(()=>getComputedStyle(byId('composer')).paddingBottom),'6px')
   if(modern){
     await page.click('#apk-start')
     assert.equal(await page.evaluate(()=>events.at(-1)),'enable')
     await page.evaluate(()=>{pmUpdateStatus(true,true);offerApk({...info,code:23017,version:'23.0.16'})})
     assert.equal(await page.evaluate(()=>events.at(-1)),'auto')
     for(const group of [false,true]){
       const result=await page.evaluate(g=>{
         events.length=0;state.activeChatId='x';state.activeIsGroup=g;byId('chat-room-view').classList.remove('hidden')
         rememberRoom();offerApk({...info,code:23017,version:'23.0.16'})
         const handled=pmAndroidBack()
         return [handled,state.activeChatId,byId('chat-room-view').classList.contains('hidden'),events.slice(),pmAndroidBack()]
       },group)
       assert.deepEqual(result,[true,null,true,['chats'],false])
     }
   }else{
     const bytes=fs.readFileSync('android/PingMe-23.0.15.apk')
     const sha256=require('node:crypto').createHash('sha256').update(bytes).digest('hex')
     await page.route('https://fixture.test/PingMe-23.0.15.apk',r=>r.fulfill({body:bytes}))
     await page.evaluate(async meta=>{await saveApk(info);if(!byId('apk-save').hidden)throw Error('bad digest accepted');await saveApk({...info,...meta})},{sha256,bytes:bytes.length})
     assert.equal(await page.locator('#apk-save').getAttribute('download'),'PingMe-23.0.15.apk')
   }
   assert.deepEqual(errors,[])
   await page.close()
 }
 console.log('PASS old APK verified download, Wi-Fi opt-in, chat guard, composer and system Back')
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})

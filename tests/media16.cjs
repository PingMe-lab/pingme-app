const fs=require('node:fs'),assert=require('node:assert/strict')
const {chromium}=require('playwright-core')
const html=fs.readFileSync('index.html','utf8')
function part(a,b){const i=html.indexOf(a),j=html.indexOf(b,i);assert(i>=0&&j>i,a);return html.slice(i,j)}
async function run(){
 const browser=await chromium.launch({channel:'chrome',args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--autoplay-policy=no-user-gesture-required']})
 try{
 const page=await browser.newPage({viewport:{width:360,height:740}})
 const errors=[];page.on('pageerror',e=>errors.push(e.message))
 await page.route('**/*',route=>route.fulfill({contentType:'text/html',body:html.replace(/<script[^>]*>[\s\S]*?<\/script>/g,'').replace(/<link[^>]*>/g,'')}))
 await page.goto('https://pingme.test/')
 await page.addStyleTag({content:'.hidden{display:none}*{box-sizing:border-box}#call-modal{position:fixed;inset:0;flex-direction:column;justify-content:space-between}#call-local-video{position:absolute}'})
 await page.addScriptTag({content:`
 const byId=id=>document.getElementById(id),account={uid:'one'},state={myName:'A'},events=[]
 const openModal=id=>{byId(id).style.display='flex';byId(id).classList.remove('hidden')}
 const closeModal=id=>{byId(id).classList.add('hidden');byId(id).style.display='none'}
 const currentChat=()=>null,showToast=()=>{},fileNote=msg=>events.push(msg),refreshStories=async()=>{}
 let call=null,unlockedTone
 let viewing,storyReady
 const visibleStories=()=>[{id:'story',pin:'peer',hasVideo:true,text:'clip'}]
 const storyStep=()=>{},rememberStory=()=>{},renderStatusBar=()=>{},scheduleViews=()=>{},storyAvatar=()=>document.createElement('span')
 const media16=async(op,data)=>op==='video'?events[0].data:events.push({op,data})
 ${part('function asData(file)','async function openStored(').split('\n    }')[0]+'\n    }'}
 ${part('async function readPhoto(file)','let productImages=')}
 ${part('let photoGeneration=','async function toggleVoiceNote')}
 ${part('let statusFile=','async function removeStory(')}
 ${part('function prepareRingback()','function ringPhone(')}
 `})
 const size=await page.evaluate(async()=>{
   const c=document.createElement('canvas');c.width=2400;c.height=1600
   const ctx=c.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,c.width,c.height)
   for(let i=0;i<22000;i++){ctx.fillStyle='hsl('+i+',60%,50%)';ctx.fillRect(i*247.123%2400,i*19.443%1600,8,5)}
   const file=await new Promise(r=>c.toBlob(r)),preview=new Image(),hd=new Image()
   preview.src=await productPhoto(file);hd.src='data:image/jpeg;base64,'+await productDetail(file)
   await Promise.all([preview.decode(),hd.decode()])
   return [preview.width,hd.width,hd.src.length]
 })
 console.log('Preview / detail pixels / encoded length',size)
 assert(size[1]>size[0]&&size[1]>=1440&&size[2]<=960024)
 await page.evaluate(async()=>{openModal('status-creator-modal');await openLiveCameraModal('environment',false,true);captureAndSendLivePhoto()})
 await page.waitForFunction(()=>statusFile?.type==='image/jpeg',null,{timeout:8000})
 await page.evaluate(async()=>{await openLiveCameraModal('environment',true,true);toggleClip()})
 await page.waitForTimeout(1400);await page.evaluate(()=>toggleClip())
 await page.waitForFunction(()=>statusFile?.type.startsWith('video/'),null,{timeout:8000})
 const video=await page.evaluate(async()=>{
   const form=byId('status-img-input').form;await publishStatus({preventDefault(){},currentTarget:form})
   return [events.length,events[0].op,events[0].data.video.length,window._liveCamStream===null]
 })
 assert(video[0]===1&&video[1]==='post_video'&&video[2]>200&&video[3])
 await page.evaluate(()=>viewStatus(0))
 await page.waitForFunction(()=>storyReady==='story'&&byId('viewer-status-video').videoWidth>0,null,{timeout:8000})
 assert(await page.evaluate(()=>{clearStoryPlayer();return !storyURL&&byId('viewer-status-video').hidden}))
 for(const [width,height] of [[360,740],[740,360]]){
   await page.setViewportSize({width,height})
   const dims=await page.evaluate(()=>{
    openModal('call-modal');byId('call-modal').classList.add('video-full')
    const r=byId('call-remote-video').getBoundingClientRect()
    return [r.width,r.height,getComputedStyle(byId('call-remote-video')).objectFit]
   })
   assert.deepEqual(dims,[width,height,'cover'])
 }
 const sound=await page.evaluate(async()=>{
   call={};prepareRingback();await unlockedTone.resume();ringback(call)
   const tone=call.waitSound,active=!!call.waitTimer
   await new Promise(r=>setTimeout(r,4200))
   const repeated=!!call.waitSound&&tone!==call.waitSound
   stopRingback(call);const stopped=!call.waitSound&&!call.waitTimer
   call={offer:{}};ringback(call)
   await unlockedTone.close()
   return [active,repeated,stopped,!call.waitTimer]
 })
 assert.deepEqual(sound,[true,true,true,true]);assert.deepEqual(errors,[])
 console.log('Camera, status clip, full screen and ringback passed')
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})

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
 const voice=await page.evaluate(async()=>{
   const measure=async(frequency,amplitude)=>{
     const ctx=new OfflineAudioContext(1,48000,48000),source=ctx.createOscillator(),gain=ctx.createGain()
     source.frequency.value=frequency;gain.gain.value=amplitude;source.connect(gain)
     speechChain(ctx,gain,ctx.destination);source.start()
     const data=(await ctx.startRendering()).getChannelData(0).slice(4800)
     return {rms:Math.sqrt(data.reduce((a,x)=>a+x*x,0)/data.length),peak:data.reduce((a,x)=>Math.max(a,Math.abs(x)),0)}
   }
   const ctx=new AudioContext(),out=ctx.createMediaStreamDestination(),tone=ctx.createOscillator(),gain=ctx.createGain()
   gain.gain.value=.04;tone.frequency.value=640;tone.connect(gain).connect(out);tone.start()
   const job={},chunks=[],rec=speechRecorder(job,out.stream)
   const done=new Promise(resolve=>rec.onstop=resolve)
   rec.ondataavailable=e=>chunks.push(e.data)
   rec.start();await new Promise(r=>setTimeout(r,750));rec.stop();await done
   const processed=!!job.fx
   releaseSpeech(job);tone.stop();out.stream.getTracks().forEach(t=>t.stop())
   const audio=await ctx.decodeAudioData(await new Blob(chunks).arrayBuffer())
   const data=audio.getChannelData(0)
   const rms=Math.sqrt(data.reduce((a,x)=>a+x*x,0)/data.length)
   await ctx.close()
   return {quiet:await measure(640,.04),low:await measure(32,.04),loud:await measure(1000,1),rms,processed,ended:rec.stream.getAudioTracks()[0].readyState}
 })
 console.log('Speech signal checks',JSON.stringify(voice))
 assert.ok(voice.processed&&voice.ended==='ended')
 assert.ok(voice.rms>.03&&voice.quiet.rms>.04&&voice.low.rms<.012&&voice.loud.peak<.97)
 await page.evaluate(async()=>{openModal('status-creator-modal');await openLiveCameraModal('environment',false,true);captureAndSendLivePhoto()})
 await page.waitForFunction(()=>statusFile?.type==='image/jpeg',null,{timeout:8000})
 await page.evaluate(async()=>{await openLiveCameraModal('environment',true,true);toggleClip()})
 assert.ok(await page.evaluate(()=>clipJob.rec.stream.getAudioTracks().some(t=>t.readyState==='live')&&clipJob.rec.stream.getVideoTracks().length===1))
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
 await page.addScriptTag({content:`
   const verifiedPin=/^peer$/,beginCall=(peer,mode)=>call={peer,mode},connectCall=c=>{events.push(c.mode)}
   state.activeChatId='peer';state.activeIsGroup=false;
   ${part('function startCall(mode)','function acceptIncomingCall()')}
 `})
 await page.evaluate(()=>{
   const b=document.createElement('button');b.id='dial';b.textContent='Dial'
   b.style.cssText='position:fixed;z-index:9999;top:10px;left:10px'
   b.onclick=()=>startCall('voice');document.body.append(b)
 })
 await page.click('#dial')
 const sound=await page.evaluate(async()=>{
   const ctx=unlockedTone,wait=ms=>new Promise(r=>setTimeout(r,ms))
   const analyser=ctx.createAnalyser();analyser.fftSize=2048
   const samples=new Float32Array(analyser.fftSize)
   function level(){
     analyser.getFloatTimeDomainData(samples)
     return Math.sqrt(samples.reduce((s,x)=>s+x*x,0)/samples.length)
   }
   const player=call.waitAudio.player
   const source=ctx.createMediaElementSource(player)
   source.connect(analyser);analyser.connect(ctx.destination)
   const mic=await navigator.mediaDevices.getUserMedia({audio:true})
   let peak=0,repeat=0,quiet=1
   for(let k=0;k<115;k++){
     const t=player.currentTime,v=level()
     if(k<30)peak=Math.max(peak,v)
     if(t>1.5&&t<3.5)quiet=Math.min(quiet,v)
     if(k>65&&t>.15&&t<.9)repeat=Math.max(repeat,v)
     if(repeat>.05)break
     await wait(50)
   }
   mic.getTracks().forEach(t=>t.stop())
   retryRingback()
   const fallback=call.waitAudio.source
   fallback.connect(analyser);await wait(250)
   const second=level()
   stopRingback(call);await wait(160)
   const silence=level()
   const stopped=player.paused&&!call.waitAudio&&byId('call-wait-audio').hidden
   const original=HTMLMediaElement.prototype.play
   HTMLMediaElement.prototype.play=()=>Promise.reject(Error('blocked'))
   call=null;startCall('video');await wait(100)
   const switched=!!call.waitAudio?.source
   stopRingback(call);HTMLMediaElement.prototype.play=original
   call={offer:{}};ringback(call)
   await ctx.close()
   return {peak,quiet,repeat,second,silence,stopped,switched,incoming:!!call.waitAudio}
 })
 console.log('Ringback RMS measurements',JSON.stringify(sound))
 assert(sound.peak>.05&&sound.quiet<.001&&sound.repeat>.05&&sound.second>.05&&sound.silence<.001)
 assert(sound.stopped&&sound.switched&&!sound.incoming);assert.deepEqual(errors,[])
 console.log('Camera, status clip, full screen and ringback passed')
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})

const fs=require('node:fs'),assert=require('node:assert/strict')
const {chromium}=require('playwright-core')
const html=fs.readFileSync('index.html','utf8')
const code=html.slice(html.indexOf('async function readPhoto'),html.indexOf('let productImages='))
async function run(){
 const browser=await chromium.launch({channel:'chrome'})
 try{
 const page=await browser.newPage()
 await page.addScriptTag({content:code})
 const results=await page.evaluate(async()=>{
 const results=[];
 for(const noisy of [false,true]){
 const c=document.createElement('canvas');c.width=2200;c.height=1500;
 const ctx=c.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,c.width,c.height);
 if(noisy){for(let i=0;i<50000;i++){ctx.fillStyle='hsl('+i+',65%,50%)';ctx.fillRect(i*247.123%2200,i*19.443%1500,6,5)}}
 ctx.font='34px sans-serif';ctx.fillStyle='black';ctx.fillText('PINGME 2026 | Harga Rp 120.000',20,100)
 const data=await productPhoto(await new Promise(resolve=>c.toBlob(resolve)));
 const img=new Image();img.src=data;await img.decode()
 if(data.length>64000||(!noisy&&img.width<1440))throw Error('limit')
 results.push([img.width,img.height,data.length])
 }
 return results
 })
 assert.equal(results.length,2)
 console.log('Photo dimensions and encoded lengths',results)
 const part=(a,b)=>{const i=html.indexOf(a),j=html.indexOf(b,i+1);assert(i>=0&&j>i,a);return html.slice(i,j)}
 const viewer=await browser.newPage({viewport:{width:360,height:760},hasTouch:true,isMobile:true})
 viewer.setDefaultTimeout(5000)
 const errors=[]
 viewer.on('pageerror',e=>errors.push(e.message))
 await viewer.setContent('<meta name="viewport" content="width=device-width, initial-scale=1"><style>body{margin:0}*{box-sizing:border-box} .hidden{display:none} .flex{display:flex} button{padding:0}'+part('    #chat-messages .message-bubble{','    #room-head>div>button')+'</style><div id="chat-messages"></div>'+part('<div id="image-viewer-modal"','<!-- KAMERA LANGSUNG -->'))
 await viewer.addScriptTag({content:[
   'const byId=id=>document.getElementById(id),state={},safePath=Boolean,escapeText=x=>String(x??""),groupAvatar=()=>"",chatText=escapeText,showToast=console.log;',
   part('function openModal(id)','function switchTab('),
   part('function mediaCaption(', 'function renderMessages('),
   part('let viewerTimer;', 'let photoGeneration='),
   part('function clipPoster(', 'async function uploadConfirmed(').replace(/^function/,'async function'),
   part('const previewFiles=new Map()', 'let roomVersion='), 
   'const currentChat=()=>({messages:[]});'
 ].join('\n')})
 await viewer.evaluate(async()=>{
   const canvas=document.createElement('canvas');canvas.width=200;canvas.height=400
   const g=canvas.getContext('2d');g.fillStyle='#267a4e';g.fillRect(0,0,200,400)
   const photo={mediaType:'image',text:'📸 Foto Kamera',mediaUrl:canvas.toDataURL(),time:'17.27'}
   const stream=canvas.captureStream(12),parts=[],rec=new MediaRecorder(stream,{mimeType:'video/webm'})
   rec.ondataavailable=e=>parts.push(e.data)
   const done=new Promise(resolve=>rec.onstop=resolve);rec.start()
   for(let i=0;i<8;i++){g.fillText(String(i),i,10);await new Promise(r=>setTimeout(r,80))}
   rec.stop();await done;stream.getTracks().forEach(t=>t.stop())
   const file=new Blob(parts,{type:'video/webm'})
   const movie={text:'🎬 Masih ngantor',mediaType:'video',fileName:'contoh.webm',filePath:'video',videoPoster:await clipPoster(file)}
   previewFiles.set('video',URL.createObjectURL(file))
   byId('chat-messages').innerHTML=[photo,movie].map((m,i)=>visualMessage(m,i,()=>'',null,{})).join('')
 })
 assert.equal(await viewer.locator('.media-caption').innerText(),'Masih ngantor')
 assert.equal(await viewer.locator('[data-visual="video"] img').count(),1)
 const thumb=await viewer.locator('[data-visual="image"] img').boundingBox()
 const frame=await viewer.locator('.media-face').first().boundingBox()
 assert.ok(Math.abs(thumb.width-frame.width)<1&&Math.abs(thumb.height-frame.height)<1&&Math.abs(thumb.height/2-thumb.width)<1,JSON.stringify({thumb,frame}))
 await viewer.tap('[data-visual="image"]')
 const checkFull=async(selector,w,h)=>{
  const b=await viewer.locator(selector).boundingBox()
  assert.ok(b&&b.width===w&&b.height===h&&b.x===0&&b.y===0,JSON.stringify(b))
 }
 await checkFull('#lightbox-img',360,760)
 await viewer.tap('#media-fit')
 assert.equal(await viewer.locator('#lightbox-img').evaluate(img=>getComputedStyle(img).objectFit),'cover')
 await viewer.tap('[aria-label="Tutup"]')
 await viewer.tap('[data-visual="video"]')
 await viewer.waitForFunction(()=>byId('lightbox-video').videoWidth>0)
 await checkFull('#lightbox-video',360,760)
 await viewer.setViewportSize({width:760,height:360})
 await checkFull('#lightbox-video',760,360)
 await viewer.tap('[aria-label="Tutup"]')
 assert.ok(await viewer.evaluate(()=>byId('lightbox-video').paused&&!byId('lightbox-video').hasAttribute('src')))
 assert.deepEqual(errors,[])
 await viewer.close()
 }finally{await browser.close()}
}
run().catch(error=>{console.error(error);process.exitCode=1})

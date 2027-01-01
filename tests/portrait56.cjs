const {chromium}=require('playwright-core'),assert=require('node:assert/strict')
const html=require('node:fs').readFileSync('index.html','utf8')
function part(a,b){const i=html.indexOf(a),j=html.indexOf(b,i);assert(i>=0&&j>i,a);return html.slice(i,j)}
async function run(){
 const browser=await chromium.launch({channel:'chrome'})
 try{
  const page=await browser.newPage({viewport:{width:360,height:740},isMobile:true,hasTouch:true})
  await page.setContent('<meta name="viewport" content="width=device-width,initial-scale=1">'+part('<dialog id="portrait-editor"','<!-- KAMERA LANGSUNG -->'))
  await page.addScriptTag({content:[
    "const state={myPin:'a'},account={uid:'test'},byId=id=>document.getElementById(id),showToast=()=>{},saveState=()=>true,renderHeader=()=>{},openModal=id=>byId(id).classList.remove('hidden');let rpcValue,photo;",
    part('async function readPhoto(', 'async function productDetail('),
    part('let viewerTimer;', 'let photoGeneration='),
    part('function squarePortrait(', 'const memberPics=')
  ].join('\n')})
  const result=await page.evaluate(async()=>{
    const canvas=document.createElement('canvas')
    canvas.width=2000;canvas.height=1600
    const g=canvas.getContext('2d')
    g.fillStyle='#fff';g.fillRect(0,0,2000,1600)
    g.fillStyle='#000'
    for(let x=200;x<1800;x+=8)g.fillRect(x,0,4,1600)
    const file=await new Promise(resolve=>canvas.toBlob(resolve))
    rpcValue=async(_,op,data)=>{if(op==='save'){photo=data;return 'v1'}return photo}
    const saved=updateMyProfilePhoto({target:{files:[file]}})
    for(let i=0;!byId('portrait-editor').open&&i<300;i++)await new Promise(r=>setTimeout(r,10))
    byId('portrait-save').click()
    await saved
    const img=byId('lightbox-img')
    await openPortrait('a',state.myPhoto);await img.decode()
    const size=img.naturalWidth,download=byId('lightbox-download-btn').href===photo.hd
    const sample=document.createElement('canvas');sample.width=100;sample.height=1
    const ctx=sample.getContext('2d');ctx.drawImage(img,0,0)
    const pixels=ctx.getImageData(0,0,100,1).data.filter((_,i)=>i%4===0)
    let finish
    rpcValue=()=>new Promise(r=>finish=r)
    const pending=openPortrait('a',state.myPhoto)
    openImageLightbox(state.myPhoto);finish(photo);await pending;await img.decode()
    const preview=img.naturalWidth
    return [size,preview,download,Math.max(...pixels)-Math.min(...pixels)>180,photo.hd.length<=1200000,photo.photo.length<=64000]
  })
  assert.deepEqual(result,[1440,180,true,true,true,true])
  await page.evaluate(async()=>{
    const canvas=document.createElement('canvas');canvas.width=1800;canvas.height=1200
    const g=canvas.getContext('2d');g.fillStyle='red';g.fillRect(0,0,900,1200);g.fillStyle='blue';g.fillRect(900,0,900,1200)
    const file=await new Promise(resolve=>canvas.toBlob(resolve))
    window.writes=0
    rpcValue=async(_,op,data)=>{if(op==='save'){writes++;photo=data;return 'v2'}return photo}
    window.startCrop=()=>{window.finished=updateMyProfilePhoto({target:{files:[file]}})}
    startCrop()
  })
  await page.waitForSelector('#portrait-editor[open]')
  assert.equal(await page.evaluate(()=>writes),0)
  const pad=await page.locator('#portrait-stage').boundingBox()
  const x=pad.x+pad.width/2,y=pad.y+pad.height/2
  await page.mouse.move(x,y);await page.mouse.down()
  await page.mouse.move(x+.2*pad.width,y-.1*pad.height,{steps:6});await page.mouse.up()
  await page.click('#portrait-save')
  await page.evaluate(()=>finished)
  const check=()=>page.evaluate(async()=>{
    const samples=[]
    for(const src of [photo.photo,photo.hd]){
      const im=new Image();im.src=src;await im.decode()
      const c=document.createElement('canvas');c.width=c.height=100
      const g=c.getContext('2d');g.drawImage(im,0,0,100,100)
      const at=(x,y)=>g.getImageData(x,y,1,1).data
      samples.push([at(60,50)[0]>200,at(80,50)[2]>200,at(50,97)[0]<60&&at(50,97)[2]<90])
    }
    return samples
  })
  assert.deepEqual(await check(),[[true,true,true],[true,true,true]])
  await page.evaluate(()=>startCrop())
  await page.click('#portrait-fit')
  const fits=await page.evaluate(()=>{
    const g=byId('portrait-stage').getContext('2d')
    for(let y=0;y<640;y+=3)for(let x=0;x<640;x+=3){
      const pixel=g.getImageData(x,y,1,1).data
      if((pixel[0]>200||pixel[2]>200)&&Math.hypot(x-320,y-320)>320)return false
    }
    return true
  })
  assert.ok(fits)
  await page.click('#portrait-fill')
  const touch=await page.context().newCDPSession(page)
  const fingers=(type,d)=>touch.send('Input.dispatchTouchEvent',{type,touchPoints:d?[{x:x-d,y,id:1},{x:x+d,y,id:2}]:[]})
  await fingers('touchStart',30)
  await fingers('touchMove',55)
  await fingers('touchEnd',0)
  assert.ok(parseInt(await page.textContent('#portrait-percent'))>145)
  await page.evaluate(()=>{const el=byId('portrait-scale');el.value=Math.log(2);el.dispatchEvent(new Event('input'))})
  assert.equal(await page.textContent('#portrait-percent'),'200%')
  await page.click('#portrait-cancel')
  await page.evaluate(()=>finished)
  assert.equal(await page.evaluate(()=>writes),1)
  assert.deepEqual(await check(),[[true,true,true],[true,true,true]])
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})

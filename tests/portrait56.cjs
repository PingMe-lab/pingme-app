const {chromium}=require('playwright-core'),assert=require('node:assert/strict')
const html=require('node:fs').readFileSync('index.html','utf8')
function part(a,b){const i=html.indexOf(a),j=html.indexOf(b,i);assert(i>=0&&j>i,a);return html.slice(i,j)}
async function run(){
 const browser=await chromium.launch({channel:'chrome'})
 try{
  const page=await browser.newPage({viewport:{width:360,height:740}})
  await page.setContent(part('<div id="image-viewer-modal"','<!-- KAMERA LANGSUNG -->'))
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
    await updateMyProfilePhoto({target:{files:[file]}})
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
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})

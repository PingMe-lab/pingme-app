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
 }finally{await browser.close()}
}
run().catch(error=>{console.error(error);process.exitCode=1})

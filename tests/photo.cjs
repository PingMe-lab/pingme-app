const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{execFileSync}=require('node:child_process'),assert=require('node:assert/strict')
const html=fs.readFileSync('index.html','utf8')
const code=html.slice(html.indexOf('async function readPhoto'),html.indexOf('let productImages='))
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'pingme-photo-'))
const file=path.join(dir,'check.html')
try{
 fs.writeFileSync(file,`<!doctype html><body><script>
 ${code}
 ;(async()=>{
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
 document.body.textContent='PASS '+JSON.stringify(results)
 })().catch(e=>document.body.textContent='FAIL '+e)
 </script>`)
 const out=execFileSync('google-chrome',['--headless','--disable-gpu','--disable-dev-shm-usage','--virtual-time-budget=15000','--dump-dom','file://'+file],{encoding:'utf8',timeout:45000})
 assert.match(out,/<body>PASS /)
 console.log(out.slice(-150))
}finally{fs.rmSync(dir,{recursive:true,force:true})}

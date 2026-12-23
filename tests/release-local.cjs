// CI only. Three independent storage contexts against disposable local Auth.
const fs=require('node:fs'),assert=require('node:assert/strict')
module.exports=async accounts=>{
 const {chromium}=require('playwright-core')
 const api='http://127.0.0.1:54321', site='http://127.0.0.1:3000/'
 require('node:child_process').execFileSync(process.execPath,['build.cjs'],{stdio:'inherit'})
 const html=fs.readFileSync('public/index.html','utf8').replace(/const SB_URL = '[^']+'/, "const SB_URL = '"+api+"'").replace(/const SB_KEY = '[^']+'/, "const SB_KEY = '"+process.env.LOCAL_ANON+"'")
 assert(!html.includes('.supabase.co')&&html.includes('23.7.5-uji')&&process.env.LOCAL_ANON)
 assert(fs.readFileSync('public/PingMe-23.0.13.apk').equals(fs.readFileSync('android/PingMe-23.0.13.apk')))
 console.log('RELEASE PASS build, APK checksum and packaged bytes')
 const server=require('node:http').createServer((req,res)=>{
  const path=new URL(req.url,site).pathname.slice(1)||'index.html'
  if(!/^[\w.-]+\.(js|css|html|png|json|mp3)$/.test(path)||!fs.existsSync('public/'+path)){res.writeHead(404);return res.end()}
  res.setHeader('Content-Type',({js:'application/javascript',html:'text/html',css:'text/css',png:'image/png',json:'application/json',mp3:'audio/mpeg'})[path.split('.').pop()])
  res.end(path==='index.html'?html:fs.readFileSync('public/'+path))
 })
 const browser=await chromium.launch({channel:'chrome',args:['--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']})
 try{
  await new Promise(r=>server.listen(3000,'127.0.0.1',r))
  const pages=[]
  for(const [i,x] of accounts.entries()){
   const ctx=await browser.newContext({viewport:{width:[360,390,412][i],height:800},isMobile:true,hasTouch:true})
   const p=await ctx.newPage()
   p.setDefaultTimeout(15000)
   await p.goto(site)
   await p.waitForFunction(()=>typeof chatOp==='function'&&typeof client==='function'&&window.supabase&&window.P22)
   const {access_token,refresh_token}=(await x.c.auth.getSession()).data.session
   const ok=await p.evaluate(async s=>!(await client().auth.setSession(s)).error,{access_token,refresh_token})
   assert(ok)
   pages.push(p)
  }
  console.log('RELEASE PASS 3 separate Chrome sessions, built app loaded')
  const [A,B,C]=pages
  const chat=(p,op,data={})=>p.evaluate(([op,data])=>chatOp(op,data),[op,data])
  const room=await chat(A,'create',{text:'Browser rehearsal',members:accounts.slice(1).map(x=>x.pin)})
  const read=async p=>(await chat(p,'sync')).find(g=>g.id===room)?.posts.map(x=>x.body)
  const peer=accounts[2].pin
  await chat(A,'post',{room,text:'one'})
  assert.deepEqual(await read(C),['one'])
  await chat(A,'remove',{room,peer})
  assert.equal(await read(C),undefined)
  await chat(B,'post',{room,text:'two'})
  await chat(A,'add',{room,peer})
  await chat(C,'post',{room,text:'three'})
  assert.deepEqual(await read(B),['one','two','three'])
  assert.deepEqual(await read(C),['one','three'])
  assert.deepEqual(await read(A),['one','two','three'])
  console.log('RELEASE PASS A/B/C group send, remove, rejoin, history separation')
  await A.evaluate(()=>navigator.serviceWorker.register('/sw.js'))
  await A.waitForFunction(()=>!!navigator.serviceWorker.controller)
  const files=await A.evaluate(async()=>{const c=await caches.open('pingme-pwa-v2375-uji');return (await c.keys()).map(k=>new URL(k.url).pathname)})
  assert(files.includes('/index.html'))
  for(const x of ['app.css','secure.js','supabase.js','jsQR.js','qrcode.js'])assert(files.includes('/'+x))
  console.log('RELEASE PASS 5 offline assets cached')
  await A.context().setOffline(true)
  await A.reload({waitUntil:'domcontentloaded'})
  assert(await A.evaluate(()=>!!window.supabase&&!!window.P22&&!!window.QRCode&&!!window.jsQR&&[...document.styleSheets].some(s=>s.href?.endsWith('/app.css')&&s.cssRules.length)))
  console.log('RELEASE PASS first offline reload SDK, security, QR and CSS')
 }finally{await browser.close();server.close()}
}

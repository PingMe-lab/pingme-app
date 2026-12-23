// Disposable local Supabase and local mail catcher only.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm')
const {webcrypto,randomUUID}=require('node:crypto')
const api='http://127.0.0.1:54321',site='http://127.0.0.1:3000/'
const html=fs.readFileSync('index.html','utf8'),mail=fs.readFileSync('tests/supabase.cjs','utf8')
const wait=ms=>new Promise(r=>setTimeout(r,ms))
const confirm=vm.runInNewContext('('+mail.slice(mail.indexOf('async function confirm('),mail.indexOf('async function device('))+')',{fetch,URL,site,wait})
const code=html.slice(html.indexOf('    const proofKey='),html.indexOf('    async function enrolReturn('))
function device(apk){
 const store=new Map(),localStorage={getItem:k=>store.get(k)||null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)}
 const sdk=require('@supabase/supabase-js'),key=process.env.LOCAL_ANON
 assert(key)
 const main=sdk.createClient(api,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}})
 const ctx={nativeEntry:()=>apk,isSecureContext:true,crypto:webcrypto,localStorage,SB_URL:api,SB_KEY:key,bindingKey:'owner',client:()=>main,supabase:{createClient:(url,key,options)=>sdk.createClient(url,key,{...options,global:{fetch:async(url,init)=>{
   if(String(url).includes('/signup')){
     const body=JSON.parse(init.body)
     assert.equal(body.code_challenge_method?.toLowerCase(),'s256')
     assert.equal(body.code_challenge?.length,43)
     assert(!body.code_verifier)
     console.log('PASS S256 challenge')
   }
   return fetch(url,init)
 }}})}}
 ctx.window=ctx
 vm.runInNewContext(code,ctx)
 return ctx
}
async function run(apk){
 const d=device(apk),email=randomUUID()+'@example.com',password=randomUUID()+'AA7!'
 const r=await d.enrolAuth(email).signUp({email,password,options:{emailRedirectTo:site,data:{signup_target:apk?'apk':'web'}}})
 assert.equal(r.error?.code,undefined);assert(!r.data.session)
 const entry=d.pendingProof();assert(entry)
 d.localStorage.setItem('pingme_pending_email',email)
 const callback=new URL(await confirm(email)),code=callback.searchParams.get('code')
 assert(code&&!callback.hash)
 const other=device(false)
 assert(!other.pendingProof())
 assert(!(await other.client().auth.getSession()).data.session)
 if(apk){
  const login=await d.client().auth.signInWithPassword({email,password})
  assert(login.data.session?.user.email_confirmed_at)
 }else{
  assert(await d.finishEnrolment(code,entry))
  assert(!d.pendingProof())
  assert.equal((await d.client().auth.getUser()).data.user.email,email)
  assert(!await d.finishEnrolment(code,entry))
  await lifecycle(d.client(),email,password)
 }
 console.log('PASS',apk?'isolated browser + original Android sign-in':'PKCE exchange + replay refusal')
}

// Exercise the application bundle with separate per-device memory stores.
function checked(result){
 if(result.error)throw result.error
 return result.data
}
function app(client,owner){
 const box={state:{myPin:owner.pin,contacts:[],groups:[],vault:[],bots:[],channels:[]}}
 const storage=new Map()
 const dbHistory=async(k,...v)=>v.length?storage.set(k,structuredClone(v[0])):structuredClone(storage.get(k))
 const rpcValue=async(name,op,data)=>checked(await client.rpc(name,{op,data}))
 const merge=html.slice(html.indexOf('    function combineData('),html.indexOf('    async function restoreTransfer('))
 const source=require('../build.cjs')()
 const memory={removeItem(){},setItem(){}}
 new Function('window','state','account','dbHistory','rpcValue','saveState','localStorage','sessionStorage','verifiedPin','sixPin',merge+'\n'+source)(
  box,box.state,owner,dbHistory,rpcValue,async()=>true,memory,memory,/^PM-[A-F0-9]{12}$/,/^[0-9]{6}$/)
 return box
}
async function lifecycle(src,email,password){
 const uid=checked(await src.auth.getUser()).user.id
 checked(await src.from('pingme_accounts').insert({owner_id:uid}))
 const identity=async c=>checked(await c.from('pingme_accounts').select('pin,contact_pin').eq('owner_id',uid).single())
 const original=await identity(src),owner={uid,pin:original.pin}
 assert.match(original.contact_pin,/^[0-9]{6}$/)
 assert.equal(checked(await src.rpc('pingme_activate',{take_over:false})),true)
 const first=app(src,owner).P22
 const file=(await first.prepareFile()).backup
 const fp=await first.restoreFile(file,'')
 assert(first.modern(file))
 console.log('PASS fresh PIN and modern file without manual code')
 const dst=device(true).client()
 checked(await dst.auth.signInWithPassword({email,password}))
 assert.equal(checked(await dst.rpc('pingme_activate',{take_over:false})),false)
 const box=app(dst,owner),next=box.P22
 const cancel=await next.beginMove(owner)
 await next.handoff('cancel',{id:cancel.id})
 assert.equal(await first.handoff('pending'),null)
 assert.equal(checked(await src.rpc('pingme_current')),true)
 console.log('PASS cancelled move leaves source active')
 const move=await next.beginMove(owner),pending=await first.handoff('pending')
 assert.equal(await next.collectMove(owner,move),false)
 const fixture={myName:'Fixture',contacts:[],groups:[],vault:[{title:'test',secret:'synthetic'}]}
 await first.approveMove(pending,move.code,fixture)
 assert.equal(await next.collectMove(owner,move),true)
 assert.equal(await next.handoff('finish',{id:move.id,proof:move.proof}),true)
 await next.installMove()
 assert.deepEqual(box.state.vault,fixture.vault)
 assert.equal(await next.fp((await next.load()).bundle),fp)
 assert.deepEqual(await identity(dst),original)
 assert.equal(checked(await src.rpc('pingme_current')),false)
 assert.equal(checked(await dst.rpc('pingme_current')),true)
 console.log('PASS approved handoff preserves PIN, key and vault, old app session inactive')
 await wait(1800)
 checked(await dst.auth.resetPasswordForEmail(email,{redirectTo:site}))
 const fragment=new URLSearchParams(new URL(await confirm(email,true)).hash.slice(1))
 assert.equal(fragment.get('type'),'recovery')
 const reset=device(false).client(),newPass=randomUUID()+'Zz9!'
 checked(await reset.auth.setSession({access_token:fragment.get('access_token'),refresh_token:fragment.get('refresh_token')}))
 assert.equal(checked(await reset.auth.getUser()).user.id,uid)
 checked(await reset.auth.updateUser({password:newPass}))
 checked(await reset.auth.signOut({scope:'local'}))
 const recovered=device(true).client()
 checked(await recovered.auth.signInWithPassword({email,password:newPass}))
 assert.deepEqual(await identity(recovered),original)
 assert.equal(checked(await recovered.rpc('pingme_activate',{take_over:true})),true)
 assert.equal(await app(recovered,owner).P22.restoreFile(file,''),fp)
 console.log('PASS recovery mail, new password, original PIN and original modern file restore')
}

run(false).then(()=>run(true)).then(()=>process.exit(0)).catch(e=>{console.error(e.name,e.code,(e.stack||'').replaceAll('lifecycle-local.cjs','pkce-local.cjs').split('\n').filter(l=>l.includes('pkce-local.cjs')).slice(0,3));process.exit(1)})

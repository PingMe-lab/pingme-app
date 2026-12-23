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
 }
 console.log('PASS',apk?'isolated browser + original Android sign-in':'PKCE exchange + replay refusal')
}
run(false).then(()=>run(true)).then(()=>process.exit(0)).catch(e=>{console.error(e.name,e.code,e.stack.split('\n').filter(l=>l.includes('pkce-local.cjs')).slice(0,3));process.exit(1)})

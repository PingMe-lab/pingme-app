const vm=require('node:vm'),assert=require('node:assert/strict'),html=require('node:fs').readFileSync('index.html','utf8')
const src=html.slice(html.indexOf('    const proofKey='),html.indexOf('    async function enrolReturn('))
const head=html.split('<script type="text/javascript">')[1].split('</script>')[0]
const code='12345678-1234-1234-1234-123456789012',email='tester@example.invalid'
for(const search of ['?code='+code,'?code='+code+'&code=x','?error=expired']){
 const ctx={window:{addEventListener(){}},location:{hash:'',search,pathname:'/'},history:{replaceState(a,b,path){assert.equal(path,'/')}},URLSearchParams}
 vm.runInNewContext(head,ctx)
 if(search==='?code='+code)assert.equal(ctx.window.takeEnrolment(),code)
 assert(!ctx.window.takeEnrolment)
}
async function test(mode){
 const db=new Map([['pingme_pending_email',email]])
 const localStorage={getItem:k=>db.get(k),setItem:(k,v)=>db.set(k,v),removeItem:k=>db.delete(k)}
 const user={id:'a',email,email_confirmed_at:true},session={user,access_token:'sample',refresh_token:'sample'}
 let installed=0,exchanged=0,revoked=0
 const ctx={localStorage,SB_URL:'test',SB_KEY:'test',nativeEntry:()=>false,bindingKey:'owner',isSecureContext:true,crypto:require('crypto').webcrypto,
 client:()=>({auth:{getSession:async()=>({data:{session:mode==='active'?session:null}}),setSession:async()=>{installed++;return {data:{session}}}}}),
 supabase:{createClient:(url,key,{auth})=>{
  assert.equal(auth.flowType,'pkce');assert(!auth.detectSessionInUrl)
  const k=auth.storageKey+'-code-verifier'
  return {auth:{
   signUp:()=>{auth.storage.setItem(k,'dummy');auth.storage.setItem(auth.storageKey,'session')},
   exchangeCodeForSession:async()=>{exchanged++;assert.equal(auth.storage.getItem(k),'dummy');auth.storage.removeItem(k);return {data:{session}}},
   getUser:async()=>({data:{user:{...user,email:mode==='mismatch'?'wrong':email,email_confirmed_at:mode!=='unconfirmed'}}}),
   signOut:async()=>{revoked++}
  }}
 }}}
 ctx.window=ctx
 vm.runInNewContext(src,ctx)
 ctx.enrolAuth(email).signUp()
 assert(!db.has('pm-enrol-v1'))
 const entry=ctx.pendingProof()
 if(mode==='expired')db.set('pm-enrol-v1-code-verifier',JSON.stringify({...entry,expires:0}))
 if(mode==='other')db.set('owner','other')
 if(mode==='no-proof')db.clear()
 if(mode==='android')ctx.nativeEntry=()=>true
 const accepted=await ctx.finishEnrolment(code,entry)
 assert.equal(accepted,mode==='valid')
 assert.equal(installed,Number(accepted))
 assert.equal(revoked,exchanged-installed)
 assert(!await ctx.finishEnrolment(code,entry))
}
Promise.all(['valid','other','expired','active','mismatch','no-proof','unconfirmed','android'].map(test)).then(()=>console.log('PASS callback cleanup, isolation, replay, expiry, active account, ownership, confirmed email'))

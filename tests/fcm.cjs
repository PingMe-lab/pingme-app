const assert=require('node:assert/strict')
const crypto=require('node:crypto')
const vm=require('node:vm')
const fs=require('node:fs')
const project='pingme-3e1db'
const env={PINGME_WEBPUSH:JSON.stringify({seal:crypto.randomBytes(32).toString('base64url')})}
const binding=crypto.randomUUID(),android='T'.repeat(130),call=crypto.randomUUID()
let sealed,posted,deny=false,profile=[{contact_pin:"123456"}]
async function fetch(url,opt){
 if(url.endsWith('/pingme_accounts?select=contact_pin&limit=2')){
   assert.equal(opt.headers.authorization,'Bearer dummy')
   return {ok:true,json:async()=>profile}
 }
 if(url.endsWith('/pingme_chat')){
   if(deny)return {ok:false}
   const {op,data}=JSON.parse(opt.body)
   if(op==='subscribe')sealed=data.sealed
   return {ok:true,json:async()=>sealed}
 }
 if(url.startsWith('https://iamcredentials.googleapis.com/'))return {ok:true,json:async()=>({accessToken:'temp'})}
 if(url==='https://sts.googleapis.com/v1/token')return {ok:true,json:async()=>({access_token:'mock'})}
 assert.equal(url,'https://fcm.googleapis.com/v1/projects/pingme-3e1db/messages:send')
 posted=JSON.parse(opt.body).message
 return {ok:true}
}
const ctx={URL,URLSearchParams,AbortSignal,Buffer,process:{env},module:{},require:x=>x==='web-push'?{}:require(x),fetch}
vm.runInNewContext(fs.readFileSync('api/ring.js','utf8'),ctx)
async function invoke(body,auth=true){
 const res={code:200,setHeader(){},status(n){this.code=n;return this},json(v){this.value=v},end(){}}
 await ctx.module.exports({headers:auth?{authorization:'Bearer dummy'}:{},body,method:body?'POST':'GET',query:{android:'1'}},res)
 return res
}
;(async()=>{
 const sub={op:'subscribe',sub:{android,binding}},ring={op:'ring',caller:'999999',call,peer:'PM-123456789ABC',mode:'video'}
 assert.equal((await invoke(sub)).code,503)
 assert.equal((await invoke(null)).code,503)
 env.PINGME_ANDROID_API_KEY='AIza'+'a'.repeat(35)
 const claims={sub:'owner:pme51203-4834:project:pingme-app:environment:production',project_id:'prj_tXtR46pzssbZOgYo50SkV1X2p4YP',owner_id:'team_TQre1itljgkTTcttMpQOEp4f',iss:'https://oidc.vercel.com/pme51203-4834',aud:'https://vercel.com/pme51203-4834'}
 const mock=x=>'mock.'+Buffer.from(JSON.stringify(x)).toString('base64url')+'.mock'
 env.VERCEL_OIDC_TOKEN=mock({...claims,sub:'preview'})
 assert.equal((await invoke(null)).code,503)
 env.VERCEL_OIDC_TOKEN=mock(claims)
 assert.deepEqual(Object.keys((await invoke(null)).value).sort(),['app','key','project','sender'])
 assert.equal((await invoke(sub,false)).code,401)
 assert.equal((await invoke({op:'subscribe',sub:{android:'?',binding}})).code,400)
 assert.equal((await invoke(sub)).code,200)
 assert(!sealed.includes(android))
 deny=true;assert.equal((await invoke(ring)).code,403);assert(!posted)
 deny=false;assert((await invoke(ring)).value.submitted)
 assert.equal(posted.token,android)
 assert.deepEqual(posted.data,{kind:'ring',binding,id:call,video:'1',caller:'123456'})
 profile=[]
 assert((await invoke(ring)).value.submitted)
 assert.deepEqual(posted.data,{kind:'ring',binding,id:call,video:'1'})
 assert.equal(posted.android.restricted_package_name,'id.pingme.app')
 assert.equal(posted.android.ttl,'30s')
 console.log('PASS simulated FCM dispatch, rejected sessions and config isolation')
})().catch(e=>{console.error(e);process.exitCode=1})

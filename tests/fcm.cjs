const assert=require('node:assert/strict')
const crypto=require('node:crypto')
const vm=require('node:vm')
const fs=require('node:fs')
const project='sample-test'
const env={PINGME_WEBPUSH:JSON.stringify({seal:crypto.randomBytes(32).toString('base64url')})}
const binding=crypto.randomUUID(),android='T'.repeat(130),call=crypto.randomUUID()
let sealed,posted,deny=false
async function fetch(url,opt){
 if(url.endsWith('/pingme_chat')){
   if(deny)return {ok:false}
   const {op,data}=JSON.parse(opt.body)
   if(op==='subscribe')sealed=data.sealed
   return {ok:true,json:async()=>sealed}
 }
 if(url==='https://oauth2.googleapis.com/token')return {ok:true,json:async()=>({access_token:'mock'})}
 assert.equal(url,'https://fcm.googleapis.com/v1/projects/sample-test/messages:send')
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
 const sub={op:'subscribe',sub:{android,binding}},ring={op:'ring',call,peer:'PM-123456789ABC',mode:'video'}
 assert.equal((await invoke(sub)).code,503)
 assert.equal((await invoke(null)).code,503)
 env.PINGME_FCM=JSON.stringify({project,sender:'123456',app:'1:123456:android:123abc',key:'AIza'+'a'.repeat(35),client_email:'example@sample-test.iam.gserviceaccount.com',private_key:crypto.generateKeyPairSync('rsa',{modulusLength:2048}).privateKey.export({type:'pkcs8',format:'pem'})})
 assert.deepEqual(Object.keys((await invoke(null)).value).sort(),['app','key','project','sender'])
 assert.equal((await invoke(sub,false)).code,401)
 assert.equal((await invoke({op:'subscribe',sub:{android:'?',binding}})).code,400)
 assert.equal((await invoke(sub)).code,200)
 assert(!sealed.includes(android))
 deny=true;assert.equal((await invoke(ring)).code,403);assert(!posted)
 deny=false;assert((await invoke(ring)).value.submitted)
 assert.equal(posted.token,android)
 assert.deepEqual(posted.data,{kind:'ring',binding,id:call,video:'1'})
 assert.equal(posted.android.restricted_package_name,'id.pingme.app')
 assert.equal(posted.android.ttl,'30s')
 console.log('PASS simulated FCM dispatch, rejected sessions and config isolation')
})().catch(e=>{console.error(e);process.exitCode=1})

// Only verified, currently active PingMe sessions can obtain short-lived relay credentials.
const api = 'https://mrpplokhcoyphapawtmd.supabase.co'
const apikey = 'sb_publishable_xSpb9htVWreV0TgSLtYXcg_EhJ1VIdd'
const push=require('web-push')
const crypto=require('node:crypto')
const fcmProject='pingme-3e1db'
const sender='554844474436'
const app='1:554844474436:android:6cabb0361c549431a34011'
async function identity(){
  try{
    const jwt=process.env.VERCEL_OIDC_TOKEN||await (await import('@vercel/oidc')).getVercelOidcToken()
    const claims=JSON.parse(Buffer.from(jwt.split('.')[1],'base64url'))
    if(claims.sub!=='owner:pme51203-4834:project:pingme-app:environment:production'||
       claims.project_id!=='prj_tXtR46pzssbZOgYo50SkV1X2p4YP'||claims.owner_id!=='team_TQre1itljgkTTcttMpQOEp4f'||
       claims.iss!=='https://oidc.vercel.com/pme51203-4834'||claims.aud!=='https://vercel.com/pme51203-4834')return null
    return jwt
  }catch{return null}
}
async function androidConfig(){
  const key=process.env.PINGME_ANDROID_API_KEY
  if(!await identity()||!/^AIza[\w-]{35}$/.test(key))return null
  return {app,sender,project:fcmProject,key}
}
let cached,pending,verification
async function requestToken(){
  const jwt=await identity()
  if(!jwt)throw Error('identity')
  async function post(url,body,auth){
    const headers={'Content-Type':'application/json'}
    if(auth)headers.Authorization='Bearer '+auth
    const r=await fetch(url,{method:'POST',headers,body:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(3200)})
    if(!r.ok)throw Error((auth?'iam':'sts')+r.status)
    return r.json()
  }
  const s=await post('https://sts.googleapis.com/v1/token',{
    grantType:'urn:ietf:params:oauth:grant-type:token-exchange',
    audience:'//iam.googleapis.com/projects/'+sender+'/locations/global/workloadIdentityPools/pingme-vercel/providers/production',
    scope:'https://www.googleapis.com/auth/cloud-platform',
    requestedTokenType:'urn:ietf:params:oauth:token-type:access_token',
    subjectTokenType:'urn:ietf:params:oauth:token-type:jwt',subjectToken:jwt
  })
  if(!s.access_token)throw Error('exchange')
  const u=await post('https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/pingme-send@'+fcmProject+'.iam.gserviceaccount.com:generateAccessToken',
    {scope:['https://www.googleapis.com/auth/firebase.messaging'],lifetime:'900s'},s.access_token)
  if(!u.accessToken)throw Error('sender')
  cached={value:u.accessToken,exp:Date.now()+780000}
  return cached.value
}
function senderToken(){
  if(cached&&cached.exp>Date.now())return cached.value
  return pending||=requestToken().finally(()=>{pending=null})
}
async function androidSend(dest,op,id,mode){
  const config=await androidConfig()
  if(!config||!['ring','missed','test','message','group'].includes(op))return false
  const token=await senderToken()
  const data={kind:op,binding:dest.binding}
  if(op==='ring'||op==='missed'){data.id=id;data.video=mode==='video'?'1':'0'}
  const message={token:dest.android,data,android:{restricted_package_name:'id.pingme.app',priority:'HIGH',ttl:op==='ring'?'30s':'60s'}}
  const r=await fetch('https://fcm.googleapis.com/v1/projects/'+config.project+'/messages:send',{method:'POST',redirect:'error',signal:AbortSignal.timeout(4000),
    headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({message})})
  if(!r.ok)throw Object.assign(Error(),{statusCode:r.status})
  return true
}
function issue(subscription){
  if(typeof subscription?.endpoint!=='string'||!subscription.endpoint)return 'ENDPOINT'
  try{
    if(!allowedHost(subscription))return 'PROVIDER'
  }catch{return 'ENDPOINT'}
  if(!subscription.keys?.p256dh||!subscription.keys?.auth)return 'KEYS'
  return null
}
function allowed(subscription){return !issue(subscription)}
function allowedHost(subscription){
  const url=new URL(subscription.endpoint)
  // Chromium's alternate FCM endpoint. Keep browser-issued URLs intact.
  if(url.hostname==='jmt17.google.com')return /^https:\/\/jmt17\.google\.com\/fcm\/send\/[a-zA-Z0-9_:-]{1,4096}$/.test(subscription.endpoint)
  return url.protocol==='https:'&&!url.port&&!url.username&&!url.password&&
    /^(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|(?:[a-z0-9-]+\.)*push\.apple\.com|(?:[a-z0-9-]+\.)*notify\.windows\.com)$/.test(url.hostname)
}
function seal(sub,key){
  const iv=crypto.randomBytes(12)
  const cipher=crypto.createCipheriv('aes-256-gcm',key,iv)
  const bytes=Buffer.concat([cipher.update(JSON.stringify(sub)),cipher.final()])
  return Buffer.concat([iv,cipher.getAuthTag(),bytes]).toString('base64url')
}
function unseal(value,key){
  const b=Buffer.from(value,'base64url')
  const decipher=crypto.createDecipheriv('aes-256-gcm',key,b.subarray(0,12))
  decipher.setAuthTag(b.subarray(12,28))
  return JSON.parse(Buffer.concat([decipher.update(b.subarray(28)),decipher.final()]))
}
module.exports=async(req,res)=>{
  res.setHeader('Cache-Control','private, no-store')
  if(req.method==='GET'&&req.query?.android==='verify'){
    if(!await androidConfig())return res.status(503).json({stage:'config'})
    if(!verification)verification=(async()=>{
      try{
        const token=await senderToken()
        const r=await fetch('https://fcm.googleapis.com/v1/projects/'+fcmProject+'/messages:send',{
          method:'POST',redirect:'error',signal:AbortSignal.timeout(5000),
          headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
          body:JSON.stringify({validate_only:true,message:{topic:'pingme-config-check',data:{kind:'test'},android:{priority:'HIGH',restricted_package_name:'id.pingme.app',ttl:'30s'}}})
        })
        return {stage:'fcm',status:r.status,validated:r.ok}
      }catch(e){return {stage:/^(iam|sts)[0-9]{3}$/.test(e.message)?e.message:'auth'}}
    })()
    return res.json(await verification)
  }
  if(req.method==='GET'&&req.query?.android==='1'){
    const config=await androidConfig()
    return config?res.json(config):res.status(503).json({configured:false,identity:!!(await identity())})
  }
  if(req.method==='GET'&&req.query?.health==='1'){
    try{
      const c=JSON.parse(process.env.PINGME_WEBPUSH)
      const ec=crypto.createECDH('prime256v1')
      ec.setPrivateKey(Buffer.from(c.privateKey,'base64url'))
      if(ec.getPublicKey().toString('base64url')!==c.publicKey.replace(/=+$/,'')||
          Buffer.from(c.seal,'base64url').length!==32)throw Error()
      return res.json({configured:true})
    }catch(_){return res.status(503).json({configured:false})}
  }
  if(req.method!=='POST')return res.status(405).end()
  const authorization=req.headers.authorization||''
  if(!/^Bearer [A-Za-z0-9._-]+$/.test(authorization))return res.status(401).end()
  try{
    const {op,sub,call,mode,peer,room,key:messageKey}=req.body
    const config=JSON.parse(process.env.PINGME_WEBPUSH)
    const key=Buffer.from(config.seal,'base64url')
    if(op==='key')return res.json({key:config.publicKey})
    const uuid=x=>typeof x==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(x)
    const contact=typeof peer==='string'&&/^PM-[0-9A-F]{12}$/.test(peer)
    let data
    if(op==='subscribe'){
      if(sub?.android!==undefined){
        if(!await androidConfig())return res.status(503).end()
        if(typeof sub.android!=='string'||!/^[-_a-zA-Z0-9:]{40,2048}$/.test(sub.android)||!uuid(sub.binding))return res.status(400).end()
        data={sealed:seal({android:sub.android,binding:sub.binding},key)}
      }else{
      const error=issue(sub)
      if(error)return res.status(400).json({error})
      data={sealed:seal(sub,key)}
      }
    }
    else if((op==='ring'||op==='missed')&&uuid(call)&&contact)data={peer,call}
    else if(op==='message'&&contact&&uuid(messageKey))data={peer,key:messageKey}
    else if(op==='group'&&uuid(room))data={room}
    else if(op==='test')data={}
    else return res.status(400).end()
    const rpc=op==='subscribe'||op==='ring'?'pingme_chat':'pingme_alert'
    const r=await fetch(api+'/rest/v1/rpc/'+rpc,{method:'POST',redirect:'error',
      headers:{apikey,authorization,'Content-Type':'application/json'},body:JSON.stringify({op,data}),signal:AbortSignal.timeout(5000)})
    if(!r.ok)return res.status(403).end()
    if(op==='subscribe')return res.json({ok:true})
    const result=await r.json()
    const queue=op==='ring'?(result?[result]:[]):(result?.targets||[])
    const ttl=op==='ring'?40:op==='test'?60:3600
    const payload=JSON.stringify({kind:op,id:op==='ring'||op==='missed'?call:undefined,
      video:mode==='video',group:req.body.group===true,seq:result?.seq,room:result?.room,until:Date.now()+ttl*1000})
    let sent=0,testStatus=0
    async function drain(){
      while(queue.length){
        try{
          const dest=unseal(queue.pop(),key)
          if(dest.android){if(await androidSend(dest,op,call,mode))sent++;continue}
          if(!allowed(dest))continue
          await push.sendNotification(dest,payload,{
            TTL:ttl,urgency:'high',timeout:5500,
            vapidDetails:{subject:'mailto:pme51203@gmail.com',publicKey:config.publicKey,privateKey:config.privateKey}
          })
          sent++
        }catch(e){
          testStatus=Number(e.statusCode)||0
          console.warn('push delivery failed',testStatus)
        }
      }
    }
    await Promise.all(Array.from({length:Math.min(12,queue.length)},drain))
    if(op==='test'&&!sent)return res.json({ok:true,submitted:false,testStatus})
    return res.json({ok:true,submitted:sent>0})
  }catch(_){return res.status(503).end()}
}

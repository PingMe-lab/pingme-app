// Only verified, currently active PingMe sessions can obtain short-lived relay credentials.
const api = 'https://mrpplokhcoyphapawtmd.supabase.co'
const apikey = 'sb_publishable_xSpb9htVWreV0TgSLtYXcg_EhJ1VIdd'
const push=require('web-push')
const crypto=require('node:crypto')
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
      const error=issue(sub)
      if(error)return res.status(400).json({error})
      data={sealed:seal(sub,key)}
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

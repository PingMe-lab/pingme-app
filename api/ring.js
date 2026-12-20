// Only verified, currently active PingMe sessions can obtain short-lived relay credentials.
const api = 'https://mrpplokhcoyphapawtmd.supabase.co'
const apikey = 'sb_publishable_xSpb9htVWreV0TgSLtYXcg_EhJ1VIdd'
const push=require('web-push')
const crypto=require('node:crypto')
function allowed(subscription){
  const url=new URL(subscription.endpoint)
  return url.protocol==='https:'&&!url.port&&!url.username&&!url.password&&
    /^(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|(?:[a-z0-9-]+\.)*push\.apple\.com|(?:[a-z0-9-]+\.)*notify\.windows\.com)$/.test(url.hostname)&&
    !!subscription.keys?.p256dh && !!subscription.keys?.auth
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
  if(req.method!=='POST')return res.status(405).end()
  const authorization=req.headers.authorization||''
  if(!/^Bearer [A-Za-z0-9._-]+$/.test(authorization))return res.status(401).end()
  try{
    const {op,sub,call,mode,peer}=req.body
    const config=JSON.parse(process.env.PINGME_WEBPUSH)
    const key=Buffer.from(config.seal,'base64url')
    if(op==='key')return res.json({key:config.publicKey})
    let data
    if(op==='subscribe'&&allowed(sub))data={sealed:seal(sub,key)}
    else if(op==='ring'&&/^[a-f0-9-]{36}$/.test(call)&&/^PM-[0-9A-F]{12}$/.test(peer))data={peer,call}
    else return res.status(400).end()
    const r=await fetch(api+'/rest/v1/rpc/pingme_chat',{method:'POST',redirect:'error',
      headers:{apikey,authorization,'Content-Type':'application/json'},body:JSON.stringify({op,data}),signal:AbortSignal.timeout(5000)})
    if(!r.ok)return res.status(403).end()
    if(op==='ring'){
      const sealed=await r.json()
      if(sealed){
        const dest=unseal(sealed,key)
        if(!allowed(dest))throw Error()
        await push.sendNotification(dest,JSON.stringify({id:call,video:mode==='video',until:Date.now()+35000}),{
          TTL:35,urgency:'high',timeout:5500,
          vapidDetails:{subject:'mailto:pme51203@gmail.com',publicKey:config.publicKey,privateKey:config.privateKey}
        })
      }
    }
    return res.json({ok:true})
  }catch(_){return res.status(503).end()}
}

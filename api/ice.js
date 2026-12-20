// Only verified, currently active PingMe sessions can obtain short-lived relay credentials.
const api = 'https://mrpplokhcoyphapawtmd.supabase.co'
const apikey = 'sb_publishable_xSpb9htVWreV0TgSLtYXcg_EhJ1VIdd'
module.exports = async (req,res) => {
  res.setHeader('Cache-Control','private, no-store')
  if (req.method !== 'POST') return res.status(405).end()
  const authorization=req.headers.authorization || ''
  if (!/^Bearer [A-Za-z0-9._-]+$/.test(authorization)) return res.status(401).end()
  const key=process.env.PINGME_TURN_ID, secret=process.env.PINGME_TURN_SECRET
  if (!key || !secret) return res.status(200).json({iceServers:[]})
  try {
    const signal=AbortSignal.timeout(4000)
    const active=await fetch(api+'/rest/v1/rpc/pingme_current',{method:'POST',headers:{apikey,authorization,'Content-Type':'application/json'},body:'{}',redirect:'error',signal})
    if (!active.ok || await active.json()!==true) return res.status(403).end()
    const response=await fetch('https://rtc.live.cloudflare.com/v1/turn/keys/'+encodeURIComponent(key)+'/credentials/generate-ice-servers',{
      method:'POST',headers:{Authorization:'Bearer '+secret,'Content-Type':'application/json'},body:JSON.stringify({ttl:3600}),redirect:'error',signal
    })
    if (!response.ok) throw Error()
    const {iceServers}=await response.json()
    const list=[iceServers].flat().map(({urls,username,credential})=>({
      urls:[urls].flat().filter(url=>/^turns?:turn\.cloudflare\.com:(3478|443|5349)(\?|$)/.test(url)),username,credential
    })).filter(x=>x.urls.length && x.username && x.credential)
    if (!list.length) throw Error()
    res.status(200).json({iceServers:list})
  } catch (_) {res.status(503).end()}
}

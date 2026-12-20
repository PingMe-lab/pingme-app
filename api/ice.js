// Only verified, currently active PingMe sessions can obtain short-lived relay credentials.
const api = 'https://mrpplokhcoyphapawtmd.supabase.co'
const apikey = 'sb_publishable_xSpb9htVWreV0TgSLtYXcg_EhJ1VIdd'
module.exports = async (req,res) => {
  res.setHeader('Cache-Control','private, no-store')
  if (req.method !== 'POST') return res.status(405).end()
  const authorization=req.headers.authorization || ''
  if (!/^Bearer [A-Za-z0-9._-]+$/.test(authorization)) return res.status(401).end()
  const token=process.env.TURNIX_API_TOKEN?.trim()
  if (!token) return res.status(200).json({iceServers:[]})
  try {
    const signal=AbortSignal.timeout(4000)
    const active=await fetch(api+'/rest/v1/rpc/pingme_current',{method:'POST',headers:{apikey,authorization,'Content-Type':'application/json'},body:'{}',redirect:'error',signal})
    if (!active.ok || await active.json()!==true) return res.status(403).end()
    const response=await fetch('https://turnix.io/api/v1/credentials/ice',{
      method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({ttl:3600}),redirect:'error',signal
    })
    if (response.status===429) return res.status(200).json({iceServers:[],reason:'quota'})
    if (!response.ok) throw Error()
    const {iceServers}=await response.json()
    const list=iceServers.map(({urls,username,credential})=>({
      urls:[urls].flat().filter(url=>/^turns?:[a-z0-9.-]+\.turnix\.io:(3478|443|5349)(\?transport=(udp|tcp))?$/i.test(url)
        && !/^turns:.*transport=udp$/i.test(url)),username,credential
    })).filter(x=>x.urls.length && x.username && x.credential)
    if (!list.length) throw Error()
    res.status(200).json({iceServers:list})
  } catch (_) {res.status(503).end()}
}

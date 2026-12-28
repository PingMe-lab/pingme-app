const api = 'https://mrpplokhcoyphapawtmd.supabase.co'
const apikey = 'sb_publishable_xSpb9htVWreV0TgSLtYXcg_EhJ1VIdd'
const origin='https://pingme-app.vercel.app'
const escape=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'","&#39;")
const uuid=s=>typeof s==='string'&&/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(s)
module.exports=async(req,res)=>{
  res.setHeader('Cache-Control','private, no-store')
  res.setHeader('X-Robots-Tag','noindex, nofollow')
  res.setHeader('Content-Type','text/html; charset=utf-8')
  const {id,photo}=req.query
  const unavailable=()=>res.status(404).end('<p>Iklan tidak tersedia atau tautan sudah ditutup.</p><a href="/">Buka PingMe</a>')
  if(!['GET','HEAD'].includes(req.method))return res.status(405).end()
  if(!uuid(id))return unavailable()
  let p
  try{
    const r=await fetch(api+'/rest/v1/rpc/pingme_product_preview',{method:'POST',headers:{apikey,'Content-Type':'application/json'},body:JSON.stringify({code:id}),signal:AbortSignal.timeout(8000)})
    if(!r.ok)throw Error()
    p=await r.json()
  }catch{return res.status(503).end('Etalase belum tersambung. Silakan muat ulang.')}
  if(!uuid(p?.id))return unavailable()
  const images=[p.image,...(Array.isArray(p.extra_images)?p.extra_images.slice(0,4):[])].filter(x=>typeof x==='string'&&/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/.test(x))
  if(photo!==undefined){
    const src=images[photo]
    if(!/^[0-4]$/.test(String(photo))||!src)return unavailable()
    res.setHeader('Content-Type',src.slice(5,src.indexOf(';')))
    if(req.query.download==='1')res.setHeader('Content-Disposition','attachment; filename="PingMe.'+src.slice(11,src.indexOf(';'))+'"')
    return res.end(Buffer.from(src.split(',')[1],'base64'))
  }
  const url=origin+'/api/iklan?id='+id
  const title=escape(p.title),price=escape(p.price),desc=escape(p.description)
  res.end(`<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
  <title>${title} · PingMe</title><meta property="og:title" content="${title} · ${price}">
  <meta property="og:site_name" content="PingMe"><meta name="twitter:card" content="summary_large_image">
  <meta property="og:description"  content="${desc}"><meta property="og:type" content="website">
  <meta property="og:url" content="${url}"><meta property="og:image" content="${images.length?url+'&amp;photo=0':origin+'/pingme-512.png'}">
  <style>body{background:#081322;color:#f1f5f9;font:16px/1.55 system-ui;margin:auto;max-width:540px;padding:20px;overflow-wrap:anywhere}header,strong{color:#63edbd}header{font-weight:800;margin-bottom:18px}section{display:flex;gap:8px;overflow:auto;scroll-snap-type:x mandatory}img{border-radius:18px;flex:none;width:100%;height:36vh;object-fit:contain;background:#101f33;scroll-snap-align:start}h1{font-size:24px;margin:14px 0 0}strong{font-size:21px}p{white-space:pre-wrap}aside{padding:16px;border-radius:18px;background:#15253b}a{display:block;text-align:center;padding:12px;border-radius:12px;color:#70facc;text-decoration:none;font-weight:700;margin-top:10px}a:first-of-type{background:#52e6ad;color:#071726}</style></head>
  <body><header>PingMe &nbsp; / &nbsp; Etalase</header><section>${images.map((src,i)=>`<img alt="Foto produk ${i+1}" src="${src}">`).join('')}</section>
  ${images.length>1?'<small>Geser untuk melihat semua foto</small>':''}
  <h1>${title}</h1><strong>${price}</strong><p>${desc}</p>
  <button id="share" style="display:block;width:100%;padding:14px;border-radius:12px;background:#52e6ad;font-weight:700;margin-bottom:12px">Bagikan iklan</button>
  <p id="result" role="status"></p>
  <script>
  const share=document.getElementById('share'),result=document.getElementById('result');
  const title=document.querySelector('h1').textContent;
  const link=document.querySelector('meta[property="og:url"]').content;
  const text=[title,document.querySelector('strong').textContent,document.querySelector('p').textContent,link].join('\\n');
  const img=document.querySelector('section img');
  let payload={text,title};
  if(img){
    try{
      const parts=img.src.split(','),type=parts[0].slice(5,-7);
      const file=new File([Uint8Array.from(atob(parts[1]),c=>c.charCodeAt(0))],'PingMe.'+type.split('/')[1],{type});
      const data={text,title,files:[file]};
      if(navigator.canShare?.(data)){payload=data;share.textContent='Bagikan foto dan keterangan';}
    }catch{}
  }
  if(!payload.files)share.textContent=navigator.share?'Bagikan tautan':'Salin iklan dan tautan';
  share.onclick=async()=>{
    try{
      if(navigator.share)await navigator.share(payload);
      else{await navigator.clipboard.writeText(text);result.textContent='Iklan disalin.';}
    }catch(e){if(e.name!=='AbortError')result.textContent='Pilih teks di bawah untuk menyalin. '+text;}
  };
  </script>
  <aside>Ingin menghubungi penjual? Pasang PingMe atau masuk lewat browser.
  <a href="/PingMe-23.0.14.apk" download>Unduh PingMe untuk Android</a>
  <a href="/?produk=${p.id}">Buka produk di PingMe Web</a></aside></body></html>`)
}

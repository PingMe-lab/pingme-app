const CACHE_NAME = 'pingme-pwa-v23834';
const ASSETS_TO_CACHE=['./','./index.html','./secure.js?v=23832','./app.css','./supabase.js','./jsQR.js','./qrcode.js','./pingme-192.png','./pingme-512.png','./pingme-mask.png','./manifest.json','./pingme.mp3'];
self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => cache.addAll(ASSETS_TO_CACHE.map(path=>new Request(new URL(path,self.location.href),{cache:"reload"}))))
  );
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(key => key !== CACHE_NAME && key.startsWith("pingme-pwa-")).map(key => caches.delete(key)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = event.request.url || '';
  if (url.endsWith('.apk') || new URL(url).origin!==self.location.origin || url.includes('/api/') || (url.includes('?') && !url.endsWith('/secure.js?v=23832'))) return;

  event.respondWith(
    fetch(event.request,event.request.mode==='navigate'?{cache:'no-store'}:undefined)
      .then(res => {
        if (res && res.status === 200 && res.type === 'basic') {
          const clone = res.clone();
          caches.open(CACHE_NAME).then(cache => cache.put(event.request, clone));
        }
        return res;
      })
      .catch(() => caches.match(event.request).then(cached => cached || (event.request.mode==='navigate'?caches.match('./index.html'):Response.error())))
  );
});

// Pembersih otomatis lencana ikon (App Badge) & notifikasi menggantung
self.addEventListener('message', event => {
  if (!event.data) return;
  if (event.data.type === 'CLEAR_BADGE_AND_NOTIFS') {
    if (self.navigator && self.navigator.clearAppBadge) {
      self.navigator.clearAppBadge().catch(() => {});
    }
    self.registration.getNotifications().then(list => {
      list.forEach(n => n.close());
    });
  }
});

// Sinkronisasi latar belakang saat Service Worker dibangunkan oleh OS
self.addEventListener('sync', event => {
  if (event.tag === 'pingme-bg-check') {
    event.waitUntil(
      self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(clients => {
        clients.forEach(c => c.postMessage({ type: 'FORCE_POLL_NOW' }));
      })
    );
  }
});

// Only counts, event identifiers and sync cursors. No message text or auth tokens.
let work=Promise.resolve()
const ledgerKey=new URL('./.pingme-badge',self.location.href).href
function transaction(event,fn){
  work=work.catch(()=>{}).then(async()=>{
    const cache=await caches.open('pingme-alerts')
    const old=await cache.match(ledgerKey)
    const state=old?await old.json():{total:0,dm:0,groups:{},calls:[],pending:{}}
    await fn(state)
    await cache.put(ledgerKey,new Response(JSON.stringify(state)))
    const total=state.total+Object.keys(state.pending).length
    try{
      if(total)await self.navigator.setAppBadge?.(total)
      else await self.navigator.clearAppBadge?.()
    }catch(_){}
  })
  event.waitUntil(work)
}
function synced(s,d){
  if(d.kind==='message')return d.seq<=s.dm
  if(d.kind==='group')return d.seq<=(s.groups[d.room]||0)
  return s.calls.includes(d.id)
}
async function closeTag(tag){
  for(const n of await self.registration.getNotifications({tag}))n.close()
}
async function notify(title,options){
  options.icon='./pingme-192.png'
  try{await self.registration.showNotification(title,options)}
  catch(_){await self.registration.showNotification(title,{body:options.body,tag:options.tag,data:options.data,icon:options.icon})}
}
function appWindow(client){
  try{
    const u=new URL(client.url)
    return u.origin===self.location.origin&&['/','/index.html'].includes(u.pathname)
  }catch{return false}
}
const openActionKey=new URL('./.pm-open',self.location.href).href
self.addEventListener('push',event=>{
  if(!event.data)return
  const d=event.data.json()
  d.kind=d.kind||'ring'
  if(!Number.isFinite(d.until)||Date.now()>d.until)return
  if(['ring','missed'].includes(d.kind)&&!/^[a-f0-9-]{36}$/.test(d.id))return
  if(['message','group'].includes(d.kind)&&!Number.isSafeInteger(d.seq))return
  transaction(event,async s=>{
    const tabs=(await self.clients.matchAll({type:'window',includeUncontrolled:true})).filter(appWindow)
    const visible=tabs.some(c=>c.focused&&c.visibilityState==='visible')
    for(const c of tabs)c.postMessage({type:'FORCE_POLL_NOW',kind:d.kind})
    if(d.kind==='test'){
      await notify('Tes PingMe berhasil',{body:'HP ini menerima notifikasi dari server.',tag:'pm-test',data:d,vibrate:[300,150,300]})
      return
    }
    const tag='call-'+d.id
    if(d.kind==='ring'){
      if(visible||s.calls.includes(d.id)||s.pending['missed-'+d.id])return
      await notify((d.video?'PingMe · Panggilan video':'PingMe · Panggilan suara')+(d.group?' grup':''),{
        body:'Ketuk untuk membuka panggilan',tag,data:d,renotify:true,
        vibrate:[500,200,500,300,500,200,500],actions:[{action:'accept',title:'Angkat'},{action:'reject',title:'Tolak'}]})
      return
    }
    if(!['message','group','missed'].includes(d.kind))return
    if(d.kind==='missed')await closeTag(tag)
    const key=d.kind+'-'+(d.id||d.seq)
    if(synced(s,d)||s.pending[key])return
    s.pending[key]=d
    if(!visible){
      const missed=d.kind==='missed'
      await notify(missed?'PingMe · Panggilan tak terjawab':d.kind==='group'?'PingMe · Pesan grup':'PingMe · Pesan baru',{
        tag:'pm-'+key,data:d,body:missed?'Ketuk untuk melihat riwayat panggilan':'Buka PingMe untuk membaca pesan.',vibrate:[180,100,180]})
    }
  })
})
self.addEventListener('message',event=>{
  const m=event.data||{}
  if(m.type==='PM_ACTION'&&appWindow(event.source))event.waitUntil((async()=>{
    const cache=await caches.open('pingme-alerts')
    const key=openActionKey
    const stored=await cache.match(key)
    if(stored&&await cache.delete(key)){
      const action=await stored.json()
      if(action.until>Date.now())event.source?.postMessage(action)
    }
  })())
  if(m.type==='CALL_DONE')event.waitUntil(closeTag('call-'+m.id))
  if(m.type==='PM_BACKGROUND')transaction(event,async s=>{
    if(!s.total||self.navigator.setAppBadge)return
    const notices=await self.registration.getNotifications()
    if(notices.some(n=>n.tag.startsWith('pm-')&&n.tag!=='pm-test'))return
    await notify('PingMe',{body:'Ada pesan atau panggilan yang belum dilihat.',tag:'pm-summary',silent:true,data:{kind:'summary'}})
  })
  if(m.type!=='PM_BADGE'&&m.type!=='PM_CLEAR')return
  transaction(event,async s=>{
    if(m.type==='PM_CLEAR'){
      await (await caches.open('pingme-alerts')).delete(openActionKey)
      Object.assign(s,{total:0,dm:0,groups:{},calls:[],pending:{}})
      for(const n of await self.registration.getNotifications())n.close()
      return
    }
    Object.assign(s,{total:m.total,dm:m.dm,groups:m.groups,calls:m.calls})
    for(const [key,d] of Object.entries(s.pending))if(synced(s,d)||Date.now()>d.until+86400000)delete s.pending[key]
    for(const n of await self.registration.getNotifications()){
      if((n.tag==='pm-summary'&&!m.total)||n.tag==='pm-test'&&n.data?.until<=Date.now())n.close()
      const d=n.data
      if(!d||!synced(s,d))continue
      if(d.kind==='message'&&!m.unreadDM.includes(d.seq)||
        d.kind==='group'&&!m.unreadGroups.includes(d.seq)||
        d.kind==='missed'&&!m.missed.includes(d.id)||d.kind==='ring')n.close()
    }
  })
})
self.addEventListener('notificationclick',event=>{
  const d=event.notification.data||{}
  const action=d.kind==='missed'?'history':d.until>Date.now()?event.action:''
  event.notification.close()
  event.waitUntil((async()=>{
    const windows=(await self.clients.matchAll({type:'window',includeUncontrolled:true})).filter(appWindow)
    const tab=windows.find(c=>c.focused)||windows[0]
    const valid=action&&d.until>Date.now()&&/^[a-f0-9-]{36}$/.test(d.id)&&
      (d.kind==='ring'&&['accept','reject'].includes(action)||d.kind==='missed'&&action==='history')
    if(valid){
      const cache=await caches.open('pingme-alerts')
      await cache.put(openActionKey,new Response(JSON.stringify({type:'CALL_ACTION_FROM_NOTIF',action,id:d.id,until:d.until})))
    }
    if(tab){
      try{
        await tab.focus()
        if(valid)tab.postMessage({type:'PM_ACTION_READY'})
        tab.postMessage({type:'FORCE_POLL_NOW',kind:d.kind})
        return
      }catch{}
    }
    if(self.clients.openWindow)await self.clients.openWindow('./')
  })())
})

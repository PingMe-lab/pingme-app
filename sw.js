const CACHE_NAME = 'pingme-pwa-v225';
const ASSETS_TO_CACHE=['./','./index.html','./pingme-192.png','./pingme-512.png','./pingme-mask.png','./manifest.json'];
self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => cache.addAll(ASSETS_TO_CACHE))
  );
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(key => key !== CACHE_NAME).map(key => caches.delete(key)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = event.request.url || '';
  if (new URL(url).origin!==self.location.origin || url.includes('/api/') || url.includes('?')) return;

  event.respondWith(
    fetch(event.request)
      .then(res => {
        if (res && res.status === 200 && res.type === 'basic') {
          const clone = res.clone();
          caches.open(CACHE_NAME).then(cache => cache.put(event.request, clone));
        }
        return res;
      })
      .catch(() => caches.match(event.request).then(cached => cached || caches.match('./index.html')))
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

self.addEventListener('push',event=>{
  if(!event.data)return
  const {id,video,until}=event.data.json()
  if(!/^[a-f0-9-]{36}$/.test(id)||Date.now()>until)return
  event.waitUntil((async()=>{
    const tabs=await self.clients.matchAll({type:'window',includeUncontrolled:true})
    tabs.forEach(c=>c.postMessage({type:'FORCE_POLL_NOW'}))
    if(tabs.some(c=>c.focused&&c.visibilityState==='visible'))return
    await self.registration.showNotification(video?'PingMe · Panggilan video':'PingMe · Panggilan suara',{
      body:'Ketuk untuk membuka panggilan',tag:'call-'+id,data:{id,until},
      vibrate:[500,200,500,300,500],renotify:true,
      actions:[{action:'accept',title:'Terima'},{action:'reject',title:'Tolak'}]
    })
  })())
})
self.addEventListener('message',event=>{
  if(event.data?.type==='CALL_DONE'){
    event.waitUntil(self.registration.getNotifications({tag:'call-'+event.data.id}).then(list=>list.forEach(n=>n.close())))
  }
})
self.addEventListener('notificationclick',event=>{
  const {id,until}=event.notification.data||{}
  const action=until>Date.now()?event.action:''
  event.notification.close()
  event.waitUntil((async()=>{
    const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true})
    const tab=windows.find(c=>c.focused)||windows[0]
    if(tab){
      await tab.focus()
      tab.postMessage({type:'FORCE_POLL_NOW'})
      if(action)tab.postMessage({type:'CALL_ACTION_FROM_NOTIF',action,id})
    }else if(self.clients.openWindow){
      await self.clients.openWindow(action?'./#call='+encodeURIComponent(id)+'&action='+encodeURIComponent(action):'./')
    }
  })())
})

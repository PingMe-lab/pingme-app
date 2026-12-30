(()=>{
  if(window.pmFileSetup)return;
  window.pmFileSetup=true;
  let port,job;
  const originals=new WeakMap();
  const notify=message=>{if(typeof showToast==='function')showToast(message);else alert(message)};
  // PingMe sometimes replaces a local blob link with a short-lived signed URL.
  // Keep its original, already authorized local copy without fetching the URL again.
  const local=value=>value&&value.startsWith('blob:'+location.origin+'/');
  new MutationObserver(list=>{
    for(const change of list)if(local(change.oldValue)){
      const a=change.target;
      if(a.matches('a[download]')&&a.href.startsWith('https://mrpplokhcoyphapawtmd.supabase.co/storage/v1/object/sign/pingme-files/'))
        originals.set(a,{link:a.href,blob:change.oldValue});
    }
  }).observe(document,{subtree:true,attributes:true,attributeFilter:['href'],attributeOldValue:true});
  window.addEventListener('message',event=>{
    if(event.data!=='pingme-file-v1'||!event.ports?.length||event.source)return;
    if(port)port.close();
    port=event.ports[0];job=null;
    window.pmAndroidUpdate=mode=>{
      if(!port||job||(!['auto','status'].includes(mode)&&!navigator.userActivation?.isActive))return false;
      port.postMessage('update:'+mode);return true;
    };
    window.dispatchEvent(new Event('pm-update-ready'));
    window.pmShareProduct=(target,image,text)=>{
      if(!port||job||!navigator.userActivation?.isActive)return false;
      port.postMessage('product:'+JSON.stringify({target,image,text}));
      return true;
    };
    window.pmPrepareLive=(id,minutes)=>{
      if(!port||!navigator.userActivation?.isActive||![15,60,480].includes(minutes)||!/^[a-f0-9-]{36}$/.test(id))return null;
      const at=performance.now(),source=port;
      let started=false;
      return ()=>{
        if(started||port!==source||document.hidden||performance.now()-at>30000)return false;
        started=true;
        source.postMessage('jaga:start:'+id+':'+minutes);
        return true;
      };
    };
    window.pmStopLive=id=>port?.postMessage('jaga:stop:'+id);
    window.pmCallAudio=mode=>{
      if(!port||!['voice','video','speaker','ear','system','check','stop'].includes(mode))return;
      port.postMessage('audio:'+mode);
    };
    port.onmessage=async e=>{
      if(typeof e.data==='string'&&e.data.startsWith('audio:')){
        window.pmCallRoute?.(e.data.slice(6));return;
      }
      if(typeof e.data==='string'&&e.data.startsWith('jaga:')){
        window.pmLiveEvent?.(e.data);return;
      }
      if(!job)return;
      if(e.data==='end'){job=null;return}
      if(e.data!=='next'||!job.blob||job.reading)return;
      const task=job;task.reading=true;
      try{
        const bytes=new Uint8Array(await task.blob.slice(task.offset,task.offset+98304).arrayBuffer());
        if(job!==task)return;
        let binary='';
        for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
        task.offset+=bytes.length;task.reading=false;
        port.postMessage('data:'+btoa(binary));
      }catch{if(job===task)port.postMessage('error')}
    };
  });
  document.addEventListener('click',async event=>{
    const a=event.target.closest?.('a[download]');
    if(!a||!event.isTrusted||!port)return;
    const old=originals.get(a);
    const url=old&&a.href===old.link?old.blob:a.href;
    if(!local(url)&&!/^data:[^,]*;base64,/i.test(url))return;
    event.preventDefault();
    if(job)return notify('Selesaikan penyimpanan sebelumnya dahulu.');
    const task=job={offset:0};
    try{
      const response=await fetch(url);
      if(!response.ok)throw Error();
      const blob=await response.blob();
      if(job!==task)return;
      if(!blob.size||blob.size>48*1024*1024)throw Error();
      task.blob=blob;
      port.postMessage('save:'+JSON.stringify({name:(a.download||'PingMe').slice(0,240),size:blob.size}));
    }catch{job=null;notify('Berkas tidak tersedia. Buka lagi lampiran dan coba unduh ulang.')}
  },true);
})()

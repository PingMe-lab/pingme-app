// The local CLI's Auth, mail catcher, PostgreSQL and PostgREST run on the CI runner.
// No remote requests, real addresses, production tokens or external SMTP.
const {chromium}=require('playwright-core')
const fs=require('node:fs')
const assert=require('node:assert/strict')
const {randomUUID}=require('node:crypto')
const api='http://127.0.0.1:54321', site='http://127.0.0.1:3000/'
const password=randomUUID()+'!aA7'
const html=fs.readFileSync('index.html','utf8')
  .replace(/const SB_URL = '[^']+'/, "const SB_URL = '"+api+"'")
  .replace(/const SB_KEY = '[^']+'/, "const SB_KEY = '"+process.env.LOCAL_ANON+"'")
  .replace('</head>','<style>.hidden{display:none!important}</style></head>')
assert(!html.includes('.supabase.co') && process.env.LOCAL_ANON)
const sdk=fs.readFileSync('node_modules/@supabase/supabase-js/dist/umd/supabase.js','utf8')
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))
async function confirm(email){
  const inbox='http://127.0.0.1:54324/api/v1/'
  for(let i=0;i<30;i++){
    const res=await fetch(inbox+'messages')
    let body
    if(res.ok && res.headers.get('content-type')?.includes('json')){
      const entry=(await res.json()).messages?.find(m=>m.To.some(t=>t.Address===email))
      if(entry)body=(await (await fetch(inbox+'message/'+entry.ID)).json()).HTML
    }else{
      const mailbox='http://127.0.0.1:54324/api/v1/mailbox/'+email.split('@')[0]
      const [entry]=await (await fetch(mailbox)).json()
      if(entry)body=(await (await fetch(mailbox+'/'+entry.id)).json()).body.html
    }
    if(!body){await wait(500);continue}
    const match=body.match(/href="([^"]*\/verify\?[^"]+)"/)
    if(!match)throw Error('No confirmation link in local mail')
    const link=new URL(match[1].replaceAll('&amp;','&'))
    if(!['127.0.0.1','localhost'].includes(link.hostname)||link.port!=='54321')throw Error('Nonlocal confirmation link')
    const result=await fetch(link,{redirect:'manual'})
    if(![302,303,307].includes(result.status)||result.headers.get('location')?.includes('error='))throw Error('Confirmation failed')
    const back=new URL(result.headers.get('location'))
    if(back.origin!==new URL(site).origin)throw Error('Unexpected redirect origin')
    return back.href
  }
  throw Error('Local confirmation email missing')
}
async function device(browser,email,signup,scanned){
  const ctx=await browser.newContext({serviceWorkers:'block',viewport:{width:390,height:844}})
  await ctx.route('**/*',async route=>{
    const url=new URL(route.request().url())
    if(url.href===site || url.origin===api)return route.continue()
    if(route.request().resourceType()==='script')return route.fulfill({contentType:'text/javascript',body:url.href.includes('supabase-js')?sdk:''})
    return route.abort()
  })
  await ctx.addInitScript(()=>{
    window.peers=[]
    window.RTCPeerConnection=class extends RTCPeerConnection{
      constructor(){super({iceServers:[]});peers.push(this)}
    }
  })
  const p=await ctx.newPage()
  p.on('pageerror',e=>console.log('Browser exception',e.name))
  p.on('response',r=>{const url=new URL(r.url());if(r.status()>=400)console.log('HTTP',r.status(),url.pathname)})
  p.on('requestfailed',r=>console.log('Request failed',new URL(r.url()).pathname,r.failure()?.errorText))
  p.on('console',m=>{if(m.text().startsWith('AUTH_DIAG'))console.log(m.text().slice(0,120))})
  p.on('request',r=>{if(new URL(r.url()).origin===api)console.log('Local API',r.method(),new URL(r.url()).pathname)})
  await p.goto(site)
  await p.evaluate(()=>{
    const api=client()
    for(const method of ['signUp','signInWithPassword']){
      const original=api.auth[method].bind(api.auth)
      api.auth[method]=async(...args)=>{
        const r=await original(...args)
        console.log('AUTH_DIAG',method,r.error?.name,r.error?.code,r.error?.status,Boolean(r.data.session))
        return r
      }
    }
  })
  const localPin=await p.locator('#header-pin').innerText()
  if(scanned) {
    await p.evaluate(pin=>{openAddPinModal();applyScannedQrCode('PINGME:'+pin)},scanned)
    assert.match(await p.locator('#account-status').textContent(),/QR terbaca/)
  } else await p.locator('[data-tab="privasi"]').click()
  const form=p.locator('#account-form')
  if(signup) {
    await p.evaluate(address=>{
      Object.defineProperty(navigator,'contacts',{value:{getProperties:async()=>['email'],select:async()=>[{email:[address]}]}})
      prepareEmail()
    },email)
    await p.locator('#pick-email').click()
    assert.equal(await form.locator('[name=email]').inputValue(),email)
  } else await form.locator('[name=email]').fill(email)
  if(signup){
    await form.locator('[name=password]').fill(password)
    await form.locator('[value=signup]').click()
    await p.waitForFunction(()=>!document.getElementById('account-form').dataset.busy)
    const status=await p.locator('#account-status').textContent()
    if(!status.includes('Periksa email untuk konfirmasi'))throw Error('Signup: '+status.slice(0,60))
    const callback=await confirm(email)
    const confirmation=await ctx.newPage()
    try {
      await confirmation.goto(callback)
      await confirmation.waitForFunction(()=>location.hash==='' && document.querySelector('#account-status').textContent.includes('Silakan masuk'))
      assert.equal(await confirmation.locator('[name=email]').inputValue(),email)
    } catch (_) {throw Error('Confirmation page did not return to login')}
    finally {await confirmation.close()}
    console.log('PASS local signup and email confirmation')
  }
  await form.locator('[name=password]').fill(password)
  await form.locator('[value=signin]').click()
  if (!signup) {
    await p.locator('#transfer-account').waitFor()
    assert.equal(await p.evaluate(async()=> (await client().from('pingme_inbox').select('id')).data.length),0)
    await form.locator('[name=password]').fill('invalid-password-123')
    await p.locator('#transfer-account').click()
    await p.waitForFunction(()=>document.querySelector('#account-status').textContent.includes('belum dapat dipindahkan'))
    await form.locator('[name=password]').fill(password)
    await p.locator('#transfer-account').click()
  }
  await p.waitForFunction(()=>/^[0-9]{6}$/.test(document.querySelector('#header-pin')?.textContent))
  const pin=await p.locator('#header-pin').innerText()
  return {p,pin,localPin}
}
async function main(){
  const server=require('node:http').createServer((req,res)=>{
    res.writeHead(200,{'content-type':'text/html; charset=utf-8'})
    res.end(html)
  })
  await new Promise(resolve=>server.listen(3000,'127.0.0.1',resolve))
  server.unref()
  const browser=await chromium.launch({channel:'chrome',args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--autoplay-policy=no-user-gesture-required','--disable-background-timer-throttling']})
  try{
    const a=await device(browser,'alice@example.com',true)
    const b=await device(browser,'bob@example.com',true,a.pin)
    assert.equal(await b.p.locator('#new-contact-pin').inputValue(),a.pin)
    await b.p.evaluate(()=>closeModal('add-pin-modal'))
    console.log('PASS email picker, QR before registration and PIN after sign-in')
    assert.notEqual(a.pin,b.pin)
    const A=a.p,B=b.p
    const store=(p,op,data={})=>p.evaluate(({op,data})=>shop(op,data),{op,data})
    const db=sql=>require('node:child_process').execFileSync('docker',['exec','supabase_db_pingme-test','psql','-U','postgres','-d','postgres','-v','ON_ERROR_STOP=1','-c',sql])
    assert.match(a.pin,/^[0-9]{6}$/)
    const product={title:'Uji',price:'Rp 5.000'}
    assert.equal((await store(B,'view')).bank,null)
    await assert.rejects(store(B,'bank',{details:'Dummy'}))
    await assert.rejects(store(B,'order',{reference:'test'}))
    db("insert into pingme_private.store_admins select owner_id from public.pingme_accounts where contact_pin='"+a.pin+"'")
    assert.equal(await store(A,'role'),true)
    assert.equal(await store(B,'role'),false)
    await A.evaluate(()=>openAdminServerModal())
    const save=A.locator('#admin-server-content button[type=submit]')
    await A.getByLabel('Nomor rekening',{exact:true}).fill('00123456')
    await save.click()
    assert.equal((await store(B,'view')).bank,null)
    await A.getByLabel('Nama bank',{exact:true}).fill('Bank Uji')
    await A.getByLabel('Nama pemilik rekening',{exact:true}).fill('Pemilik Uji')
    A.once('dialog',d=>d.accept())
    await save.click()
    await A.waitForFunction(()=>byId('toast-box').textContent==='Rekening diperbarui.')
    assert.equal(await A.locator('#bank-number').inputValue(),'00123456')
    assert.equal(await A.locator('#bank-name').inputValue(),'Bank Uji')
    assert.equal(await A.locator('#bank-owner').inputValue(),'Pemilik Uji')
    await A.evaluate(()=>closeModal('admin-server-modal'))
    await B.evaluate(()=>openAdRentModal())
    assert.match(await B.locator('#ad-rent-content').textContent(),/slot tersedia/)
    assert.equal(await B.locator('#ad-rent-content input').count(),0)
    await B.evaluate(()=>closeModal('ad-rent-modal'))
    const sample=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64')
    const proof=await B.evaluate(async bytes=>receiptPhoto(new File([Uint8Array.from(bytes)],'test.png',{type:'image/png'})),Array.from(sample))
    const v=await store(B,'view')
    const order={version:v.version,reference:'Test payment',proof}
    await assert.rejects(store(B,'order',order))
    assert.match(b.pin,/^[0-9]{6}$/)
    db("insert into pingme_private.orders(buyer,destination,reference) select owner_id,'Dummy','Legacy' from public.pingme_accounts where contact_pin='"+b.pin+"'")
    const id=(await store(A,'view')).orders[0].id
    await assert.rejects(store(A,'approve',{id}))
    await A.evaluate(()=>openAdminServerModal())
    assert.equal(await A.locator('#admin-server-content').getByText('Setujui',{exact:true}).count(),0)
    assert.match(await A.locator('#admin-server-content').textContent(),/Belum bisa disetujui/)
    await A.evaluate(()=>closeModal('admin-server-modal'))
    await B.locator('[data-tab="etalase"]').click()
    const pending=B.locator('#etalase-list').getByText('Lengkapi bukti transfer',{exact:true})
    await pending.waitFor()
    await B.locator('#tab-etalase').getByText('+ Jual',{exact:true}).click()
    await B.locator('#prod-title').fill('Pembuatan Aplikasi Digital')
    await B.locator('#prod-price').fill('2.500.000')
    await B.locator('#prod-desc').fill('Contoh uraian produk '.repeat(45))
    await B.locator('#prod-img').setInputFiles({name:'bad.png',mimeType:'image/png',buffer:Buffer.from('invalid')})
    await B.getByText(/Foto tidak terbaca/).waitFor()
    await B.locator('#prod-clear').click()
    assert(await B.locator('#prod-send').isEnabled())
    const pngLarge=await B.evaluate(()=>{
      const c=document.createElement('canvas');c.width=1200;c.height=1800
      const ctx=c.getContext('2d')
      for(let i=0;i<3000;i++){ctx.fillStyle='hsl('+i+',70%,50%)';ctx.fillRect(i*47%1200,i*13%1800,40,80)}
      return c.toDataURL().split(',')[1]
    })
    await B.evaluate(()=>{window.createImageBitmap=async()=>{throw Error('simulate fallback')}})
    await B.locator('#prod-img').setInputFiles({name:'182.png',mimeType:'image/png',buffer:Buffer.from(pngLarge,'base64')})
    await B.locator('#prod-preview').waitFor()
    await B.locator('#prod-send').click()
    await B.locator('#etalase-list article').getByText('Pembuatan Aplikasi Digital').waitFor()
    const listing=(await store(A,'view')).products[0]
    assert.equal(listing.price,'2.500.000')
    assert.match(listing.image,/^data:image\/jpeg;base64,/)
    await B.evaluate(()=>delete window.createImageBitmap)
    console.log('PASS real free listing form while legacy order pending, large PNG fallback, visible to other account')
    await pending.click()
    const previous=B.locator('#ad-rent-content')
    await previous.locator('input[type=file]').setInputFiles({name:'proof.png',mimeType:'image/png',buffer:sample})
    await previous.getByText('Lengkapi bukti transfer',{exact:true}).click()
    await previous.getByText('Lihat bukti transfer',{exact:true}).waitFor()
    await B.evaluate(()=>{closeModal('ad-rent-modal');switchTab('chats')})
    await A.evaluate(()=>openAdminServerModal())
    assert.equal(await A.locator('#admin-server-content').getByText('Setujui',{exact:true}).count(),1)
    await A.evaluate(()=>closeModal('admin-server-modal'))
    console.log('PASS legacy form unlocks admin review only after receipt')

    await assert.rejects(store(B,'complete',{id,proof}))
    await assert.rejects(store(B,'approve',{id}))
    await store(A,'reject',{id})
    await assert.rejects(store(A,'approve',{id}))
    console.log('PASS unused free slot blocks order and old pending order accepts proof once')
    await assert.rejects(store(B,'publish',product))
    await assert.rejects(store(A,'remove',{id:(await store(B,'view')).products[0].id}))
    await assert.rejects(store(B,'order',{version:v.version,reference:'No receipt'}))
    await assert.rejects(store(B,'order',{...order,proof:'A'.repeat(400)}))
    await B.evaluate(()=>openAdRentModal())
    const rent=B.locator('#ad-rent-content')
    assert.match(await rent.textContent(),/Bank: Bank Uji.*00123456.*Atas nama: Pemilik Uji/s)
    const submit=rent.getByText('Ajukan konfirmasi pembayaran')
    assert(await submit.isDisabled())
    await rent.locator('input[type=text]').fill('Second test')
    await rent.locator('input[type=file]').setInputFiles({name:'test.png',mimeType:'image/png',buffer:sample})
    await submit.click()
    await rent.getByText(/Pesanan sedang menunggu/).waitFor()
    await B.evaluate(()=>closeModal('ad-rent-modal'))
    await assert.rejects(store(B,'order',order))
    const second=(await store(A,'view')).orders[0].id
    assert.equal(await store(B,'proof',{id:second}),proof)
    db("delete from pingme_private.store_admins")
    await assert.rejects(store(A,'proof',{id:second}))
    db("insert into pingme_private.store_admins select owner_id from public.pingme_accounts where contact_pin='"+a.pin+"'")
    console.log('PASS unrelated account cannot access proof')
    await A.waitForFunction(id=>state.contacts.some(c=>c.messages.some(m=>m.adOrder===id)),second)
    await A.locator('#chat-list > div').first().click()
    const notices=A.locator('#chat-messages').getByText(/Buka konfirmasi pesanan/)
    assert.equal(await notices.count(),2)
    await notices.last().click()
    const panel=A.locator('#admin-server-content')
    await panel.getByText(/Second test/).waitFor()
    assert(!((await panel.textContent()).includes('Legacy')))
    await panel.getByText('Lihat bukti transfer').click()
    await panel.locator('img').waitFor()
    assert.equal(await panel.locator('img').evaluate(img=>img.naturalWidth),1)
    A.once('dialog',d=>d.accept())
    await panel.getByText('Setujui').click()
    await panel.getByText(/Disetujui/).waitFor()
    await A.evaluate(()=>{closeModal('admin-server-modal');closeChatRoom()})
    console.log('PASS receipt required, exact chat deep link, private image and admin approval')
    await assert.rejects(store(A,'approve',{id:second}))
    assert.equal((await store(B,'view')).slots,2)
    await store(B,'publish',{...product,title:'Extra'})
    assert.equal((await store(A,'view')).products.length,2)
    db("update pingme_private.orders set expires=now()-interval '1 minute' where status='Disetujui'")
    assert.equal((await store(A,'view')).products.length,1)
    assert.equal((await store(B,'view')).slots,1)
    await B.evaluate(()=>{byId('ai-prompt-input').value='bagaimana saya memasang iklan ?';askPingMeAI({preventDefault(){}})})
    assert.match(await B.locator('#ai-chat-box').textContent(),/Sewa Space/)
    console.log('PASS shop visibility, manual approval, rejection, ownership, expiry, support answer')

    await A.evaluate(pin=>{
      document.getElementById('new-contact-pin').value=pin
      document.getElementById('new-contact-name').value='Bob'
      document.getElementById('form-add-pin-manual').requestSubmit()
    },b.pin)
    await A.locator('#chat-list > div').first().click()
    await A.locator('#chat-input').fill('Tes integrasi')
    await A.locator('#chat-input').press('Enter')
    await B.locator('#chat-list').getByText('Tes integrasi',{exact:true}).click()
    console.log('PASS inbox via PostgREST')
    await A.evaluate(async()=>{await sharePhoto('data:image/jpeg;base64,QQ==')})
    await B.evaluate(()=>syncPhotos())
    assert.equal(await B.evaluate(()=>state.contacts[0].photo),'data:image/jpeg;base64,QQ==')
    await B.locator('#chat-messages').getByText('Tes integrasi',{exact:true}).click()
    for(const text of ['Salin','Teruskan','Balas','Hapus untukku'])assert.equal(await B.locator('#action-list').getByText(text,{exact:true}).count(),1)
    await B.locator('#action-list').getByText('Balas').click()
    await B.locator('#chat-input').fill('Balasan B')
    await B.locator('#chat-input').press('Enter')
    await A.waitForFunction(()=>state.contacts[0].messages.some(m=>m.replyText==='Tes integrasi'))
    await B.evaluate(()=>mutateMessage(currentChat(),currentChat().messages.at(-1),'edit','Edit B'))
    await A.waitForFunction(()=>state.contacts[0].messages.some(m=>m.text==='Edit B'&&m.edited))
    await B.evaluate(()=>mutateMessage(currentChat(),currentChat().messages.at(-1),'delete'))
    await A.waitForFunction(()=>state.contacts[0].messages.some(m=>m.text==='[Pesan dihapus]'))
    console.log('PASS profile, reply, synced edit and deletion')
    const peer=await B.evaluate(()=>state.myPin)
    await A.locator('[onclick="closeChatRoom()"]').click()
    await B.locator('[onclick="closeChatRoom()"]').click()
    await A.locator('[onclick="openNewGroupModal()"]').click()
    await A.locator('#new-group-name').fill('Uji bersama')
    await A.locator('.grp-chk').first().check()
    await A.locator('#new-group-modal button[type=submit]').click()
    await A.waitForFunction(()=>currentRoom()?.name==='Uji bersama')
    const room=await A.evaluate(()=>currentRoom().id)
    await B.locator('#chat-list').getByText('Uji bersama',{exact:true}).click()
    await B.waitForFunction(id=>currentRoom()?.id===id,room)
    console.log('PASS create group in UI and automatic member visibility')
    for(const p of [A,B]){
      await p.locator('[onclick="closeChatRoom()"]').click()
      await p.evaluate(()=>openChatRoom(state.contacts[0].pin,false))
    }
    const rpc=(p,op,data={})=>p.evaluate(({op,data})=>chatOp(op,data),{op,data:{room,...data}})
    await rpc(A,'post',{text:'Pertama'})
    await rpc(B,'post',{text:'Kedua',quote:'Pertama'})
    await B.evaluate(()=>syncRooms())
    const first=await B.evaluate(()=>state.groups[0].messages[0].postId)
    assert.equal(await B.evaluate(()=>state.groups[0].messages[1].replyText),'Pertama')
    await B.evaluate(id=>{openChatRoom(id,true);selectMsgAction(0)},room)
    B.once('dialog',d=>d.accept())
    await B.locator('#action-list').getByText('Hapus untukku').click()
    await rpc(A,'edit',{id:first,text:'Perubahan'})
    await B.evaluate(()=>syncRooms())
    assert.equal(await B.evaluate(()=>currentRoom().messages.length),1)
    await A.evaluate(()=>syncRooms())
    assert.equal(await A.evaluate(()=>state.groups[0].messages[0].text),'Perubahan')
    await B.evaluate(()=>openChatRoom(state.contacts[0].pin,false))
    console.log('PASS delete for me hides group post across edits only for member')
    await assert.rejects(rpc(B,'delete',{id:first}))
    await assert.rejects(rpc(B,'promote',{peer}))
    await rpc(A,'lock',{locked:true})
    await assert.rejects(rpc(B,'post',{text:'Dilarang'}))
    await rpc(A,'promote',{peer})
    await rpc(B,'post',{text:'Admin'})
    await assert.rejects(rpc(B,'edit',{id:first,text:'Tidak boleh'}))
    await rpc(B,'delete',{id:first})
    await A.evaluate(()=>syncRooms())
    assert.equal(await A.evaluate(()=>state.groups[0].messages[0].text),'[Pesan dihapus]')
    await rpc(A,'demote',{peer})
    await rpc(A,'remove',{peer})
    await assert.rejects(rpc(B,'post',{text:'Sudah keluar'}))
    await B.evaluate(()=>syncRooms())
    assert.equal(await B.evaluate(()=>state.groups.length),0)
    console.log('PASS group sync, admin-only, promotion, admin delete, no member bypass, removal')
    await A.locator('#btn-voice-note').click()
    await A.waitForFunction(()=>document.querySelector('#record-clock').innerText.includes('00:01'))
    await A.locator('#record-panel').getByText('Batal').click()
    await A.locator('#record-panel').waitFor({state:'hidden'})
    console.log('PASS visible voice timer and cancellation')
    await A.locator('#btn-voice-note').click()
    await A.waitForFunction(()=>document.querySelector('#record-clock').innerText.includes('00:01'))
    await A.locator('#record-panel').getByText(/Kirim/).click()
    await B.waitForFunction(()=>currentChat().messages.some(m=>m.mediaType==='audio'&&m.filePath))
    console.log('PASS private voice note received')
    const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64')
    const movie=await A.evaluate(async()=>{
      const c=document.createElement('canvas'),ctx=c.getContext('2d')
      const stream=c.captureStream(10),r=new MediaRecorder(stream,{mimeType:'video/webm'})
      const done=new Promise(ok=>r.ondataavailable=async e=>ok(Array.from(new Uint8Array(await e.data.arrayBuffer()))))
      r.start()
      for(let i=0;i<6;i++){ctx.fillRect(i,0,10,10);await new Promise(ok=>setTimeout(ok,100))}
      r.stop();stream.getTracks().forEach(t=>t.stop());return done
    })
    for (const [key,name,mimeType,buffer] of [
      ['image','p.png','image/png',png],['image','p.png','image/png',png],
      ['video','video.webm','video/webm',Buffer.from(movie)],['doc','uji.pdf','application/pdf',Buffer.from('%PDF-1.4')],
      ['file','uji.bin','application/octet-stream',Buffer.alloc(7*1024*1024,55)]
    ]){
      await A.locator('[onclick="toggleAttachDrawer()"]').click()
      const picking=A.waitForEvent('filechooser')
      await A.locator('#choose-'+key).click()
      await (await picking).setFiles({name,mimeType,buffer})
      await A.waitForFunction(()=>state.contacts[0].messages.at(-1).status!=='Mengirim…')
      const sent=await A.evaluate(()=>state.contacts[0].messages.at(-1))
      assert(sent.filePath,'No upload for '+key+' '+await A.locator('#file-note').textContent())
      await B.waitForFunction(path=>state.contacts[0].messages.some(m=>m.filePath===path),sent.filePath)
      const size=await B.evaluate(async path=>{
        const {data,error}=await client().storage.from('pingme-files').download(path)
        if(error)throw error
        return data.size
      },sent.filePath)
      assert.equal(size,buffer.length)
      const anon=await fetch(api+'/storage/v1/object/authenticated/pingme-files/'+sent.filePath,{headers:{apikey:process.env.LOCAL_ANON,Authorization:'Bearer '+process.env.LOCAL_ANON}})
      assert(!anon.ok)
      if(key==='video'||key==='image'){
        await B.locator('[data-filename="'+name+'"]').last().click()
        await B.waitForFunction(k=>k==='image'?[...document.querySelectorAll('#chat-messages img')].some(x=>x.naturalWidth):document.querySelector('#chat-messages video')?.readyState>=1,key)
      } else if(key==='file'){
        await B.evaluate(()=>Object.defineProperty(navigator,'userAgent',{configurable:true,value:'Android Chrome'}))
        await B.locator('[data-filename="'+name+'"]').last().click()
        const link=B.locator('#chat-messages a[href*="/object/sign/"]').filter({hasText:name}).last()
        await link.waitFor()
        const fileResponse=await fetch(await link.getAttribute('href'))
        assert(fileResponse.ok && fileResponse.headers.get('content-disposition')?.includes('attachment'))
        assert(Buffer.from(await fileResponse.arrayBuffer()).equals(buffer))
        await B.evaluate(()=>delete navigator.userAgent)
        console.log('PASS Android download path, header and bytes')
      } else {
        const down=B.waitForEvent('download')
        await B.locator('[data-filename="'+name+'"]').last().click()
        assert.equal((await down).suggestedFilename(),name)
      }
      console.log('PASS private file, anonymous denial, recipient opened',key,size)
    }
    await A.locator('[onclick="toggleAttachDrawer()"]').click()
    await A.locator('[onclick="openLiveCameraModal()"]').click()
    await A.waitForFunction(()=>document.getElementById('live-cam-video').videoWidth)
    await A.locator('[onclick="flipPhoto()"]').click()
    await A.waitForFunction(()=>document.getElementById('live-cam-video').videoWidth && photoFacing==='user')
    await A.locator('[onclick="captureAndSendLivePhoto()"]').click()
    await B.waitForFunction(()=>state.contacts[0].messages.some(m=>m.fileName==='kamera.jpg'))
    await B.evaluate(()=>{
      const item=currentChat()
      delete item.repairDone
      for(const m of item.messages)if(m.fileName==='kamera.jpg'||m.fileName==='uji.bin'){
        delete m.filePath;delete m.mediaType;delete m.fileName
      }
      saveState();closeChatRoom();openChatRoom(item.pin,false)
    })
    await B.locator('[data-filename="uji.bin"]').waitFor()
    await B.locator('[data-filename="kamera.jpg"]').click()
    await B.waitForFunction(()=>document.querySelector('#chat-messages img')?.naturalWidth)
    console.log('PASS camera switch and restoring missing camera and file links')
    await A.evaluate(()=>cloudSendRow(currentChat().pin,'Foto lama',false,'<img src="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=" />'))
    await B.locator('[data-filename="Foto lama"]').click()
    await B.waitForFunction(()=>document.querySelector('#chat-messages img')?.naturalWidth===1)
    console.log('PASS legacy inline photo opened')
    await B.evaluate(()=>{state.bots=[{keyword:'harga',reply:'Rp2000'}];toggleBot({checked:true})})
    await A.evaluate(()=>sendTextMessage(null,false,'harga'))
    await A.waitForFunction(()=>currentChat().messages.at(-1)?.text==='🤖 Rp2000')
    await B.evaluate(()=>toggleBot({checked:false}))
    console.log('PASS opt-in keyword bot')
    await rpc(B,'subscribe',{sealed:'x'.repeat(60)})
    for(const mode of ['voice','video']){
      await A.locator('[onclick="startCall(\''+mode+'\')"]').click()
      await B.locator('#incoming-call-banner button').first().waitFor()
      if(mode==='voice'){
        const call=await A.evaluate(()=>call.id)
        assert.equal(await rpc(A,'ring',{peer,call}),'x'.repeat(60))
        assert.equal(await rpc(A,'ring',{peer,call}),null)
        console.log('PASS call notification eligibility and duplicate suppression')
      }
      await B.locator('#incoming-call-banner button').first().click()
      for(const p of [A,B])await p.waitForFunction(async mode=>{
        const pc=window.peers.at(-1)
        if(pc?.connectionState!=='connected')return false
        const stats=[...(await pc.getStats()).values()].filter(x=>x.type==='inbound-rtp')
        return stats.some(x=>x.kind==='audio'&&x.packetsReceived>3)&&(mode==='voice'||stats.some(x=>x.kind==='video'&&x.framesDecoded>1))
      },mode)
      assert.equal(await B.locator('#call-remote-video').isVisible(),mode==='video')
      assert.equal(await B.locator('#voice-avatar').isVisible(),mode==='voice')
      await B.locator('#call-modal [onclick="rejectOrEndCall()"]').click()
      for(const p of [A,B])await p.waitForFunction(()=>window.peers.at(-1).connectionState==='closed')
      console.log('PASS '+mode+' via authenticated inbox')
    }
    await B.locator('[onclick="closeChatRoom()"]').click()
    await B.locator('[data-tab="privasi"]').click()
    assert.equal(await B.evaluate(async()=> (await client().rpc('pingme_current')).data),true)
    const oldPath=await B.evaluate(()=>state.contacts[0].messages.find(m=>m.filePath).filePath)
    const old=await B.evaluate(async()=> (await client().auth.getSession()).data.session.access_token)
    const restored=await device(browser,'bob@example.com',false)
    assert.equal(restored.pin,b.pin)
    await restored.p.waitForFunction(()=>state.contacts.some(c=>c.messages.some(m=>m.text==='Tes integrasi')))
    const headers={apikey:process.env.LOCAL_ANON,Authorization:'Bearer '+old}
    const storageDenied=await fetch(api+'/storage/v1/object/authenticated/pingme-files/'+oldPath,{headers})
    assert(!storageDenied.ok)
    const denied=await fetch(api+'/rest/v1/pingme_inbox?select=id',{headers})
    assert(denied.status===401 || (denied.ok && (await denied.json()).length===0))
    const post=await fetch(api+'/rest/v1/pingme_inbox',{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify({sender_pin:await restored.p.evaluate(()=>state.myPin),receiver_pin:await A.evaluate(()=>state.myPin),sender_name:'old',text:'denied'})})
    assert([401,403].includes(post.status))
    console.log('PASS transfer, six digits, old session read/write denied and inbox restored')
  }finally{server.close();await browser.close()}
}
main().catch(e=>{console.error(e.name,e.message.split('\n')[0].slice(0,100),e.stack.split('\n').filter(l=>l.includes('supabase.cjs')).slice(-2));process.exitCode=1})

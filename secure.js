// Standard JOSE General JWE for multiple recipients, signed inside with ES256.
// Public identities are immutable. Each installation imports non-exportable private keys.
import {GeneralEncrypt,generalDecrypt,CompactSign,compactVerify,CompactEncrypt,compactDecrypt,base64url} from 'jose'
const utf=new TextEncoder(), decoder=new TextDecoder(), enc=base64url.encode,dec=base64url.decode
const pack=v=>utf.encode(JSON.stringify(v)),unpack=b=>JSON.parse(decoder.decode(b))
const rand=n=>crypto.getRandomValues(new Uint8Array(n))
const alg=name=>({name,namedCurve:'P-256'})
const api=(op,data={})=>rpcValue('pingme_secure',op,data)
const keyId=()=> 'device22:'+account.uid
const fp=async key=>enc(new Uint8Array(await crypto.subtle.digest('SHA-256',pack([key.ex,key.sig]))))
const target=(peer,room)=>room||[state.myPin,peer].sort().join(':')
const validate=(ok,msg='Kunci atau tanda tangan tidak cocok.')=>{if(!ok)throw Error(msg)}
// The file holds a random wrapping key. Only its authenticated JWE ciphertext goes to the account.
const modern=s=>typeof s==='string'&&s.startsWith('PM23|')
async function portable(body,code){
  const secret=rand(32)
  const sealed=await new CompactEncrypt(dec(code)).setProtectedHeader({alg:'dir',enc:'A256GCM',typ:'pingme-recovery-v2'}).encrypt(secret)
  const id=await rpcValue('pingme_portable','put',{sealed})
  validate(typeof id==='string'&&/^[a-f0-9-]{36}$/.test(id))
  return ['PM23',id,enc(secret),body].join('|')
}
async function unpackFile(file,code){
  if(!modern(file))return {body:file,code}
  const [,id,key,body,extra]=file.split('|')
  validate(!extra&&body&&/^[a-f0-9-]{36}$/.test(id)&&/^[a-zA-Z0-9_-]{43}$/.test(key))
  const sealed=await rpcValue('pingme_portable','get',{id})
  const opened=await compactDecrypt(sealed,dec(key),{keyManagementAlgorithms:['dir'],contentEncryptionAlgorithms:['A256GCM']})
  validate(opened.protectedHeader.typ==='pingme-recovery-v2'&&opened.plaintext.length===32)
  return {body,code:enc(opened.plaintext)}
}
async function prepareFile(renew=false){
  const d=await prepare(renew)
  return {backup:await portable(d.backup,d.code),previous:d.previous}
}
async function restoreFile(file,code){
  if(modern(file))return restore(file,'')
  const raw=await openBackup(file,code,state.myPin)
  const current=await api('key')
  if(current)for(const field of ['ex','sig'])validate(current[field]===enc(Uint8Array.of(4,...dec(raw[field].x),...dec(raw[field].y))),'Cadangan tidak sesuai dengan kunci terdaftar.')
  return restore(await portable(file,code),'')
}
async function localMatch(uid){
  const saved=await dbHistory('device22:'+uid)
  if(saved?.uid!==uid||!saved.ex||!saved.sig||!saved.bundle)return false
  const current=await rpcValue('pingme_portable','public_key')
  return !!current&&await fp(current)===await fp(saved.bundle)
}

let active
async function load(){
  if(active?.uid===account.uid)return active
  const uid=account.uid,stored=await dbHistory(keyId())
  validate(account?.uid===uid)
  if(stored==null)throw Object.assign(Error('Pulihkan kunci di Privasi sebelum membuka pesan.'),{code:'LOCAL_KEY_MISSING'})
  validate(stored.uid===uid&&stored.bundle&&stored.ex&&stored.sig)
  active=stored
  return active
}
const renewable=()=>rpcValue('pingme_renew_key','available')
async function prepare(renew=false){
  validate(account&&crypto.subtle)
  const previous=await api('key')
  if(renew)validate(previous&&await renewable())
  else validate(!previous,'Kunci sudah terdaftar. Gunakan cadangan asli.')
  return makeKeys(state.myPin,previous)
}
async function makeKeys(pin,previous){
  const secret=rand(32)
  const raw={pin}
  for(const [field,name,uses] of [['ex','ECDH',['deriveBits']],['sig','ECDSA',['sign','verify']]]){
    const pair=await crypto.subtle.generateKey(alg(name),true,uses)
    raw[field]=await crypto.subtle.exportKey('jwk',pair.privateKey)
  }
  const backup=await new CompactEncrypt(pack(raw)).setProtectedHeader({alg:'dir',enc:'A256GCM',typ:'pingme-backup'}).encrypt(secret)
  return {backup,code:enc(secret),previous}
}
async function openBackup(backup,code,pin){
  const f=await unpackFile(backup,code)
  backup=f.body;code=f.code
  validate(backup.length<6000&&code?.length===43)
  const opened=await compactDecrypt(f.body,dec(code),{keyManagementAlgorithms:['dir'],contentEncryptionAlgorithms:['A256GCM']})
  validate(opened.protectedHeader.typ==='pingme-backup')
  const raw=unpack(opened.plaintext)
  validate(raw.pin===pin,'Cadangan ini milik akun lain.')
  return raw
}
async function restore(backup,code,previous=null,initial=false){
  const owner=account
  const raw=await openBackup(backup,code,state.myPin)
  const value=await importDevice(raw,account.uid,backup),bundle=value.bundle
  const old=await api('key')
  if(previous&&old&&await fp(old)!==await fp(bundle)){
    validate(await fp(old)===await fp(previous))
    validate(await rpcValue('pingme_renew_key','replace',{bundle,previous})===true)
  }else validate(!old||await fp(old)===await fp(bundle),'Cadangan tidak sesuai dengan kunci terdaftar.')
  validate(account===owner&&(!initial||!old))
  await dbHistory(keyId(),value,initial)
  validate(account===owner)
  await api('register',{bundle})
  validate(account===owner)
  await dbHistory('trusted22:'+account.uid+':'+state.myPin,{hash:await fp(bundle),verified:true})
  active=value
  return fp(bundle)
}
async function importDevice(raw,uid,backup){
  const bundle={},value={uid,backup}
  for(const [field,name,uses] of [['ex','ECDH',['deriveBits']],['sig','ECDSA',['sign']]]){
    const jwk=raw[field]
    value[field]=await crypto.subtle.importKey('jwk',jwk,alg(name),false,uses)
    bundle[field]=enc(Uint8Array.of(4,...dec(jwk.x),...dec(jwk.y)))
  }
  return {...value,bundle}
}
async function refreshTrusted(peer,owner){
  if(account?.uid!==owner)return false
  const previous=await dbHistory('trusted22:'+owner+':'+peer)
  if(!previous?.hash||account?.uid!==owner)return false
  const key=await api('key',{peer})
  if(!key||previous.hash===await fp(key)||account?.uid!==owner)return false
  await check(peer,key)
  return account?.uid===owner
}
async function check(pin,key,manual=false){
  const owner=account.uid
  validate(key&&key.ex&&key.sig,'Ada anggota yang belum membuat kunci.')
  const hash=await fp(key),id='trusted22:'+owner+':'+pin
  validate(account?.uid===owner)
  const previous=await dbHistory(id)
  if(previous&&previous.hash!==hash){
    let trusted=previous.hash
    for(const link of await handoff('chain',{pin})){
      if(await fp(link.prev)!==trusted)continue
      await verifyMove(pin,link,true)
      trusted=await fp(link.candidate)
    }
    if(trusted!==hash)throw Object.assign(Error('Kunci kontak berubah. Pengiriman dihentikan.'),{code:'KEY_CHANGED'})
    validate(account?.uid===owner&&(await dbHistory(id))?.hash===previous.hash)
    await dbHistory(id,{hash,verified:!!previous.verified})
  }
  if(!previous||manual)await dbHistory(id,{hash,verified:manual})
  return manual||previous?.verified
}
async function verify(raw){
  const [prefix,pin,hash,extra]=raw.split(':')
  validate(prefix==='P22QR'&&sixPin.test(pin)&&!extra&&pin!==myNumber())
  const peer=(await resolveContact(pin)).pin
  const key=await api('key',{peer})
  validate(key&&hash===await fp(key),'QR tidak cocok dengan kunci akun.')
  const id='trusted22:'+account.uid+':'+peer,prior=await dbHistory(id)
  if(prior&&prior.hash!==hash){
    validate(confirm('Kunci PIN '+pin+' berubah. Apakah Anda memindai QR keamanan langsung dari HP pemilik yang Anda kenal dan menyetujui kunci baru ini?'))
    validate(await fp(await api('key',{peer}))===hash)
    await dbHistory(id,{hash,verified:true})
  }else await check(peer,key,true)
  return pin
}
async function status(item,op='status'){
  let r=await api(op,item.shared?{room:item.id}:{peer:item.pin})
  validate(r?.target===target(item.pin,item.shared?item.id:null)&&Array.isArray(r.members))
  if(item.shared){
    const members=[...r.members].sort()
    validate(members.includes(state.myPin)&&new Set(members).size===members.length&&
      JSON.stringify(members)===JSON.stringify([...item.members].sort()),'Anggota berubah. Sinkronkan grup dahulu.')
    r.pending=members.filter(pin=>!r.keys?.[pin]?.ex||!r.keys[pin].sig)
    validate(r.locked,'Perlindungan grup belum terkonfirmasi.')
  }
  if(!item.shared&&!r.locked&&r.keys?.[state.myPin]&&r.keys?.[item.pin]){
    const device=await load()
    validate(await fp(device.bundle)===await fp(r.keys[state.myPin]))
    await check(item.pin,r.keys[item.pin])
    r=await api('lock',{peer:item.pin})
    validate(r?.locked&&r.target===target(item.pin,null))
  }
  validate(!item.secured||r.locked,'Kunci percakapan tidak dapat diperiksa.')
  if(r.locked&&!item.secured){item.secured=true;saveState()}
  return r
}
async function seal(item,payload,required=false){
  const r=await status(item)
  if(item.shared&&r.pending?.length)throw Object.assign(Error('Menunggu kunci anggota grup.'),{code:'GROUP_PENDING'})
  if(!r.locked){validate(!item.shared&&!required);return null}
  const device=await load()
  const members=[...r.members].sort()
  validate(members.includes(state.myPin)&&new Set(members).size===members.length)
  if(!item.shared)validate(members.length===2&&members.includes(item.pin))
  else validate(JSON.stringify(members)===JSON.stringify([...item.members].sort()),'Anggota berubah. Sinkronkan grup dahulu.')
  validate(await fp(r.keys[state.myPin])===await fp(device.bundle))
  const signed=await new CompactSign(pack({from:state.myPin,to:r.target,members,...payload})).setProtectedHeader({alg:'ES256',typ:'pingme22'}).sign(device.sig)
  const jwe=new GeneralEncrypt(utf.encode(signed)).setProtectedHeader({enc:'A256GCM',alg:'ECDH-ES+A256KW'})
  for(const pin of members){
    const key=r.keys[pin]
    await check(pin,key)
    const pub=await crypto.subtle.importKey('raw',dec(key.ex),alg('ECDH'),true,[])
    jwe.addRecipient(pub).setUnprotectedHeader({kid:pin})
  }
  const wire='P22.'+JSON.stringify(await jwe.encrypt())
  validate(utf.encode(wire).length<=64000,'Pesan terlalu panjang. Kirim lebih singkat.')
  return wire
}
async function read(wire,author,room,id,sentTo){
  if(sentTo)validate(!room&&author===state.myPin&&sentTo!==state.myPin)
  const device=await load()
  const jwe=JSON.parse(wire.slice(4))
  const recipient=jwe.recipients.find(x=>x.header?.kid===state.myPin)
  validate(recipient)
  const {plaintext}=await generalDecrypt({...jwe,recipients:[recipient]},device.ex,{keyManagementAlgorithms:['ECDH-ES+A256KW'],contentEncryptionAlgorithms:['A256GCM']})
  const key=await api('key',{peer:author})
  await check(author,key)
  const pub=await crypto.subtle.importKey('raw',dec(key.sig),alg('ECDSA'),true,['verify'])
  const signed=await compactVerify(decoder.decode(plaintext),pub,{algorithms:['ES256']})
  const msg=unpack(signed.payload)
  validate(signed.protectedHeader.typ==='pingme22'&&msg.from===author&&msg.to===target(sentTo||author,room)&&(!sentTo||msg.members.includes(sentTo))&&msg.members.includes(state.myPin)&&typeof msg.text==='string')
  if(!room)validate(msg.id===id&&!!id)
  if(room&&msg.edit)validate(msg.edit===id)
  return msg
}
async function protect(file,path){
  const raw=rand(32),iv=rand(12)
  const key=await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['encrypt'])
  const bytes=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:utf.encode(path)},key,await file.arrayBuffer()))
  const info={key:enc(raw),iv:enc(iv),tag:enc(bytes.slice(-16)),type:file.type}
  return {info,blob:new Blob([bytes.subarray(0,-16)],{type:'application/octet-stream'})}
}
async function reveal(blob,path,info){
  if(!info)return blob
  const key=await crypto.subtle.importKey('raw',dec(info.key),'AES-GCM',false,['decrypt'])
  const bytes=await new Blob([blob,dec(info.tag)]).arrayBuffer()
  const clear=await crypto.subtle.decrypt({name:'AES-GCM',iv:dec(info.iv),additionalData:utf.encode(path)},key,bytes)
  const type=/^(image\/(png|jpeg|webp|gif|avif)|audio\/[a-z0-9.+-]+|video\/[a-z0-9.+-]+|application\/pdf)$/i.test(info.type)?info.type:'application/octet-stream'
  return new Blob([clear],{type})
}
window.P22={refreshTrusted,beginMove,resumeMove,approveMove,collectMove,installMove,handoff,restoreFile,modern,prepareFile,localMatch,inspectTransfer,renewable,archive,unarchive,prepare,restore,status,seal,read,protect,reveal,verify,check,load,fp,api}

// Portable history is separate from the login session. Use the original recovery
// code when a protected key exists. Never write the code into the file.
async function archive(data,code){
  const registered=await api('key')
  let backup=null
  if(registered){
    const key=await load()
    validate(await fp(registered)===await fp(key.bundle))
    backup=key.backup
    const f=await unpackFile(backup,code)
    code=f.code
    validate(code?.length===43)
    const check=await compactDecrypt(f.body,dec(code),{keyManagementAlgorithms:['dir'],contentEncryptionAlgorithms:['A256GCM']})
    validate(check.protectedHeader.typ==='pingme-backup'&&unpack(check.plaintext).pin===state.myPin)
  }else code=enc(rand(32))
  const bytes=pack({data,uid:account.uid,pin:state.myPin,backup,created:Date.now()})
  validate(bytes.length<=32*1024*1024,'Data melebihi 32 MB.')
  const file=await new CompactEncrypt(bytes).setProtectedHeader({alg:'dir',enc:'A256GCM',typ:'pingme-transfer-v1'}).encrypt(dec(code))
  return {file:await portable(file,code)}
}
async function unarchive(file,code){
  return openArchive(file,code,account.uid,state.myPin)
}
// Local validation only. Registration and actual restore still require an active session.
async function inspectTransfer(file,code,uid,pin,history){
  const archive=history?await openArchive(file,code,uid,pin):null
  const backup=history?archive.backup:file
  if(!history||backup){
    const raw=await openBackup(backup,code,pin)
    const current=await rpcValue('pingme_portable','public_key')
    if(current)for(const field of ['ex','sig'])validate(current[field]===enc(Uint8Array.of(4,...dec(raw[field].x),...dec(raw[field].y))),'Cadangan tidak sesuai dengan kunci terdaftar.')
  }
  return {contacts:archive?.data?.contacts?.length,hasKey:!!backup}
}
async function openArchive(file,code,uid,pin){
  const original=file,f=await unpackFile(file,code)
  file=f.body;code=f.code
  validate(file.length<=46*1024*1024&&code?.length===43)
  const {plaintext,protectedHeader}=await compactDecrypt(file,dec(code),{keyManagementAlgorithms:['dir'],contentEncryptionAlgorithms:['A256GCM']})
  validate(protectedHeader.typ==='pingme-transfer-v1')
  const raw=unpack(plaintext)
  validate(raw.uid===uid&&raw.pin===pin&&raw.created>0,'Cadangan ini milik akun lain.')
  if(raw.backup&&!modern(raw.backup)&&modern(original))raw.backup=original.split('|').slice(0,3).join('|')+'|'+raw.backup
  return raw
}

// Sign the change of identity and the digest of the encrypted snapshot, never the history itself in public.
function handoff(op,data={}){return rpcValue('pingme_handoff',op,data)}
const digest=async bytes=>enc(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)))
async function matchCode(pin,r){
  const bytes=dec(await digest(pack(['move',pin,r.id,await fp(r.candidate)])))
  return String(new DataView(bytes.buffer,bytes.byteOffset).getUint32(0)%100000000).padStart(8,'0')
}
async function claim(pin,r,rotate,hash){
  return {pin,id:r.id,from:await fp(r.prev),to:await fp(r.candidate),rotate,hash}
}
async function verifyMove(pin,r,rotate,parcel){
  const pub=await crypto.subtle.importKey('raw',dec(r.prev.sig),alg('ECDSA'),false,['verify'])
  const signed=await compactVerify(r.proof,pub,{algorithms:['ES256']})
  const actual=unpack(signed.payload)
  validate(signed.protectedHeader.typ==='pingme-move-v1'&&typeof actual.hash==='string')
  const expected=await claim(pin,r,rotate,parcel?await digest(utf.encode(parcel)):actual.hash)
  validate(JSON.stringify(expected)===JSON.stringify(actual))
}
async function beginMove(owner){
  const {uid,pin}=owner,id=crypto.randomUUID()
  const d=await makeKeys(pin),secret=rand(32)
  const sealed=await new CompactEncrypt(dec(d.code)).setProtectedHeader({alg:'dir',enc:'A256GCM',typ:'pingme-recovery-v2'}).encrypt(secret)
  const backup=['PM23',id,enc(secret),d.backup].join('|')
  const key=await importDevice(await openBackup(d.backup,d.code,pin),uid,backup)
  const candidate=key.bundle
  const until=Date.now()+600000
  const prev=await handoff('start',{id,candidate,sealed})
  const request={id,key,candidate,prev,until}
  try{await dbHistory('pairing:'+uid,request)}
  catch(error){
    await handoff('cancel',{id}).catch(()=>{})
    throw error
  }
  return {...request,code:await matchCode(pin,request)}
}
async function resumeMove({uid,pin}){
  const slot='pairing:'+uid
  const request=await dbHistory(slot)
  if(!request)return null
  const {id,key,candidate,until}=request
  if(key?.uid!==uid||!Number.isFinite(until)||Date.now()>=until){
    await dbHistory(slot,null)
    return null
  }
  // Only the original target session can collect this specific active request.
  const reply=await handoff('collect',{id}).catch(error=>{
    if(error.message==='Request changed')return null
    throw error
  })
  if(!reply){
    await dbHistory(slot,null)
    return null
  }
  validate(await fp(key.bundle)===await fp(candidate))
  return {...request,code:await matchCode(pin,request)}
}
async function approveMove(r,code,data){
  const device=await load(),pin=state.myPin
  validate(await fp(device.bundle)===await fp(r.prev),'Gunakan perangkat yang masih dapat membaca chat.')
  validate(code===await matchCode(pin,r),'Angka tidak cocok. Periksa layar perangkat baru.')
  const rotate=!modern(device.backup)
  const trusts=[]
  for(const p of new Set([...state.contacts.map(x=>x.pin),...state.groups.flatMap(x=>x.members||[])])){
    if(p===pin||!verifiedPin.test(p))continue
    const trust=await dbHistory('trusted22:'+account.uid+':'+p)
    if(trust)trusts.push([p,trust])
  }
  const bytes=pack({data,trusts,backup:rotate?null:device.backup})
  validate(bytes.length<9000000,'Riwayat terlalu besar untuk pindah langsung. Perangkat lama tetap aktif.')
  const pub=await crypto.subtle.importKey('raw',dec(r.candidate.ex),alg('ECDH'),true,[])
  const parcel=await new CompactEncrypt(bytes).setProtectedHeader({alg:'ECDH-ES+A256KW',enc:'A256GCM',typ:'pingme-move-data'}).encrypt(pub)
  const proof=await new CompactSign(pack(await claim(pin,r,rotate,await digest(utf.encode(parcel))))).setProtectedHeader({alg:'ES256',typ:'pingme-move-v1'}).sign(device.sig)
  validate(await handoff('approve',{id:r.id,parcel,proof,rotate})===true)
}
async function openMoveParcel(parcel,ex){
  const opened=await compactDecrypt(parcel,ex,{keyManagementAlgorithms:['ECDH-ES+A256KW'],contentEncryptionAlgorithms:['A256GCM']})
  validate(opened.protectedHeader.typ==='pingme-move-data')
  return unpack(opened.plaintext)
}
async function collectMove(owner,r){
  const {uid,pin}=owner
  const reply=await handoff('collect',{id:r.id})
  if(!reply)throw Object.assign(Error('Permintaan berakhir.'),{code:'MOVE_EXPIRED'})
  if(!reply.proof)return false
  const {proof,parcel,rotate}=reply
  await verifyMove(pin,{...r,proof},rotate,parcel)
  const {data,backup}=await openMoveParcel(parcel,r.key.ex)
  const key=rotate?r.key:await importDevice(await openBackup(backup,'',pin),uid,backup)
  validate(await fp(key.bundle)===await fp(rotate?r.candidate:r.prev))
  combineData(data)
  r.proof=proof
  // Keep the signed parcel sealed across the activation/reload boundary.
  await dbHistory('incoming:'+uid,{id:r.id,key,parcel,proof,rotate,prev:r.prev,candidate:r.candidate,ex:r.key.ex})
  return true
}
async function installMove(){
  const uid=account.uid,slot='incoming:'+uid
  const pending=await dbHistory(slot)
  if(!pending||!await handoff('receipt',{id:pending.id}))return
  const {key}=pending
  validate(key.uid===uid&&await fp(key.bundle)===await fp(await api('key')))
  // Finish transfers started before 23.8.54 as well.
  let contents=pending
  if(pending.parcel!==undefined){
    await verifyMove(state.myPin,pending,pending.rotate,pending.parcel)
    validate(await fp(key.bundle)===await fp(pending.rotate?pending.candidate:pending.prev))
    contents=await openMoveParcel(pending.parcel,pending.ex)
  }
  const {data,trusts}=contents
  validate(data&&Array.isArray(trusts))
  await dbHistory(keyId(),key)
  for(const [p,t] of trusts)if(verifiedPin.test(p)&&p!==state.myPin)await dbHistory('trusted22:'+uid+':'+p,t)
  await dbHistory('trusted22:'+uid+':'+state.myPin,{hash:await fp(key.bundle),verified:true})
  active=key
  window.state=combineData(data)
  delete state.needsBackup
  validate(await saveState(),'Penyimpanan penuh')
  await dbHistory('pairing:'+uid,null)
  await dbHistory(slot,null)
  localStorage.removeItem('pending-move:'+uid)
  sessionStorage.setItem('move-success',uid)
}

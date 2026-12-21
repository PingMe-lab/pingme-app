// Run from repository root: node tests/verified.cjs. No external requests.
const vm = require('node:vm')
const assert = require('node:assert/strict')
const code = require('node:fs').readFileSync('index.html','utf8').split('  <script>')[1].split('</script>')[0]
const a = 'PM-111111111111', b = 'PM-222222222222'
const queue = []
function device(pin, verified=true) {
  const data = {pingme_state_v1:JSON.stringify({myPin:'TEST-1234',contacts:[{pin:'AAAA-BBBB'}]})}
  const elements = {}, pcs = [], tracks = []
  const el = id => elements[id] ??= {style:{},classList:{add(){},remove(){}},play:async()=>{}}
  const api = {
    rpc:async(name,args)=> {
        if(name!=='pingme_contact') return {data:true}
        const n=args.code.startsWith('PM-')?args.code.slice(3,9):args.code
        return {data:{pin:'PM-'+n+n,contact_pin:n}}
      },
    auth:{
      getUser:async()=>({data:{user:{id:pin,email_confirmed_at:verified?'2026-01-01':null}}}),
      getSession:async()=>({data:{session:{user:{id:pin},access_token:'sample'}}}),
      onAuthStateChange(){}
    },
    from(name) {
      assert.equal(name,'pingme_accounts')
      return {select:()=>({eq:()=>({maybeSingle:async()=>({data:{pin,contact_pin:pin.slice(3,9)}})})})}
    }
  }
  const mediaDevices = {getUserMedia:async({video})=>{
    const list = (video?['audio','video']:['audio']).map(kind=>({kind,enabled:true,stop(){this.stopped=true}}))
    tracks.push(...list)
    return {getTracks:()=>list,getAudioTracks:()=>[list[0]]}
  }}
  const context = {
    structuredClone, crypto:require('node:crypto').webcrypto, AbortController,
    setTimeout:()=>1,clearTimeout(){},addEventListener(){},
    document:{getElementById:el},localStorage:{getItem:k=>data[k]||null,setItem:(k,v)=>data[k]=v},
    navigator:{mediaDevices},supabase:{createClient:()=>api},
    MediaStream:class { addTrack(t){this.track=t} },
    RTCPeerConnection:class {
      constructor(){pcs.push(this);this.iceGatheringState='complete'}
      addTrack(){}
      async createOffer(){return {type:'offer'}}
      async createAnswer(){return {type:'answer'}}
      async setLocalDescription(d){this.localDescription=d}
      async setRemoteDescription(d){this.remoteDescription=d}
      close(){this.closed=true}
    },
    fetch:async(url,opts)=>{
      assert.match(url,/\/pingme_inbox/)
      assert.equal(opts.headers.Authorization,'Bearer sample')
      if(opts.method==='POST'){
        const row=JSON.parse(opts.body)
        queue.push({...row,id:queue.length+1,created_at:new Date().toISOString()})
        return {ok:true}
      }
      const after=Number(new URL(url).searchParams.get('id').slice(3))
      return {ok:true,json:async()=>queue.filter(r=>r.receiver_pin===pin && r.id>after)}
    }
  }
  context.window=context
  vm.runInNewContext(code,context)
  return {context,data,el,pcs,tracks,mediaDevices}
}
;(async()=>{
  const A=device(a), B=device(b), x=A.context,y=B.context
  await assert.rejects(device(a,false).context.resumeAccount())
  await x.resumeAccount(); await y.resumeAccount()
  assert.equal(x.state.myPin,a)
  assert.equal(x.state.contacts.length,0)
  assert.equal(await x.cloudSendRow('AAAA-BBBB','test',false,''),false)
  x.state.activeChatId=b
  await x.startCall('video'); await y.pollCloudIncoming()
  assert.equal(B.tracks.length,0)
  await y.acceptIncomingCall(); await x.pollCloudIncoming()
  assert.deepEqual(queue.map(r=>JSON.parse(r.extra_html).action),['offer','answer'])
  assert.equal(A.pcs[0].remoteDescription.type,'answer')
  assert.equal(B.pcs[0].remoteDescription.type,'offer')
  A.pcs[0].ontrack({track:B.tracks[1]})
  assert.equal(A.el('call-remote-video').srcObject.track,B.tracks[1])
  x.toggleMic();assert.equal(A.tracks[0].enabled,false)
  await x.handleSignal('PM-333333333333',{...JSON.parse(queue[0].extra_html),action:'end'})
  assert(!A.pcs[0].closed)
  x.rejectOrEndCall();await y.pollCloudIncoming()
  assert(A.pcs[0].closed&&B.pcs[0].closed)
  assert([...A.tracks,...B.tracks].every(t=>t.stopped))
  assert.equal(JSON.parse(A.data.pingme_state_v1).myPin,'TEST-1234')
  assert.equal(JSON.parse(A.data['pingme_verified_'+a]).myPin,a)
  await x.startCall('voice');await y.pollCloudIncoming()
  y.rejectOrEndCall();await x.pollCloudIncoming()
  assert(A.pcs[1].closed)
  assert.equal(B.tracks.length,2)
  A.mediaDevices.getUserMedia=async()=>{throw Object.assign(Error(),{name:'NotAllowedError'})}
  const n=queue.length
  await x.startCall('voice')
  assert.equal(queue.length,n)
  assert.match(A.el('toast-box').textContent,/Izinkan/)
  console.log('PASS: account isolation, unconfirmed user, video offer/answer, track, mute, peer check, hangup, voice decline, permission denial')
})()

{
  const {context:x}=device(a)
  let stopped=0,started=0,last=0
  x.AudioContext=class{
    currentTime=0
    createGain(){return {connect(){},disconnect(){},gain:{setValueAtTime(){},linearRampToValueAtTime(){},exponentialRampToValueAtTime(){}}}}
    createOscillator(){return {frequency:{},connect(){},start(){started++},stop(t){if(t===undefined)stopped++;else last=t}}}
  }
  for(const mode of ['voice','video']){
    for(const tone of ['classic','sunrise','river',mode==='voice'?'pulse':'harmony']){
      const c={}
      x.state.tones[mode]=tone
      assert(x.playTone(mode,c)>4000)
      assert(last>3.7)
      x.stopRing(c)
      assert.equal(stopped,started)
    }
    x.state.tones[mode]='silent'
    x.playTone(mode,{})
    assert.equal(started,stopped)
  }
  console.log('PASS long voice/video melodies, immediate stop and silent mode')
}

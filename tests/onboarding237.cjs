const vm=require('node:vm'),assert=require('node:assert/strict'),fs=require('node:fs')
const page=fs.readFileSync('index.html','utf8')
for(const m of page.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g))new vm.Script(m[1])
const functions=['signupProgress','accountForm','apkBrowser','nativeEntry','entryMode','pendingEntry','prepareNewAccount','completeSetup','prefsPage','chooseLogin','webEntry','useSpokenTone','saveTones']
const source=functions.map(fn=>page.match(new RegExp('    (?:async )?function '+fn+'\\([^]*?\\n    }'))[0]).join('\n')
async function scenario(web){
 const els={},entries={},calls=[],byId=id=>els[id]??={dataset:{},value:'',setAttribute(){},getAttribute(){return null},focus(){}}
 const f=byId('account-form'),buttons=['signin','signup'].map(value=>({value,parentElement:{prepend(){}}}))
 f.elements={email:{value:'test@example.invalid',focus(){}},password:{value:'test-password'}}
 f.querySelectorAll=()=>buttons;f.querySelector=s=>buttons.find(b=>s.includes(b.value))
 const submit=b=>ctx.accountForm({currentTarget:f,submitter:b,preventDefault(){}})
 let job,wake
 f.requestSubmit=b=>job=submit(b)
 const ctx={sixPin:/^[0-9]{6}$/,byId,navigator:{userAgent:web?'Android Chrome':'Android; wv)'},document:{getElementById:byId,addEventListener:(name,f)=>wake=f},bindingKey:'owner',localStorage:{getItem:k=>entries[k],setItem:(k,v)=>entries[k]=v,removeItem:k=>delete entries[k]},sessionStorage:{setItem(){}},client:()=>({auth:{signUp:async c=>{assert.equal(c.options.data.display_name,'Tester');assert.equal(c.options.data.signup_target,web?'web':'apk');calls.push('signup');return {data:{}}},signInWithPassword:async c=>{assert.equal(c.password,'test-password');calls.push('signin');return {data:{session:{user:{id:'test'}}}}}}}),otherOwner:()=>false,location:{reload:()=>calls.push('reload')},actionButton:()=>({remove(){}}),cooldown(){},clearTimeout(){},setTimeout(){},state:{},account:{uid:'test',firstRegistration:true},showToast(){},saveState(){},dbHistory:async()=>null,draftKeys:null,P22:{api:async()=>null,prepareFile:async()=>({backup:'PM23|sample'}),restore:async b=>calls.push(b),localMatch:async()=>true},prepareSound(){},Audio:class{play(){calls.push('play');return Promise.resolve()}}}
 ctx.window=ctx;ctx.enrolAuth=()=>ctx.client().auth;ctx.proofKey="pm-enrol-v1-code-verifier"
 vm.runInNewContext('let samplePlayer,chirp,stopPreview;'+source,ctx)
 ctx.entryMode(true);byId('join-name').value='Tester';await submit(buttons[1])
 assert(!JSON.stringify(entries).includes('test-password'));assert.equal(f.elements.password.value,'')
 if(web)byId('continue-entry').onclick();else {wake();wake()}await job
 if(web){assert.deepEqual(calls,['signup']);assert(!byId('apk-welcome').hidden);ctx.webEntry();assert(!byId('welcome-form').hidden)}
 else assert.deepEqual(calls,['signup','signin','reload'])
 await ctx.prepareNewAccount(false);assert(calls.includes('PM23|sample'));assert(!ctx.state.needsBackup)
 ctx.P22.api=async()=>({});ctx.localChatKey=async()=>null
 await ctx.prepareNewAccount(false);assert.equal(calls.filter(x=>x==='PM23|sample').length,1);assert(ctx.state.restoreNeeded)
 ctx.prefsPage(true);assert(byId('privacy-body').hidden&&!byId('settings-body').hidden)
 ctx.useSpokenTone();assert.equal(ctx.state.tones.msg,'pingme');assert(calls.includes('play'))
}
Promise.all([scenario(true),scenario(false)]).then(()=>console.log('PASS web and APK signup, confirmation, existing key preserved, settings and audio selection'))

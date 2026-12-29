const {chromium}=require('playwright-core')
const assert=require('node:assert/strict'),html=require('node:fs').readFileSync('index.html','utf8')
function part(a,b){
 const i=html.indexOf(a),j=html.indexOf(b,i)
 assert(i>=0&&j>i,a);return html.slice(i,j)
}
async function run(){
 const browser=await chromium.launch({channel:'chrome'})
 try{
 for(const local of [false,true]){
  const page=await browser.newPage({viewport:{width:320,height:660}})
  page.setDefaultTimeout(4000)
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.route('https://move.test/**',route=>route.fulfill({contentType:'text/html',body:'<body></body>'}))
  await page.goto('https://move.test/')
  await page.setContent('<style>*{box-sizing:border-box}button,input{max-width:100%}</style>'+
   '<div id="welcome-card" hidden><h1></h1><div id="welcome-form"></div><div id="apk-welcome"></div><a id="apk-direct"></a></div>'+
   part('<section id="tab-privasi"','<!-- RUANG OBROLAN AKTIF -->')+
   '<b id="action-title"></b><div id="action-list"></div>')
  await page.addStyleTag({content:part('    #prefs-nav{','    #pair-number{')})
  await page.addScriptTag({content:`
   const byId=id=>document.getElementById(id),account={uid:'test',number:'123456'},myNumber=()=>account.number
   const otherOwner=()=>false,showToast=()=>{},openModal=()=>{},aboutPingMe=()=>{},nativeEntry=()=>false
   let pending=null,match=true
   const dbHistory=async()=>null
   let offline=true
   const P22={resumeMove:async()=>null,collectMove:async()=>{if(offline)throw Error('offline');return false},localMatch:async()=>match,load:async()=>({}),modern:()=>true,
      beginMove:async()=>({id:'mock',until:Date.now()+600000,code:'01234567'}),handoff:async op=>op==='pending'?pending:true}
   ${part('function installEyes(','const mailError=')}
   ${part('function prefsPage(','async function prepareSound(')}
   ${part('function storageNote(','function saveState(')}
   ${part('function shopText(parent','async function receiptPhoto(')}
   ${part('function deskTitle(box','function reportMessage(')}
   ${part('function primary(box','function finishGuide(')}
   ${part('function actionButton(parent','function nameOf(g,pin)')}
   ${part('async function requestMove(','async function transferAccount(')}
   for(const id of ['move-guide','approve-direct','backup-options','move-panel','secure-panel'])byId(id).hidden=false
   const ring=document.createElement('a');ring.id='ring-settings';ring.href='pingme-settings://ring';ring.textContent='Ring';byId('move-panel').before(ring)
   prefsPage(false)
  `})
  assert.equal(await page.isVisible('#ring-settings'),false)
  assert.equal(await page.locator('#privacy-body button[onclick*="approveScreen"]').count(),1)
  await page.click('#approve-direct')
  await page.getByText(/Belum ada permintaan/).waitFor()
  await page.evaluate(()=>pending={approved:false})
  await page.getByText('Periksa lagi',{exact:true}).click()
  await page.locator('#source-code').waitFor()
  await page.click('#source-approve')
  assert.match(await page.innerText('#source-status'),/8 angka/)
  await page.evaluate(()=>{storageNote(new Error());prefsPage(true)})
  assert.equal(await page.isVisible('#ring-slot #ring-settings'),true)
  await page.evaluate(()=>prefsPage(false))
  assert.equal(await page.isVisible('#storage-note'),true)
  await page.evaluate(()=>storageNote(null))
  assert.equal(await page.isVisible('#storage-note'),false)
  await page.evaluate(l=>{
    match=l
    const form=byId('account-form')
    installEyes(form);byId('welcome-form').append(form.parentElement)
    byId('welcome-card').hidden=false
    showTransfer(form,account)
  },local)
  assert.equal(await page.isVisible('#pair-start'),!local)
  assert.equal(await page.isVisible('#transfer-skip'),local)
  assert.equal(await page.isVisible('#transfer-file'),false)
  await page.getByText('Gunakan berkas cadangan',{exact:true}).click()
  await page.waitForSelector('#transfer-file')
  await page.waitForSelector('#pair-start',{state:'hidden'})
  await page.getByText('Gunakan berkas cadangan',{exact:true}).click()
  if(!local){
    await page.click('#pair-start')
    assert.equal(await page.innerText('#pair-number'),'01234567')
    assert.equal(await page.isVisible('#account-status'),false)
    await page.click('#pair-finish')
    await page.getByText(/akan mencoba lagi/).waitFor()
    await page.evaluate(()=>{offline=false;window.dispatchEvent(new Event('online'))})
    await page.getByText(/Menunggu persetujuan/).waitFor()
    await page.click('#pair-cancel')
    assert.equal(await page.isVisible('#pair-start'),true)
    assert.equal(await page.isVisible('#account-status'),true)
  }
  assert.deepEqual(errors,[])
  await page.close()
 }
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})

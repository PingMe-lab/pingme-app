const {chromium}=require('playwright-core')
const html=require('node:fs').readFileSync('index.html','utf8')
const code=html.slice(html.indexOf('var historyHandle,'),html.indexOf('function showToast('))
async function run(){
 const browser=await chromium.launch({channel:'chrome'})
 try{
  const page=await browser.newPage()
  await page.route('https://history.test/**',r=>r.fulfill({contentType:'text/html',body:'<button id="storage-note"></button>'}))
  await page.goto('https://history.test/')
  const setup=()=>page.addScriptTag({content:'var account;'+code})
  await setup()
  await page.evaluate(async()=>{
   for(const large of [false,true]){
    const key='test-'+large,pin='test',owner={key,pin}
    const raw=JSON.stringify({myPin:pin,text:'lokasi uji',extra:'a'.repeat(large?400000:3)})
    localStorage.setItem(key,large?JSON.stringify({historyStore:1,myPin:pin}):raw)
    if(large)await dbHistory(key,raw)
    if(JSON.stringify(await loadRecord(owner))!==raw)throw Error('lost history')
    const row=await dbHistory(key)
    if(row.sealed!==1||!row.bytes.byteLength||localStorage.getItem(key)!=='{"historyStore":1,"sealed":1}')throw Error('migration')
    if((await historyKey(key,true)).extractable!==false)throw Error('key')
   }
   const key='failed',raw='{"myPin":"test"}'
   localStorage.setItem(key,raw)
   const old=storeRecord
   try{
    storeRecord=async()=>{throw Error('quota')}
    await loadRecord({key,pin:'test'}).then(()=>{throw Error('unexpected')},e=>{if(e.message!=='HistoryUnavailable')throw e})
    if(localStorage.getItem(key)!==raw)throw Error('source lost')
   }finally{storeRecord=old}
  })
  await page.reload()
  await setup()
  await page.evaluate(async()=>{
   const key='test-true',pin='test',stale={key,pin}
   account={key,pin}
   window.state=await loadRecord(account)
   if(state.text!=='lokasi uji'||state.extra.length!==400000)throw Error('reload')
   await loadRecord(stale)
   state.text='first'
   const first=saveState()
   state.text='second'
   if(!await saveState()||!await first)throw Error('save')
   await storeRecord(stale,'{}').then(()=>{throw Error('lost update')},e=>{if(e.message!=='HistoryConflict')throw e})
   if((await loadRecord({key,pin})).text!=='second')throw Error('queue')
   const row=await dbHistory(key)
   const other='test-false',before=await dbHistory(other)
   await dbHistory(other,row)
   await loadRecord({key:other,pin}).then(()=>{throw Error('wrong account')},e=>{if(e.message!=='HistoryUnavailable')throw e})
   await dbHistory(other,before)
   if((await loadRecord({key:other,pin})).text!=='lokasi uji')throw Error('account isolation')
   await dbHistory('local-aes-v1:'+key,null)
   await loadRecord({key,pin}).then(()=>{throw Error('missing key')},e=>{if(e.message!=='HistoryUnavailable')throw e})
   if(await saveState()||(await dbHistory(key)).revision!==row.revision)throw Error('overwrite')
   account={key:'new',pin}
   state={myPin:pin,text:'fresh'}
   if(!await saveState()||(await loadRecord({key:'new',pin})).text!=='fresh')throw Error('initial save')
  })
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})

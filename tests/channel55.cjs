const {chromium}=require('playwright-core'),assert=require('node:assert/strict')
const html=require('node:fs').readFileSync('index.html','utf8')
function part(a,b){const i=html.indexOf(a),j=html.indexOf(b,i);assert(i>=0&&j>i,a);return html.slice(i,j)}
async function run(){
 const browser=await chromium.launch({channel:'chrome'})
 try{
  const page=await browser.newPage({viewport:{width:360,height:740},hasTouch:true})
  page.setDefaultTimeout(3500)
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.setContent(part('<button type="button" aria-label="Lihat foto profil saya"','<div class="min-w-0">')+'<div id="chat-list"></div>'+part('<section id="tab-kanal"','</section>')+'</section>')
  await page.addScriptTag({content:[
   `const byId=id=>document.getElementById(id),account={},state={channels:[],myPhoto:'self',contacts:[{name:'A',photo:'photo',pin:'test'}]},events=[],escapeText=String,labelPin=()=>'',latestMessage=()=>null,chatStamp=()=>'',openPortrait=(peer,src)=>events.push(src),openChatRoom=()=>events.push('room'),showToast=()=>{};
    let owner=true;async function rpcValue(name,op,data){
     if(op==='list')return data.scope==='mine'&&!owner?[]:[{id:'c',title:'Kabar',description:'Deskripsi',mine:owner,followers:1}]
     if(op==='read')return [{id:1,sent:1,body:'Siaran awal'}]
     events.push({op,data})
    }`,
   part('function actionButton(','function openPolicy('),part('function shopText(','async function receiptPhoto('),
   part('const channelApi=', 'function toggleBot('),part('function renderChatList()', 'function renderBots()'),
   "byId('tab-kanal').classList.remove('hidden');renderChatList();"
  ].join('\n')})
  await page.tap('#header-avatar')
  await page.tap('[data-chat] button')
  assert.deepEqual(await page.evaluate(()=>events.splice(0)),['self','photo'])
  const click=t=>page.getByRole('button',{name:t,exact:true}).tap()
  await page.fill('#channel-search','lama')
  await click('Kanal Saya')
  assert.equal(await page.inputValue('#channel-search'),'')
  await click('Buka & kelola')
  await click('Edit kanal')
  await page.getByLabel('Nama kanal',{exact:true}).fill('Kabar baru')
  await click('Simpan perubahan')
  assert.equal(await page.textContent('[data-title]'),'Kabar baru')
  await click('Edit siaran')
  await page.getByLabel('Isi siaran').fill('Perubahan')
  await click('Simpan perubahan')
  assert.equal(await page.textContent('[data-body]'),'Perubahan')
  assert.deepEqual(await page.evaluate(()=>events.map(e=>e.op)),['edit_channel','edit_post'])
  await page.evaluate(()=>{owner=false})
  await click('Semua kanal')
  await click('Buka')
  await page.waitForSelector('[data-body]')
  assert.equal(await page.getByText('Edit kanal',{exact:true}).count(),0)
  assert.equal(await page.getByText('Edit siaran',{exact:true}).count(),0)
  assert.deepEqual(errors,[])
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})

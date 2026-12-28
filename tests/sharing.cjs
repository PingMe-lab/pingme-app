const assert=require('node:assert/strict'),fs=require('node:fs'),{chromium}=require('playwright-core')
const html=fs.readFileSync('index.html','utf8')
function part(a,b){const i=html.indexOf(a),j=html.indexOf(b,i);assert(i>=0&&j>i,a);return html.slice(i,j)}
const token=crypto.randomUUID()
const product={id:crypto.randomUUID(),mine:true,title:'Kopi & Teh',price:'Rp 12.000',description:'Baris satu\n<script>bad()</script>',image:'data:image/jpeg;base64,YWJj'}
async function run(){
 const handler=require('../api/iklan')
 let body,status
 const res={setHeader(){},status(n){status=n;return this},end(b){body=b}}
 global.fetch=async()=>({ok:true,json:async()=>product})
 await handler({method:'GET',query:{id:token}},res)
 assert.ok(body.includes('&lt;script&gt;')&&!body.includes('<script>')&&body.includes('.apk')&&body.includes(product.id))
 await handler({method:'GET',query:{id:token,photo:'0'}},res)
 assert.equal(body.toString(),'abc')
 global.fetch=async()=>({ok:true,json:async()=>null})
 await handler({method:'GET',query:{id:token}},res);assert.equal(status,404)
 const browser=await chromium.launch({channel:'chrome'})
 try{
 const page=await browser.newPage({permissions:['clipboard-read','clipboard-write']})
 await page.route('https://fixture.test/**',r=>r.fulfill({contentType:'text/html',body:'<div id="msg-actions"><div id="action-title"></div><div id="action-list"></div></div><div id="reply-preview-bar"><div id="reply-preview-text"></div></div><textarea id="chat-input"></textarea>'}))
 await page.goto('https://fixture.test/')
 const code=[
 part('async function copyText(','function switchTab('),part('function actionButton(','function nameOf('),
 part('function shopText(','async function receiptPhoto('),part('async function shareProduct(','let linkedProduct='),
 part('function selectMsgAction(','let recording=null')].join('\n')
 await page.addScriptTag({content:`
 const byId=id=>document.getElementById(id),showToast=s=>window.toast=s,account={uid:'me'},item={messages:[],name:'Teman'},state={contacts:[item],groups:[]},currentChat=()=>item,mayPost=()=>true,labelPin=()=>'123',isAdmin=()=>false
 const saveState=()=>{},renderMessages=()=>{},renderChatList=()=>{},forwardTo=(i,m,d)=>window.forwarded=m.text,showActivity=()=>window.read=true,mutateMessage=(i,m,op,text)=>window.op=[op,text],flushQueue=()=>window.resent=true
 const client=()=>({rpc:async(_,args)=>({data:args.act==='start'?'${token}':null})})
 window.confirm=()=>true;window.prompt=()=>'edited'
 ${code}
 `})
 const click=name=>page.getByRole('button',{name,exact:true}).click()
 const select=()=>page.evaluate(()=>selectMsgAction(0))
 const msg='Tes salin 📷\nBaris kedua'
 for(const group of [false,true]){
  await page.evaluate(({group,msg})=>{item.shared=group;item.messages=[{mine:true,clientKey:'id',postId:1,text:msg}]},{group,msg})
  await select();await click('Salin')
  await page.waitForFunction(()=>window.toast==='Pesan disalin.')
  assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),msg)
  await select();await click('Balas');assert.equal(await page.evaluate(()=>state.replyTo),msg)
  await select();await click('Teruskan');await click('123 · Teman');assert.equal(await page.evaluate(()=>window.forwarded),msg)
  await select();await click('Edit');assert.deepEqual(await page.evaluate(()=>window.op),['edit','edited'])
  if(group){await select();await click('Dibaca oleh');assert.ok(await page.evaluate(()=>window.read))}
  await select();await click('Hapus untuk semua');assert.equal(await page.evaluate(()=>window.op[0]),'delete')
  await select();await click('Hapus untukku');assert.equal(await page.evaluate(()=>item.messages.length),0)
 }
 await page.evaluate(()=>{item.shared=false;item.messages=[{mine:true,queued:true,text:'retry'}]})
 await select();await click('Kirim ulang sekarang');assert.ok(await page.evaluate(()=>window.resent))
 await page.evaluate(p=>shareProduct(p),product);await click('Aktifkan tautan publik')
 const link=await page.getByText('WhatsApp').getAttribute('href')
 const content=new URL(link).searchParams.get('text')
 for(const field of [product.title,product.description,product.price,token])assert.ok(content.includes(field))
 await click('Salin iklan dan tautan')
 await page.waitForFunction(()=>window.toast==='Iklan dan tautan disalin.')
 assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),content)
 await page.evaluate(()=>{navigator.clipboard.writeText=async()=>{throw Error()};document.execCommand=()=>false;window.toast=''})
 await select();await click('Salin')
 assert.equal(await page.locator('#action-list textarea').inputValue(),'retry')
 assert.equal(await page.evaluate(()=>window.toast),'')
 console.log('Clipboard, menu actions, private links and public card passed')
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})

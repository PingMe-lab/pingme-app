const assert=require('node:assert/strict'),{chromium}=require('playwright-core')
const html=require('node:fs').readFileSync('index.html','utf8')
const extract=(a,b)=>html.slice(html.indexOf(a),html.indexOf(b,html.indexOf(a)))
async function run(){
 const browser=await chromium.launch({channel:'chrome'})
 try{
  const page=await browser.newPage({viewport:{width:320,height:600}})
  await page.setContent('<style>.hidden{display:none}#chat-messages{height:150px;overflow:auto}article{height:50px}</style><div id="status-viewer-modal" class="hidden"><p id="viewer-status-text">abc</p></div><div id="chat-room-view"><div id="chat-messages"></div></div><input id="chat-input" value="draft">')
  await page.addScriptTag({content:`
    const byId=id=>document.getElementById(id),account={uid:'owner'},state={myPin:'self',activeIsGroup:true}
    const messages=Array.from({length:6},(_,i)=>({postId:i+1,postRev:7,text:'ok'}))
    messages[1].mine=true;messages[2].unreadable={};messages[3].text='[Pesan dihapus]'
    const currentChat=()=>({id:'room',shared:true,messages}),events=[]
    const rpcValue=async(name,op,data)=>{events.push([op,data]);return true}
    const sendTextMessage=(e,ping,text)=>events.push([ping,text])
    let viewing=null
    byId('chat-messages').innerHTML=messages.map((m,i)=>'<article data-read-index="'+i+'" data-post="'+m.postId+'">msg</article>').join('')
    ${extract('const activity=(op','async function refreshStories')}
    ${extract('function sendPingAlert()', 'function fileNote(')}
  `})
  const results=await page.evaluate(async()=>{
   await recordViews();await recordViews()
   byId('chat-messages').scrollTop=150;await recordViews()
   byId('status-viewer-modal').classList.remove('hidden')
   viewing={id:'item',pin:'peer'};await recordViews();storyReady='item';await recordViews();await recordViews()
   sendPingAlert()
   const history=historyMatches([{old:'111111',next:'222222',active:'333333'},{old:'222222',next:'333333',active:'333333'},{old:'444444',next:'555555',active:'555555'}],'111111')
   return {events,history,draft:byId('chat-input').value}
  })
  assert.equal(results.history.length,2);assert.equal(results.draft,'draft')
  assert.deepEqual(results.events,[['view_posts',{room:'room',posts:[{id:1,rev:7}]}],['view_posts',{room:'room',posts:[{id:5,rev:7},{id:6,rev:7}]}],['view_story',{id:'item'}],[true,'🚨 PING!!!']])
  assert.equal((html.match(/onclick="sendPingAlert\(\)"/g)||[]).length,1)
  assert.match(html,/id="room-ping".*\n\s*<button .*title="Panggilan suara"/)
  console.log('Visibility, PIN chain, PING and draft checks passed')
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})

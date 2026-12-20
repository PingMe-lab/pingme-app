const assert=require('node:assert/strict')
const ice=require('../api/ice.js')
const req={method:'POST',headers:{authorization:'Bearer fake-session'}}
const res={setHeader(){},status(n){this.code=n;return this},end(){},json(o){this.output=o}}
async function test(){
  delete process.env.TURNIX_API_TOKEN
  await ice({method:'POST',headers:{}},res)
  assert.equal(res.code,401)
  await ice(req,res)
  assert.deepEqual(res.output,{iceServers:[]})
  process.env.TURNIX_API_TOKEN='test-secret'
  let active=false,status=200
  global.fetch=async(url,options)=>{
    if(url.endsWith('/pingme_current')){
      assert.equal(options.headers.authorization,'Bearer fake-session')
      return {ok:true,json:async()=>active}
    }
    assert.equal(url,'https://turnix.io/api/v1/credentials/ice')
    assert.equal(options.headers.Authorization,'Bearer test-secret')
    assert.equal(options.redirect,'error')
    return {ok:status===200,status,json:async()=>({iceServers:[
      {urls:['stun:stun.turnix.io:3478']},
      {urls:['turn:test.turnix.io:3478?transport=udp','turns:test.turnix.io:443?transport=tcp','turns:test.turnix.io:443?transport=udp','turn:foreign.invalid:3478'],username:'test',credential:'temporary'}
    ]})}
  }
  await ice(req,res);assert.equal(res.code,403)
  active=true;await ice(req,res);assert.equal(res.code,200)
  assert.equal(res.output.iceServers.length,1)
  assert.equal(res.output.iceServers[0].urls.length,2)
  assert(!JSON.stringify(res.output).includes('test-secret'))
  status=429;await ice(req,res);assert.deepEqual(res.output,{iceServers:[],reason:'quota'})
  status=401;await ice(req,res);assert.equal(res.code,503)
  console.log('PASS Turnix mocked auth, relay URLs, quota and provider failure')
}
test().catch(e=>{console.error(e);process.exitCode=1})

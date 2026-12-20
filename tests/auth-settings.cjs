// Read only the public Auth configuration of the PingMe deployment.
// No user records, credentials, login, or signup requests.
const assert=require('node:assert/strict')
const html=require('node:fs').readFileSync('index.html','utf8')
const origin='https://mrpplokhcoyphapawtmd.supabase.co'
assert(html.includes("const SB_URL = '"+origin+"'"))
const key=html.match(/const SB_KEY = '(sb_publishable_[A-Za-z0-9_-]+)'/)[1]
async function check(){
  const response=await fetch(origin+'/auth/v1/settings',{
    headers:{apikey:key},redirect:'error',signal:AbortSignal.timeout(15000)
  })
  if(!response.ok)throw Error('Auth settings HTTP '+response.status)
  const settings=await response.json()
  console.log('Google enabled:',settings.external?.google===true)
  console.log('Email enabled:',settings.external?.email===true)
  console.log('Signups enabled:',settings.disable_signup===false)
  console.log('Confirmation required:',settings.mailer_autoconfirm===false)
  assert.equal(settings.external?.email,true)
  assert.equal(settings.disable_signup,false)
  assert.equal(settings.mailer_autoconfirm,false)
}
check().catch(e=>{console.error(e.message);process.exitCode=1})

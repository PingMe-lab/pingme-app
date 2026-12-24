const assert=require('node:assert/strict'),{createClient}=require('@supabase/supabase-js'),{randomUUID}=require('node:crypto'),{execFileSync}=require('node:child_process')
const url='http://127.0.0.1:54321',key=process.env.LOCAL_ANON
assert(key&&process.env.LOCAL_SERVICE)
const client=k=>createClient(url,k,{auth:{persistSession:false,autoRefreshToken:false}})
const service=client(process.env.LOCAL_SERVICE)
const ad='00000000-0000-0000-0000-000000000010',pin='00000000-0000-0000-0000-000000000020'
const original='Bank: Test\nNo. rekening: 123\nAtas nama: Old',corrected='Bank: Test\nNo. rekening: 123\nAtas nama: New'
const sql=s=>execFileSync('psql',['postgresql://postgres:postgres@127.0.0.1:54322/postgres','-v','ON_ERROR_STOP=1','-Atc',s],{encoding:'utf8'}).trim()
async function account(){
 const email=randomUUID()+'@example.com',password=randomUUID()+'AA7!'
 const r=await service.auth.admin.createUser({email,password,email_confirm:true});assert(!r.error)
 const c=client(key),login=await c.auth.signInWithPassword({email,password});assert(!login.error)
 return {c,id:r.data.user.id}
}
async function run(){
 const admin=await account(),ordinary=await account(),inactive=await account()
 sql("insert into pingme_private.store_admins values ('"+admin.id+"'),('"+inactive.id+"'); insert into pingme_private.test_active values ('"+admin.id+"'),('"+ordinary.id+"')")
 const args={kind:'ad',order_id:ad,corrected,explanation:'Verified correction'}
 const history={kind:'ad',order_id:ad}
 for(const c of [ordinary.c,inactive.c,client(key)]){
  assert((await c.rpc('pingme_payment_correction',args)).error)
  assert((await c.rpc('pingme_payment_correction_history',history)).error)
 }
 console.log('PASS ordinary, inactive admin and anonymous REST denial')
 for(const [kind,order_id] of [['ad',ad],['pin',pin]]){
  const r=await admin.c.rpc('pingme_payment_correction',{...args,kind,order_id});assert(!r.error,r.error?.message)
  const h=await admin.c.rpc('pingme_payment_correction_history',{kind,order_id});assert(!h.error,h.error?.message)
  assert.equal(h.data.length,1);assert.equal(h.data[0].original,original);assert.equal(h.data[0].corrected,corrected);assert.equal(h.data[0].admin,admin.id)
 }
 assert.equal(sql("select count(*) from pingme_private.payment_corrections"),'2')
 assert.equal(sql("select destination from pingme_private.orders where id='"+ad+"'"),original)
 assert.equal(sql("select destination from pingme_private.number_orders where id='"+pin+"'"),original)
 console.log('PASS admin ad and PIN REST correction, history and original preservation')
}
run().then(()=>process.exit(0)).catch(e=>{console.error(e.message);process.exit(1)})

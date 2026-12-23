const vm=require('node:vm'),assert=require('node:assert/strict'),fs=require('node:fs')
const page=fs.readFileSync('index.html','utf8')
const part=(a,b)=>page.slice(page.indexOf(a),page.indexOf(b,page.indexOf(a)))
const els={},element=()=>({items:[],append(x){this.items.push(x)},replaceChildren(){this.items=[]},value:'',files:[]})
const byId=id=>els[id]??=element(),received=[]
const ctx={byId,atob,Image:class{},document:{createElement:element},actionButton:(p,t,f)=>p.removePhoto=f,shopText(){},openImageLightbox:s=>received.push(s),account:{},productPhoto:async f=>{if(!f)throw Error();return f},shop:async(op,data)=>received.push(data),loadStore(){},showToast(){},closeModal(){}}
vm.runInNewContext(part('    function apkConfirmation','    function pendingEntry')+part('    let productImages','    function renderEtalase'),ctx)
for(const target of ['apk','web']){
 const token='x.'+Buffer.from(JSON.stringify({user_metadata:{signup_target:target}})).toString('base64url')+'.x'
 assert.equal(ctx.apkConfirmation(token),target==='apk')
}
assert(!ctx.apkConfirmation('broken'))
async function run(){
 const add=(...files)=>{byId('prod-img').files=files;return ctx.prepareProductPhoto()}
 const preview=byId('prod-preview'),card=element()
 await add('a');await add('b','c','d','e')
 await add('f');assert.match(byId('prod-feedback').textContent,/Maksimal/);assert.equal(preview.items.length,5)
 preview.items[0].removePhoto();await add('f')
 byId('prod-title').value='Tes';byId('prod-price').value='10'
 await ctx.publishProduct({preventDefault(){},currentTarget:{reset(){}}})
 const p=received.shift();assert.equal(p.image,'b');assert.equal(p.extra_images.join(''),'cdef');assert.equal(preview.items.length,0)
 ctx.productGallery(card,p);assert.equal(card.items[0].items.length,5);card.items[0].items[4].onclick();assert.equal(received.pop(),'f')
 ctx.productGallery(card,{image:'old'});assert.equal(card.items[1].items.length,1)
 await add('f',null);assert.equal(preview.items.length,0)
 ctx.openModal=()=>{};ctx.shop=async(op,data)=>{assert.equal(op,'edit_product');received.push(data)};
 const old={mine:true,id:'old',revision:1,title:'Produk',price:'10',description:'lama',image:'cover'};
 ctx.productEditor(old);await add('next');await ctx.publishProduct({preventDefault(){},currentTarget:{reset(){}}});
 const edit=received.pop();assert.equal(edit.id,old.id);assert.equal(edit.revision,1);assert.equal(edit.image,'cover');assert.equal(edit.extra_images.join(''),'next');assert.equal(edit.description,'lama');
 ctx.productEditor(old);ctx.productEditor();assert.equal(preview.items.length,0);assert.equal(byId('prod-title').value,'');
 console.log('PASS callback target, gallery limits, remove, cover, publish, enlarge, legacy, invalid')
}
run()

const fs=require('node:fs')
function bundle(){
 return require('esbuild').buildSync({entryPoints:['secure.js'],bundle:true,format:'iife',platform:'browser',target:'es2020',write:false,minify:true}).outputFiles[0].text
}
module.exports=bundle
if(require.main===module){
 fs.mkdirSync('public',{recursive:true})
 const apk='PingMe-23.0.13.apk'
 fs.copyFileSync('android/PingMe-23.0.12.apk','public/PingMe-23.0.12.apk')
 fs.copyFileSync('android/PingMe-23.0.11.apk','public/PingMe-23.0.11.apk')
 fs.copyFileSync('android/PingMe-23.0.10.apk','public/PingMe-23.0.10.apk')
 const bytes=fs.readFileSync('android/'+apk)
 if(require('node:crypto').createHash('sha256').update(bytes).digest('hex')!=='d6b61f790fd7cc4eb8391233b50d82274d6e402868f7808a7b17ed97c55edd79')throw Error('Unexpected APK')
 fs.writeFileSync('public/'+apk,bytes)
 fs.copyFileSync('android/res/raw/pingme.mp3','public/pingme.mp3')
 require('./icons.cjs')
 for(const name of ['index.html','manifest.json','sw.js'])fs.copyFileSync(name,'public/'+name)
 fs.writeFileSync('public/secure.js',bundle())
 const hash=require('node:crypto').createHash('sha256')
 for(const name of ['index.html','manifest.json','sw.js','secure.js'])hash.update(fs.readFileSync('public/'+name))
 const release=hash.digest('hex')
 const html=fs.readFileSync('public/index.html','utf8').replace('<head>','<head><meta name="pingme-release" content="'+release+'">')
 fs.writeFileSync('public/index.html',html)
 fs.writeFileSync('public/release.json',JSON.stringify({id:release,version:(html.match(/STATUS 24 JAM · v([\d.]+)/)||[])[1]||'',notes:['Etalase menyimpan foto baru hingga 2560 piksel. Ketuk foto untuk membuka detail.','Buat status dari kamera atau galeri, termasuk video hingga 6 MB.','Video lawan bicara memenuhi layar pada panggilan pribadi.','Nada tunggu terdengar selama memanggil.']}))

 for(const file of ['@supabase/supabase-js/dist/umd/supabase.js','qrcodejs/qrcode.js','jsqr/dist/jsQR.js'])
  fs.copyFileSync('node_modules/'+file,'public/'+file.split('/').pop())
 fs.writeFileSync('app-input.css','@tailwind base;@tailwind components;@tailwind utilities;')
 require('node:child_process').execFileSync(process.execPath,['node_modules/tailwindcss/lib/cli.js','-i','app-input.css','-o','public/app.css','--content','./index.html,./secure.js','--minify'],{stdio:'inherit'})
}

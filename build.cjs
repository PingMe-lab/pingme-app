const fs=require('node:fs')
function bundle(){
 return require('esbuild').buildSync({entryPoints:['secure.js'],bundle:true,format:'iife',platform:'browser',target:'es2020',write:false,minify:true}).outputFiles[0].text
}
module.exports=bundle
if(require.main===module){
 fs.mkdirSync('public',{recursive:true})
 const apk='PingMe-23.0.12.apk'
 fs.copyFileSync('android/PingMe-23.0.11.apk','public/PingMe-23.0.11.apk')
 fs.copyFileSync('android/PingMe-23.0.10.apk','public/PingMe-23.0.10.apk')
 const bytes=fs.readFileSync('android/'+apk)
 if(require('node:crypto').createHash('sha256').update(bytes).digest('hex')!=='ab3849fc3d41341769457c56cffd2a35ab634afde52eb3f4f653c7bfeb2d465e')throw Error('Unexpected APK')
 fs.writeFileSync('public/'+apk,bytes)
 fs.copyFileSync('android/res/raw/pingme.mp3','public/pingme.mp3')
 require('./icons.cjs')
 for(const name of ['index.html','manifest.json','sw.js'])fs.copyFileSync(name,'public/'+name)
 fs.writeFileSync('public/secure.js',bundle())
 for(const file of ['@supabase/supabase-js/dist/umd/supabase.js','qrcodejs/qrcode.js','jsqr/dist/jsQR.js'])
  fs.copyFileSync('node_modules/'+file,'public/'+file.split('/').pop())
 fs.writeFileSync('app-input.css','@tailwind base;@tailwind components;@tailwind utilities;')
 require('node:child_process').execFileSync(process.execPath,['node_modules/tailwindcss/lib/cli.js','-i','app-input.css','-o','public/app.css','--content','./index.html,./secure.js','--minify'],{stdio:'inherit'})
}

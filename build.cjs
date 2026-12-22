const fs=require('node:fs')
function bundle(){
 return require('esbuild').buildSync({entryPoints:['secure.js'],bundle:true,format:'iife',platform:'browser',target:'es2020',write:false,minify:true}).outputFiles[0].text
}
module.exports=bundle
if(require.main===module){
 fs.mkdirSync('public',{recursive:true})
 const apk='PingMe-23.0.10.apk'
 const bytes=fs.readFileSync('android/'+apk)
 if(require('node:crypto').createHash('sha256').update(bytes).digest('hex')!=='cfd39f9edea1adcdaf63d7a9db9717fd050dcbfd1e7b0dca95191dabc8f926aa')throw Error('Unexpected APK')
 fs.writeFileSync('public/'+apk,bytes)
 require('./icons.cjs')
 for(const name of ['index.html','manifest.json','sw.js'])fs.copyFileSync(name,'public/'+name)
 fs.writeFileSync('public/secure.js',bundle())
 for(const file of ['@supabase/supabase-js/dist/umd/supabase.js','qrcodejs/qrcode.js','jsqr/dist/jsQR.js'])
  fs.copyFileSync('node_modules/'+file,'public/'+file.split('/').pop())
 fs.writeFileSync('app-input.css','@tailwind base;@tailwind components;@tailwind utilities;')
 require('node:child_process').execFileSync(process.execPath,['node_modules/tailwindcss/lib/cli.js','-i','app-input.css','-o','public/app.css','--content','./index.html,./secure.js','--minify'],{stdio:'inherit'})
}

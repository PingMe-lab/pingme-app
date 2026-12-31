const fs=require('node:fs')
function bundle(){
 return require('esbuild').buildSync({entryPoints:['secure.js'],bundle:true,format:'iife',platform:'browser',target:'es2020',write:false,minify:true}).outputFiles[0].text
}
module.exports=bundle
if(require.main===module){
 fs.mkdirSync('public',{recursive:true})
 fs.copyFileSync('android/PingMe-23.0.15.apk','public/PingMe-23.0.15.apk')
 fs.copyFileSync('android/PingMe-23.0.16.apk','public/PingMe-23.0.16.apk')
 for(const name of ['maplibre-gl.css','maplibre-gl.js'])fs.copyFileSync('node_modules/maplibre-gl/dist/'+name,'public/'+name)
 fs.copyFileSync('android/PingMe-23.0.17.apk','public/PingMe-23.0.17.apk')
 const apk='PingMe-23.0.18.apk'
 fs.copyFileSync('android/PingMe-23.0.14.apk','public/PingMe-23.0.14.apk')
 fs.copyFileSync('android/PingMe-23.0.13.apk','public/PingMe-23.0.13.apk')
 fs.copyFileSync('android/PingMe-23.0.12.apk','public/PingMe-23.0.12.apk')
 fs.copyFileSync('android/PingMe-23.0.11.apk','public/PingMe-23.0.11.apk')
 fs.copyFileSync('android/PingMe-23.0.10.apk','public/PingMe-23.0.10.apk')
 const bytes=fs.readFileSync('android/'+apk)
 if(require('node:crypto').createHash('sha256').update(bytes).digest('hex')!=='009458338cf1d820a24bdeab4f09fe446e192ccb1f32735e55a6589d2eff4f37')throw Error('Unexpected APK')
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
 const policy=html.split('<template id="pingme-policy">')[1].split('</template>')[0]
 fs.writeFileSync('public/privasi.html',`<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Privasi dan pedoman komunitas · PingMe</title><style>body{background:#020617;color:#e2e8f0;font:16px/1.6 system-ui;margin:auto;padding:20px;max-width:680px}h1,h2,summary,a{color:#6ee7b7}details{background:#0f172a;padding:14px;border-radius:12px;margin:10px 0}summary{font-weight:700;cursor:pointer}li{margin-bottom:12px}#retensi:target{outline:2px solid #6ee7b7}</style></head><body><h1>PingMe</h1><nav><a href="#retensi">Masa simpan data</a> · <a href="#amanah">Piagam Amanah</a></nav>${policy.replace('id="retensi"','id="retensi" open')}<a href="/">Buka PingMe</a></body></html>`)
 fs.writeFileSync('public/release.json',JSON.stringify({id:release,version:(html.match(/PingMe v([\d.]+)/)||[])[1]||'',android:{version:'23.0.18',code:23019,bytes:bytes.length,sha256:require('node:crypto').createHash('sha256').update(bytes).digest('hex')},notes:['Tinjau undangan dan permintaan lokasi langsung dari chat. Permintaan bisa diabaikan tanpa membalas.','Cari nama atau PIN di Keluarga Terpercaya. Hentikan sesi tanpa menghapus anggota.','SOS menampilkan penerima dan pilihan lokasi sebelum Anda menahan tombol kirim.']}))

 for(const file of ['@supabase/supabase-js/dist/umd/supabase.js','qrcodejs/qrcode.js','jsqr/dist/jsQR.js'])
  fs.copyFileSync('node_modules/'+file,'public/'+file.split('/').pop())
 fs.writeFileSync('app-input.css','@tailwind base;@tailwind components;@tailwind utilities;')
 require('node:child_process').execFileSync(process.execPath,['node_modules/tailwindcss/lib/cli.js','-i','app-input.css','-o','public/app.css','--content','./index.html,./secure.js','--minify'],{stdio:'inherit'})
}

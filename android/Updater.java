package id.pingme.app;

import android.app.*;
import android.content.*;
import android.content.pm.*;
import android.net.*;
import android.os.*;
import android.provider.Settings;
import android.widget.Toast;
import java.io.*;
import java.net.*;
import java.security.MessageDigest;
import java.util.Arrays;
import java.util.concurrent.atomic.AtomicBoolean;
import org.json.JSONObject;

public final class Updater extends BroadcastReceiver {
  static final AtomicBoolean busy=new AtomicBoolean();
  static SharedPreferences prefs(Context c){return c.getSharedPreferences("app_updates",0);}
  static void notifyUser(Context c,String s){new Handler(Looper.getMainLooper()).post(()->Toast.makeText(c,s,Toast.LENGTH_LONG).show());}
  static boolean wifi(Context c){
    ConnectivityManager cm=c.getSystemService(ConnectivityManager.class);
    NetworkCapabilities n=cm.getNetworkCapabilities(cm.getActiveNetwork());
    return n!=null&&n.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)&&n.hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_METERED);
  }
  static void status(Main m){
    if(m.ok())m.web.evaluateJavascript("window.pmUpdateStatus?.("+prefs(m).getBoolean("auto",false)+","+m.getPackageManager().canRequestPackageInstalls()+")",null);
  }
  static void request(Main m,String mode){
    if(!m.visible||!m.ok())return;
    if("status".equals(mode)){status(m);return;}
    if("off".equals(mode)){prefs(m).edit().putBoolean("auto",false).apply();status(m);return;}
    if("enable".equals(mode)){
      new AlertDialog.Builder(m).setTitle("Pembaruan otomatis PingMe")
        .setMessage("Periksa dan pasang pembaruan resmi saat daftar chat terbuka di Wi-Fi tanpa batas kuota. Aplikasi bisa dimulai ulang. Android mungkin meminta konfirmasi.")
        .setPositiveButton("Aktifkan",(d,w)->{prefs(m).edit().putBoolean("auto",true).apply();status(m);permission(m);})
        .setNegativeButton("Batal",null).show();return;
    }
    boolean auto="auto".equals(mode);
    if(!auto&&!"manual".equals(mode))return;
    if(auto&&(!prefs(m).getBoolean("auto",false)||!wifi(m)||System.currentTimeMillis()-prefs(m).getLong("last",0)<3600000L))return;
    if(!m.getPackageManager().canRequestPackageInstalls()){if(!auto)permission(m);return;}
    if(!busy.compareAndSet(false,true))return;
    if(auto)prefs(m).edit().putLong("last",System.currentTimeMillis()).apply();
    else notifyUser(m,"Memeriksa pembaruan PingMe…");
    new Thread(()->{
      try{check(m,auto);}
      catch(Exception ex){if(!auto)notifyUser(m,"Pembaruan belum terpasang. Periksa koneksi dan coba kembali.");}
      finally{busy.set(false);}
    }).start();
  }
  static void permission(Main m){
    if(m.getPackageManager().canRequestPackageInstalls())return;
    try{m.startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,Uri.parse("package:"+m.getPackageName())));}
    catch(Exception ex){notifyUser(m,"Buka pengaturan Android untuk mengizinkan pembaruan PingMe.");}
  }
  static void fetch(String path,OutputStream out,int max)throws Exception{
    HttpURLConnection c=(HttpURLConnection)new URL(Main.URL+path).openConnection();
    c.setInstanceFollowRedirects(false);c.setUseCaches(false);c.setConnectTimeout(12000);c.setReadTimeout(25000);
    try{
      if(c.getResponseCode()!=200)throw new IOException();
      try(InputStream in=c.getInputStream()){
        byte[] buf=new byte[32768];int count;
        while((count=in.read(buf))!=-1){if((max-=count)<0)throw new IOException();out.write(buf,0,count);}
      }
    }finally{c.disconnect();}
  }
  static void check(Main m,boolean auto)throws Exception{
    ByteArrayOutputStream bytes=new ByteArrayOutputStream();
    fetch("release.json?android="+System.currentTimeMillis(),bytes,65536);
    JSONObject info=new JSONObject(bytes.toString("UTF-8")).getJSONObject("android");
    String version=info.getString("version"),sha=info.getString("sha256");
    int code=info.getInt("code");
    PackageManager pm=m.getPackageManager();
    PackageInfo here=pm.getPackageInfo(m.getPackageName(),PackageManager.GET_SIGNING_CERTIFICATES);
    if(code<=here.getLongVersionCode()){if(!auto)notifyUser(m,"APK PingMe sudah terbaru.");return;}
    if(!version.matches("[0-9]{1,5}([.][0-9]{1,5}){2}")||!sha.matches("[a-f0-9]{64}"))throw new IOException();
    File apk=File.createTempFile("update-",".apk",m.getCacheDir());
    try{
      MessageDigest hash=MessageDigest.getInstance("SHA-256");
      try(OutputStream out=new java.security.DigestOutputStream(new FileOutputStream(apk),hash)){
        fetch("PingMe-"+version+".apk",out,32000000);
      }
      if(!String.format(java.util.Locale.ROOT,"%064x",new java.math.BigInteger(1,hash.digest())).equals(sha))throw new IOException();
      PackageInfo next=pm.getPackageArchiveInfo(apk.getPath(),PackageManager.GET_SIGNING_CERTIFICATES);
      if(next==null||!here.packageName.equals(next.packageName)||code!=next.getLongVersionCode()||!version.equals(next.versionName)
        ||!Arrays.equals(here.signingInfo.getApkContentsSigners(),next.signingInfo.getApkContentsSigners()))throw new IOException();
      m.runOnUiThread(()->{
        if(m.visible&&m.ok())m.web.evaluateJavascript("window.pmSafeToUpdate?.()===true",value->{
          if("true".equals(value)&&m.visible&&m.ok()&&(!auto||(wifi(m)&&prefs(m).getBoolean("auto",false)))){
            new Thread(()->install(m,apk,auto)).start();
          }else{apk.delete();if(!auto)notifyUser(m,"Kembali ke daftar chat dan selesaikan panggilan dahulu.");}
        });else apk.delete();
      });
    }catch(Exception e){apk.delete();throw e;}
  }
  static void install(Main m,File file,boolean auto){
    PackageInstaller pi=m.getPackageManager().getPackageInstaller();
    int id=-1;
    try{
      PackageInstaller.SessionParams params=new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
      params.setAppPackageName(m.getPackageName());params.setSize(file.length());
      if(Build.VERSION.SDK_INT>=31&&auto)params.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED);
      id=pi.createSession(params);
      try(PackageInstaller.Session session=pi.openSession(id)){
        try(InputStream in=new FileInputStream(file);OutputStream out=session.openWrite("base.apk",0,file.length())){
          byte[] b=new byte[32768];int n;while((n=in.read(b))!=-1)out.write(b,0,n);session.fsync(out);
        }
        Intent callback=new Intent(m,Updater.class).setAction("id.pingme.app.UPDATE");
        int flags=PendingIntent.FLAG_UPDATE_CURRENT|(Build.VERSION.SDK_INT>=31?PendingIntent.FLAG_MUTABLE:0);
        session.commit(PendingIntent.getBroadcast(m,id,callback,flags).getIntentSender());
      }
    }catch(Exception e){if(id>=0)pi.abandonSession(id);notifyUser(m,"Pemasangan belum berhasil. Coba lagi.");}
    finally{file.delete();}
  }
  public void onReceive(Context c,Intent intent){
    int result=intent.getIntExtra(PackageInstaller.EXTRA_STATUS,PackageInstaller.STATUS_FAILURE);
    if(result==PackageInstaller.STATUS_PENDING_USER_ACTION){
      Intent review=intent.getParcelableExtra(Intent.EXTRA_INTENT);
      Main m=Main.instance;
      if(review!=null&&m!=null&&m.visible)try{m.startActivity(review);return;}catch(Exception ignored){}
      int id=intent.getIntExtra(PackageInstaller.EXTRA_SESSION_ID,-1);
      if(id>=0)try{c.getPackageManager().getPackageInstaller().abandonSession(id);}catch(Exception ignored){}
      notifyUser(c,"Buka PingMe untuk mengonfirmasi pembaruan.");
    }else if(result!=PackageInstaller.STATUS_SUCCESS)notifyUser(c,"Pembaruan ditunda. Versi lama tetap aktif.");
  }
}

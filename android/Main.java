package id.pingme.trial;
import android.app.*;
import android.content.*;
import android.content.pm.PackageManager;
import android.graphics.*;
import android.media.*;
import android.net.Uri;
import android.os.*;
import android.view.*;
import android.webkit.*;
import android.widget.*;
import java.util.*;
import org.json.*;

public class Main extends Activity {
 static final String URL="https://pingme-app.vercel.app/", CH="incoming23";
 static final int TEST=210, LIVE=211, FLAGS=PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT;
 static NotificationManager nm(Context c){return c.getSystemService(NotificationManager.class);}
 static PendingIntent button(Context c,String id,String act){
   Intent i=new Intent(c,Answer.class).setAction(act).setData(Uri.parse("pingme-test://internal/"+id));
   return PendingIntent.getActivity(c,0,i,FLAGS);
 }
 static boolean ring(Context c,String id,boolean video){
   NotificationManager n=nm(c);
   if(!n.areNotificationsEnabled()||n.getNotificationChannel(CH).getImportance()==0)return false;
   boolean demo=id.equals("demo");
   String title=demo?"PingMe · Simulasi panggilan":video?"PingMe · Panggilan video":"PingMe · Panggilan suara";
   PendingIntent yes=button(c,id,"yes"),no=button(c,id,"no");
   Notification.Builder b=new Notification.Builder(c,CH).setSmallIcon(android.R.drawable.sym_action_call)
    .setCategory(Notification.CATEGORY_CALL).setContentTitle(title).setTimeoutAfter(35000)
    .setContentText(demo?"Tes lokal tanpa akun":"Panggilan masuk").setVisibility(Notification.VISIBILITY_PRIVATE)
    .setContentIntent(PendingIntent.getActivity(c,0,new Intent(c,Main.class),FLAGS));
   if(Build.VERSION.SDK_INT>=31)b.setStyle(Notification.CallStyle.forIncomingCall(new Person.Builder().setName(title).setImportant(true).build(),no,yes).setIsVideo(video));
   else b.addAction(0,"Tolak",no).addAction(0,"Angkat",yes);
   if(!demo)b.addAction(0,"Sibuk",button(c,id,"busy"));
   try{n.notify(demo?TEST:LIVE,b.build());return true;}catch(RuntimeException e){return false;}
 }
 public static class Demo extends BroadcastReceiver {
   public void onReceive(Context c,Intent i){
     SharedPreferences prefs=c.getSharedPreferences("test",0);
     long stamp=i.getLongExtra("stamp",0);
     if(stamp>0&&prefs.getLong("pending",0)==stamp){
       prefs.edit().remove("pending").apply();
       if(System.currentTimeMillis()-stamp<300000)ring(c,"demo",false);
     }
   }
 }
 public static class Answer extends Activity {
   protected void onCreate(Bundle s){
     super.onCreate(s);
     String id=getIntent().getData().getLastPathSegment(),action=getIntent().getAction();
     if(id.equals("demo")){
       nm(this).cancel(TEST);
       startActivity(new Intent(this,Main.class).putExtra("demo",action));
     }else{
       nm(this).cancel(LIVE);
       if(instance!=null)instance.answer(id,action);
       startActivity(new Intent(this,Main.class));
     }
     finish();
   }
 }
 static Main instance;
 WebView web;boolean visible,ready;TextView note;
 Handler timer=new Handler(Looper.getMainLooper());
 String last="",toneId="";
 ToneGenerator tone;
 PermissionRequest request;
 ValueCallback<Uri[]> picker;
 int dp(int n){return (int)(getResources().getDisplayMetrics().density*n);}
 protected void onCreate(Bundle b){
   super.onCreate(b);instance=this;
   NotificationChannel ch=new NotificationChannel(CH,"Panggilan PingMe",NotificationManager.IMPORTANCE_HIGH);
   ch.enableVibration(true);ch.setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE),new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE).build());
   nm(this).createNotificationChannel(ch);
   getWindow().setStatusBarColor(0xff091423);
   FrameLayout frame=new FrameLayout(this);frame.setBackgroundColor(0xff091423);
   frame.setOnApplyWindowInsetsListener((v,w)->{v.setPadding(w.getSystemWindowInsetLeft(),w.getSystemWindowInsetTop(),w.getSystemWindowInsetRight(),w.getSystemWindowInsetBottom());return w;});
   setContentView(frame);
   ScrollView scroll=new ScrollView(this);frame.addView(scroll);
   LinearLayout col=new LinearLayout(this);scroll.addView(col);col.setOrientation(LinearLayout.VERTICAL);col.setPadding(dp(24),dp(46),dp(24),dp(24));
   ImageView icon=new ImageView(this);icon.setImageResource(getApplicationInfo().icon);col.addView(icon,dp(72),dp(72));
   label(col,"PingMe   /   UJI 23.0",25,0xff43e3b0);
   label(col,"Coba dering saat layar terkunci",21,Color.WHITE);
   label(col,"Izinkan notifikasi lalu kunci layar. Simulasi lokal dijadwalkan sekitar 15 detik lagi. Android dapat menundanya.",16,0xffbed0e1);
   add(col,"Tes dering tanpa akun",v->test());
   note=label(col,"Tidak ada panggilan ke pengguna lain.",15,0xff51e0bf);
   label(col,"Uji dengan dua HP",21,Color.WHITE);
   label(col,"Gunakan akun percobaan. Memindahkan akun utama akan mengeluarkan Chrome. Panggilan nyata memerlukan proses aplikasi yang masih hidup.",16,0xffbed0e1);
   add(col,"Buka PingMe Uji",v->{
     if(Build.VERSION.SDK_INT>=33&&checkSelfPermission("android.permission.POST_NOTIFICATIONS")!=0)requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"},3);
     open(frame);
   });
   add(col,"Setelan dering",v->startActivity(new Intent("android.settings.CHANNEL_NOTIFICATION_SETTINGS").putExtra("android.provider.extra.APP_PACKAGE",getPackageName()).putExtra("android.provider.extra.CHANNEL_ID",CH)));
   onNewIntent(getIntent());
 }
 TextView label(LinearLayout p,String s,int size,int color){
   TextView t=new TextView(this);t.setText(s);t.setTextSize(size);t.setTextColor(color);t.setPadding(0,dp(16),0,dp(8));p.addView(t);return t;
 }
 void add(LinearLayout p,String s,View.OnClickListener l){
   Button b=new Button(this);b.setText(s);b.setAllCaps(false);b.setTextColor(0xff041827);b.setBackgroundTintList(android.content.res.ColorStateList.valueOf(0xff45dfb4));b.setOnClickListener(l);p.addView(b,-1,dp(58));
 }
 void test(){
   if(Build.VERSION.SDK_INT>=33&&checkSelfPermission("android.permission.POST_NOTIFICATIONS")!=0){requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"},1);return;}
   if(!nm(this).areNotificationsEnabled()||nm(this).getNotificationChannel(CH).getImportance()<4){note.setText("Periksa izin dan prioritas di Setelan dering.");return;}
   long stamp=System.currentTimeMillis();
   getSharedPreferences("test",0).edit().putLong("pending",stamp).apply();
   Intent demo=new Intent(this,Demo.class).putExtra("stamp",stamp);
   PendingIntent p=PendingIntent.getBroadcast(this,1,demo,FLAGS);
   timer.postDelayed(()->new Demo().onReceive(this,demo),15000);
   getSystemService(AlarmManager.class).setAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP,SystemClock.elapsedRealtime()+15000,p);
   note.setText("Kunci layar sekarang. Jika terlambat, tunggu sebentar.");
 }
 protected void onNewIntent(Intent i){super.onNewIntent(i);if(i.hasExtra("demo"))note.setText("yes".equals(i.getStringExtra("demo"))?"Tes berhasil · Diangkat":"Tes berhasil · Ditolak");}
 static boolean trusted(Uri u){return u!=null&&"https".equals(u.getScheme())&&"pingme-app.vercel.app".equals(u.getEncodedAuthority());}
 boolean ok(){return web!=null&&ready&&web.getUrl()!=null&&trusted(Uri.parse(web.getUrl()));}
 String backup;
 void saveBackup(String blob){
   if(!ok()||backup!=null||!blob.startsWith("blob:"+URL))return;
   web.evaluateJavascript("(()=>{for(const a of document.querySelectorAll('a[download]'))if(a.href==="+JSONObject.quote(blob)+")return a.download;return ''})()",name->{
     if(backup!=null||!ok()||name==null||!name.matches("[\"]PingMe-[0-9]{6}[.](pingme|p22)[\"]"))return;
     backup=blob;
     startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("application/octet-stream").putExtra(Intent.EXTRA_TITLE,name.substring(1,name.length()-1)),5);
   });
 }
 void writeBackup(Uri target,String blob){
   if(!ok()||target==null||!"content".equals(target.getScheme()))return;
   String js="(()=>{const x=new XMLHttpRequest();x.open('GET',"+JSONObject.quote(blob)+",false);x.send();return x.responseText})()";
   web.evaluateJavascript(js,result->{
     try{
       String data=new JSONArray("["+result+"]").getString(0);
       if(data.length()<80||!data.startsWith("eyJ")||!data.matches("[a-zA-Z0-9_.-]+"))throw new Exception();
       try(java.io.OutputStream out=getContentResolver().openOutputStream(target,"wt")){out.write(data.getBytes("US-ASCII"));}
       Toast.makeText(this,"Cadangan disimpan",Toast.LENGTH_LONG).show();
     }catch(Exception e){Toast.makeText(this,"Gagal menyimpan. Jangan lanjutkan aktivasi.",Toast.LENGTH_LONG).show();}
   });
 }
 void open(FrameLayout f){
   if(web!=null){web.setVisibility(View.VISIBLE);return;}
   web=new WebView(this);f.addView(web,-1,-1);
   WebSettings w=web.getSettings();w.setJavaScriptEnabled(true);w.setDomStorageEnabled(true);w.setAllowFileAccess(false);w.setAllowContentAccess(false);
   w.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);w.setMediaPlaybackRequiresUserGesture(false);
   web.setWebViewClient(new WebViewClient(){
     public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest r){if("blob".equals(r.getUrl().getScheme())&&r.hasGesture())saveBackup(r.getUrl().toString());return !trusted(r.getUrl());}
     public void onPageStarted(WebView v,String url,Bitmap b){ready=false;}
     public void onPageFinished(WebView v,String url){ready=trusted(Uri.parse(url));
       if(ready)v.evaluateJavascript("(()=>{const row=document.querySelector('#incoming-call-banner button')?.parentElement;if(!row||document.getElementById('native-busy'))return;const b=document.createElement('button');b.id='native-busy';b.textContent='Sibuk';b.onclick=()=>{if(!call||call.phase!=='ringing')return;if(call.room)return rejectOrEndCall();signal(call,'busy');call.declined=true;finishCall(call,'')};row.append(b)})()",null);}
   });
   web.setWebChromeClient(new WebChromeClient(){
     public void onPermissionRequest(PermissionRequest r){
       if(!ok()||!trusted(r.getOrigin())||request!=null){r.deny();return;}
       ArrayList<String> ps=new ArrayList<>();
       for(String s:r.getResources()){
         if(s.equals(PermissionRequest.RESOURCE_AUDIO_CAPTURE))ps.add("android.permission.RECORD_AUDIO");
         else if(s.equals(PermissionRequest.RESOURCE_VIDEO_CAPTURE))ps.add("android.permission.CAMERA");
         else{r.deny();return;}
       }
       request=r;requestPermissions(ps.toArray(new String[0]),2);
     }
     public void onPermissionRequestCanceled(PermissionRequest r){if(request==r)request=null;}
     public boolean onShowFileChooser(WebView v,ValueCallback<Uri[]> cb,FileChooserParams p){
       if(!ok()||picker!=null)return false;
       picker=cb;startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*"),4);return true;
     }
   });
   web.setDownloadListener((url,ua,disposition,mime,length)->saveBackup(url));
   web.loadUrl(URL);timer.post(tick);
 }
 protected void onActivityResult(int r,int code,Intent i){
   if(r==5&&backup!=null){
     String blob=backup;backup=null;
     if(code==RESULT_OK&&i!=null)writeBackup(i.getData(),blob);
   }
   if(r==4&&picker!=null){Uri u=i==null?null:i.getData();picker.onReceiveValue(code==RESULT_OK&&u!=null&&"content".equals(u.getScheme())?new Uri[]{u}:null);picker=null;}
 }
 public void onRequestPermissionsResult(int id,String[] ps,int[] results){
   boolean allow=results.length>0;for(int x:results)allow&=x==PackageManager.PERMISSION_GRANTED;
   if(id==1){if(allow)test();else note.setText("Izin notifikasi diperlukan.");}
   if(id==2&&request!=null){if(allow&&ok())request.grant(request.getResources());else request.deny();request=null;}
 }
 void answer(String id,String act){
   if(!ok()||!id.matches("[a-f0-9-]{36}"))return;
   web.setVisibility(View.VISIBLE);
   String action=act.equals("yes")?"acceptIncomingCall()":act.equals("busy")?"(call.room?rejectOrEndCall():(signal(call,'busy'),call.declined=true,finishCall(call,'')))":"rejectOrEndCall()";
   web.evaluateJavascript("if(call?.id==='"+id+"'&&call.phase==='ringing'){"+action+"}",null);
 }
 boolean awaiting;
 Runnable tick=new Runnable(){
   public void run(){
     timer.postDelayed(this,1250);
     if(!ok()||awaiting)return;
     awaiting=true;web.evaluateJavascript("(()=>{if(typeof call==='undefined'||!call)return [];let c=call;return [c.id,c.phase,c.mode,c.ack===true,!!c.room]})()",s->{
       try{
         awaiting=false;if(!ok())return;
         JSONArray a=new JSONArray(s);String id=a.optString(0),phase=a.optString(1);
         if(!"ringing".equals(phase)||!last.equals(id)){nm(Main.this).cancel(LIVE);last="";}
         if(phase.equals("ringing")&&id.matches("[a-f0-9-]{36}")&&!id.equals(last)&&(!visible||!web.isShown())){
           if(ring(Main.this,id,"video".equals(a.optString(2)))){
             last=id;
             web.evaluateJavascript("if(call?.id==='"+id+"'&&call.phase==='ringing')signal(call,'ringing')",null);
           }
         }
         if(phase.equals("waiting")&&a.optBoolean(3)&&!toneId.equals(id)){
           toneId=id;tone=new ToneGenerator(AudioManager.STREAM_MUSIC,55);tone.startTone(ToneGenerator.TONE_PROP_BEEP2,450);
         }else if(!phase.equals("waiting")&&tone!=null){tone.release();tone=null;toneId="";}
       }catch(Exception ignored){}
     });
   }
 };
 protected void onResume(){super.onResume();visible=true;}
 protected void onPause(){visible=false;super.onPause();}
 public void onBackPressed(){if(web!=null&&web.isShown()){if(web.canGoBack())web.goBack();else web.setVisibility(View.GONE);}else super.onBackPressed();}
 protected void onDestroy(){timer.removeCallbacksAndMessages(null);if(tone!=null)tone.release();if(instance==this)instance=null;if(web!=null)web.destroy();super.onDestroy();}
}

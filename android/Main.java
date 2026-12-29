package id.pingme.app;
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
 static boolean full(Context c){return Build.VERSION.SDK_INT<34||nm(c).canUseFullScreenIntent();}
 public static class Incoming extends Activity {
   Handler handler=new Handler(Looper.getMainLooper());
   String id;
   boolean active(){
     if("demo".equals(id))return Demo.running!=null&&Demo.running.started;
     return Cloud.live(id);
   }
   void check(){
     if(!active()){finish();return;}
     handler.postDelayed(this::check,350);
   }
   protected void onDestroy(){handler.removeCallbacksAndMessages(null);super.onDestroy();}
   protected void onCreate(Bundle state){
     super.onCreate(state);
     id=getIntent().getStringExtra("id");
     if(!"demo".equals(id))Cloud.resumeNotification(this,id);
     if(!active()){finish();return;}
     setShowWhenLocked(true);setTurnScreenOn(true);
     getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON|WindowManager.LayoutParams.FLAG_SECURE
       |WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED|WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON);
     if(!getSystemService(PowerManager.class).isInteractive())getWindow().getDecorView().post(()->{
       if(active()&&!isFinishing()){setShowWhenLocked(true);setTurnScreenOn(true);}
     });
     LinearLayout col=new LinearLayout(this);col.setOrientation(LinearLayout.VERTICAL);
     col.setGravity(Gravity.CENTER);col.setBackgroundColor(0xff081524);
     int d=(int)(getResources().getDisplayMetrics().density*24);
     col.setPadding(d,d,d,d);
     ImageView icon=new ImageView(this);icon.setImageResource(getApplicationInfo().icon);col.addView(icon,d*3,d*3);
     TextView t=new TextView(this);t.setText("demo".equals(id)||Cloud.caller.isEmpty()?"PingMe":Cloud.caller);t.setGravity(Gravity.CENTER);t.setMaxLines(3);t.setTextSize(25);t.setTextColor(Color.WHITE);t.setPadding(0,d,0,d/2);col.addView(t);
     TextView title=new TextView(this);title.setText(id.equals("demo")?"Simulasi panggilan":Cloud.isVideo?"PingMe · Panggilan video":"PingMe · Panggilan suara");
     title.setTextSize(20);title.setTextColor(0xffa9c6dd);title.setPadding(0,0,0,d*2);col.addView(title);
     LinearLayout row=new LinearLayout(this);col.addView(row,-1,d*3);
     for(String act:new String[]{"no","yes"}){
       boolean accept=act.equals("yes");
       Button b=new Button(this);b.setText(accept?"Angkat":"Tolak");b.setAllCaps(false);b.setTextSize(19);b.setTextColor(Color.WHITE);
       b.setBackgroundTintList(android.content.res.ColorStateList.valueOf(accept?0xff047856:0xffbc2149));
       b.setOnClickListener(v->{
         if(active())startActivity(new Intent(this,Answer.class).setAction(act).setData(Uri.parse("pingme-test://internal/"+id)));
         finish();
       });
       row.addView(b,new LinearLayout.LayoutParams(0,-1,1));
     }
     setContentView(col);check();handler.postDelayed(this::finish,35000);
     android.util.Log.i("PingMe","Incoming controls shown");
   }
 }
 static boolean ring(Context c,String id,boolean video){
   NotificationManager n=nm(c);
   if(n.getNotificationChannel(CH)==null){
     NotificationChannel channel=new NotificationChannel(CH,"Panggilan PingMe",NotificationManager.IMPORTANCE_HIGH);
     channel.enableVibration(true);
     channel.setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE),new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE).build());
     n.createNotificationChannel(channel);
   }
   if(!n.areNotificationsEnabled()||n.getNotificationChannel(CH).getImportance()==0)return false;
   boolean demo=id.equals("demo");
   String title=demo?"PingMe · Simulasi panggilan":video?"PingMe · Panggilan video":"PingMe · Panggilan suara";
   PendingIntent yes=button(c,id,"yes"),no=button(c,id,"no");
   Bundle screenOptions=null;
   if(Build.VERSION.SDK_INT>=35&&full(c)){
     ActivityOptions options=ActivityOptions.makeBasic();
     options.setPendingIntentCreatorBackgroundActivityStartMode(ActivityOptions.MODE_BACKGROUND_ACTIVITY_START_ALLOWED);
     screenOptions=options.toBundle();
   }
   String label=demo||Cloud.caller.isEmpty()?title:Cloud.caller;
   PendingIntent screen=PendingIntent.getActivity(c,0,new Intent(c,Incoming.class).putExtra("id",id)
     .setData(Uri.parse("pingme-test://screen/"+id)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK|Intent.FLAG_ACTIVITY_NO_USER_ACTION),FLAGS,screenOptions);
   Notification.Builder b=new Notification.Builder(c,demo?"localTest":CH).setSmallIcon(android.R.drawable.sym_action_call)
    .setPriority(Notification.PRIORITY_MAX).setCategory(Notification.CATEGORY_CALL).setContentTitle(label).setTimeoutAfter(35000)
    .setContentText(demo?"Tes lokal tanpa akun":title).setVisibility(Notification.VISIBILITY_PRIVATE)
    .setContentIntent(screen);
   if(full(c))b.setFullScreenIntent(screen,true);
   if(!demo){
     Bundle meta=new Bundle();meta.putString("pm_call",id);meta.putLong("pm_until",Cloud.expires);meta.putString("pm_label",Cloud.caller);meta.putBoolean("pm_video",video);
     b.addExtras(meta).setOngoing(true).setTimeoutAfter(Math.max(1,Cloud.expires-SystemClock.elapsedRealtime()));
   }
   if(!demo&&Build.VERSION.SDK_INT>=31){
     try{
       Person caller=new Person.Builder().setName(label).setImportant(true).build();
       b.setStyle(Notification.CallStyle.forIncomingCall(caller,no,yes).setIsVideo(video));
       b.addAction(0,"Sibuk",button(c,id,"busy"));
       Notification incoming=b.build();incoming.flags|=Notification.FLAG_INSISTENT;
       n.notify(LIVE,incoming);return true;
     }catch(RuntimeException ignored){
       b.setStyle(null);b.setActions(new Notification.Action[0]);
     }
   }
   b.addAction(android.R.drawable.ic_menu_close_clear_cancel,"Tolak",no).addAction(android.R.drawable.sym_action_call,"Angkat",yes);
   if(!demo)b.addAction(0,"Sibuk",button(c,id,"busy"));
   try{
     Notification call=b.build();
     if(!demo)call.flags|=Notification.FLAG_INSISTENT;
     n.notify(demo?TEST:LIVE,call);return true;
   }catch(RuntimeException e){android.util.Log.e("PingMe","Notification failed",e);return false;}
 }
 static void status(Context c,String message){
   c.getSharedPreferences("tone",0).edit().putString("result",message).apply();
   if(instance!=null)instance.note.setText(message);
 }
 static boolean exact(Context c){return Build.VERSION.SDK_INT<31||c.getSystemService(AlarmManager.class).canScheduleExactAlarms();}
 public static class Wake extends BroadcastReceiver {
   public void onReceive(Context c,Intent i){
     Demo d=Demo.running;
     long deadline=i.getLongExtra("deadline",-1);
     if(d!=null&&d.end==deadline)d.step();
     else if(d==null&&deadline>0&&c.getSharedPreferences("tone",0).getLong("due",0)==deadline
       &&Math.abs(SystemClock.elapsedRealtime()-deadline)<5000){
       try{c.startForegroundService(new Intent(c,Demo.class).putExtra("restore",deadline));}
       catch(RuntimeException e){status(c,"Tes dibatasi Android. Buka Info aplikasi → Baterai.");}
     }
   }
 }
 public static class Demo extends Service {
   static Demo running;
   AudioTrack tone;
   PendingIntent alarm;
   boolean started;
   void clean(){
     running=null;
     h.removeCallbacksAndMessages(null);
     if(alarm!=null){getSystemService(AlarmManager.class).cancel(alarm);alarm=null;}
     if(tone!=null){tone.release();tone=null;}
   }
   boolean audible(){
     AudioManager audio=getSystemService(AudioManager.class);
     return audio.getRingerMode()==AudioManager.RINGER_MODE_NORMAL&&audio.getStreamVolume(AudioManager.STREAM_RING)>0
       && nm(this).getCurrentInterruptionFilter()==NotificationManager.INTERRUPTION_FILTER_ALL
       && nm(this).getNotificationChannel(CH).getSound()!=null;
   }
   Handler h=new Handler(Looper.getMainLooper());
   PowerManager.WakeLock lock;
   long end;
   public IBinder onBind(Intent i){return null;}
   public int onStartCommand(Intent i,int flags,int start){
     try{
       clean();started=false;
       nm(this).cancel(TEST);
       NotificationChannel ch=new NotificationChannel("timer","Hitung mundur",NotificationManager.IMPORTANCE_LOW);
       ch.setSound(null,null);nm(this).createNotificationChannel(ch);
       long duration=15000;
       end=i.getLongExtra("restore",SystemClock.elapsedRealtime()+duration);
       getSharedPreferences("tone",0).edit().putLong("due",end).apply();
       Notification.Builder b=new Notification.Builder(this,"timer").setSmallIcon(android.R.drawable.sym_action_call)
        .setContentTitle("Tes dering PingMe").setContentText("Simulasi lokal · layar boleh dikunci")
        .setWhen(System.currentTimeMillis()+duration).setUsesChronometer(true).setChronometerCountDown(true)
        .setOngoing(true).setOnlyAlertOnce(true).addAction(0,"Batalkan",button(this,"demo","cancel"));
       if(Build.VERSION.SDK_INT>=31)b.setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_IMMEDIATE);
       startForeground(212,b.build());
       if(lock==null){lock=getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK,"PingMe:Timer");lock.setReferenceCounted(false);}
       lock.acquire(50000);
       NotificationChannel test=new NotificationChannel("localTest","Simulasi lokal",NotificationManager.IMPORTANCE_HIGH);
       test.setSound(null,null);nm(this).createNotificationChannel(test);
       if(nm(this).getNotificationChannel("localTest").getImportance()==0){status(this,"Izinkan notifikasi Simulasi lokal.");stopSelf();return START_NOT_STICKY;}
       int rate=24000;
       short[] pcm=new short[rate*3];
       int[] notes={659,784,988,784,880,1175};
       for(int j=0;j<notes.length;j++)for(int k=0;k<4800;k++){
         double t=k/(double)rate, phase=2*Math.PI*notes[j]*t;
         double env=Math.min(1,t*80)*Math.min(1,(0.2-t)*22);
         pcm[j*5600+k]=(short)(env*(14000*Math.sin(phase)+3000*Math.sin(2*phase)));
       }
       tone=new AudioTrack.Builder().setAudioAttributes(new AudioAttributes.Builder()
         .setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build())
         .setAudioFormat(new AudioFormat.Builder().setSampleRate(rate).setEncoding(AudioFormat.ENCODING_PCM_16BIT).setChannelMask(AudioFormat.CHANNEL_OUT_MONO).build())
         .setTransferMode(AudioTrack.MODE_STATIC).setBufferSizeInBytes(pcm.length*2).build();
       if(tone.write(pcm,0,pcm.length)!=pcm.length||tone.setLoopPoints(0,pcm.length,-1)!=AudioTrack.SUCCESS)throw new IllegalStateException();
       running=this;
       if(!i.hasExtra("restore")&&exact(this))try{
         alarm=PendingIntent.getBroadcast(this,23,new Intent(this,Wake.class).putExtra("deadline",end),FLAGS);
         AlarmManager manager=getSystemService(AlarmManager.class);
         PendingIntent show=PendingIntent.getActivity(this,25,new Intent(this,Main.class),FLAGS);
         manager.setAlarmClock(new AlarmManager.AlarmClockInfo(System.currentTimeMillis()+Math.max(1,end-SystemClock.elapsedRealtime()),show),alarm);
         android.util.Log.i("PingMe","System timer armed");
       }catch(SecurityException ignored){alarm=null;}

       step();
     }catch(RuntimeException e){status(this,"Tes gagal dimulai. Periksa izin notifikasi dan pengaturan baterai.");stopSelf();}
     return START_NOT_STICKY;
   }
   void step(){
     if(started||running!=this)return;
     h.removeCallbacksAndMessages(null);
     long left=end-SystemClock.elapsedRealtime();
     if(left>0){status(this,(alarm==null?"Timer biasa":"Alarm sistem")+" · Kunci layar · "+((left+999)/1000)+" detik");h.postDelayed(this::step,Math.min(left,1000));return;}
     started=true;
     if(left < -5000){status(this,"Tes tertunda "+(-left/1000)+" detik. Periksa izin alarm dan baterai.");stopSelf();return;}
     if(!audible()){status(this,"Periksa volume dering dan mode Jangan Ganggu.");stopSelf();return;}
     boolean asleep=!getSystemService(PowerManager.class).isInteractive();
     if(!ring(this,"demo",false)){status(this,"Notifikasi gagal. Buka Setelan dering.");stopSelf();return;}
     try{tone.play();}catch(RuntimeException e){status(this,"Nada gagal diputar. Pilih nada lain.");stopSelf();return;}
     String report="Mulai pada detik "+(15-left/1000)+" · layar "+(asleep?"mati":"menyala");
     status(this,report);
     h.postDelayed(()->{
       boolean playing=tone!=null&&tone.getPlayState()==AudioTrack.PLAYSTATE_PLAYING&&tone.getPlaybackHeadPosition()>0;
       android.util.Log.i("PingMe","Playback="+playing+" screenOff="+asleep+" delayMs="+(-left));
       if(playing)status(this,report+" · Audio berjalan");
       if(!playing){status(this,"Pemutar gagal. Periksa pengaturan suara HP.");stopSelf();}
     },700);
     h.postDelayed(()->{status(this,report+" · Tes selesai.");stopSelf();},25000+left);
   }
   public void onDestroy(){
     getSharedPreferences("tone",0).edit().remove("due").apply();clean();nm(this).cancel(TEST);
     if(lock!=null&&lock.isHeld())lock.release();
     stopForeground(true);super.onDestroy();
   }
 }
 public static class Answer extends Activity {
   protected void onCreate(Bundle s){
     super.onCreate(s);
     String id=getIntent().getData().getLastPathSegment(),action=getIntent().getAction();
     if(id.equals("demo")){
       stopService(new Intent(this,Demo.class));nm(this).cancel(TEST);
       startActivity(new Intent(this,Main.class).putExtra("demo",action));
     }else{
       if(!Cloud.take(this,id)){finish();return;}
       pendingId=id;pendingAct=action;pendingUntil=SystemClock.elapsedRealtime()+30000;
       startActivity(new Intent(this,Main.class).setAction("android.intent.action.MAIN"));
     }
     finish();
   }
 }
 static final String JAGA="jaga_live";
 String liveId;
 void finishLive(){
   if(liveId==null)return;
   String id=liveId;liveId=null;
   stopService(new Intent(this,Live.class));
   if(saver!=null)saver.tell("jaga:end:"+id);
 }
 void startLive(String id,int minutes){
   if(!id.matches("[a-f0-9-]{36}")||liveId!=null)return;
   if(!visible||!ok()||!locationGranted()||!(minutes==15||minutes==60||minutes==480)||!nm(this).areNotificationsEnabled()){
     saver.tell("jaga:end:"+id);return;
   }
   liveId=id;
   try{
     nm(this).createNotificationChannel(new NotificationChannel(JAGA,"Berbagi lokasi",NotificationManager.IMPORTANCE_LOW));
     if(nm(this).getNotificationChannel(JAGA).getImportance()==0){finishLive();return;}
     startForegroundService(new Intent(this,Live.class).putExtra("id",id).putExtra("minutes",minutes));
   }catch(RuntimeException e){finishLive();}
 }
 public static class Live extends Service implements android.location.LocationListener {
   final Handler h=new Handler(Looper.getMainLooper());
   Main owner;
   String id;
   long deadline,last;
   android.location.LocationManager manager;
   public IBinder onBind(Intent i){return null;}
   boolean valid(){
     return owner!=null&&owner==instance&&id!=null&&id.equals(owner.liveId)&&owner.ok()&&owner.locationGranted()
       &&SystemClock.elapsedRealtime()<deadline&&nm(this).areNotificationsEnabled()&&nm(this).getNotificationChannel(JAGA).getImportance()>0;
   }
   final Runnable tick=new Runnable(){
     public void run(){
       if(!valid()){stopSelf();return;}
       h.postDelayed(this,5000);
     }
   };
   public int onStartCommand(Intent i,int flags,int start){
     if(i==null||"stop".equals(i.getAction())){stopSelf();return START_NOT_STICKY;}
     owner=instance;id=i.getStringExtra("id");
     int mins=i.getIntExtra("minutes",0);
     deadline=SystemClock.elapsedRealtime()+mins*60000L;
     try{
       if(!valid()||!(mins==15||mins==60||mins==480)){stopSelf();return START_NOT_STICKY;}
       PendingIntent cancel=PendingIntent.getService(this,715,new Intent(this,Live.class).setAction("stop"),PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
       PendingIntent show=PendingIntent.getActivity(this,716,new Intent(this,Main.class),PendingIntent.FLAG_IMMUTABLE);
       Notification n=new Notification.Builder(this,JAGA).setSmallIcon(android.R.drawable.ic_menu_mylocation)
         .setContentTitle("PingMe · Berbagi lokasi aktif").setContentText("Batas "+mins+" menit. Ketuk Berhenti untuk mengakhiri.")
         .setContentIntent(show).setDeleteIntent(cancel).setOngoing(true).setOnlyAlertOnce(true)
         .addAction(android.R.drawable.ic_menu_close_clear_cancel,"Berhenti",cancel).build();
       startForeground(715,n);
       manager=getSystemService(android.location.LocationManager.class);
       boolean listening=false;
       for(String name:new String[]{"gps","network"})try{
         if(manager.isProviderEnabled(name)){
           manager.requestLocationUpdates(name,25000,0f,this,Looper.getMainLooper());
           listening=true;
         }
       }catch(SecurityException ignored){}
       if(!listening)throw new IllegalStateException();
       owner.saver.tell("jaga:ready:"+id);
       h.post(tick);h.postDelayed(()->stopSelf(),mins*60000L);
     }catch(Exception ex){stopSelf();}
     return START_NOT_STICKY;
   }
   public void onLocationChanged(android.location.Location loc){
     if(!valid()){stopSelf();return;}
     long now=SystemClock.elapsedRealtime();
     if(!loc.hasAccuracy()||now-loc.getElapsedRealtimeNanos()/1000000L>45000||(last!=0&&now-last<24000))return;
     last=now;
     try{
       JSONObject p=new JSONObject().put("lat",loc.getLatitude()).put("lon",loc.getLongitude()).put("accuracy",loc.getAccuracy()).put("at",loc.getTime());
       owner.saver.tell("jaga:fix:"+id+":"+p);
     }catch(Exception ex){stopSelf();}
   }
   public void onProviderEnabled(String p){}
   public void onProviderDisabled(String p){}
   public void onStatusChanged(String p,int s,Bundle b){}
   public void onDestroy(){
     h.removeCallbacksAndMessages(null);
     if(manager!=null)try{manager.removeUpdates(this);}catch(Exception ignored){}
     if(owner!=null&&id!=null&&id.equals(owner.liveId)){
       owner.liveId=null;
       if(owner.ok())owner.saver.tell("jaga:end:"+id);
     }
     stopForeground(true);super.onDestroy();
   }
 }
 static volatile Main instance;
 static String pendingId="",pendingAct="";
 static long pendingUntil;
 String bound="",sentToken="";
 long nextBind,nextNames;
 void syncReadState(String uid){
   if(uid.isEmpty()||!ok())return;
   web.evaluateJavascript("(()=>{if(typeof account==='undefined'||account?.uid!=="+uid+"||!window.state)return null;const sum=xs=>(xs||[]).reduce((n,x)=>n+Math.max(0,Number(x.unread)||0),0);return [sum(state.contacts),sum(state.groups),sum(state.callRecords),window.pmInboxAt||0,window.pmRoomsAt||0,state.tones?.msg||'pingme']})()",value->{
     if(!ok()||!uid.equals(bound)||value==null||"null".equals(value))return;
     try{
       JSONArray a=new JSONArray(value);
       String tone=a.optString(5,"pingme");
       SharedPreferences prefs=getSharedPreferences("cloud",0);
       if(!tone.equals(prefs.getString("message_tone","")))prefs.edit().putString("message_tone",tone).apply();
       if(visible&&a.optLong(3)>0)Cloud.visibleUntil=SystemClock.elapsedRealtime()+2500;
       Cloud.reconcile(this,a.getInt(0),a.getInt(1),a.getInt(2),a.getLong(3),a.getLong(4));
     }catch(JSONException|RuntimeException ignored){}
   });
 }
 void refreshNames(String uid){
   if(SystemClock.elapsedRealtime()<nextNames)return;
   nextNames=SystemClock.elapsedRealtime()+30000;
   web.evaluateJavascript("(()=>{if(account?.uid!=="+uid+")return null;return state.contacts.filter(c=>/^[0-9]{6}$/.test(c.contactPin)).slice(0,3000).map(c=>[c.contactPin,String(c.name||'').slice(0,50)])})()",value->{
     if(!ok()||!uid.equals(bound)||value==null)return;
     try{
       JSONArray contacts=new JSONArray(value);
       SharedPreferences.Editor editor=getSharedPreferences("caller_names",0).edit().clear();
       for(int i=0;i<contacts.length();i++){
         JSONArray pair=contacts.getJSONArray(i);
         if(pair.getString(0).matches("[0-9]{6}"))editor.putString(pair.getString(0),pair.getString(1));
       }
       editor.apply();
     }catch(JSONException ignored){}
   });
 }
 FrameLayout container;
 ScrollView ringPanel;
 void bind(){
   if(SystemClock.elapsedRealtime()<nextBind)return;
   nextBind=SystemClock.elapsedRealtime()+4000;
   web.evaluateJavascript("typeof account!=='undefined'&&account?.uid||''",raw->{
     if(!ok()||raw==null)return;
     if(!raw.matches("\"[a-f0-9-]{36}\"")){
       if(!bound.isEmpty()){Cloud.clearCounts(this);getSharedPreferences("caller_names",0).edit().clear().apply();bound="";sentToken="";getSharedPreferences("cloud",0).edit().remove("binding").apply();}
       return;
     }
     String token=Cloud.registration;
     if(!bound.equals(raw)){
       SharedPreferences prefs=getSharedPreferences("cloud",0);
       if(!raw.equals(prefs.getString("count_owner",raw)))Cloud.clearCounts(this);
       prefs.edit().putString("count_owner",raw).apply();
       bound=raw;sentToken="";nextNames=0;getSharedPreferences("caller_names",0).edit().clear().apply();
       getSharedPreferences("cloud",0).edit().remove("binding").apply();
     }
     refreshNames(raw);

     if(token.isEmpty()||sentToken.equals(token))return;
     String tag=UUID.randomUUID().toString();
     web.evaluateJavascript("(()=>{if(account?.uid!=="+raw+")return;window.pmRegistered='';pushApi({op:'subscribe',sub:{android:"+JSONObject.quote(token)+",binding:'"+tag+"'}}).then(r=>{if(r.ok&&account?.uid==="+raw+")window.pmRegistered='"+tag+"'}).catch(()=>{})})()",null);
     nextBind=SystemClock.elapsedRealtime()+20000;
     timer.postDelayed(()->{
       if(!ok())return;
       web.evaluateJavascript("window.pmRegistered",v->{
         if(bound.equals(raw)&&JSONObject.quote(tag).equals(v)){
           getSharedPreferences("cloud",0).edit().putString("binding",tag).apply();
           sentToken=token;
         }
       });
     },10000);
   });
 }
 WebView web;boolean visible,ready;TextView note;
 Handler timer=new Handler(Looper.getMainLooper());
 String last="",toneId="";
 ToneGenerator tone;
 PermissionRequest request;
 GeolocationPermissions.Callback geo;
 String geoOrigin;
 int geoPage;
 boolean geoPending;
 boolean locationGranted(){
   return checkSelfPermission("android.permission.ACCESS_COARSE_LOCATION")==PackageManager.PERMISSION_GRANTED||
     checkSelfPermission("android.permission.ACCESS_FINE_LOCATION")==PackageManager.PERMISSION_GRANTED;
 }
 void finishGeo(boolean allow){
   GeolocationPermissions.Callback cb=geo;
   String origin=geoOrigin;
   geo=null;geoOrigin=null;
   if(cb!=null)cb.invoke(origin,allow&&geoPage==generation&&ok()&&locationGranted(),false);
 }
 void askGeo(String origin,GeolocationPermissions.Callback cb){
   if(!visible||!ok()||origin==null||!trusted(Uri.parse(origin))||geoPending||request!=null){
     cb.invoke(origin,false,false);return;
   }
   geoPage=generation;geoOrigin=origin;geo=cb;
   if(locationGranted()){finishGeo(true);return;}
   geoPending=true;
   try{
     requestPermissions(new String[]{"android.permission.ACCESS_COARSE_LOCATION","android.permission.ACCESS_FINE_LOCATION"},4);
   }catch(RuntimeException ex){geoPending=false;finishGeo(false);}
 }
 ValueCallback<Uri[]> picker;
 int dp(int n){return (int)(getResources().getDisplayMetrics().density*n);}
 protected void onCreate(Bundle b){
   super.onCreate(b);instance=this;
   NotificationChannel ch=new NotificationChannel(CH,"Panggilan PingMe",NotificationManager.IMPORTANCE_HIGH);
   ch.enableVibration(true);ch.setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE),new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE).build());
   nm(this).createNotificationChannel(ch);
   getWindow().setStatusBarColor(0xff091423);
   FrameLayout frame=new FrameLayout(this);container=frame;frame.setBackgroundColor(0xff091423);
   if(Build.VERSION.SDK_INT>=33)getOnBackInvokedDispatcher().registerOnBackInvokedCallback(android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT,this::onBackPressed);
   frame.setOnApplyWindowInsetsListener((v,w)->{
     if(Build.VERSION.SDK_INT>=30){
       Insets i=w.getInsets(WindowInsets.Type.systemBars()|WindowInsets.Type.displayCutout()|WindowInsets.Type.ime());
       v.setPadding(i.left,i.top,i.right,i.bottom);
       return WindowInsets.CONSUMED;
     }
     v.setPadding(w.getSystemWindowInsetLeft(),w.getSystemWindowInsetTop(),w.getSystemWindowInsetRight(),w.getSystemWindowInsetBottom());
     return w.consumeSystemWindowInsets();
   });
   setContentView(frame);
   ScrollView scroll=new ScrollView(this);ringPanel=scroll;scroll.setVisibility(View.GONE);frame.addView(scroll);
   LinearLayout col=new LinearLayout(this);scroll.addView(col);col.setOrientation(LinearLayout.VERTICAL);col.setPadding(dp(24),dp(46),dp(24),dp(24));
   ImageView icon=new ImageView(this);icon.setImageResource(getApplicationInfo().icon);col.addView(icon,dp(72),dp(72));
   label(col,"PingMe   ·   23.0.8",26,0xff43e3b0);
   add(col,"Kembali ke PingMe",v->open(frame));
   label(col,"Dering panggilan",21,Color.WHITE);
   label(col,"Jika hanya terdengar dering, cek Izin layar penuh dan aktifkan notifikasi layar kunci di Setelan dering.",15,0xffbed0e1);
   label(col,"Tes lokal 15 detik memakai alarm sistem jika diizinkan. Izin ini hanya untuk tes.",16,0xffbed0e1);
   add(col,"Tes dering · 15 detik",v->test());
   note=label(col,getSharedPreferences("tone",0).getString("result","Aktifkan suara dan izinkan notifikasi."),16,0xff51e0bf);
   add(col,"Hentikan tes",v->{stopService(new Intent(this,Demo.class));status(this,"Tes dihentikan.");});
   if(Build.VERSION.SDK_INT>=31)add(col,"Izin alarm tepat waktu",v->{
     if(exact(this)){note.setText("Izin alarm aktif.");return;}
     try{startActivity(new Intent("android.settings.REQUEST_SCHEDULE_EXACT_ALARM",Uri.parse("package:"+getPackageName())));}
     catch(RuntimeException e){note.setText("Periksa Setelan HP → Akses khusus → Alarm dan pengingat.");}
   });
   if(Build.VERSION.SDK_INT>=34)add(col,"Izin layar penuh",v->{
     if(full(this)){note.setText("Layar penuh sudah diizinkan.");return;}
     try{startActivity(new Intent("android.settings.MANAGE_APP_USE_FULL_SCREEN_INTENT",Uri.parse("package:"+getPackageName())));}
     catch(RuntimeException e){note.setText("Buka Setelan HP → Akses khusus → Notifikasi layar penuh.");}
   });
   add(col,"Info aplikasi",v->startActivity(new Intent("android.settings.APPLICATION_DETAILS_SETTINGS",Uri.parse("package:"+getPackageName()))));
   info=label(col,"",15,0xffbed0e1);
   add(col,"Setelan dering",v->startActivity(new Intent("android.settings.CHANNEL_NOTIFICATION_SETTINGS").putExtra("android.provider.extra.APP_PACKAGE",getPackageName()).putExtra("android.provider.extra.CHANNEL_ID",CH)));
   saver=new Saver(this);
   frame.post(()->{if(!isFinishing()&&!isDestroyed())handleLaunch(getIntent());});
   if(Build.VERSION.SDK_INT>=33&&checkSelfPermission("android.permission.POST_NOTIFICATIONS")!=PackageManager.PERMISSION_GRANTED
       && !getSharedPreferences("tone",0).getBoolean("notificationAsked",false)){
     getSharedPreferences("tone",0).edit().putBoolean("notificationAsked",true).apply();
     requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"},3);
   }
   ((NativeApp)getApplication()).connect();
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
   AudioManager am=getSystemService(AudioManager.class);
   if(am.getRingerMode()!=AudioManager.RINGER_MODE_NORMAL||am.getStreamVolume(AudioManager.STREAM_RING)==0||nm(this).getNotificationChannel(CH).getSound()==null){
     note.setText("Aktifkan suara, naikkan volume dering dan pilih nada di Setelan dering.");return;
   }
   try{startForegroundService(new Intent(this,Demo.class));}
   catch(RuntimeException e){note.setText("Tes tidak dapat dimulai. Buka ulang PingMe.");}
 }
 protected void onNewIntent(Intent i){
   super.onNewIntent(i);
   handleLaunch(i);
 }
 void showRingPanel(){
   if(web!=null)web.setVisibility(View.GONE);
   if(loading!=null)loading.setVisibility(View.GONE);
   ringPanel.setVisibility(View.VISIBLE);
   ringPanel.scrollTo(0,0);
   refreshInfo();
 }
 void handleLaunch(Intent i){
   boolean answering=!pendingId.isEmpty()&&SystemClock.elapsedRealtime()<pendingUntil;
   if(!answering&&"id.pingme.app.RING_SETTINGS".equals(i.getAction()))showRingPanel();
   else open(container);
   if(i.hasExtra("demo")){
     String action=i.getStringExtra("demo");
     status(this,"yes".equals(action)?"Tes diangkat":"no".equals(action)?"Tes ditolak":"Tes dibatalkan");
   }
 }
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
 Saver saver;
 LinearLayout loading;
 TextView loadMessage;
 Button retry;
 boolean failedLoad,renderGone;
 int generation;
 final Runnable timeout=()->{
   if(!ready&&!renderGone)loadProblem("PingMe belum terbuka. Periksa internet dan coba lagi.");
 };
 void loadProblem(String message){
   timer.removeCallbacks(timeout);
   loadMessage.setText(message);
   retry.setVisibility(View.VISIBLE);
   if(!ringPanel.isShown())loading.setVisibility(View.VISIBLE);
 }
 void loadingPage(){
   generation++;finishGeo(false);ready=false;failedLoad=false;saver.detach();
   if(!ringPanel.isShown())loading.setVisibility(View.VISIBLE);
   retry.setVisibility(View.GONE);
   loadMessage.setText("Membuka PingMe…");
   timer.removeCallbacks(timeout);timer.postDelayed(timeout,16000);
 }
 void startPage(){
   loadingPage();
   web.loadUrl(URL+"?v=23.0.8");
 }
 void pageCheck(WebView v,int page){
   if(page!=generation||failedLoad||v!=web||isDestroyed())return;
   String check="(()=>{const a=document.getElementById('app-shell');if(!a||!a.clientHeight||a.hidden||a.inert)return false;return ['welcome-card','header-pin','account-status','change-secret','recovery-note'].some(id=>{const x=document.getElementById(id);return x&&x.getClientRects().length>0&&x.textContent.trim().length>0})})()";
   v.evaluateJavascript(check,result->{
     if(page!=generation||failedLoad||v!=web||isDestroyed())return;
     if(!"true".equals(result)){
       timer.postDelayed(()->pageCheck(v,page),600);return;
     }
     v.postVisualStateCallback(page,new WebView.VisualStateCallback(){
       public void onComplete(long id){
         if(id!=generation||v!=web||failedLoad||isDestroyed())return;
         ready=true;timer.removeCallbacks(timeout);loading.setVisibility(View.GONE);
         v.invalidate();saver.attach(v);
         v.evaluateJavascript("(()=>{const b=document.getElementById('android-message-settings');if(b)b.hidden=false})()",null);
         if(!full(Main.this)||nm(Main.this).getNotificationChannel(CH).getImportance()<NotificationManager.IMPORTANCE_HIGH){
           v.evaluateJavascript("(()=>{const el=document.getElementById('finish-protection');if(!el||document.getElementById('call-access'))return;const link=document.createElement('a');link.id='call-access';link.href='pingme-settings://ring';link.className='text-amber-200 bg-amber-950 p-3 text-sm';link.textContent='Panggilan layar terkunci · Periksa izin layar penuh dan setelan dering';el.before(link)})()",null);
         }
         android.util.Log.i("PingMe","Visible app content ready");
       }
     });
   });
 }
 void open(FrameLayout f){
   ringPanel.setVisibility(View.GONE);
   if(renderGone){recreate();return;}
   if(web!=null){web.setVisibility(View.VISIBLE);if(!ready)loading.setVisibility(View.VISIBLE);return;}
   web=new WebView(this);web.setBackgroundColor(0xff091423);f.addView(web,-1,-1);
   loading=new LinearLayout(this);loading.setOrientation(LinearLayout.VERTICAL);loading.setGravity(Gravity.CENTER);
   loading.setBackgroundColor(0xff091423);loading.setPadding(dp(28),0,dp(28),0);loading.setClickable(true);
   loadMessage=label(loading,"Membuka PingMe…",18,0xff51e0bf);
   add(loading,"Coba lagi",x->{if(renderGone)recreate();else{web.stopLoading();web.getSettings().setCacheMode(WebSettings.LOAD_NO_CACHE);startPage();}});
   retry=(Button)loading.getChildAt(1);retry.setVisibility(View.GONE);
   f.addView(loading,-1,-1);
   WebSettings w=web.getSettings();w.setJavaScriptEnabled(true);w.setGeolocationEnabled(true);
   try{android.content.pm.PackageInfo info=getPackageManager().getPackageInfo(getPackageName(),0);
     w.setUserAgentString(w.getUserAgentString()+" PingMeAndroid/"+info.versionName+" ("+info.getLongVersionCode()+")");}catch(Exception ignored){}
   w.setDomStorageEnabled(true);w.setAllowFileAccess(false);w.setAllowContentAccess(false);
   w.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);w.setMediaPlaybackRequiresUserGesture(false);
   web.setWebViewClient(new WebViewClient(){
     public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest r){
       if("pingme-settings://messages".equals(r.getUrl().toString())){
         if(ok()&&r.isForMainFrame()&&r.hasGesture()){
           web.evaluateJavascript("window.state?.tones?.msg||'pingme'",raw->{
             if(!ok())return;
             String tone="\"silent\"".equals(raw)?"silent":"\"pingme\"".equals(raw)?"pingme":"system";
             getSharedPreferences("cloud",0).edit().putString("message_tone",tone).putBoolean("use_spoken","pingme".equals(tone)).apply();
             String channel=Cloud.messageChannel(Main.this,tone);
             try{
               startActivity(new Intent("android.settings.CHANNEL_NOTIFICATION_SETTINGS")
                .putExtra("android.provider.extra.APP_PACKAGE",getPackageName())
                .putExtra("android.provider.extra.CHANNEL_ID",channel==null?"updates":channel));
             }catch(RuntimeException e){Toast.makeText(Main.this,"Buka Info aplikasi → Notifikasi",Toast.LENGTH_LONG).show();}
           });
         }
         return true;
       }
       if("pingme-settings://ring".equals(r.getUrl().toString())){
         if(ok()&&r.isForMainFrame()&&r.hasGesture())showRingPanel();
         return true;
       }
       Uri dest=r.getUrl();
       if(!trusted(dest)&&r.isForMainFrame()&&r.hasGesture()&&ok()&&dest.getHost()!=null&&dest.getUserInfo()==null&&
           ("https".equals(dest.getScheme())||"http".equals(dest.getScheme()))){
         try{startActivity(new Intent(Intent.ACTION_VIEW,dest).addCategory(Intent.CATEGORY_BROWSABLE));}
         catch(Exception err){Toast.makeText(Main.this,"Tidak ada browser untuk membuka tautan.",Toast.LENGTH_LONG).show();}
         return true;
       }
       if("blob".equals(r.getUrl().getScheme())&&r.hasGesture())saveBackup(r.getUrl().toString());return !trusted(r.getUrl());}
     public void onPageStarted(WebView v,String url,Bitmap b){loadingPage();}
     public void onReceivedError(WebView v,WebResourceRequest req,WebResourceError e){
       if(req.isForMainFrame()){failedLoad=true;loadProblem("Halaman PingMe tidak dapat dimuat ("+e.getErrorCode()+"). Periksa koneksi.");}
     }
     public void onReceivedHttpError(WebView v,WebResourceRequest req,WebResourceResponse e){
       if(req.isForMainFrame()){failedLoad=true;loadProblem("Server PingMe belum siap ("+e.getStatusCode()+").");}
     }
     public boolean onRenderProcessGone(WebView v,RenderProcessGoneDetail detail){
       if(v!=web)return true;
       renderGone=true;ready=false;failedLoad=true;generation++;saver.detach();
       container.removeView(v);web=null;v.destroy();loadProblem("Tampilan Android berhenti. Muat ulang PingMe.");return true;
     }
     public void onPageFinished(WebView v,String url){
       if(failedLoad||v!=web||!trusted(Uri.parse(url))||!url.equals(v.getUrl()))return;
       pageCheck(v,generation);
       v.evaluateJavascript("(()=>{const anchor=document.getElementById('move-panel');if(anchor&&!document.getElementById('ring-settings')){const link=document.createElement('a');link.id='ring-settings';link.href='pingme-settings://ring';link.className='block rounded-xl bg-slate-800 p-4 text-emerald-300 text-sm font-bold';link.textContent='Setelan dan tes dering Android';anchor.before(link)}const row=document.querySelector('#incoming-call-banner button')?.parentElement;if(!row||document.getElementById('native-busy'))return;const b=document.createElement('button');b.id='native-busy';b.textContent='Sibuk';b.onclick=()=>{if(!call||call.phase!=='ringing')return;if(call.room)return rejectOrEndCall();signal(call,'busy');call.declined=true;finishCall(call,'')};row.append(b)})()",null);}
   });
   web.setWebChromeClient(new WebChromeClient(){
     @Override public void onGeolocationPermissionsShowPrompt(String origin,GeolocationPermissions.Callback cb){
       askGeo(origin,cb);
     }
     @Override public void onGeolocationPermissionsHidePrompt(){geo=null;geoOrigin=null;}
     public void onPermissionRequest(PermissionRequest r){
       if(!ok()||!trusted(r.getOrigin())||geoPending||request!=null){r.deny();return;}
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
   web.post(()->{if(web!=null&&!isDestroyed())startPage();});timer.post(tick);
 }
 protected void onActivityResult(int r,int code,Intent i){
   if(r==6){saver.result(code==RESULT_OK&&i!=null?i.getData():null);return;}
   if(r==5&&backup!=null){
     String blob=backup;backup=null;
     if(code==RESULT_OK&&i!=null)writeBackup(i.getData(),blob);
   }
   if(r==4&&picker!=null){Uri u=i==null?null:i.getData();picker.onReceiveValue(code==RESULT_OK&&u!=null&&"content".equals(u.getScheme())?new Uri[]{u}:null);picker=null;}
 }
 public void onRequestPermissionsResult(int id,String[] ps,int[] results){
   boolean allow=results.length>0;for(int x:results)allow&=x==PackageManager.PERMISSION_GRANTED;
   if(id==4){geoPending=false;finishGeo(results.length>0);return;}
   if(id==1){if(allow)test();else note.setText("Izin notifikasi diperlukan.");}
   if(id==2&&request!=null){if(allow&&ok())request.grant(request.getResources());else request.deny();request=null;}
 }
 void answer(String id,String act){
   if(!ok()||!id.matches("[a-f0-9-]{36}"))return;
   open(container);
   String action=act.equals("yes")?"acceptIncomingCall()":act.equals("busy")?"(call.room?rejectOrEndCall():(signal(call,'busy'),call.declined=true,finishCall(call,'')))":"rejectOrEndCall()";
   web.evaluateJavascript("if(call?.id==='"+id+"'&&call.phase==='ringing'){"+action+"}",null);
 }
 boolean awaiting;
 Runnable tick=new Runnable(){
   public void run(){
     timer.postDelayed(this,1250);
     if(!ok()||awaiting)return;
     bind();if(visible&&web.isShown())syncReadState(bound);
     if(!pendingId.isEmpty()){
       final String requested=pendingId;
       if(SystemClock.elapsedRealtime()>=pendingUntil)pendingId="";
       else if(pendingId.matches("[a-f0-9-]{36}"))web.evaluateJavascript("(()=>{if(typeof account==='undefined'||!account||typeof pollCloudIncoming!=='function')return false;if(call?.id==='"+pendingId+"'&&call.phase==='ringing')return true;void pollCloudIncoming();return false})()",v->{
         if("true".equals(v)&&requested.equals(pendingId)&&SystemClock.elapsedRealtime()<pendingUntil){answer(pendingId,pendingAct);pendingId="";}
       });
     }
     awaiting=true;web.evaluateJavascript("(()=>{if(typeof call==='undefined'||!call)return [];let c=call;return [c.id,c.phase,c.mode,c.ack===true,!!c.room,state.contacts.find(x=>x.pin===c.peer)?.contactPin||'']})()",s->{
       try{
         awaiting=false;if(!ok())return;
         JSONArray a=new JSONArray(s);String id=a.optString(0),phase=a.optString(1);
         if(!last.isEmpty()&&(!"ringing".equals(phase)||!last.equals(id))){Cloud.end(Main.this,last);last="";}
         if(phase.equals("ringing")&&id.matches("[a-f0-9-]{36}")&&!id.equals(last)&&(!visible||!web.isShown()||!getSystemService(PowerManager.class).isInteractive()||getSystemService(KeyguardManager.class).isKeyguardLocked())){
           if(Cloud.begin(Main.this,id,"video".equals(a.optString(2)),0,a.optString(5))){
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
 TextView info;
 protected void onResume(){
   super.onResume();visible=true;refreshInfo();Updater.status(this);
   if(ok()&&full(this)&&nm(this).getNotificationChannel(CH).getImportance()>=NotificationManager.IMPORTANCE_HIGH)
     web.evaluateJavascript("document.getElementById('call-access')?.remove()",null);
 }
 void refreshInfo(){
   if(info!=null)info.setText((!NativeApp.ready?"FCM belum dikonfigurasi":sentToken.isEmpty()?"FCM menunggu pendaftaran":"FCM terdaftar")+"\nLayar penuh "+(full(this)?"aktif":"belum diizinkan")+" · Alarm "+(exact(this)?"aktif":"belum diizinkan")+" · Hemat daya "+(getSystemService(PowerManager.class).isPowerSaveMode()?"aktif":"nonaktif"));
   if(Demo.running==null&&getSharedPreferences("tone",0).getLong("due",0)>0)
     note.setText("Tes terputus. Periksa Info aplikasi → Baterai dan izin alarm.");
 }
 protected void onPause(){Cloud.visibleUntil=0;visible=false;syncReadState(bound);super.onPause();}
 public void onBackPressed(){
   if(ringPanel.isShown())open(container);
   else if(ok()){
     if(backPending)return;
     backPending=true;
     int page=generation;
     web.evaluateJavascript("(()=>{if(typeof window.pmAndroidBack==='function')return window.pmAndroidBack();const r=document.getElementById('chat-room-view');if(r&&!r.classList.contains('hidden')){closeChatRoom();return true}return false})()",res->{
       backPending=false;
       if(page==generation&&visible&&ok()&&"false".equals(res))moveTaskToBack(true);
     });
   }else if(web!=null&&web.canGoBack())web.goBack();
   else moveTaskToBack(true);
 }
 boolean backPending;
 protected void onDestroy(){generation++;finishGeo(false);ready=false;if(saver!=null)saver.destroy();timer.removeCallbacksAndMessages(null);if(tone!=null)tone.release();if(instance==this)instance=null;if(web!=null)web.destroy();super.onDestroy();}
}

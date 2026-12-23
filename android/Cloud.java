package id.pingme.app;
import android.app.*;
import android.content.Context;
import android.content.*;
import android.os.*;
import com.google.firebase.messaging.*;
import java.util.*;
public class Cloud extends FirebaseMessagingService {
 static volatile String registration="",current="";
 static volatile long expires,visibleUntil;
 static volatile String caller="";
 static volatile boolean isVideo;
 static String identity(Context c,String pin){
   if(pin==null||!pin.matches("[0-9]{6}"))return "";
   String name=c.getSharedPreferences("caller_names",0).getString(pin,"").replaceAll("[\\p{Cntrl}\\p{Cf}]","").trim();
   if(name.length()>36)name=name.substring(0,36)+"…";
   return name.isEmpty()?"PIN "+pin:name+" · "+pin;
 }
 static void token(String t){registration=t;}
 public void onNewToken(String t){token(t);}
 static boolean live(String id){return !current.isEmpty()&&current.equals(id)&&SystemClock.elapsedRealtime()<expires;}
 // FCM and the WebView can report the same call in either order.
 static synchronized boolean begin(Context c,String id,boolean video,long age,String pin){
   if(id==null||!id.matches("[a-f0-9-]{36}")||age< -10000||age>=35000)return false;
   if(live(id))return true;
   if(id.equals(c.getSharedPreferences("cloud",0).getString("ended","")))return false;
   if(live(current))return false;
   caller=identity(c,pin);isVideo=video;
   current=id;expires=SystemClock.elapsedRealtime()+35000-Math.max(0,age);
   if(!Main.ring(c,id,video)){current="";return false;}
   scheduleEnd(c.getApplicationContext(),id);
   return true;
 }
 static void scheduleEnd(Context c,String id){
   new Handler(Looper.getMainLooper()).postDelayed(()->{
     synchronized(Cloud.class){if(id.equals(current)&&!live(id))end(c,id);}
   },Math.max(1,expires-SystemClock.elapsedRealtime()+50));
 }
 static synchronized void end(Context c,String id){
   if(!id.equals(current))return;
   current="";Main.nm(c).cancel(Main.LIVE);
   c.getSharedPreferences("cloud",0).edit().putString("ended",id).apply();
 }
 // A notification can outlive the process that posted it. Only reattach to
 // this app's still active incoming notification with the same id and deadline.
 static synchronized boolean resumeNotification(Context c,String id){
   if(live(id))return true;
   if(!current.isEmpty()||id==null||!id.matches("[a-f0-9-]{36}"))return false;
   if(id.equals(c.getSharedPreferences("cloud",0).getString("ended","")))return false;
   for(android.service.notification.StatusBarNotification n:Main.nm(c).getActiveNotifications()){
     Bundle extras=n.getNotification().extras;
     if(n.getId()!=Main.LIVE||extras==null||!id.equals(extras.getString("pm_call")))continue;
     long until=extras.getLong("pm_until"),left=until-SystemClock.elapsedRealtime();
     if(left<=0||left>35000)return false;
     caller=extras.getString("pm_label","");isVideo=extras.getBoolean("pm_video");
     current=id;expires=until;scheduleEnd(c.getApplicationContext(),id);return true;
   }
   return false;
 }
 static synchronized boolean take(Context c,String id){
   if(!resumeNotification(c,id))return false;
   end(c,id);return true;
 }
 static final int MISSED=301, MESSAGES=302, CHECK=303;
 static final String SPOKEN="pingme_messages_2", LEGACY="pingme_messages_1";
 static final String QUIET="pingme_quiet", BADGE="pingme_unread";
 static android.net.Uri sound(Context c){
   android.net.Uri fallback=android.net.Uri.parse("android.resource://"+c.getPackageName()+"/raw/pingme");
   if(Build.VERSION.SDK_INT<29)return fallback;
   ContentResolver resolver=c.getContentResolver();
   SharedPreferences prefs=c.getSharedPreferences("cloud",0);
   String stored=prefs.getString("sound_uri","");
   if(!stored.isEmpty()){
     try(android.os.ParcelFileDescriptor fd=resolver.openFileDescriptor(android.net.Uri.parse(stored),"r")){
       if(fd!=null)return android.net.Uri.parse(stored);
     }catch(Exception ignored){}
   }
   android.net.Uri uri=null;
   try{
     ContentValues v=new ContentValues();
     v.put("_display_name","PingMe.mp3");v.put("mime_type","audio/mpeg");
     v.put("relative_path",Environment.DIRECTORY_NOTIFICATIONS+"/PingMe/");
     v.put("is_notification",1);v.put("is_music",0);v.put("is_pending",1);
     uri=resolver.insert(android.provider.MediaStore.Audio.Media.getContentUri("external_primary"),v);
     if(uri==null)return fallback;
     try(java.io.InputStream in=c.getResources().openRawResource(R.raw.pingme);
         java.io.OutputStream out=resolver.openOutputStream(uri)){
       byte[] b=new byte[8192];int n;
       while((n=in.read(b))!=-1)out.write(b,0,n);
     }
     v.clear();v.put("is_pending",0);
     if(resolver.update(uri,v,null,null)!=1)throw new java.io.IOException();
     prefs.edit().putString("sound_uri",uri.toString()).apply();
     return uri;
   }catch(Exception e){
     if(uri!=null)try{resolver.delete(uri,null,null);}catch(Exception ignored){}
     return fallback;
   }
 }
 static String silentChannel(NotificationManager nm,String id){
   NotificationChannel quiet=new NotificationChannel(id,id.equals(BADGE)?"Jumlah belum dibaca":"Pesan hening",NotificationManager.IMPORTANCE_LOW);
   quiet.setSound(null,null);quiet.setShowBadge(true);nm.createNotificationChannel(quiet);return id;
 }
 static synchronized String messageChannel(Context c,String tone){
   NotificationManager nm=Main.nm(c);
   nm.createNotificationChannel(new NotificationChannel("updates","Pesan dan riwayat",NotificationManager.IMPORTANCE_DEFAULT));
   NotificationChannel old=nm.getNotificationChannel("updates"),legacy=nm.getNotificationChannel(LEGACY);
   if(old==null||old.getImportance()==NotificationManager.IMPORTANCE_NONE)return null;
   NotificationChannel prior=nm.getNotificationChannel(SPOKEN);
   if("system".equals(tone)||(!"pingme".equals(tone)&&!"silent".equals(tone)))return "updates";
   if(legacy!=null&&legacy.getImportance()==NotificationManager.IMPORTANCE_NONE)return null;
   if(prior!=null&&prior.getImportance()==NotificationManager.IMPORTANCE_NONE)return null;
   if("silent".equals(tone))return silentChannel(nm,QUIET);
   if(prior!=null)return SPOKEN;
   NotificationChannel previous=legacy!=null?legacy:old;
   if(previous.getSound()==null||previous.getImportance()<NotificationManager.IMPORTANCE_DEFAULT)return previous.getId();
   if(Build.VERSION.SDK_INT>=30&&previous.hasUserSetSound()&&!c.getSharedPreferences("cloud",0).getBoolean("use_spoken",false))return previous.getId();
   NotificationChannel ch=new NotificationChannel(SPOKEN,"Pesan PingMe · Suara PingMe",NotificationManager.IMPORTANCE_DEFAULT);
   ch.setSound(sound(c),new android.media.AudioAttributes.Builder().setUsage(android.media.AudioAttributes.USAGE_NOTIFICATION)
       .setContentType(android.media.AudioAttributes.CONTENT_TYPE_SONIFICATION).build());
   ch.setShowBadge(previous.canShowBadge());ch.enableVibration(previous.shouldVibrate());
   nm.createNotificationChannel(ch);
   return SPOKEN;
 }
 static void post(Context c,int id,String channel,int count,boolean refresh){
   boolean test=id==CHECK;
   String label=test?"Tes notifikasi berhasil":count+(id==MISSED?" panggilan tak terjawab":" pesan belum dibaca");
   Main.nm(c).notify(id,new Notification.Builder(c,channel)
     .setSmallIcon(android.R.drawable.sym_action_chat).setContentTitle("PingMe").setContentText(label)
     .setNumber(test?0:count).setOnlyAlertOnce(refresh)
     .setVisibility(Notification.VISIBILITY_PRIVATE).setAutoCancel(test).setTimeoutAfter(test?6000:0)
     .setContentIntent(PendingIntent.getActivity(c,33,new Intent(c,Main.class).setAction("open"),Main.FLAGS)).build());
 }
 static final String[] TYPES={"message","group","missed"};
 static synchronized void clearCounts(Context c){
   SharedPreferences.Editor edit=c.getSharedPreferences("counts",0).edit().clear();
   edit.apply();
   for(int id:new int[]{CHECK,MESSAGES,MISSED})Main.nm(c).cancel(id);
 }
 static synchronized void reconcile(Context c,int direct,int groups,int calls,long inboxAt,long roomsAt){
   NotificationManager manager=Main.nm(c);
   SharedPreferences p=c.getSharedPreferences("counts",0);
   int[] counts={direct,groups,calls};
   for(int i=0;i<3;i++){
     String k=TYPES[i];long sync=i==1?roomsAt:inboxAt;
     if(sync<=0||sync<p.getLong(k+"_at",0))counts[i]=p.getInt(k,0);
     else if(counts[i]!=p.getInt(k,0))p.edit().putInt(k,counts[i]).apply();
   }
   int total=counts[0]+counts[1];
   for(android.service.notification.StatusBarNotification n:manager.getActiveNotifications()){
     int id=n.getId();
     if(id!=MISSED&&id!=MESSAGES)continue;
     int count=id==MISSED?counts[2]:total;
     if(count==0){
       if((id==MISSED?inboxAt:Math.max(inboxAt,roomsAt))>=n.getPostTime())manager.cancel(id);
     }else if(n.getNotification().number!=count)post(c,id,n.getNotification().getChannelId(),count,true);
   }
 }
 static synchronized void incoming(Context c,String kind,String key){
   NotificationManager manager=Main.nm(c);
   if(!manager.areNotificationsEnabled())return;
   boolean test="test".equals(kind),missed="missed".equals(kind);
   if(!test&&!missed&&SystemClock.elapsedRealtime()<visibleUntil)return;
   SharedPreferences prefs=c.getSharedPreferences("cloud",0);
   String channel=messageChannel(c,missed?"system":prefs.getString("message_tone","pingme"));
   if(channel==null)return;
   if(test){post(c,CHECK,channel,0,false);return;}
   SharedPreferences p=c.getSharedPreferences("counts",0);
   if(key!=null&&key.equals(p.getString(kind+"_last",null)))return;
   int count=p.getInt(kind,0)+1;
   p.edit().putString(kind+"_last",key).putInt(kind,count).putLong(kind+"_at",System.currentTimeMillis()).apply();
   if(!missed)count+=p.getInt("group".equals(kind)?"message":"group",0);
   post(c,missed?MISSED:MESSAGES,channel,count,false);
 }
 public void onMessageReceived(RemoteMessage message){
   Map<String,String> data=message.getData();
   String id=data.get("id"),binding=getSharedPreferences("cloud",0).getString("binding","");
   if(binding.isEmpty()||!binding.equals(data.get("binding")))return;
   String kind=data.get("kind");
   if("message".equals(kind)||"group".equals(kind)||"test".equals(kind)){
     incoming(this,kind,message.getMessageId());return;
   }
   if(id==null||!id.matches("[a-f0-9-]{36}"))return;
   if("missed".equals(data.get("kind"))){
     end(this,id);
     getSharedPreferences("cloud",0).edit().putString("ended",id).apply();
     incoming(this,kind,id);return;
   }
   long age=System.currentTimeMillis()-message.getSentTime();
   if("ring".equals(kind))begin(this,id,"1".equals(data.get("video")),age,data.get("caller"));
 }
}

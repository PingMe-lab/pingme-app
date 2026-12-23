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
 static void reconcile(Context c,boolean messagesRead,boolean callsRead,long inboxAt,long roomsAt){
   NotificationManager manager=Main.nm(c);
   for(android.service.notification.StatusBarNotification n:manager.getActiveNotifications()){
     int id=n.getId();
     if(id==CHECK){manager.cancel(CHECK);continue;}
     if(id!=MISSED&&id!=MESSAGES)continue;
     String kind=n.getNotification().extras.getString("pm_kind","");
     long synced="message".equals(kind)||id==MISSED?inboxAt:"group".equals(kind)?roomsAt:Math.min(inboxAt,roomsAt);
     if(synced>=n.getPostTime()&&(id==MISSED?callsRead:messagesRead))manager.cancel(id);
   }
 }
 static final String SPOKEN="pingme_messages_1";
 static String messageChannel(Context c,String tone){
   NotificationManager nm=Main.nm(c);
   nm.createNotificationChannel(new NotificationChannel("updates","Pesan dan riwayat",NotificationManager.IMPORTANCE_DEFAULT));
   NotificationChannel old=nm.getNotificationChannel("updates");
   if(old==null||old.getImportance()==NotificationManager.IMPORTANCE_NONE)return null;
   NotificationChannel prior=nm.getNotificationChannel(SPOKEN);
   if("silent".equals(tone)){
     if(prior!=null&&prior.getImportance()==NotificationManager.IMPORTANCE_NONE)return null;
     NotificationChannel quiet=new NotificationChannel("pingme_quiet","Pesan hening",NotificationManager.IMPORTANCE_LOW);
     quiet.setSound(null,null);nm.createNotificationChannel(quiet);return "pingme_quiet";
   }
   if(!"pingme".equals(tone))return "updates";
   if(prior!=null)return SPOKEN;
   if(old.getSound()==null||old.getImportance()<NotificationManager.IMPORTANCE_DEFAULT||
     (Build.VERSION.SDK_INT>=30&&old.hasUserSetSound()))return "updates";
   NotificationChannel ch=new NotificationChannel(SPOKEN,"Pesan PingMe",NotificationManager.IMPORTANCE_DEFAULT);
   ch.setSound(android.net.Uri.parse("android.resource://"+c.getPackageName()+"/raw/pingme"),
     new android.media.AudioAttributes.Builder().setUsage(android.media.AudioAttributes.USAGE_NOTIFICATION)
       .setContentType(android.media.AudioAttributes.CONTENT_TYPE_SONIFICATION).build());
   nm.createNotificationChannel(ch);
   return SPOKEN;
 }
 void notice(String label,String kind){
   NotificationManager nm=Main.nm(this);
   if(!nm.areNotificationsEnabled())return;
   boolean test="test".equals(kind);
   if(!test&&!"missed".equals(kind)&&SystemClock.elapsedRealtime()<visibleUntil)return;
   String channel=messageChannel(this,"missed".equals(kind)?"system":getSharedPreferences("cloud",0).getString("message_tone","pingme"));
   if(channel==null)return;
   Bundle detail=new Bundle();detail.putString("pm_kind",kind);
   nm.notify("missed".equals(kind)?MISSED:"test".equals(kind)?CHECK:MESSAGES,new Notification.Builder(this,channel).addExtras(detail)
     .setSmallIcon(android.R.drawable.sym_action_chat).setContentTitle("PingMe").setContentText(label)
     .setVisibility(Notification.VISIBILITY_PRIVATE).setAutoCancel(true)
     .setContentIntent(PendingIntent.getActivity(this,33,new Intent(this,Main.class).setAction("open"),Main.FLAGS)).build());
 }
 public void onMessageReceived(RemoteMessage message){
   Map<String,String> data=message.getData();
   String id=data.get("id"),binding=getSharedPreferences("cloud",0).getString("binding","");
   if(binding.isEmpty()||!binding.equals(data.get("binding")))return;
   String kind=data.get("kind");
   if("message".equals(kind)||"group".equals(kind)||"test".equals(kind)){
     notice("test".equals(kind)?"Tes notifikasi berhasil":"Pesan baru",kind);return;
   }
   if(id==null||!id.matches("[a-f0-9-]{36}"))return;
   if("missed".equals(data.get("kind"))){
     end(this,id);
     getSharedPreferences("cloud",0).edit().putString("ended",id).apply();
     notice("Panggilan tak terjawab",kind);return;
   }
   long age=System.currentTimeMillis()-message.getSentTime();
   if("ring".equals(kind))begin(this,id,"1".equals(data.get("video")),age,data.get("caller"));
 }
}

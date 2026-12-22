package id.pingme.app;
import android.app.*;
import android.content.Context;
import android.content.*;
import android.os.*;
import com.google.firebase.messaging.*;
import java.util.*;
public class Cloud extends FirebaseMessagingService {
 static volatile String registration="",current="";
 static volatile long expires;
 static void token(String t){registration=t;}
 public void onNewToken(String t){token(t);}
 static boolean live(String id){return !current.isEmpty()&&current.equals(id)&&SystemClock.elapsedRealtime()<expires;}
 // FCM and the WebView can report the same call in either order.
 static synchronized boolean begin(Context c,String id,boolean video,long age){
   if(id==null||!id.matches("[a-f0-9-]{36}")||age< -10000||age>=35000)return false;
   if(live(id))return true;
   if(id.equals(c.getSharedPreferences("cloud",0).getString("ended","")))return false;
   if(live(current))return false;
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
     current=id;expires=until;scheduleEnd(c.getApplicationContext(),id);return true;
   }
   return false;
 }
 static synchronized boolean take(Context c,String id){
   if(!resumeNotification(c,id))return false;
   end(c,id);return true;
 }
 void notice(String label){
   NotificationManager nm=Main.nm(this);
   if(!nm.areNotificationsEnabled())return;
   nm.createNotificationChannel(new NotificationChannel("updates","Pesan dan riwayat",NotificationManager.IMPORTANCE_DEFAULT));
   nm.notify(label.startsWith("Panggilan")?301:302,new Notification.Builder(this,"updates")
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
     notice("test".equals(kind)?"Tes notifikasi berhasil":"Pesan baru");return;
   }
   if(id==null||!id.matches("[a-f0-9-]{36}"))return;
   if("missed".equals(data.get("kind"))){
     end(this,id);
     getSharedPreferences("cloud",0).edit().putString("ended",id).apply();
     notice("Panggilan tak terjawab");return;
   }
   long age=System.currentTimeMillis()-message.getSentTime();
   if("ring".equals(kind))begin(this,id,"1".equals(data.get("video")),age);
 }
}

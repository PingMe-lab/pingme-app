package id.pingme.app;
import android.app.*;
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
     if(live(id)){current="";Main.nm(this).cancel(Main.LIVE);}
     getSharedPreferences("cloud",0).edit().putString("ended",id).apply();
     notice("Panggilan tak terjawab");return;
   }
   long age=System.currentTimeMillis()-message.getSentTime();
   if(!"ring".equals(data.get("kind"))||age< -10000||age>=35000||live(id)||id.equals(getSharedPreferences("cloud",0).getString("ended","")))return;
   Main m=Main.instance;
   if(m!=null&&id.equals(m.last))return;
   current=id;expires=SystemClock.elapsedRealtime()+35000-Math.max(0,age);
   if(!Main.ring(this,id,"1".equals(data.get("video"))))current="";
   new Handler(Looper.getMainLooper()).postDelayed(()->{
     if(id.equals(current)&&!live(id)){current="";Main.nm(this).cancel(Main.LIVE);}
   },Math.max(1,expires-SystemClock.elapsedRealtime()+50));
 }
}

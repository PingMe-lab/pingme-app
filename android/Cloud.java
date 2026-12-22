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
 public void onMessageReceived(RemoteMessage message){
   Map<String,String> data=message.getData();
   String id=data.get("id"),binding=getSharedPreferences("cloud",0).getString("binding","");
   if(binding.isEmpty()||!binding.equals(data.get("binding"))||id==null||!id.matches("[a-f0-9-]{36}"))return;
   if("missed".equals(data.get("kind"))){
     if(live(id)){current="";Main.nm(this).cancel(Main.LIVE);}return;
   }
   long age=System.currentTimeMillis()-message.getSentTime();
   if(!"ring".equals(data.get("kind"))||age< -10000||age>=35000||live(id))return;
   Main m=Main.instance;
   if(m!=null&&id.equals(m.last))return;
   current=id;expires=SystemClock.elapsedRealtime()+35000-Math.max(0,age);
   if(!Main.ring(this,id,"1".equals(data.get("video"))))current="";
   new Handler(Looper.getMainLooper()).postDelayed(()->{
     if(id.equals(current)&&!live(id)){current="";Main.nm(this).cancel(Main.LIVE);}
   },Math.max(1,expires-SystemClock.elapsedRealtime()+50));
 }
}

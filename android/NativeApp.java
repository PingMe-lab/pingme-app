package id.pingme.app;
import android.app.Application;
import com.google.firebase.*;
import com.google.firebase.messaging.FirebaseMessaging;
import org.json.JSONObject;
import java.net.*;
import java.io.*;

public class NativeApp extends Application {
 static volatile boolean ready;
 public void onCreate(){
   super.onCreate();
   String saved=getSharedPreferences("cloud",0).getString("config","");
   if(!saved.isEmpty())init(saved);
 }
 synchronized void init(String data){
   if(ready)return;
   try{
     JSONObject j=new JSONObject(data);
     String sender=j.getString("sender"),app=j.getString("app"),project=j.getString("project"),key=j.getString("key");
     if(!sender.matches("[0-9]{5,20}")||!app.matches("1:"+sender+":android:[0-9a-f]+")||!project.matches("[a-z0-9-]{5,40}")||!key.matches("AIza[A-Za-z0-9_-]{35}"))return;
     FirebaseApp.initializeApp(this,new FirebaseOptions.Builder().setApplicationId(app).setGcmSenderId(sender).setProjectId(project).setApiKey(key).build());
     ready=true;
     getSharedPreferences("cloud",0).edit().putString("config",data).apply();
   }catch(Exception ignored){}
 }
 void connect(){
   new Thread(()->{
     if(!ready)try{
       HttpURLConnection c=(HttpURLConnection)new URL(Main.URL+"api/ring?android=1").openConnection();
       c.setInstanceFollowRedirects(false);c.setConnectTimeout(5000);c.setReadTimeout(5000);
       try(BufferedReader in=new BufferedReader(new InputStreamReader(c.getInputStream()))){
         String line=in.readLine();if(line!=null&&line.length()<2000)init(line);
       }finally{c.disconnect();}
     }catch(Exception ignored){}
     if(ready)FirebaseMessaging.getInstance().getToken().addOnSuccessListener(Cloud::token);
   }).start();
 }
}

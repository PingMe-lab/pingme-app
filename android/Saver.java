package id.pingme.app;
import android.app.*;
import android.media.*;
import android.content.*;
import android.net.Uri;
import android.util.Base64;
import android.webkit.*;
import android.widget.Toast;
import java.io.*;
import java.util.concurrent.*;
import org.json.JSONObject;

final class Saver {
  final Main activity;
  final ExecutorService io=Executors.newSingleThreadExecutor();
  WebMessagePort port;
  boolean waiting;
  long left;
  OutputStream stream; // only accessed by the single worker
  Saver(Main owner){activity=owner;}
  void attach(WebView view){
    if(port!=null||waiting||!activity.ok())return;
    try(InputStream in=activity.getAssets().open("save.js");java.util.Scanner text=new java.util.Scanner(in,"UTF-8")){
      view.evaluateJavascript(text.useDelimiter("\\A").next(),ignored->{
        if(!activity.ok()||activity.web!=view||port!=null||waiting)return;
        WebMessagePort[] pair=view.createWebMessageChannel();
        port=pair[0];
        port.setWebMessageCallback(new WebMessagePort.WebMessageCallback(){
          public void onMessage(WebMessagePort p,WebMessage m){
            if(port!=p||!activity.ok()||m.getData()==null)return;
            receive(p,m.getData());
          }
        });
        view.postWebMessage(new WebMessage("pingme-file-v1",new WebMessagePort[]{pair[1]}),Uri.parse(Main.URL));
      });
    }catch(Exception e){toast("Fitur simpan belum siap. Buka kembali PingMe.");}
  }
  void toast(String s){Toast.makeText(activity,s,Toast.LENGTH_LONG).show();}
  void tell(String message){if(port!=null)port.postMessage(new WebMessage(message));}
  boolean requested;
  final Runnable stalled=()->finish("Waktu simpan habis. Coba unduh lagi.");
  void ask(){
    requested=true;
    activity.timer.removeCallbacks(stalled);
    activity.timer.postDelayed(stalled,30000);
    tell("next");
  }
  void share(WebMessagePort p,JSONObject ad)throws Exception {
    String text=ad.getString("text"),target=ad.optString("target"),image=ad.optString("image");
    if(text.length()>4096||!text.matches("(?s).*\\nhttps://pingme-app\\.vercel\\.app/api/iklan\\?id=[a-f0-9-]{36}"))throw new IOException();
    String pkg="WhatsApp".equals(target)?"com.whatsapp":"Facebook".equals(target)?"com.facebook.katana":"Telegram".equals(target)?"org.telegram.messenger":null;
    io.execute(()->{
      try{
        Intent out=new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT,text);
        if(!image.isEmpty()){
          String type=image.startsWith("data:image/jpeg;base64,")?"jpeg":image.startsWith("data:image/png;base64,")?"png":image.startsWith("data:image/webp;base64,")?"webp":null;
          if(type==null||image.length()>160000)throw new IOException();
          byte[] bytes=Base64.decode(image.substring(image.indexOf(',')+1),Base64.DEFAULT);
          android.graphics.BitmapFactory.Options o=new android.graphics.BitmapFactory.Options();
          o.inJustDecodeBounds=true;
          android.graphics.BitmapFactory.decodeByteArray(bytes,0,bytes.length,o);
          if(o.outWidth<1||o.outHeight<1||!("image/"+type).equals(o.outMimeType))throw new IOException();
          File folder=new File(activity.getCacheDir(),"product-shares");
          if(!folder.isDirectory()&&!folder.mkdirs())throw new IOException();
          File[] prior=folder.listFiles();
          if(prior!=null)for(File old:prior)if(old.lastModified()<System.currentTimeMillis()-86400000L)old.delete();
          File file=File.createTempFile("PingMe-","."+type,folder);
          try(FileOutputStream f=new FileOutputStream(file)){f.write(bytes);}
          Uri uri=androidx.core.content.FileProvider.getUriForFile(activity,"id.pingme.app.products",file);
          out.setType(o.outMimeType).putExtra(Intent.EXTRA_STREAM,uri);
          out.setClipData(ClipData.newUri(activity.getContentResolver(),"Foto produk",uri));
          out.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        }
        activity.runOnUiThread(()->{
          if(port!=p||!activity.ok()||!activity.visible)return;
          try{
            if(pkg!=null){
              try{activity.startActivity(new Intent(out).setPackage(pkg));return;}
              catch(ActivityNotFoundException missing){toast("Pilih aplikasi lain untuk berbagi.");}
            }
            activity.startActivity(Intent.createChooser(out,"Bagikan iklan"));
          }catch(Exception e){toast("Tidak dapat membuka aplikasi berbagi.");}
        });
      }catch(Exception e){activity.runOnUiThread(()->toast("Foto tidak dapat dibagikan. Coba lagi."));}
    });
  }
  private AudioManager audio;
  private boolean previousSpeaker,forced;
  private int previousMode,previousVolume;
  private final Runnable reportRoute=()->{
    if(audio==null||port==null)return;
    try{
      String route=audio.isSpeakerphoneOn()?"speaker":"ear";
      if(android.os.Build.VERSION.SDK_INT>=31){
        AudioDeviceInfo device=audio.getCommunicationDevice();
        route=device==null?"system":device.getType()==AudioDeviceInfo.TYPE_BUILTIN_SPEAKER?"speaker":
          device.getType()==AudioDeviceInfo.TYPE_BUILTIN_EARPIECE?"ear":"headset";
      }else if(audio.isBluetoothScoOn()||audio.isWiredHeadsetOn())route="headset";
      tell("audio:"+route);
    }catch(Exception ignored){}
  };
  void endAudio(){
    activity.timer.removeCallbacks(reportRoute);
    AudioManager a=audio;audio=null;
    if(a==null)return;
    try{
      if(android.os.Build.VERSION.SDK_INT>=31){if(forced)a.clearCommunicationDevice();}
      else if(forced)a.setSpeakerphoneOn(previousSpeaker);
    }catch(Exception ignored){}
    forced=false;
    try{if(a.getMode()==AudioManager.MODE_IN_COMMUNICATION&&previousMode!=AudioManager.MODE_IN_COMMUNICATION)a.setMode(previousMode);}catch(Exception ignored){}
    activity.setVolumeControlStream(previousVolume);
  }
  void routeAudio(String request){
    if("stop".equals(request)){endAudio();return;}
    if("check".equals(request)){reportRoute.run();return;}
    if(!request.matches("voice|video|ear|speaker|system"))return;
    try{
      boolean start=request.equals("voice")||request.equals("video");
      if(audio==null){
        if(!start||activity.checkSelfPermission(android.Manifest.permission.RECORD_AUDIO)!=android.content.pm.PackageManager.PERMISSION_GRANTED)return;
        AudioManager a=activity.getSystemService(AudioManager.class);
        int mode=a.getMode();
        if(mode!=AudioManager.MODE_NORMAL&&mode!=AudioManager.MODE_IN_COMMUNICATION){tell("audio:system");return;}
        previousMode=mode;previousSpeaker=a.isSpeakerphoneOn();previousVolume=activity.getVolumeControlStream();
        audio=a;
        if(mode!=AudioManager.MODE_IN_COMMUNICATION)a.setMode(AudioManager.MODE_IN_COMMUNICATION);
        activity.setVolumeControlStream(AudioManager.STREAM_VOICE_CALL);
      }
      boolean loud=request.equals("speaker")||request.equals("video");
      boolean system=request.equals("system");
      if(android.os.Build.VERSION.SDK_INT>=31){
        AudioDeviceInfo current=audio.getCommunicationDevice();
        if(start&&current!=null&&current.getType()!=AudioDeviceInfo.TYPE_BUILTIN_EARPIECE&&current.getType()!=AudioDeviceInfo.TYPE_BUILTIN_SPEAKER){
          reportRoute.run();return;
        }
        if(system){
          if(forced)audio.clearCommunicationDevice();
          forced=false;
        }else{
          int type=loud?AudioDeviceInfo.TYPE_BUILTIN_SPEAKER:AudioDeviceInfo.TYPE_BUILTIN_EARPIECE;
          AudioDeviceInfo target=null;
          for(AudioDeviceInfo d:audio.getAvailableCommunicationDevices())if(d.getType()==type){target=d;break;}
          if(target==null||!audio.setCommunicationDevice(target)){
            tell("audio:unavailable");reportRoute.run();return;
          }
          forced=true;
        }
      }else if(!start||(!audio.isBluetoothScoOn()&&!audio.isWiredHeadsetOn())){
        audio.setSpeakerphoneOn(system?previousSpeaker:loud);forced=true;
      }
      activity.timer.removeCallbacks(reportRoute);
      activity.timer.postDelayed(reportRoute,450);
    }catch(Exception e){endAudio();tell("audio:unavailable");}
  }
  void receive(WebMessagePort p,String data){
    if(data.startsWith("audio:")){routeAudio(data.substring(6));return;}
    if(data.startsWith("jaga:")){
      String[] parts=data.split(":");
      if(parts.length==3&&"stop".equals(parts[1])&&parts[2].equals(activity.liveId))activity.finishLive();
      if(parts.length==4&&"start".equals(parts[1])&&parts[3].matches("15|60|480"))activity.startLive(parts[2],Integer.parseInt(parts[3]));
      return;
    }
    if(data.startsWith("update:")){Updater.request(activity,data.substring(7));return;}
    if(data.startsWith("product:")){
      try{
        if(data.length()>170000||!activity.visible||waiting||left!=0)throw new IOException();
        share(p,new JSONObject(data.substring(8)));
      }catch(Exception e){toast("Iklan tidak dapat dibagikan.");}
      return;
    }
    try{
      if(data.startsWith("save:")&&left==0&&!waiting){
        JSONObject item=new JSONObject(data.substring(5));
        long n=item.getLong("size");
        if(n<1||n>48L*1024*1024)throw new IOException();
        String name=item.getString("name").replaceAll("[/\\\\\\p{Cntrl}\\p{Cf}]","_").trim();
        if(name.isEmpty()||name.startsWith(".")||name.length()>240)name="PingMe-berkas";
        left=n;waiting=true;
        activity.startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT)
          .addCategory(Intent.CATEGORY_OPENABLE).setType("application/octet-stream").putExtra(Intent.EXTRA_TITLE,name),6);
      }else if(requested&&left>0){
        requested=false;
        if(!data.startsWith("data:")||data.length()>131077)throw new IOException();
        byte[] bytes=Base64.decode(data.substring(5),Base64.NO_WRAP);
        if(bytes.length!=Math.min(98304L,left))throw new IOException();
        left-=bytes.length;
        boolean last=left==0;
        io.execute(()->{
          try{
            stream.write(bytes);
            if(last){stream.close();stream=null;}
            activity.timer.post(()->{if(p==port){if(last)finish("Berkas berhasil disimpan.");else ask();}});
          }catch(Exception e){failed(p);}
        });
      }
    }catch(Exception e){waiting=false;finish("Tidak dapat menyimpan berkas. Periksa ruang dan pilih folder lain.");}
  }
  void result(Uri uri){
    if(!waiting)return;
    waiting=false;
    if(port==null){if(activity.ok())attach(activity.web);toast("Halaman berubah. Ketuk Unduh lagi.");return;}
    if(uri==null||!"content".equals(uri.getScheme())||!activity.ok()){finish("Penyimpanan dibatalkan.");return;}
    WebMessagePort p=port;
    io.execute(()->{
      try{
        stream=activity.getContentResolver().openOutputStream(uri,"wt");
        if(stream==null)throw new IOException();
        activity.timer.post(()->{if(p==port)ask();});
      }catch(Exception e){failed(p);}
    });
  }
  void failed(WebMessagePort p){activity.timer.post(()->{if(p==port)finish("Gagal menyimpan. Periksa ruang dan coba lagi.");});}
  void finish(String message){
    activity.timer.removeCallbacks(stalled);
    left=0;requested=false;
    io.execute(()->{if(stream!=null){try{stream.close();}catch(IOException ignored){}stream=null;}});
    if(message!=null){tell("end");toast(message);}
  }
  void detach(){
    endAudio();
    activity.finishLive();
    if(port!=null){port.close();port=null;finish(null);}
  }
  void destroy(){detach();io.shutdown();}
}

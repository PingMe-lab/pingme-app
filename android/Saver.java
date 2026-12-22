package id.pingme.app;
import android.app.*;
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
  void receive(WebMessagePort p,String data){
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
    if(port!=null){port.close();port=null;finish(null);}
  }
  void destroy(){detach();io.shutdown();}
}

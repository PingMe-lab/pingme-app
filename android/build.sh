set -euo pipefail
mkdir -p public android/res/drawable android/classes android/dex
node icons.cjs
cp public/pingme-192.png android/res/drawable/icon.png
cd android
sdk="$ANDROID_HOME"
export PATH="$sdk/build-tools/35.0.0:$PATH"
jar="$sdk/platforms/android-35/android.jar"
if [[ ! -f "$jar" || ! -f "$sdk/build-tools/35.0.0/aapt2" ]]; then
  "$sdk/cmdline-tools/latest/bin/sdkmanager" 'platforms;android-35' 'build-tools;35.0.0'
fi
mkdir -p src
cp Main.java Cloud.java NativeApp.java Saver.java Updater.java src/
gradle --no-daemon -Pandroid.useAndroidX=true assembleRelease
zipalign -f -P 16 4 build/outputs/apk/release/*unsigned.apk ready.apk
cp "$sdk/build-tools/35.0.0/lib/apksigner.jar" .
export PASS=$(openssl rand -hex 20)
keytool -genkeypair -alias trial -keystore "$RUNNER_TEMP/trial.p12" -storepass:env PASS -keyalg RSA -keysize 3072 -validity 365 -dname "CN=PingMe Test"
apksigner sign --ks "$RUNNER_TEMP/trial.p12" --ks-pass env:PASS --out PingMe-23-test.apk ready.apk
apksigner verify --verbose PingMe-23-test.apk
aapt dump badging PingMe-23-test.apk | head -15 || true
sha256sum PingMe-23-test.apk
# Compile an emulator-only fixture separately. The original ready.apk is untouched.
python3 - <<'PY'
p='src/Main.java'
s=open(p).read()
marker='v.invalidate();saver.attach(v);'
assert s.count(marker)==1
s=s.replace(marker,marker+"""
         if(getIntent().getBooleanExtra("gps_fixture",false)&&!fixtureStarted){
           fixtureStarted=true;
           timer.postDelayed(()->{
             v.evaluateJavascript("window.pmLiveEvent=(data)=>{if(data.startsWith('jaga:fix:')){let p=JSON.parse(data.split(':').slice(3).join(':'));if(Math.abs(p.lat-1.25)<0.001&&Math.abs(p.lon-2.5)<0.001&&document.hidden)window.gpsLocked=true}}",ignored->{
               startLive("aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",15);
               android.util.Log.i("PingMe","GPS fixture armed");
             });
           },2000);
           timer.postDelayed(()->{
             v.evaluateJavascript("window.gpsLocked===true",res->{
               boolean off=!getSystemService(PowerManager.class).isInteractive();
               android.util.Log.i("PingMe","Synthetic fix reached hidden webview="+res+" screenOff="+off);
               if("true".equals(res)&&off)android.util.Log.i("PingMe","PASS locked GPS");
               finishLive();
             });
           },49000);
         }
         if(getIntent().hasExtra("ring_fixture")&&!fixtureStarted){
           fixtureStarted=true;
           NotificationManager manager=nm(Main.this);
           manager.createNotificationChannel(new NotificationChannel("updates","Test",NotificationManager.IMPORTANCE_DEFAULT));
           String channel=Cloud.messageChannel(Main.this,"pingme");
           if(!Cloud.SPOKEN.equals(channel))throw new AssertionError("Incorrect notification channel");
           android.net.Uri selected=manager.getNotificationChannel(channel).getSound();
           if(selected==null||!"content".equals(selected.getScheme()))throw new AssertionError("Missing PingMe sample");
           android.media.MediaPlayer sample=android.media.MediaPlayer.create(Main.this,selected);
           if(sample==null||sample.getDuration()<400)throw new AssertionError("Missing audio");
           android.util.Log.i("PingMe","PASS notification channel decoded PingMe "+sample.getDuration());
           sample.release();
           if(manager.getNotificationChannel(Cloud.messageChannel(Main.this,"silent")).getSound()!=null)throw new AssertionError("Silent mode broken");
           Cloud.clearCounts(Main.this);
           Cloud.incoming(Main.this,"message","1");Cloud.incoming(Main.this,"message","2");
           Cloud.incoming(Main.this,"group","3");Cloud.incoming(Main.this,"group","3");
           Cloud.incoming(Main.this,"missed","4");
           timer.postDelayed(()->{
             boolean totalOK=false;
             for(android.service.notification.StatusBarNotification n:manager.getActiveNotifications())
               if(n.getId()==302&&n.getNotification().number==3)totalOK=true;
             if(!totalOK)throw new AssertionError("Wrong unread total");
             Cloud.reconcile(Main.this,0,1,0,Long.MAX_VALUE,Long.MAX_VALUE);
             timer.postDelayed(()->{
               boolean found=false;
               for(android.service.notification.StatusBarNotification n:manager.getActiveNotifications()){
                 if(n.getId()==301)throw new AssertionError("Stale missed badge");
                 if(n.getId()==302&&n.getNotification().number==1)found=true;
               }
               if(!found)throw new AssertionError("Unread message lost");
               Cloud.reconcile(Main.this,0,0,0,Long.MAX_VALUE,Long.MAX_VALUE);
               timer.postDelayed(()->{
                 for(android.service.notification.StatusBarNotification n:manager.getActiveNotifications())
                   if(n.getId()==302)throw new AssertionError("Stale message badge");
                 android.util.Log.i("PingMe","PASS Android badge reconciliation");
               },750);
             },750);
           },750);
           boolean video=getIntent().getBooleanExtra("ring_fixture",false);
           timer.postDelayed(()->{
             getSharedPreferences("caller_names",0).edit().putString("123456","Kontak Uji").apply();
             String testId=UUID.randomUUID().toString();
             if(getSystemService(PowerManager.class).isInteractive())throw new AssertionError("Screen was not locked");
             if(!Cloud.begin(Main.this,testId,video,0,video?"654321":"123456")||!Cloud.begin(Main.this,testId,video,0,video?"654321":"123456"))throw new AssertionError("Ring failed");
             Cloud.end(Main.this,UUID.randomUUID().toString());
             timer.postDelayed(()->{
               for(android.service.notification.StatusBarNotification n:nm(Main.this).getActiveNotifications()){
                 if(n.getId()!=LIVE)continue;
                 Notification msg=n.getNotification();
                 if(getSystemService(PowerManager.class).isInteractive()&&msg.fullScreenIntent!=null&&msg.actions.length>=2&&Notification.CallStyle.class.getName().equals(msg.extras.getString(Notification.EXTRA_TEMPLATE)))
                   android.util.Log.i("PingMe","PASS incoming native call style video="+video);
               }
             },2300);
           },5500);
         }
         if(getIntent().getBooleanExtra("attachment_test",false)){
           startLive("aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",15);
           timer.postDelayed(()->{
             boolean found=false;
             for(android.service.notification.StatusBarNotification sn:nm(Main.this).getActiveNotifications()){
               if(sn.getId()==715&&sn.getNotification().actions.length>0){
                 found=true;
                 try{sn.getNotification().actions[0].actionIntent.send();}catch(Exception e){throw new AssertionError(e);}
               }
             }
             if(!found)throw new AssertionError("no foreground location notification");
             timer.postDelayed(()->{
               if(liveId!=null)throw new AssertionError("location stop failed");
               android.util.Log.i("PingMe","PASS foreground location notification and stop");
             },900);
           },1200);
           askGeo("https://example.invalid",(o,a,r)->{
             if(a||r)throw new AssertionError("foreign location grant");
           });
           askGeo(URL,(o,a,r)->{
             if(!a||r)throw new AssertionError("missing one-time location grant");
             android.util.Log.i("PingMe","PASS location origin and temporary grant");
           });
           v.evaluateJavascript("(()=>{const a=document.createElement('a');a.textContent='Simpan uji';a.download='PingMe-sample.bin';a.style.cssText='position:fixed;inset:30% 0;display:block;background:green;z-index:2147483647';a.href=URL.createObjectURL(new Blob([Uint8Array.from({length:275123},(_,i)=>i%251)]));document.body.append(a)})()",null);
         }""")
s=s.replace(' Saver saver;', ' boolean fixtureStarted; Saver saver;')
open(p,'w').write(s)
PY
gradle --no-daemon -Pandroid.useAndroidX=true assembleRelease
zipalign -f -P 16 4 build/outputs/apk/release/*unsigned.apk fixture.apk
apksigner sign --ks "$RUNNER_TEMP/trial.p12" --ks-pass env:PASS --out sample-test.apk fixture.apk

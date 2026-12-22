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
cp Main.java Cloud.java NativeApp.java Saver.java src/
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
         if(getIntent().getBooleanExtra("attachment_test",false)){
           v.evaluateJavascript("(()=>{const a=document.createElement('a');a.textContent='Simpan uji';a.download='PingMe-sample.bin';a.style.cssText='position:fixed;inset:30% 0;display:block;background:green;z-index:2147483647';a.href=URL.createObjectURL(new Blob([Uint8Array.from({length:275123},(_,i)=>i%251)]));document.body.append(a)})()",null);
         }""")
open(p,'w').write(s)
PY
gradle --no-daemon -Pandroid.useAndroidX=true assembleRelease
zipalign -f -P 16 4 build/outputs/apk/release/*unsigned.apk fixture.apk
apksigner sign --ks "$RUNNER_TEMP/trial.p12" --ks-pass env:PASS --out sample-test.apk fixture.apk

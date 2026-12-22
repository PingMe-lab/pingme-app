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
aapt2 compile --dir res -o res.zip
aapt2 link -I "$jar" --manifest AndroidManifest.xml --min-sdk-version 28 --target-sdk-version 35 -o raw.apk res.zip
javac -encoding UTF-8 -source 8 -target 8 -classpath "$jar" -d classes Main.java
d8 --lib "$jar" --min-api 28 --output dex classes/id/pingme/app/*.class
zip -qj raw.apk dex/classes.dex
zipalign -f 4 raw.apk ready.apk
cp "$sdk/build-tools/35.0.0/lib/apksigner.jar" .
export PASS=$(openssl rand -hex 20)
keytool -genkeypair -alias trial -keystore "$RUNNER_TEMP/trial.p12" -storepass:env PASS -keyalg RSA -keysize 3072 -validity 365 -dname "CN=PingMe Test"
apksigner sign --ks "$RUNNER_TEMP/trial.p12" --ks-pass env:PASS --out PingMe-23-test.apk ready.apk
apksigner verify --verbose PingMe-23-test.apk
aapt dump badging PingMe-23-test.apk | head -15 || true
sha256sum PingMe-23-test.apk

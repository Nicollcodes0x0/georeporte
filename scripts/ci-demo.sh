#!/usr/bin/env bash
# Se ejecuta en GitHub Actions con el emulador encendido: instala la app, graba la pantalla
# mientras Appium recorre la demo y guarda video, capturas y registros en reportes/.
set -u
mkdir -p reportes/capturas reportes/video
APK=android/app/build/outputs/apk/debug/app-debug.apk

adb shell settings put global hide_error_dialogs 1 || true
adb shell input keyevent 82 || true
sleep 10

cat > reportes/dispositivo.json <<JSON
{
  "android": "$(adb shell getprop ro.build.version.release | tr -d '\r')",
  "api": "$(adb shell getprop ro.build.version.sdk | tr -d '\r')",
  "modelo": "$(adb shell getprop ro.product.model | tr -d '\r')",
  "pantalla": "$(adb shell wm size | sed 's/.*: //' | tr -d '\r')",
  "webview": "$(adb shell dumpsys package com.google.android.webview | grep -m1 versionName | sed 's/.*versionName=//' | tr -d '\r')"
}
JSON
cat reportes/dispositivo.json

adb install -r "$APK"

# ¿Responde la API REST externa? (queda en el registro)
node scripts/sembrar-api.mjs || true
API_URL=$(grep -oE "reportes: '[^']+'" src/environments/environment.prod.ts | sed "s/reportes: '//; s/'$//")
curl -s -o /dev/null -w "API reportes ($API_URL): HTTP %{http_code} en %{time_total}s\n" "$API_URL" | tee reportes/api.txt

# Grabación de pantalla en tramos (screenrecord graba como máximo 3 minutos por archivo).
grabar() {
  local n=0
  while [ -f reportes/.grabando ]; do
    n=$((n + 1))
    adb shell screenrecord --size 720x1560 --bit-rate 5000000 --time-limit 170 "/sdcard/demo-$(printf %02d $n).mp4" || true
  done
}
touch reportes/.grabando
date +%s%3N > reportes/inicio-video.txt
grabar &
GRABADOR=$!
sleep 2

adb logcat -c
adb logcat -v time > reportes/logcat-completo.txt &
LOGCAT=$!

DISPOSITIVO=emulator-5554 NODE_NO_WARNINGS=1 node --experimental-vm-modules node_modules/jest/bin/jest.js \
  --config appium/jest.config.cjs --json --outputFile=reportes/appium.json
RESULTADO=$?

rm -f reportes/.grabando
sleep 2
adb shell pkill -INT screenrecord || true
wait $GRABADOR 2>/dev/null
sleep 3
kill $LOGCAT 2>/dev/null

for f in $(adb shell ls /sdcard/ | tr -d '\r' | grep '^demo-.*\.mp4$'); do
  adb pull "/sdcard/$f" reportes/video/ || true
done
ls -la reportes/video
if ls reportes/video/*.mp4 >/dev/null 2>&1; then
  for f in reportes/video/demo-*.mp4; do echo "file '$(basename "$f")'"; done > reportes/video/lista.txt
  (cd reportes/video && ffmpeg -y -loglevel error -f concat -safe 0 -i lista.txt -c copy ../demo-georeporte.mp4) || true
fi
grep -E "GeoReporte|Capacitor/Console|AndroidRuntime|FATAL" reportes/logcat-completo.txt > reportes/logcat-app.txt || true
exit $RESULTADO

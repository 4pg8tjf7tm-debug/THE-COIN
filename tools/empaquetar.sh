#!/usr/bin/env bash
# Crea los ZIP de entrega en entrega/. Antes: npm run android:web y compilar el APK.
set -euo pipefail; cd "$(dirname "$0")/.."; V=$(node -p "require('./package.json').version"); rm -rf entrega; mkdir -p entrega
(cd dist && zip -qr9 ../entrega/The-Coin-web-lista-para-publicar.zip .)
zip -qr9 entrega/The-Coin-codigo-fuente.zip . -x 'node_modules/*' 'demo/*' 'dist/*' 'entrega/*' '.git/*' 'android/web/*' 'android/.gradle/*' 'android/build/*' 'android/app/build/*' 'android/.kotlin/*' 'android/local.properties' 'tests/e2e/capturas/*' 'tests/e2e/*.y4m' '.cmp/*' '*/__pycache__/*'
zip -qr9 entrega/The-Coin-android-proyecto.zip android -x 'android/.gradle/*' 'android/build/*' 'android/app/build/*' 'android/.kotlin/*' 'android/local.properties'
cp android/app/build/outputs/apk/release/app-release.apk entrega/The-Coin-$V.apk; ls -la entrega

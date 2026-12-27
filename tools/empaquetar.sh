#!/usr/bin/env bash
# ZIP con el código fuente de la versión web en entrega/. Ni teselas, ni claves, ni proyecto de Android.
set -euo pipefail; cd "$(dirname "$0")/.."; V=$(node -p "require('./package.json').version"); mkdir -p entrega; rm -f entrega/*
zip -qr9 "entrega/The-Coin-$V-codigo-web.zip" . -x 'node_modules/*' 'demo/*' 'dist/*' 'entrega/*' '.git/*' 'android/*' 'tests/e2e/capturas/*' 'tests/e2e/*.y4m' '.cmp/*' '*/__pycache__/*' '*.keystore' '*.jks' '.env*'; ls -la entrega

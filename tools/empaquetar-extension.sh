#!/usr/bin/env bash
# Arma el .zip de la extensión de Firefox con el mismo script de Tampermonkey.
# Uso: bash tools/empaquetar-extension.sh   →   dist/turbo-smart-<versión>.zip
set -euo pipefail
cd "$(dirname "$0")/.."
VERSION=$(grep -m1 '@version' smart-mejorado.user.js | awk '{print $3}')
# La versión del manifiesto sigue a la del script
sed -i -E "s/(\"version\": \")[^\"]+/\1${VERSION}/" extension/manifest.json
cp smart-mejorado.user.js extension/smart-mejorado.user.js
mkdir -p dist
rm -f "dist/turbo-smart-${VERSION}.zip"
(cd extension && zip -qr "../dist/turbo-smart-${VERSION}.zip" manifest.json smart-mejorado.user.js iconos)
echo "Listo: dist/turbo-smart-${VERSION}.zip"

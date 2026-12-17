#!/usr/bin/env bash
# Arma el .zip de la extensión de Firefox con el mismo script de Tampermonkey.
# Uso: bash tools/empaquetar-extension.sh   →   dist/turbo-smart-<versión>.zip
set -euo pipefail
cd "$(dirname "$0")/.."
VERSION=$(grep -m1 '@version' smart-mejorado.user.js | awk '{print $3}')
# La versión del manifiesto sigue a la del script
sed -i -E "s/(\"version\": \")[^\"]+/\1${VERSION}/" extension/manifest.json
cp smart-mejorado.user.js extension/smart-mejorado.user.js
# Para la tienda: sin las líneas de actualización de Tampermonkey (apuntan a GitHub y la extensión
# no se actualiza desde ahí) y sin Google Fonts (no hacemos peticiones a terceros: fuente del sistema).
sed -i -E '/^\/\/ @(updateURL|downloadURL)/d' extension/smart-mejorado.user.js
sed -i -E "s|^(  const FUENTE_CSS = ).*$|\\1'';   // extensión: sin Google Fonts|" extension/smart-mejorado.user.js
grep -q "const FUENTE_CSS = '';" extension/smart-mejorado.user.js || { echo "No pude quitar Google Fonts" >&2; exit 1; }
mkdir -p dist
rm -f "dist/turbo-smart-${VERSION}.zip"
(cd extension && zip -qr "../dist/turbo-smart-${VERSION}.zip" manifest.json smart-mejorado.user.js iconos)
echo "Listo: dist/turbo-smart-${VERSION}.zip"

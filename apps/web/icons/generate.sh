#!/bin/sh
# Régénère les PNG versionnés de apps/web/public à partir des sources de ce dossier.
# À lancer à la main après une modification des sources, puis committer les PNG.
# Prérequis :
# - rsvg-convert : `brew install librsvg` ;
# - Google Chrome, ou tout Chromium dont le binaire est donné par la variable CHROME.
set -eu

cd "$(dirname "$0")"
public=../public
chrome=${CHROME:-"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"}

rsvg-convert -w 180 -h 180 icon.svg -o "$public/apple-touch-icon.png"
rsvg-convert -w 192 -h 192 icon.svg -o "$public/icon-192.png"
rsvg-convert -w 512 -h 512 icon.svg -o "$public/icon-512.png"

# Le budget de temps virtuel laisse Inter Tight se charger avant la capture.
"$chrome" --headless --disable-gpu --hide-scrollbars --allow-file-access-from-files \
  --virtual-time-budget=2000 --window-size=1200,630 \
  --screenshot="$public/og-image.png" "file://$PWD/og-image.html"

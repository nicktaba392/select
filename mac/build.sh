#!/bin/bash
# Select V4 for a Mac: the same app as the Windows download, with a Mac window around it and the few files a Mac needs otherwise (over/).
# Run on GitHub's Mac (.github/workflows/mac.yml). Makes $W/Select V4.app, and with "dmg" as the second word, $W/Select-V4-Mac.dmg
#   build.sh v4.1.1 app | dmg
set -euo pipefail
TAG=$1; WHAT=${2:-app}; VERSION=${TAG#v}
ELECTRON=$(cat "$(dirname "$0")/electron.txt")
HERE=$(cd "$(dirname "$0")" && pwd)
W=${W:-$RUNNER_TEMP/select}; mkdir -p "$W"; cd "$W"
APP="$W/Select V4.app"
say() { printf '%4ds  %s\n' "$SECONDS" "$*"; }

if [ "$WHAT" = app ]; then
  say "the app from the Windows download, and the packager, side by side"
  ( gh release download "$TAG" -R "$GITHUB_REPOSITORY" -p Select-V4-Portable.zip --clobber
    unzip -q -o Select-V4-Portable.zip 'Select V4/resources/app/*'
    rm Select-V4-Portable.zip ) & A=$!
  ( mkdir -p tools; cd tools; echo '{"private":true}' > package.json
    PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 npm install --silent --no-audit --no-fund @electron/packager@18.4.4 playwright@1.63.0 ) & B=$!
  wait $A; wait $B
  say "Electron $ELECTRON for both kinds of Mac, as one"
  VERSION=$VERSION ELECTRON=$ELECTRON HERE="$HERE" node "$HERE/pack.mjs"
  rm -rf "$APP"; mv "out/Select V4-darwin-universal/Select V4.app" "$APP"
  # whose work the window is (Electron, Chromium), with it
  cp "out/Select V4-darwin-universal/"LICENSE* "$APP/Contents/Resources/"; ls "$APP/Contents/Resources" | grep LICENSE
  IN="$APP/Contents/Resources/app"
  rm -rf "$IN"; mv "Select V4/resources/app" "$IN"; rm -rf "Select V4"
  cp -R "$HERE/over/." "$IN/"
  xattr -cr "$APP"
  say "signed for itself (no company's name on it)"
  codesign --force --deep --sign - "$APP" 2>&1 | tail -2
  codesign --verify --deep --strict "$APP" && say "its seal holds"
  lipo -archs "$APP/Contents/MacOS/Select V4"
  /usr/libexec/PlistBuddy -c 'Print :LSMinimumSystemVersion' -c 'Print :CFBundleShortVersionString' -c 'Print :CFBundleIdentifier' "$APP/Contents/Info.plist"
  du -sh "$APP"
else
  say "the file to download"
  python3 -m venv v; v/bin/pip install -q dmgbuild==1.6.7
  tiffutil -cathidpicheck "$HERE/background.png" "$HERE/background@2x.png" -out background.tiff 2>/dev/null
  rm -f Select-V4-Mac.dmg
  APP="$APP" ICON="$HERE/over/mac/Select.icns" BACK="$W/background.tiff" v/bin/dmgbuild -s "$HERE/dmg.py" "Select V4" Select-V4-Mac.dmg
  hdiutil verify -quiet Select-V4-Mac.dmg && say "it reads well"
  shasum -a 256 Select-V4-Mac.dmg | tee Select-V4-Mac.dmg.sha256
  ls -l Select-V4-Mac.dmg; [ "$(stat -f %z Select-V4-Mac.dmg)" -lt 2147483648 ] || { echo "too large for a release"; exit 1; }
fi
say done

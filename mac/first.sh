#!/bin/bash
# The download opened as a person opens it: the window, the app put in Applications, marked as come from the internet, and what the Mac says the first time.
#   first.sh <Select-V4-Mac.dmg> <pictures> <name>
set -uo pipefail
DMG=$1; OUT=$2; N=$3; APP="/Applications/Select V4.app"; KEEPS="$HOME/Library/Application Support/Select V4"; mkdir -p "$OUT"
# nothing here may wait for ever: a question on the screen is answered by nobody
lim() { local s=$1; shift; "$@" & local p=$!; ( sleep "$s"; kill -9 "$p" 2>/dev/null ) >/dev/null 2>&1 & local k=$!; wait "$p" 2>/dev/null; local r=$?; kill "$k" 2>/dev/null; return $r; }
see() { lim 15 screencapture -x -t jpg "$OUT/$N-$1.jpg" 2>/dev/null || echo "     no picture of $1"; }
mark() { xattr -w com.apple.quarantine "0083;$(printf %x "$(date +%s)");Safari;$(uuidgen)" "$1"; }
ask() { lim 15 osascript "$@" 2>&1 | head -3; }
mark "$DMG"
lim 90 open "$DMG"; for i in $(seq 1 60); do [ -d "/Volumes/Select V4/Select V4.app" ] && break; sleep 1; done
sleep 6; see 1-window
rm -rf "$APP"; t=$SECONDS; ditto "/Volumes/Select V4/Select V4.app" "$APP"; echo "copied into Applications in $((SECONDS-t)) s"
mark "$APP"
codesign --verify --deep --strict "$APP" && echo "its seal holds after the copy"
spctl --assess --type execute -vv "$APP" 2>&1 | head -4
ask -e 'tell application "Finder" to close every window'
( lim 400 open "$APP" ) >/dev/null 2>&1 &
# first it is verified, with a bar that runs; then the question, which has buttons with words
v=$SECONDS; for i in $(seq 1 150); do sleep 2; [ "$i" = 3 ] && see 2-verifying; B=$(lim 15 osascript -e 'tell application "System Events" to tell process "CoreServicesUIAgent" to get name of every button of window 1' 2>/dev/null); case "$B" in *Done*|*OK*|*Trash*|*Bin*|*Cancel*) break;; esac; done
echo "verified for $((SECONDS-v)) s, then asked"; sleep 1; see 2-not-opened
echo "on the screen: $(ask -e 'tell application "System Events" to get {name, description} of every window of (every process whose name contains "CoreServicesUIAgent")')"
echo "its buttons: $(ask -e 'tell application "System Events" to tell process "CoreServicesUIAgent" to get name of every button of window 1')"
ask -e 'tell application "System Events" to tell process "CoreServicesUIAgent" to click button "Done" of window 1'; sleep 3
lim 15 open "x-apple.systempreferences:com.apple.settings.PrivacySecurity.extension?Security"; sleep 8; see 3-settings
echo "in Settings: $(lim 25 osascript -e 'tell application "System Events" to tell process "System Settings" to get value of every static text of every group of scroll area 1 of group 1 of group 2 of splitter group 1 of group 1 of window 1' 2>&1 | tr ',' '\n' | grep -iE "blocked|Select" | head -3)"
ask -e 'tell application "System Events" to key code 119'; sleep 2; see 3-settings-end
ask -e 'tell application "System Settings" to quit'
pkill -9 -f "Select V4.app/Contents/MacOS" 2>/dev/null; sleep 1
# allowed, as "Open Anyway" does, so that the rest can be tried
xattr -dr com.apple.quarantine "$APP"
lim 60 hdiutil detach "/Volumes/Select V4" -quiet
b=$(python3 -c 'import time;print(time.time())'); lim 60 open "$APP"
for i in $(seq 1 240); do curl -fs -m 1 http://127.0.0.1:9700/__select >/dev/null 2>&1 && break; sleep .25; done
curl -fs -m 2 http://127.0.0.1:9700/__select >/dev/null 2>&1 && python3 -c "import time;print('opened from Applications: its server answers after %.1f s' % (time.time()-$b))" || { echo "it did not open"; see 4-stopped; exit 1; }
sleep 8; see 4-open
ls "$KEEPS" | tr '\n' ' '; echo
q=$(python3 -c 'import time;print(time.time())'); ask -e 'quit app "Select V4"'; for i in $(seq 1 120); do pgrep -f "Select V4.app/Contents/MacOS" >/dev/null || break; sleep .25; done
python3 -c "import time;print('quitting took %.1f s' % (time.time()-$q))"
pgrep -fl "Select V4.app/Contents" && { echo "it did not quit"; exit 1; }
echo "asked to quit, it quits"
grep ' ! ' "$KEEPS/select.log" | head -5
exit 0

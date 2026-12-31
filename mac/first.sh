#!/bin/bash
# The download opened as a person opens it: the window, the app put in Applications, marked as come from the internet, and what the Mac says the first time.
#   first.sh <Select-V4-Mac.dmg> <pictures> <name>
set -uo pipefail
DMG=$1; OUT=$2; N=$3; mkdir -p "$OUT"
see() { screencapture -x -t jpg "$OUT/$N-$1.jpg" 2>/dev/null || echo "     no picture of $1"; }
mark() { xattr -w com.apple.quarantine "0083;$(printf %x "$(date +%s)");Safari;$(uuidgen)" "$1"; }
mark "$DMG"
open "$DMG"; for i in $(seq 1 60); do [ -d "/Volumes/Select V4/Select V4.app" ] && break; sleep 1; done
sleep 6; see 1-window
ls -la "/Volumes/Select V4"
rm -rf "/Applications/Select V4.app"
t=$SECONDS; ditto "/Volumes/Select V4/Select V4.app" "/Applications/Select V4.app"; echo "copied into Applications in $((SECONDS-t)) s"
mark "/Applications/Select V4.app"
codesign --verify --deep --strict "/Applications/Select V4.app" && echo "its seal holds after the copy"
spctl --assess --type execute -vv "/Applications/Select V4.app" 2>&1 | head -4
osascript -e 'tell application "Finder" to close every window' 2>/dev/null
open "/Applications/Select V4.app"; sleep 9; see 2-not-opened
osascript -e 'tell application "System Events" to get name of every process whose visible is true' 2>&1 | head -3
osascript -e 'tell application "System Events" to tell process "CoreServicesUIAgent" to click button "Done" of window 1' 2>&1 | head -2; sleep 2
open "x-apple.systempreferences:com.apple.settings.PrivacySecurity.extension?Security"; sleep 7; see 3-settings
osascript -e 'tell application "System Settings" to quit' 2>/dev/null
# allowed, as "Open Anyway" does, so that the rest can be tried
xattr -dr com.apple.quarantine "/Applications/Select V4.app"
hdiutil detach "/Volumes/Select V4" -quiet
open "/Applications/Select V4.app"
for i in $(seq 1 60); do curl -fs -m 1 http://127.0.0.1:9700/__select >/dev/null && break; sleep 1; done
curl -fs -m 2 http://127.0.0.1:9700/__select >/dev/null && echo "opened from Applications, its server answers after $i s" || { echo "it did not open"; see 4-stopped; exit 1; }
sleep 7; see 4-open
ls "$HOME/Library/Application Support/Select V4" | head -20
q=$(python3 -c 'import time;print(time.time())'); osascript -e 'quit app "Select V4"'; for i in $(seq 1 120); do pgrep -f "Select V4.app/Contents/MacOS" >/dev/null || break; sleep .25; done
python3 -c "import time;print('quitting took %.1f s' % (time.time()-$q))"
pgrep -fl "Select V4.app/Contents" && { echo "it did not quit"; exit 1; }
echo "asked to quit, it quits"
grep ' ! ' "$HOME/Library/Application Support/Select V4/select.log" | head -5
exit 0

#!/usr/bin/env bash
# Install the newest goat_os build on the G1, signed with this Pi's own key so updates install over the top.
# The key lives only here: ~/goatos/goatos.jks (password in ~/goatos/.keypass, both private to this user).
#   usage: pi/install-goatos.sh            newest release
#          pi/install-goatos.sh 7          a specific build
set -euo pipefail
D=~/goatos; mkdir -p "$D"; cd "$D"
REPO=crazyeyedgoat/r1-film-cam
if [ ! -f goatos.jks ]; then
  umask 077
  openssl rand -hex 24 > .keypass
  keytool -genkeypair -keystore goatos.jks -storepass "$(cat .keypass)" -keypass "$(cat .keypass)" \
    -alias goatos -keyalg RSA -keysize 2048 -validity 36500 -dname "CN=goat_os" >/dev/null
  echo "made a new signing key: $D/goatos.jks (back it up with the r1 backup)"
fi
N="${1:-}"
if [ -z "$N" ]; then
  N=$(curl -s "https://api.github.com/repos/$REPO/releases?per_page=20" | python3 -c 'import json,sys
r=[x["tag_name"] for x in json.load(sys.stdin) if x["tag_name"].startswith("goatos-") and "buildlog" not in x["tag_name"]]
print(max(int(t.split("-")[1]) for t in r))')
fi
echo "goat_os build $N"
curl -sfL -o "goat_os-$N.apk" "https://github.com/$REPO/releases/download/goatos-$N/goat_os-$N.apk"
apksigner sign --ks goatos.jks --ks-pass "file:.keypass" --ks-key-alias goatos --out "goat_os-$N-g1.apk" "goat_os-$N.apk"
apksigner verify "goat_os-$N-g1.apk"
if ! adb install -r "goat_os-$N-g1.apk"; then
  echo "signature changed (first time on this key): reinstalling. goat_os settings reset to defaults."
  adb uninstall net.goatberry.goatos >/dev/null
  adb install "goat_os-$N-g1.apk"
fi
adb shell pm grant net.goatberry.goatos android.permission.CAMERA || true
adb shell pm grant net.goatberry.goatos android.permission.RECORD_AUDIO || true
adb shell cmd package set-home-activity net.goatberry.goatos/.MainActivity
adb shell am start -n net.goatberry.goatos/.MainActivity >/dev/null
echo "G1 is on goat_os build $N"

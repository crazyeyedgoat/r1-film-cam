#!/bin/bash
# goat_os look for goatberrypi's own screens (HDMI monitor + case screen). Runs as you, no sudo.
#   wallpapers, dark windows, desktop launchers (film lab, Kuro, the dash), and the goat dash on login.
# Everything it changes is backed up first to ~/.goatdesk-backup/<time>/.  Undo: bash install.sh --undo
set -e
SRC="$(cd "$(dirname "$0")" && pwd)"
DST="$HOME/.local/share/goatdesk"
BK="$HOME/.goatdesk-backup/$(date +%Y%m%d-%H%M%S)"
CFG="$HOME/.config"

if [ "$1" = "--undo" ]; then
  last=$(ls -d "$HOME"/.goatdesk-backup/* 2>/dev/null | head -1)
  systemctl --user disable --now goatdesk.service 2>/dev/null || true
  rm -f "$CFG/autostart/goatdesk.desktop" "$HOME/Desktop/"{goat-dash,film-lab,kuro-world}.desktop "$CFG/labwc/themerc-override"
  grep -q 'goatdesk-only' "$CFG/labwc/rc.xml" 2>/dev/null && rm -f "$CFG/labwc/rc.xml"
  [ -n "$last" ] && cp -a "$last/." "$HOME/" && echo "restored from $last"
  gsettings reset org.gnome.desktop.interface gtk-theme 2>/dev/null || true
  labwc --reconfigure 2>/dev/null || true; pkill -HUP pcmanfm 2>/dev/null || true
  echo "goatdesk removed"; exit 0
fi

backup() { for f in "$@"; do [ -e "$HOME/$f" ] && mkdir -p "$BK/$(dirname "$f")" && cp -a "$HOME/$f" "$BK/$f"; done; return 0; }
backup .config/pcmanfm/default/desktop-items-0.conf .config/pcmanfm/default/desktop-items-1.conf .config/libfm/libfm.conf .config/labwc/themerc-override .config/labwc/rc.xml

echo "[1/6] files"
mkdir -p "$DST" && cp "$SRC"/{goatdesk.py,dash.html,scrap.png,vt323.woff2,share-tech-mono.woff2,icon_*.png,wall_*.png} "$DST/"

echo "[2/6] the dash server (127.0.0.1:8095, this Pi only)"
mkdir -p "$CFG/systemd/user"
cat > "$CFG/systemd/user/goatdesk.service" <<UNIT
[Unit]
Description=goat_os dash for goatberrypi's screens
[Service]
ExecStart=/usr/bin/python3 $DST/goatdesk.py
Restart=on-failure
[Install]
WantedBy=default.target
UNIT
systemctl --user daemon-reload && systemctl --user enable --now goatdesk.service >/dev/null 2>&1 && systemctl --user restart goatdesk.service

echo "[3/6] wallpapers (0 = case screen, 1 = HDMI monitor)"
mkdir -p "$CFG/pcmanfm/default"
for i in 0 1; do
  img="$DST/wall_case.png"; [ $i = 1 ] && img="$DST/wall_hdmi.png"
  f="$CFG/pcmanfm/default/desktop-items-$i.conf"
  [ -f "$f" ] || cp /etc/xdg/pcmanfm/default/desktop-items-$i.conf "$f" 2>/dev/null || printf '[*]\n' > "$f"
  for kv in "wallpaper_mode=crop" "wallpaper=$img" "desktop_bg=#030504" "desktop_fg=#7dffa0" "desktop_shadow=#000000" "desktop_font=Monospace 10" "show_trash=0" "show_mounts=0"; do
    k=${kv%%=*}; grep -q "^$k=" "$f" && sed -i "s|^$k=.*|$kv|" "$f" || sed -i "/^\[\*\]/a $kv" "$f"
  done
done
mkdir -p "$CFG/libfm" && { [ -f "$CFG/libfm/libfm.conf" ] || printf '[config]\n' > "$CFG/libfm/libfm.conf"; }
grep -q '^quick_exec=' "$CFG/libfm/libfm.conf" && sed -i 's/^quick_exec=.*/quick_exec=1/' "$CFG/libfm/libfm.conf" || sed -i '/^\[config\]/a quick_exec=1' "$CFG/libfm/libfm.conf"

echo "[4/6] launchers"
cat > "$DST/open-dash.sh" <<SH
#!/bin/bash
# the dash, full screen, in its own Firefox profile (your normal Firefox is untouched). Esc/F11 or Alt+F4 to leave.
P="$DST/ff"; mkdir -p "\$P"
cat > "\$P/user.js" <<JS
user_pref("browser.shell.checkDefaultBrowser", false);
user_pref("browser.aboutwelcome.enabled", false);
user_pref("datareporting.policy.dataSubmissionPolicyBypassNotification", true);
user_pref("toolkit.telemetry.reportingpolicy.firstRun", false);
user_pref("browser.startup.homepage_override.mstone", "ignore");
user_pref("browser.sessionstore.resume_from_crash", false);
user_pref("browser.translations.automaticallyPopup", false);
JS
for i in \$(seq 30); do curl -s -o /dev/null http://127.0.0.1:8095/ && break; sleep 1; done
exec firefox --no-remote --name goatdash --profile "\$P" --kiosk http://127.0.0.1:8095/
SH
chmod +x "$DST/open-dash.sh"
mkdir -p "$HOME/Desktop"
mk() { printf '[Desktop Entry]\nType=Application\nName=%s\nComment=%s\nIcon=%s\nExec=%s\nTerminal=false\n' "$2" "$3" "$DST/$4" "$5" > "$HOME/Desktop/$1.desktop"; chmod +x "$HOME/Desktop/$1.desktop"; }
mk goat-dash  "GOAT DASH"  "goat_os dashboard"      icon_dash.png "$DST/open-dash.sh"
mk film-lab   "FILM LAB"   "the darkroom"           icon_lab.png  "firefox --new-window http://127.0.0.1:8090"
mk kuro-world "KURO WORLD" "Kuro's world"           icon_kuro.png "firefox --new-window http://127.0.0.1:8080"

echo "[5/6] dark windows"
gsettings set org.gnome.desktop.interface gtk-theme PiXnoir 2>/dev/null || true
gsettings set org.gnome.desktop.interface color-scheme prefer-dark 2>/dev/null || true
mkdir -p "$CFG/labwc"
cat > "$CFG/labwc/themerc-override" <<TH
window.active.title.bg.color: #0a1410
window.inactive.title.bg.color: #040806
window.active.label.text.color: #7dffa0
window.inactive.label.text.color: #3fa868
window.active.border.color: #1f5a3a
window.inactive.border.color: #0c1a12
window.active.button.unpressed.image.color: #7dffa0
window.inactive.button.unpressed.image.color: #3fa868
menu.items.bg.color: #050906
menu.items.text.color: #7dffa0
menu.items.active.bg.color: #1f5a3a
menu.items.active.text.color: #e8ffe8
TH

echo "[6/6] the dash on login, always on the case screen (DSI-2)"
# Firefox's --name goatdash gives the dash window its own app id; this rule moves it to the case screen.
# labwc runs with -m (merge), so this small rc.xml adds to the system one instead of replacing it.
RULE='<windowRule identifier="goatdash"><action name="MoveToOutput" output="DSI-2" /></windowRule>'
if [ ! -f "$CFG/labwc/rc.xml" ]; then
  printf '<?xml version="1.0"?>\n<!-- goatdesk-only: written by goatboot/pi/desktop/install.sh -->\n<labwc_config>\n  <windowRules>\n    %s\n  </windowRules>\n</labwc_config>\n' "$RULE" > "$CFG/labwc/rc.xml"
elif ! grep -q 'identifier="goatdash"' "$CFG/labwc/rc.xml"; then
  if grep -q '</windowRules>' "$CFG/labwc/rc.xml"; then sed -i "s|</windowRules>|  $RULE\n</windowRules>|" "$CFG/labwc/rc.xml"
  else sed -i "s|</labwc_config>|  <windowRules>$RULE</windowRules>\n</labwc_config>|" "$CFG/labwc/rc.xml"; fi
fi
mkdir -p "$CFG/autostart"
printf '[Desktop Entry]\nType=Application\nName=goat dash\nExec=%s\nX-GNOME-Autostart-enabled=true\n' "$DST/open-dash.sh" > "$CFG/autostart/goatdesk.desktop"

labwc --reconfigure 2>/dev/null || true
pkill -HUP pcmanfm 2>/dev/null || true
pcmanfm --reconfigure 2>/dev/null || true
echo "goatdesk installed. backup of anything changed: $BK"

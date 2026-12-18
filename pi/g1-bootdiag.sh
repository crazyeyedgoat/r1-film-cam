#!/usr/bin/env bash
# What makes the G1 boot slowly: the init stages, the gaps between service starts, and the init commands
# behind the slow stages. Needs adb root (Rooted debugging on).
adb root >/dev/null 2>&1; sleep 2; adb wait-for-device
echo "== stage timings (ms) =="
adb shell cat /proc/bootprof | grep -E 'INIT:|BOOT_Animation|boot_progress' | sed 's/ *: *[0-9]*-init *: / /' | head -40
echo; echo "== 'on post-fs' / 'on late-fs' commands =="
adb shell 'for f in /system/etc/init/hw/*.rc /system/etc/init/*.rc /vendor/etc/init/hw/*.rc /vendor/etc/init/*.rc /odm/etc/init/*.rc /system_ext/etc/init/*.rc /product/etc/init/*.rc; do
  [ -f "$f" ] || continue
  awk -v F="$f" '"'"'/^on /{p=($2=="post-fs"||$2=="late-fs")} p && NF {print F": "$0}'"'"' "$f"
done' | sed 's|/etc/init/||' | cut -c1-130
echo; echo "== services started right after the gaps, and what starts them =="
for s in keystore2 vendor.ril-daemon-mtk bootanim webusbd; do
  adb shell "grep -rn -B2 -A6 'service $s ' /system/etc/init /vendor/etc/init /odm/etc/init /system_ext/etc/init 2>/dev/null" | cut -c1-130 | head -12
  echo --
done

#!/usr/bin/env bash
# Build system-goat.img: the G1's LineageOS system image with goat_os's boot pieces baked in.
#   /system/product/media/bootanimation.zip            goat_os boot animation (code, ascii, Scrapwire, roar)
#   /system/product/etc/goat/buzz.sh                    boot haptics
#   /system/product/etc/init/goat_buzz.rc               starts the haptics with the animation / at boot complete
#   /system/product/etc/permissions/goat_device_admin.xml   lets goat_os be device owner
# Works on the image file only (no root, no mounting). Flash it from fastbootd:  fastboot flash system system-goat.img
set -euo pipefail
cd ~/r1-flash
SRC=system.img OUT=system-goat.img B=goatboot/goatos/boot
DBG=/sbin/debugfs FSCK=/sbin/e2fsck RSZ=/sbin/resize2fs
[ -f "$SRC" ] || { echo "no $SRC here"; exit 1; }
printf 'u:object_r:system_file:s0\0' > .ctx
printf '<?xml version="1.0" encoding="utf-8"?>\n<permissions>\n    <feature name="android.software.device_admin" />\n</permissions>\n' > .devadmin.xml

echo "[1/5] copying the system image"
cp --sparse=always "$SRC" "$OUT"
echo "[2/5] making it writable (un-sharing blocks) with room to spare"
truncate -s +384M "$OUT"
$FSCK -fy -E unshare_blocks "$OUT" >/dev/null 2>&1 || true
$RSZ "$OUT" >/dev/null 2>&1 || { $FSCK -fy "$OUT" >/dev/null 2>&1 || true; $RSZ "$OUT"; }
$FSCK -fy -E unshare_blocks "$OUT" >/dev/null 2>&1 || true
/sbin/tune2fs -l "$OUT" | grep -q shared_blocks && { echo "still has shared blocks"; exit 1; }

echo "[3/5] writing goat_os files"
put() {  # put <local> <path in image> <mode>
  cat <<CMD
rm $2
write $1 $2
sif $2 mode $3
sif $2 uid 0
sif $2 gid 0
ea_set -f .ctx $2 security.selinux
CMD
}
{
  put "$B/bootanimation.zip" /system/product/media/bootanimation.zip 0100644
  echo "mkdir /system/product/etc/goat"
  echo "sif /system/product/etc/goat mode 040755"; echo "sif /system/product/etc/goat uid 0"; echo "sif /system/product/etc/goat gid 0"
  echo "ea_set -f .ctx /system/product/etc/goat security.selinux"
  put "$B/haptics/fx.sh" /system/product/etc/goat/fx.sh 0100755
  put "$B/haptics/goat_buzz.rc" /system/product/etc/init/goat_buzz.rc 0100644
  put "$B/audio/intro.wav" /system/product/etc/goat/intro.wav 0100644
  put "$B/audio/roar.wav" /system/product/etc/goat/roar.wav 0100644
  put .devadmin.xml /system/product/etc/permissions/goat_device_admin.xml 0100644
  for d in /system/product/usr /system/product/usr/keylayout; do       # side button -> F12 (see goatos/boot/keylayout)
    echo "mkdir $d"; echo "sif $d mode 040755"; echo "sif $d uid 0"; echo "sif $d gid 0"; echo "ea_set -f .ctx $d security.selinux"
  done
  put "$B/keylayout/mtk-pmic-keys.kl" /system/product/usr/keylayout/mtk-pmic-keys.kl 0100644
  put "$B/keylayout/mtk-kpd.kl" /system/product/usr/keylayout/mtk-kpd.kl 0100644
} > .cmds
$DBG -w -f .cmds "$OUT" 2>&1 | grep -v -e '^debugfs' -e 'File not found by ext2_lookup' -e '^$' || true

# faster boot: TrebleDroid's vndk.rc has "on property:ro.sf.lcd_density=* / restart surfaceflinger". Boot-time property
# triggers run just after the "boot" action, so it kills the freshly started SurfaceFlinger (~14.5 s); SF's onrestart then
# restarts zygote, zygote's restarts audioserver, and init holds SF's restart until 5 s after its first start. Net cost
# ~10 s: the boot animation starts at ~24 s instead of ~14 s and system_server waits on SF. The G1's density is fixed
# (320, vendor build.prop), so the trigger does nothing useful here: drop it.
$DBG -R "dump /system/etc/init/vndk.rc .vndk.orig" "$OUT" 2>/dev/null
if grep -q '^on property:ro.sf.lcd_density=\*' .vndk.orig; then
  $DBG -R "ea_get -f .vndkctx /system/etc/init/vndk.rc security.selinux" "$OUT" 2>/dev/null
  awk '/^on property:ro.sf.lcd_density=\*/{skip=1; next} skip && /^[[:space:]]+restart surfaceflinger/{next} {skip=0; print}' .vndk.orig > .vndk.new
  printf 'rm /system/etc/init/vndk.rc\nwrite .vndk.new /system/etc/init/vndk.rc\nsif /system/etc/init/vndk.rc mode 0100644\nsif /system/etc/init/vndk.rc uid 0\nsif /system/etc/init/vndk.rc gid 0\nea_set -f .vndkctx /system/etc/init/vndk.rc security.selinux\n' > .vndkcmds
  $DBG -w -f .vndkcmds "$OUT" >/dev/null 2>&1
  echo "  vndk.rc: removed the lcd_density -> restart surfaceflinger trigger ($(wc -l < .vndk.orig) -> $(wc -l < .vndk.new) lines)"
fi

# faster boot: TrebleDroid's rw-system.sh greps the whole 64 MB nvdata partition for an Oppo model name
# ("(RMX|CPH)[0-9]{4}") on every boot: 38 s on the G1, for nothing (it isn't an Oppo). Drop nvdata from that loop;
# the rest of rw-system.sh runs as normal.
# TRACE_RW=1 also adds a boot-time trace, guarded: an unguarded "exec 2>/dev/kmsg" made the script exit on its
# first line (that's why it once looked like rw-system.sh took 0.4 s).
$DBG -R "dump /system/bin/rw-system.sh .rw.orig" "$OUT" 2>/dev/null
$DBG -R "ea_get -f .rwctx /system/bin/rw-system.sh security.selinux" "$OUT" 2>/dev/null
st=$($DBG -R "stat /system/bin/rw-system.sh" "$OUT" 2>/dev/null)
mode=$(echo "$st" | grep -o 'Mode: *[0-7]*' | grep -o '[0-7]*$'); uid=$(echo "$st" | grep -o 'User: *[0-9]*' | grep -o '[0-9]*$'); gid=$(echo "$st" | grep -o 'Group: *[0-9]*' | grep -o '[0-9]*$')
sed 's|^\(for part in /dev/block/bootdevice/by-name/oppodycnvbk\) *  */dev/block/platform/bootdevice/by-name/nvdata;do|\1;do   # goat_os: nvdata scan dropped (38 s)|' .rw.orig > .rw.new
if [ "${TRACE_RW:-0}" = 1 ]; then
  awk 'NR==1{print; print "if ( : 2>/dev/kmsg ) 2>/dev/null; then exec 2>/dev/kmsg; set -x; fi   # goat_os: boot-time trace"; next} 1' .rw.new > .rw.tmp && mv .rw.tmp .rw.new
fi
if cmp -s .rw.orig .rw.new; then
  echo "  rw-system.sh: nvdata scan line not found, left as is"
else
  printf 'rm /system/bin/rw-system.sh\nwrite .rw.new /system/bin/rw-system.sh\nsif /system/bin/rw-system.sh mode 0100%s\nsif /system/bin/rw-system.sh uid %s\nsif /system/bin/rw-system.sh gid %s\nea_set -f .rwctx /system/bin/rw-system.sh security.selinux\n' "${mode#0}" "$uid" "$gid" > .rwcmds
  $DBG -w -f .rwcmds "$OUT" >/dev/null 2>&1
  echo "  rw-system.sh: nvdata scan dropped (mode $mode, uid $uid, gid $gid, label $(tr -d '\0' < .rwctx))"
fi

echo "[4/5] checking"
$FSCK -fn "$OUT" >/dev/null 2>&1 && echo "  filesystem clean" || { echo "  filesystem check failed"; exit 1; }
for f in media/bootanimation.zip etc/goat/intro.wav etc/goat/roar.wav etc/goat/fx.sh etc/init/goat_buzz.rc etc/permissions/goat_device_admin.xml usr/keylayout/mtk-pmic-keys.kl usr/keylayout/mtk-kpd.kl; do
  $DBG -R "stat /system/product/$f" "$OUT" 2>/dev/null | grep -m1 -o 'Size: [0-9]*' | sed "s|^|  $f  |"
  $DBG -R "ea_get /system/product/$f security.selinux" "$OUT" 2>/dev/null | grep -q system_file || { echo "  $f: missing label"; exit 1; }
done
cmp <($DBG -R "cat /system/product/media/bootanimation.zip" "$OUT" 2>/dev/null) "$B/bootanimation.zip" && echo "  bootanimation matches"
echo "[5/5] done: $OUT ($(du -h --apparent-size "$OUT" | cut -f1))"

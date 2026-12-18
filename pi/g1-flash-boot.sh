#!/usr/bin/env bash
# Rebuild and flash the G1's goat_os boot (logo + system image), then wait in fastbootd for "go".
#   bash pi/g1-flash-boot.sh            (log: ~/r1-flash/flash-boot.log)
#   touch ~/r1-flash/GO                 to reboot the G1 once you're filming
set -uo pipefail
cd ~/r1-flash
exec > >(tee flash-boot.log) 2>&1
B=goatboot
git -C $B pull -q
echo "== goat_os app"; ~/goatos/install-goatos.sh | tail -1
echo "== logo"; python3 $B/pi/mtklogo.py replace ~/r1-backup/stock/logo.bin logo-goat.bin 0 $B/goatos/boot/logo_still.png 38 $B/goatos/boot/logo_still.png | tail -1
echo "== system image"; bash $B/pi/goat-system.sh | tail -8 || exit 1
echo "== bootloader: logo"; adb reboot bootloader; until fastboot devices | grep -q fastboot; do sleep 1; done
fastboot flash logo logo-goat.bin 2>&1 | tail -2
echo "== fastbootd: system"; fastboot reboot fastboot 2>&1 | tail -1; sleep 5; until fastboot devices | grep -q fastboot; do sleep 1; done
fastboot getvar is-userspace 2>&1 | head -1
fastboot flash system system-goat.img 2>&1 | tail -3 || exit 1
rm -f GO; echo "== READY: waiting for GO"
until [ -f GO ]; do sleep 1; done; rm -f GO
fastboot reboot 2>&1 | tail -1; echo "== REBOOTED"

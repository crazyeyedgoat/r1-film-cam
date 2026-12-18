#!/system/bin/sh
# goat_os boot haptics: drives the G1's motor in time with the boot animation.
# Started by init (goat_buzz.rc): "intro" when the boot animation starts, "roar" when Android has booted.
# Talks to the motor through the kernel (works before Android is up); falls back to Android's vibrator later.
V=/sys/class/leds/vibrator
buzz() {   # buzz <ms>
  if [ -w $V/duration ]; then echo "$1" > $V/duration; echo 1 > $V/activate
  else cmd vibrator_manager synced -f oneshot "$1" >/dev/null 2>&1; fi
}
z() { sleep "$1"; }            # wait (seconds, decimals ok)
zm() { sleep "$(echo "$1" | awk '{printf "%.3f", $1/1000}')"; }               # wait <ms>
on_for() { buzz "$1"; zm "$1"; }                                             # buzz and wait it out

intro() {
  z 0.25
  # code injection: a tick as each line lands, a double-tap on the commands
  for l in 1 2 3 4 5 6 7 8 9 10 11 12 13 14; do
    case $l in 5|8|9|10|11|14) buzz 14; z 0.06; buzz 14; z 0.10 ;; 12|13) buzz 35; z 0.13 ;; *) buzz 12; z 0.16 ;; esac
  done
  z 0.15
  # ascii burn-in: a jolt as it tears in, then stuttering glitch bursts
  on_for 70; z 0.08
  for g in 30 15 45 20 15 60 25 15 35 50 15 20 40; do on_for $g; zm $((g % 7 * 10 + 20)); done
  z 0.1
  # materialise: a rising buzz as the code falls into place, gaps closing up
  for s in "10 110" "12 100" "14 90" "16 80" "18 70" "20 62" "24 54" "28 46" "32 40" "36 34" "40 28" "46 22" "52 18" "60 14" "70 10" "80 8"; do
    set -- $s; on_for $1; zm $2
  done
  # holding: a heartbeat until Android is up (then "roar" takes over)
  n=0
  while [ "$(getprop sys.boot_completed)" != 1 ] && [ $n -lt 120 ]; do
    on_for 45; z 0.11; on_for 25; z 0.82; n=$((n+1))
  done
}

roar() {
  z 0.25                                  # the animation finishes its last idle loop
  on_for 180; z 0.05                      # eyes snap open: hard jolt
  for i in 1 2 3 4 5 6 7; do on_for 40; z 0.03; done      # RUUU: a rattling rumble
  on_for 300; z 0.015; on_for 300; z 0.015; on_for 300    # AHHH: full rolling rumble
  z 0.03
  for g in 120 90 70 50 40 30 20; do on_for $g; z 0.04; done   # trails off as he runs out of breath
}

case "$1" in intro) intro ;; roar) roar ;; test) buzz 200 ;; esac

# Hand-off: G1 / goat_os / CODEBEASTZ (for the agent on the Legion Go)

Repo: `crazyeyedgoat/r1-film-cam` (GitHub Pages serves `docs/`). Latest state is pushed to `main`.
The owner calls the Rabbit r1 the **G1**. It runs LineageOS 21 GSI + **goat_os** (our launcher, device owner).

## Where things are
| Thing | Location |
|---|---|
| goat_os UI (loaded live by the app) | `docs/goatos/` → https://crazyeyedgoat.github.io/r1-film-cam/goatos/ |
| goat_os Android app (Kotlin WebView) | `goatos/android/` — GitHub Actions builds release `goatos-N` |
| film_cam (camera app) | `docs/index.html`, `docs/app.js` |
| Boot animation, boot sound, haptics | `goatos/boot/` (source: `goatos/boot/sequence.html`, haptics: `goatos/boot/haptics/gen_fx.py`) |
| Pi scripts (flash, install, logo) | `pi/` |
| Pi desktop theme (goatdesk) | `pi/desktop/` (`install.sh`, `--undo` to revert) |
| CODEBEASTZ game | `docs/codebeastz/` (read `DESIGN.md` + `HANDOFF.md` there first) |

## Access
- **Pi:** `goatberrypi`, user `goatboy`. LAN `192.168.8.208`, Tailscale `100.66.177.88`, Raspberry Pi Connect remote shell.
  Repo clone on the Pi: `~/r1-flash/goatboot` (`git -C ~/r1-flash/goatboot pull`).
- **G1:** plugged into the Pi by USB; use `adb` **from the Pi** (`adb root` works, userdebug build). Wireless debugging is also on.
- **Install a new goat_os build:** push to `main` → Actions builds it → on the Pi: `bash ~/r1-flash/goatboot/pi/install-goatos.sh`
  (the Pi re-signs with its own key `~/goatos/goatos.jks`; GitHub secrets aren't used).
- **Flash boot changes (system image + logo):** on the Pi `cd ~/r1-flash && rm -f GO && nohup bash goatboot/pi/g1-flash-boot.sh &`,
  then `touch GO` once the log's **last line** says `waiting for GO` (the script deletes GO just before waiting). Log: `~/r1-flash/flash-boot.log`.

## Done recently (Dec 19)
- Side button fixed: it reported as KEY_POWER; remapped to F12 via `mtk-pmic-keys.kl` / `mtk-kpd.kl` (baked into `/product/usr/keylayout`).
  single = enter, double = back, triple = film cam, hold 3 s = lock, hold 5 s = power menu. Verified by simulated presses; **owner to confirm the real button**.
- Film lab + Kuro: goat_os picks home wifi (`http://goatberrypi:8090` / `:8080`) then Tailscale. Tailscale on the G1 is always-on VPN (device owner).
- film_cam fills the screen. claude.ai tile opens the owner's account in a bridge-less `WebActivity`.
- Boot v5 (Doom skull: rear form → turn → bleed → rise → Scrapwire) + demonic/drippy sound flashed. Not yet seen on video.
- Pi screens themed (wallpapers, launchers, dark windows, goat dash on `127.0.0.1:8095` autostarting full screen in Firefox).

## Open tasks (priority order)
1. **CODEBEASTZ** — art ✅ and sound ✅ finished. CODE finished the engine (`node docs/codebeastz/tests/engine.test.js` → 26/26) and was
   proving the camera barcode path in headless Chromium (`src/reader.js`, vendored ZXing). GUI/TEST was mid-way through screens + Playwright
   e2e (`tests/e2e.js`, shots in `tests/shots/`, gitignored). Both stopped at a usage limit, work saved. Next: finish/verify all screens, run e2e
   at 384x512, play-test, add a CODEBEASTZ tile to `docs/goatos/goat.js` (open `https://crazyeyedgoat.github.io/r1-film-cam/codebeastz/`), test on the G1 camera.
   Open GUI notes in `HANDOFF.md`: boss track unused, `captureShake`/low-HP loop/progress sounds not wired, use `CB.art.EGG_SIZE` = [24,32].
2. Kuro away from home: owner runs once on the Pi: `sudo tailscale serve --bg --https=8443 http://127.0.0.1:8080` (tailnet only).
3. Boot speed: TrebleDroid `/system/bin/rw-system.sh` takes ~43 s. A `set -x` trace to kmsg is in the current image; the ring buffer rolled
   over last time, so grab `adb shell dmesg` right after boot (or `/data/local/tmp/boot_dmesg.txt` from the `goat_diag` service) and find the slow step.
4. Boot sound/haptic sync: needs a video of a boot from the owner; tune `LAG` in `gen_fx.py`.
5. Pi case screen (DSI 800x480): confirm the goat dash shows there (it may open on the HDMI monitor instead).

## House rules (from the owner)
- Never type passwords/keys/tokens for the owner; for `sudo`, start the command and let them type the password. Never repeat any password they paste.
- Secrets live in `.env` files on the Pi, never in the repo or pages.
- **Don't disturb Kuro:** `~/kuro`, container `kuro-world` on port 8080. Never delete `~/kuro-supabase`.
- Say before rebooting the Pi. Agree with the owner before exposing anything publicly (Funnel is OFF; lab + Kuro are tailnet/LAN only).
- **Never run `fastboot flashing lock`** on the G1. Stock backup + signing key: `~/r1-backup` on the Pi.
- Style: grimy Matrix / Cyberpunk / Blade Runner / Blade 2 / Beta Decay. Mascot: **Scrapwire** (cyber goat). Owner's cat: **Kuro** (tuxedo, nub tail).

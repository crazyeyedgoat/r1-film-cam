# ui/ — GUI + integration (owner: GUI) — DATAVORE

Everything you see and press. One 240x320 logical canvas (`#cv`), plus the camera `<video id="cam">` behind it on the scan screen.

## Files
| file | what |
|---|---|
| `core.js` | canvas + fit (backing store 240·RES × 320·RES, RES=2 on the G1 → 480x640, 1:1 with the panel at DPR 1.25), ~30 fps loop, screen manager (`go` / `push` / `pop`, venetian wipe), effects (`shake`, `flash`, `toast`, `after`), text + panel/list/bar helpers, scanline overlay, **input router** |
| `adapters.js` | `CB.ui.gfx` (ART: monster/egg/icon/backdrop/fx/silhouette) and `CB.ui.snd` (SOUND: sfx/cry/music/loop). Placeholder drawing / beeps if a module or function is missing. |
| `game.js` | `CB.ui.G`: roster helpers (`chain`, `isMega`, `isSingle`, `evoStatus`, `canMega`/`doMega`) read `CB.data.SPECIES`, never the id; the only place screens touch the engine (CB.data/mon/scan/game/battle/breed/train/items/dex/save), every call guarded |
| `phone.js` | PHONE EDITION (app/web only, no-op on the G1): handheld shell (ART `shellLayout/drawShell`) on a full-viewport canvas with the game screen in its hole; dial/A/B/long-B/SCAN → the same input router; boot (ART `drawBoot` + SOUND `CB.sfx.boot`, haptic pulses, tap to skip, long first launch / short after) → loading (`drawLoading`, `loading` music) → title; haptics via `CB.sfx.haptic` → `CB.platform.haptic` (after the first touch); iPhone/Android install hint; Android back = B; landscape guard |
| `link.js` | `CB.ui.LK`: the LINK screens' adapter over CODE's `CB.link` / `CB.qr` (+ ART's `drawQR`) |
| `screens/link.js` | LINK: menu, share (QR + text + share sheet), ghosts, linkCode (any scanned/pasted DV1- code), gift, live host/join/lobby/trade. Live battles reuse `battle.js` (`args.live` = CB.link LiveBattle, viewed from my side, "waiting for <friend>…", 60 s countdown, forfeit) |
| `main.js` | boot: fonts, saved options, load save, first screen (`?screen=name` for testing) |
| `screens/boot.js` | title, intro, options, confirm (modal), msg (modal) |
| `screens/hatch.js` | hatch (wheel warms, press taps, 4 taps → burst → reveal), name (wheel letter picker), firstKeep |
| `screens/home.js` | home (lead idles/wanders, mood + hunger, night sleep 22-07, menu ring, hold = pet), arena (ladder) |
| `screens/scan.js` | scan (camera + live decode via `CB.reader`, laser, flip camera), digits (wheel digit picker), demo (`CB.scan.DEMO_CODES`), reveal (decompress → egg / encounter sting / loot / heal / glitch / exhausted) |
| `screens/battle.js` | battle: menus over `CB.battle`, event-queue animator (lunges, class fx, crit shake/flash, damage pops, hurt flash, faint, switch slide, capture shackle + shakes), after-battle messages → evolve → keep |
| `screens/manage.js` | keep/dissolve, team, mon detail + actions, moves (equip), box (60 grid), bag (eggs + items, use on a beast), pick (modal monster picker) |
| `screens/train.js` | train menu, trainGame (renders `CB.train` specs: timing / hold / mash / track), breed (parents, catalyst, odds, splice animation) |
| `screens/evolve.js` | evolve cutscene (hold to stop it), dex (`DEX_SIZE` = 150 grid; megas `???` until owned; detail with variant ticks, holo shimmer and the line's evolution chain) |
| `screens/mega.js` | secret MEGA cutscene (charge → screen tear → burst on the `mega` sfx detonation, `boss` music), started from a MEGA SHARD in the bag |
| `fonts/` | VT323, Share Tech Mono (copied from goat_os) |

## POCKET version (the G1 — internal platform kind 'g1')
- **Intro:** the same DATAVORE intro as the phone (`U.phoneBoot`). Long on first launch, short after; the side button skips. It's drawn at
  device pixels, and its haptics go through `GoatNative.vibrate(json)`.
- **Scanning:** if goat_os has the native scanner (`GoatNative.scanAvailable()`), the scan screen lays goat_os's CameraX/ML Kit preview over
  the viewfinder (`scanStart(rect)`; results come via `window.onPocketScan`). Everything else falls back to getUserMedia + `CB.reader`.
  The preview is stopped on every exit (`leave` hook before the wipe, `exit`, a result, pagehide/hidden).
- **Haptics:** in-game haptics use SOUND's patterns → `GoatNative.vibrate`. Wheel ticks and button clicks stay silent.

## Controls (G1 / pocket)
wheel = move · side button press = select · hold (>380 ms) = back / cancel (or charge in the BRACE training game and to stop an evolution).
Double/triple press belong to goat_os (exit) — the game ignores them.

goat_os's MainActivity sends **both** `goat.input(...)` and the rabbit window event (`sideClick`, `scrollUp`…) for the same action.
The router acts on `goat.input` and drops the window events once the bridge has been seen (and de-dupes within 250 ms before that),
so one click = one action. Pages opened without the bridge (rabbitOS-style) still work from the window events alone.
Touch: tap rows/buttons, drag vertically = wheel, long touch = hold. Testing in a browser: arrows = wheel, Space/Enter = press,
Esc/Backspace = back, B held = hold, `` ` `` = frame-time overlay.

## Preview / test
Serve `docs/` (any static server) and open `codebeastz/`. Tests: see `../tests/REPORT.md`.

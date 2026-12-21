# DATAVORE (was CODEBEASTZ) — GUI/integration test report

Run on 2026-12-20 (re-run after ROSTER 150 / DESIGN §7). Target: the G1 — 384x512 CSS px WebView, deviceScaleFactor 1.25 (480x640 physical). Chromium (Playwright) headless.

```
NODE_PATH=$(npm root -g) node tests/e2e.js     # full session, 60 screenshots → tests/shots/
NODE_PATH=$(npm root -g) node tests/input.js   # input router, touch, camera-blocked path
NODE_PATH=$(npm root -g) node tests/pocket.js  # POCKET version (G1): intro + goat_os native scanner, fake GoatNative
NODE_PATH=$(npm root -g) node tests/link.js    # LINK: two pages (pocket + phone), codes/QR/ghost/gift + live battle/trade
NODE_PATH=$(npm root -g):/tmp/peersrv/node_modules node tests/link.browser.js   # CODE's real WebRTC test (local PeerJS broker)
NODE_PATH=$(npm root -g) node tests/phone.js   # PHONE EDITION: 390x844 iPhone + 412x915 Android, touch, shell buttons, boot
node tests/engine.test.js                      # CODE's engine tests
```

## Results
| suite | result |
|---|---|
| `tests/e2e.js` | **PASSED**: 26/26 checks, 75 screenshots, 0 console errors |
| `tests/input.js` | **PASSED**: 11/11 checks |
| `tests/engine.test.js` (CODE) | **44 passed, 0 failed** |
| `tests/link.js` | **PASSED**: 13 checks, 22 screenshots (`l-*.png`), 0 console errors |
| `tests/link.browser.js` (CODE) | **14 passed, 0 failed** (real WebRTC through a local broker) |
| `tests/pocket.js` | **PASSED**: 21 checks, 8 screenshots (`k-*.png`), 0 console errors |
| `tests/phone.js` | **PASSED**: 2 devices × 18 checks + 3 layout checks, 27 screenshots, 0 console errors |

`e2e.js` drives the game **only through `window.goat.input('wheel'|'press'|'holdStart'|'holdEnd')`**, the way goat_os does, with a fake camera
(`--use-fake-device-for-media-stream`). Session: title → new game → intro → scan (fake cam live) → **manual digit entry** (13 digits by wheel) →
first egg → hatch (warm/tap/crack/burst) → name "ZED" → home (save written) → demo code → encounter sting → battle (moves, crits, damage) →
capture (shackle + shakes) → keep → second encounter → capture → **dissolve** (+scrap) → item / heal / glitch / egg reveals → team → mon detail →
moves → box → bag (feed) → train STRIKE (timing) + RUSH (mash, PERFECT) → breed (seeded: two beasts at lv12) → bred egg → hatch from the rack →
keep → evolve (seeded lv16: SPARKIT → AMPGNAW) → arena battle → dex grid + detail → options (sound cycle, reset confirm cancelled) → night sleep.
State seeding (via page.evaluate) is used only for levels/scrap/egg steps that would take real days, plus 2 null shackles for a sure capture.

`input.js`: the exact JS strings MainActivity.kt evaluates (goat.input + window event together) act **once** for wheel, press and hold;
double press ignored; rabbit-only window events work; a tap on a menu row picks it; with no camera at all the scan screen shows
"camera offline" and manual entry still works, no errors.

**Performance** (CDP CPU throttle 4x): average frame work 0.6 ms on home, 3.5 ms on scan (camera + decode every 250 ms), well inside the
33 ms budget at 30 fps. Press → next screen visible: ~470 ms (that's the 140 ms wipe ×2 plus test polling; input itself is immediate).

## LINK (DESIGN §9) — `tests/link.js`
Two pages run side by side: ALICE on a pocket (384x512, driven by goat.input) and BOB on a phone (390x844, web, touch).
- **Team code / ghost:** share my team makes a `DV1-T-…` code (86 chars) and its QR. The QR is taken off ALICE's screen as a screenshot and
  decoded back to the exact code with ZXing. The scan screen routes the DV1- read to the ghost card. The ghost battle uses the arena AI
  with no capture, then lands on the ghosts list with the ghost saved.
- **Gift:** gift a beast → confirm → QR. The beast leaves ALICE. BOB redeems it (it lands in his box, then the keep screen); a second
  redeem is refused ("already redeemed").
- **Live:** the two pages are joined by a real `CB.link.Session` pair whose messages travel page → node → page as JSON.
  - Host code screen and joining screen → both lobbies, each showing the other's trainer.
  - Battle: invite → accept (confirm modal) → lockstep live battle to the end. The side that locks in first shows
    "waiting for <friend>…" with the 60 s countdown. Results are mirrored (win/lose or draw), then back to the lobby.
  - Trade: both offer, both confirm → swap animation; one beast moved each way, with the original trainer shown.
  - Disconnect: the friend leaves → the pocket drops back to LINK with "your friend left the link".
- Real WebRTC (PeerJS broker, ICE, busy host, unknown code) is covered by CODE's `tests/link.browser.js` (14/14).
- The **phone egg** hatches with A taps only (no swiping): each tap on a cold egg adds a big chunk of warmth. The pocket wheel feel is unchanged.

## POCKET version (the G1, platform 'g1') — `tests/pocket.js`
This runs at 384x512 / DPR 1.25 with a fake `window.GoatNative` that records every call.
- **Intro:** first launch plays the DATAVORE intro long (13.5 s); a relaunch plays it short (5 s). It's drawn at device pixels (480x640 canvas).
  Boot haptics go to `GoatNative.vibrate` as one JSON pattern (40 pulses). Wheel and hold do nothing during it; the side-button press skips
  it, then loading, then the title.
- **Native scanner:** the scan screen calls `scanStart(x,y,w,h,front)` once, with the rect inside the viewfinder, and doesn't open
  getUserMedia or the `<video>`. A read (`onPocketScan(text, format)`) calls `scanKeepFocus` + `scanStop` → onCode → reveal, with the format passed on.
- **Stopping the preview:** hold/back stops it at once (before the wipe). Flip restarts it with front=true. pagehide (double-press exit) and
  manual digits stop it; coming back starts it again. `onPocketScanError` falls back to the web camera + JS reader.
- **Haptics:** in-game moments (egg cracks, hatch) go to `GoatNative.vibrate`. Wheel ticks and button clicks don't buzz.
- **Older goat_os:** a GoatNative without `scanAvailable` keeps the old camera + JS path. The G1 `e2e.js`/`input.js` run that way and still pass.
- Tests skip the intro (`?boot=0`) unless they test it.

## PHONE EDITION (DESIGN §8) — `tests/phone.js`
'web' mode, touch emulation, at 390x844 (iPhone UA, DPR 3) and 412x915 (Android UA, DPR 2.625). It drives the handheld shell with real touch
events: dial swipe, A, B tap, long-press B and the SCAN trigger, plus direct taps on screen rows.
- **Boot:** first launch plays the long boot (7 s). A tap skips it, then the loading screen, then the title. A relaunch plays the short boot (~3 s).
- **Hints and title:** the one-time install hint appears on both iPhone and Android. The title and page `<title>` come from `CB.TITLE` (DATAVORE).
- **Layout:** the 3:4 game screen spans the shell width with no page scroll or overflow. 360x640 renders, a tablet (820x1180) is centred,
  and a landscape phone shows "turn it upright".
- **Play:** new game → SCAN trigger → camera view (JS reader) → dial = wheel → demo code → hatch with dial + A → B skips naming → home →
  SCAN from home → row taps → wild battle (fight, long-press B = hold out of the move menu, run) → dex → B = back.
Screens: `tests/shots/p-390-*.png`, `p-412-*.png`, `p-360x640.png`, `p-tablet-820x1180.png`, `p-landscape-844x390.png`.
G1 regression: `e2e.js` (26/26, 75 shots) and `input.js` (11/11) still pass at 384x512 with `window.GoatNative` present (platform 'g1').
G1 layout and controls are unchanged; only the name reads DATAVORE.

## ROSTER 150 (added to the e2e)
- **2-stage line:** a #100 at lv22 shows "evolve ready", evolves to #101, then reads "final form" (`54-56`).
- **Single:** #124 at lv40 reads "can't evolve" and has no evolve action (`56-mon-single-cant-evolve`).
- **Dex:** 150 entries (`CB.data.DEX_SIZE`). Megas #147-150 are red `???` cells with no number, name or sprite until owned
  (`57-dex-mega-hidden`). The detail page shows the line's chain for 1-, 2- and 3-stage lines, plus the mega once it's owned
  (`58-dex-chain-2stage`, `67-dex-mega-detail`).
- **MEGA SHARD pickup:** a glitch-cache result is injected (no demo code drops a shard), giving a red pulsing reveal with `megaShard` (`59`).
- **MEGA:** the shard used on the wrong beast says "<name> doesn't react to the shard" and nothing is used (`61`). On IRONMAW lv46
  with mood 90: confirm → cutscene (charge → screen tear → burst timed to the `mega` sfx detonation at ~2.8 s, `boss` music) →
  MEGA IRONMAW. One shard is used and the beast screen reads "mega form" (`62-66`).
- No tribe or stage is derived from the id in `ui/` any more; `CB.ui.G.chain/isMega/isSingle/evoStatus` read `CB.data.SPECIES`.

## Screenshots
`tests/shots/01-title.png` … `75-home-night.png`, plus `x-scan-camera-blocked.png`. All were looked at; fixed along the way: wrapped reveal and
bag/box texts (were clipped), enemy status tag overlapping the hp label, toasts leaking onto the next screen, "egg waiting" toast repeating on
every home visit (now only when an egg is *ready*), arena now names the trainer, hatch burst redone (ring + shell shards), breed odds readable
over the helix, team "lead" tag no longer collides with the hp bar, battle crit layered over the class hit, lowHp loop, captureShake per shake.

## Known issues / not covered
- Live links through the public PeerJS broker (0.peerjs.com) can't be reached from this test sandbox. They're tested against a local broker only.
  The first real check is two devices on different networks.
- The pocket native scanner is tested against a fake bridge only. The real CameraX preview placement, focus and speed need a check on the G1 with the new goat_os build.
- Native ML Kit scanning (app) and real haptics can't be exercised headless. The UI path is done (`CB.platform.scanNative`, falling back to the camera)
  but needs a check in the APK on a phone.
- Warming an egg on the phone takes about 8 dial notches per crack. It works, but it's a lot of swiping; we could tune it for phones.
- The mega aura sprite overflows its cell by a few px on the dex detail page and touches the start of the name (it's meant to overflow).
- Real barcode decoding from a camera isn't exercised headless (the fake camera shows a test pattern). CODE's `reader` tests cover decode →
  `CB.scan.decode`; it needs a check on the G1 with a real product.
- Audio is not asserted in tests (headless); SOUND's own `audio/tools/check.js` covers the synth. Music/sfx names wired per SOUND's notes.
- The device clock decides sleep (22:00–07:00): the home music stops at night by design.
- Learning a 5th move when 4 are equipped shows "can learn X (team > moves)"; it's equipped from the moves screen, there's no prompt mid-battle.
- Evolutions that need a key item are done from the bag (use the key on the beast); the after-battle message says so.
- Box sort/release-many and a shop (`CB.game.buy`, `CB.data.SHOP`) are in the engine but have no screen yet.

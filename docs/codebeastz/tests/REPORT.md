# CODEBEASTZ — GUI/integration test report

Run on 2026-12-20. Target: the G1 — 384x512 CSS px WebView, deviceScaleFactor 1.25 (480x640 physical). Chromium (Playwright) headless.

```
NODE_PATH=$(npm root -g) node tests/e2e.js     # full session, 60 screenshots → tests/shots/
NODE_PATH=$(npm root -g) node tests/input.js   # input router, touch, camera-blocked path
node tests/engine.test.js                      # CODE's engine tests
```

## Results
| suite | result |
|---|---|
| `tests/e2e.js` | **PASSED**: 17/17 checks, 60 screenshots, 0 console errors |
| `tests/input.js` | **PASSED**: 11/11 checks |
| `tests/engine.test.js` (CODE) | **26 passed, 0 failed** |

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

## Screenshots
`tests/shots/01-title.png` … `60-home-night.png`, plus `x-scan-camera-blocked.png`. All were looked at; fixed along the way: wrapped reveal and
bag/box texts (were clipped), enemy status tag overlapping the hp label, toasts leaking onto the next screen, "egg waiting" toast repeating on
every home visit (now only when an egg is *ready*), arena now names the trainer, hatch burst redone (ring + shell shards), breed odds readable
over the helix, team "lead" tag no longer collides with the hp bar, battle crit layered over the class hit, lowHp loop, captureShake per shake.

## Known issues / not covered
- Real barcode decoding from a camera isn't exercised headless (the fake camera shows a test pattern). CODE's `reader` tests cover decode →
  `CB.scan.decode`; it needs a check on the G1 with a real product.
- Audio is not asserted in tests (headless); SOUND's own `audio/tools/check.js` covers the synth. Music/sfx names wired per SOUND's notes.
- The device clock decides sleep (22:00–07:00): the home music stops at night by design.
- Learning a 5th move when 4 are equipped shows "can learn X (team > moves)"; it's equipped from the moves screen, there's no prompt mid-battle.
- Evolutions that need a key item are done from the bag (use the key on the beast); the after-battle message says so.
- Box sort/release-many and a shop (`CB.game.buy`, `CB.data.SHOP`) are in the engine but have no screen yet.

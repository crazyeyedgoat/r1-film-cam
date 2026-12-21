# CODEBEASTZ — design brief (working title, may be renamed)

A barcode-scanning monster game for the **G1** (a Rabbit r1 running goat_os). Inspired by Radica's
*Skannerz* (2000), Pokémon and Digimon V-Pets. Scan real product barcodes with the G1's camera to
hatch eggs, meet wild monsters, fight them, capture them, raise, train and breed them.

The world is goat_os: grimy cyberpunk / Matrix / Blade Runner / Beta Decay. Monsters are
"code-beasts": creatures that live inside barcodes and leak out when scanned. The goat_os mascot
**Scrapwire** (a cyber-goat; sprite at `art/ref/scrapwire.png`) is the secret 100th monster.

---------------------------------------------------------------------------------------------------
## 1. The device (hard constraints)

* **Screen:** 480x640 physical. Inside goat_os the WebView is **384x512 CSS px**. Design every screen
  at a **240x320 logical pixel-art canvas**, then scale it with integer-ish zoom and
  `image-rendering: pixelated` to fill the window (see film_cam `docs/app.js` `fit()` for the zoom trick).
  Also works in a desktop browser at any size (letterbox, keep aspect 3:4).
* **Controls (the whole game must be playable with these alone, touch is a bonus):**
  - scroll wheel up/down → `goat.input('wheel', -1 | 1)` and window events `scrollUp` / `scrollDown`
  - side button single press → `goat.input('press', 0)` and window event `sideClick`
  - side button hold (>380 ms) → `goat.input('holdStart')` … `goat.input('holdEnd')`
    (also window events `longPressStart` / `longPressEnd`)
  - double / triple press is taken by goat_os: it EXITS the game back home. So: wheel = move,
    press = select/confirm, hold = back/cancel (or "charge" inside battle/hatch mini-games).
  - touch / click works too. On a computer: arrows = wheel, Space/Enter = press, Esc or B (held) = hold.
  - The page must define `window.goat = { input(kind, arg) {...} }` to receive those calls.
* **Camera:** `navigator.mediaDevices.getUserMedia` works inside goat_os for pages on `*.github.io`.
  The G1's camera rotates (front/back); copy the fallback logic from `docs/app.js` (`getStream`).
  No Google Play Services on this Android, so the browser `BarcodeDetector` API is NOT available:
  decode in JS with a vendored library in `vendor/` (e.g. `@zxing/library` UMD from npm, copied in;
  no CDNs at runtime — the game must work offline once loaded). EAN-13, UPC-A, EAN-8, UPC-E, Code-128
  at minimum. Always offer a fallback: type the digits with the wheel, and a "demo codes" list for testing.
* **Performance:** MediaTek MT6765, Android WebView. Keep it light: one canvas, 30 fps max, no big libs.
* **Hosting:** GitHub Pages at `https://crazyeyedgoat.github.io/r1-film-cam/codebeastz/`.
  Plain static files. No build step, no bundler, no npm at runtime. Plain `<script>` tags, one global
  namespace `window.CB`. Save game in `localStorage` key `codebeastz:save`.

---------------------------------------------------------------------------------------------------
## 2. Core loop

1. **Start:** title → "scan your first barcode" → the code makes an **egg** (its look and the
   species inside come from the barcode) → hatch it (wheel to warm it, press to tap the shell,
   cracks, hatch animation) → name it (optional) → your starter.
2. **Home:** your lead monster lives on the home screen (idle animation, mood, hunger-lite, sleeps at night
   by the device clock). Menu: SCAN · TEAM · BATTLE · TRAIN · BREED · DEX · BAG · OPTIONS.
3. **Scan** any barcode. Results are **deterministic per barcode** (same code → same result always;
   a code can be re-scanned once per real day for its item/encounter, to stop farming):
   - ~55% **wild encounter** → you must **battle** it. Weaken it, then you can try to **capture**
     (chance from its HP %, rarity, variant). Win without capturing = XP + maybe an item.
   - ~15% **egg** (species tends to be common/uncommon, can be any tribe)
   - ~20% **item** (food, potions, training chips, capture "shackles", breeding catalysts…)
   - ~5% **heal code** (full team heal, like Radica codes in Skannerz)
   - ~5% **glitch**: rare/odd event (a holo encounter, a "grudge match" with a dissolved monster, a data storm…)
4. **Keep or dissolve:** after a capture or hatch, choose KEEP or DISSOLVE. Dissolving turns it
   into **scrap data** (currency for training/breeding/items). Team = 3 active, storage box = 60.
5. **Battle:** turn-based, 1 v 1 with switching, team of 3 (Skannerz-style). Moves have class
   and power. CPU ladder ("the Arena") for XP and loot.
6. **Train:** short mini-games driven by wheel/button timing that raise a stat (ATK/DEF/SPD/HP).
7. **Breed:** two monsters (level 10+) + scrap data → an egg. Child species from parents' lines,
   inherits a move, chance of special/holo higher if parents are special/holo.
8. **Evolve:** each line has 3 stages; evolve at level thresholds (stage 2 at Lv 16, stage 3 at Lv 34,
   some need an item or a specific barcode type).
9. **Dex:** 100 entries, seen / caught, per-variant tick boxes (normal/special/holo).

---------------------------------------------------------------------------------------------------
## 3. Monsters

* **100 species.** 3 tribes × 11 evolution lines × 3 stages = 99, plus #100 **SCRAPWIRE** (secret, single stage).
  - **id = tribe*33 + line*3 + stage**, tribe 0..2, line 0..10, stage 0..2. id 99 = Scrapwire.
  - Tribes (factions, each with its own look and palette family):
    - **0 RUST** — machine / scrap / chrome / rust / oil. Cold steel, orange rust, hazard yellow.
    - **1 ROT** — bio / sewer / fungus / mutant flesh / toxic. Sick greens, bruise purples, bile.
    - **2 VOID** — glitch / occult / signal / ghost-in-the-wire. Black, cyan, magenta, static.
  - Classes (rock-paper-scissors, like Skannerz): **MAGIC beats POWER, POWER beats TECH, TECH beats MAGIC**
    (×1.5 / ×0.67). Class is per species and independent of tribe (each tribe mixes all three classes).
* **Variants (every species has all three):**
  - **normal**
  - **special** (~1 in 12): alternate palette + a signature **ability** slot unlocked + small stat boost (+8%).
  - **holo** (~1 in 64): holographic animated shimmer, unique palette, +15% stats, gets BOTH abilities,
    plays a shine sound when it appears. Holo eggs glitter.
* **Rarity tiers 1-5** per species (common → mythic); stage 3s and some lines are rarer. Barcode → species
  pick is weighted by rarity.
* **Stats:** HP, ATK, DEF, SPD (+ hidden per-individual 0-15 "genes" for each, from the barcode),
  level 1-50, XP curve. **Abilities:** passive effects (e.g. "Rustproof: immune to corrode",
  "Feral: +ATK when below 1/3 HP"). ~30 abilities shared across species.
* **Moves:** ~60 moves total, each: name, class, power, accuracy, PP-less (use "heat": moves have a
  cooldown of 0-2 turns instead of PP, simpler on a tiny screen), optional effect
  (corrode/poison, stun, shield, drain, buff/debuff, multi-hit). Each species learns 4-6 over its levels,
  max 4 equipped.

---------------------------------------------------------------------------------------------------
## 4. Module contracts (THE interfaces — keep to them so the four of us can work in parallel)

Load order in `index.html`: `vendor/*` → `audio/sfx.js` → `audio/music.js` → `art/*.js` → `src/*.js` → `ui/*.js`.
Everything hangs off `window.CB`. Each module must load without the others present (guard with `CB.x && …`).

### Art (owner: ART) — `art/`
```js
CB.art.SIZE = 32;                                  // monster sprite logical size (32x32), drawn crisp
CB.art.drawMonster(ctx, speciesId, variant, {x, y, scale=1, frame=0, flip=false, hurt=false, fade=1, t=ms})
CB.art.drawEgg(ctx, eggStyle, {x, y, scale=1, crack=0..3, wobble=0..1, holo=false, t})
//   eggStyle = {tribe, pattern 0..7, hue 0..1}  (code derives it from the barcode)
CB.art.drawIcon(ctx, name, x, y, scale=1)          // 16x16 UI icons: scan team battle train breed dex bag options
                                                   // heart food potion chip shackle scrap heal glitch star holo
                                                   // magic tech power rust rot void lvlup
CB.art.drawBackdrop(ctx, kind, t)                   // full 240x320 backgrounds: home, battle_rust, battle_rot,
                                                   // battle_void, arena, scan, hatch, breed, lab
CB.art.palette = { ui: {...named colours...}, tribe: [ {...}, {...}, {...} ] }
CB.art.fx(ctx, name, {x, y, t, ...})              // small effects: hit, crit, magic, tech, power, heal, capture,
                                                   // dissolve, sparkle, levelup, hatch_burst
```
Monster art is **procedural pixel art from hand-designed parts** (heads, bodies, limbs, tails, horns,
eyes, mouths, details) per line, so 100 species × 3 variants are coherent and readable at 32x32.
Each stage of a line is recognisably the same creature growing up. 2-frame idle animation minimum.

### Audio (owner: SOUND) — `audio/`
```js
CB.sfx.play(name, {vol}?)   // names: tick select back error scanStart scanBeep scanFail encounter
                             // eggWarm eggCrack hatch keep dissolve capture captureFail
                             // hitMagic hitTech hitPower crit miss faint statUp statDown heal
                             // levelUp evolve breed train trainPerfect victory defeat holoShine
                             // specialShine item coin lowHp
CB.sfx.cry(speciesId, variant)   // procedural per-species monster cry (pitch/timbre from id, tribe-flavoured)
CB.sfx.setLevel('on'|'quiet'|'off'); CB.sfx.unlock()  // unlock on first user input (autoplay rules)
CB.music.play(track) / CB.music.stop()   // tracks: title home scan battle arena boss hatch evolve
                                          // looping, synthesized with WebAudio, light on CPU
```
No audio files needed (synthesized WebAudio, like goat_os `docs/goatos/sfx.js`), small .ogg allowed if tiny.

### Engine (owner: CODE) — `src/`
```js
CB.data.SPECIES[id]   // {id, name, tribe, line, stage, cls:'magic'|'tech'|'power', rarity:1..5,
                      //  base:{hp,atk,def,spd}, learn:[[lvl,moveId],...], abilities:[normalAbility, specialAbility],
                      //  evolve:{at:lvl, item?:id, to:id} | null, blurb:'dex text'}
CB.data.MOVES[id]     // {id, name, cls, power, acc, cool, effect?:{...}}
CB.data.ABILITIES[id] // {id, name, desc}
CB.data.ITEMS[id]     // {id, name, kind:'food'|'potion'|'chip'|'shackle'|'catalyst'|'key', desc, ...}
CB.mon.create(speciesId, {variant, level, genes, from}) → Monster  // {uid, sp, variant, nick, lvl, xp,
                      //  hp, stats:{hp,atk,def,spd}, genes, moves:[ids], ability, mood, hunger, born, from}
CB.mon.gainXp(m, n) → [{t:'levelUp', lvl}, {t:'learn', move}, {t:'canEvolve', to}]
CB.mon.evolve(m), CB.mon.heal(m)
CB.scan.decode(digits:string) → {kind:'encounter'|'egg'|'item'|'heal'|'glitch', ...details}
                      // deterministic hash of the digits (+ day for cooldown). Validates check digits.
CB.battle.start(team, enemyTeam, {wild:true, canCapture:true, arena?}) → Battle
battle.choose({move:i} | {switch:i} | {item:id} | {capture:true} | {run:true}) → events[]
                      // events: {t:'move', side, move, dmg, eff, crit, miss}, {t:'status', ...},
                      // {t:'faint', side}, {t:'switch', side, i}, {t:'captureTry', shakes, ok},
                      // {t:'end', result:'win'|'lose'|'run'|'captured', xp, loot}
                      // UI animates events in order; engine never touches the DOM.
CB.breed.canBreed(a, b) → {ok, why}; CB.breed.make(a, b) → Egg {style, sp, variant, genes, steps}
CB.train.run(statName) → minigame spec the UI renders;  CB.train.apply(m, stat, score)
CB.save.load() / CB.save.save(state) / CB.save.reset()   // versioned, migrates old saves
CB.state  // the live game state: {player:{name, scrap, bag:{}, scannedToday:{}}, team:[], box:[], dex:{}, eggs:[], flags:{}}
```
All engine code is pure logic + `CB.state`; deterministic RNG via a seeded PRNG (`CB.rng(seed)`).
Ship `tests/engine.test.js` (node, no deps) that exercises scan determinism, battle, capture, breed, save.

### GUI + integration (owner: GUI/TEST) — `index.html`, `ui/`, `tests/`
Screen manager on a single 240x320 canvas (plus optional DOM overlay only for the camera `<video>` and
text entry), input router (wheel / press / hold / touch / keys), all screens: title, hatch, home, menu,
scan (camera + decode + manual entry + demo codes), encounter, battle, capture, keep/dissolve, team,
box, train mini-games, breed, evolve, dex, bag, options. Pixel font (VT323 / Share Tech Mono are in
`docs/goatos/*.woff2`, or draw a bitmap font). Playwright tests in `tests/` drive the game headless
with simulated wheel/press/hold and screenshot every screen at 384x512.

---------------------------------------------------------------------------------------------------
## 5. Look & feel

* goat_os palette: near-black `#030504`, terminal green `#7dffa0` / `#3fa868` / `#1f5a3a`,
  blood red `#d11a2a` / `#ff4a57`, rust orange `#e07a2a`, bone `#e8e2d0`, cold teal `#5aa0b0`.
* Scanlines, grime, dither, CRT glow — but monsters must READ clearly (strong silhouettes, 1-px dark outline).
* Text is short and punchy, lowercase terminal style ("a wild CORRODOX leaks out of the code").
* Every action has a sound and a tiny animation. Holo things shimmer. Battles shake the screen on crits.

---------------------------------------------------------------------------------------------------
## 6. Working rules for the team

* **One folder:** `docs/codebeastz/` in `/home/claude/r1-film-cam`. Own your folder; don't edit another
  role's files — ask in HANDOFF.md instead. Shared files (`DESIGN.md`, `HANDOFF.md`) are append/edit-with-care.
* **Hand-off notes:** append to `HANDOFF.md` whenever you finish something another role needs, or need
  something from them: `## [time] FROM <role> → <role|ALL>` then what's ready, the exact API/file,
  what's stubbed, what you need. Read HANDOFF.md before starting each chunk of work and act on notes to you.
* **Don't git commit or push** — the lead (main Claude) commits and deploys.
* Keep everything working in a plain desktop browser too (headless Chromium via Playwright is installed
  globally: `NODE_PATH=$(npm root -g) node script.js`, `require('playwright')`).
* Each role writes `<role>/README.md` describing what's there and how to preview/test it.

---------------------------------------------------------------------------------------------------
## 7. ROSTER 150 (added 2026-12-20 by the lead — supersedes the "100 species" parts of §3/§4)

The owner wants **150 monsters**, with varied evolution: some never evolve, some evolve once, some twice, and a
few have a **secret MEGA evolution**. Existing ids 0-99 are FROZEN (names, art, data, saves all keep working).
The 50 new species take ids **100-149**. Code must stop deriving tribe/line/stage from the id: every species
carries explicit fields `{tribe, line, stage, stages, evolve, mega}` and art/sound/UI read those (CODE exposes
`CB.data.SPECIES[id]`; ART keeps its own table for drawing, keyed by id).

| ids | what | count |
|---|---|---|
| 0-98 | the original 33 three-stage lines (unchanged) | 99 |
| 99 | SCRAPWIRE (secret, unchanged) | 1 |
| 100-123 | **12 two-stage lines** (evolve once): line k = ids 100+2k (base), 101+2k (evolved). Lines 0-3 RUST, 4-7 ROT, 8-11 VOID | 24 |
| 124-144 | **21 single-stage species** (never evolve): 124-130 RUST, 131-137 ROT, 138-144 VOID. Mix of quirky commons and a few strong rares | 21 |
| 145 | **a new mythic single** (VOID-ish or tribe-less, the "final boss" of the code world; rarity 5, encounter only via a glitch event) | 1 |
| 146-149 | **4 secret MEGA forms**: 146 MEGA of IRONMAW (#2, RUST), 147 MEGA of FRANKENKONG (#53, ROT), 148 MEGA of CATASTROFE (#68, VOID — the tuxedo cat, the owner's cat Kuro), 149 MEGA of SCRAPWIRE (#99) | 4 |

**Evolution rules**
* 3-stage lines: Lv16 and Lv34 (as now). 2-stage lines: evolve at **Lv22** (a couple need an item instead). Singles: never.
* Singles get slightly higher base stats than a stage-1 to compensate (they're complete as they are); the rares among
  them are as strong as a stage-3.
* **MEGA (secret):** a final form at **Lv45+**, mood high, holding a **MEGA SHARD** (new item, obtainable ONLY from rare
  glitch events, never sold). Use from the bag on the eligible beast. Megas are hidden in the dex as `???` until
  obtained; they keep the base form's variant (special/holo megas exist). +25% stats over the base, a unique
  signature move and ability each. A mega is a permanent evolution (simpler on a tiny screen than battle-only).
* Class balance across all 150 stays roughly even (magic/tech/power) and every tribe keeps all three classes.
* Scan weighting: new commons appear about as often as old commons; the mythic #145 and megas never appear from scans.

**Art**: the 50 new species need the same quality as the originals (32x32, outline, idle frames, special/holo), each
2-stage pair recognisably the same creature; singles must be iconic on their own; megas are a big dramatic upgrade of
the base sprite (more armour, glow, aura, may overflow the cell slightly with an aura effect), clearly the same beast.

---------------------------------------------------------------------------------------------------
## 8. PHONE EDITION (added 2026-12-20 by the lead)

The owner wants to trial the game with friends: an **Android app** (installed from an APK file) and a free **web
version for iPhone** (installable to the home screen, no App Store, no paid Apple account). The **G1 version must stay
exactly as it is** (same files, same boot via goat_os, same controls). One shared game; a platform layer picks the mode.

* **Name:** "CODEBEASTZ" is a placeholder. The title/logo text must come from ONE constant (`CB.TITLE`), so a rename is a
  one-line change. Don't bake the name into images.
* **Modes** (`CB.platform.kind`): `'g1'` (goat_os bridge present — unchanged), `'app'` (inside the Capacitor Android app),
  `'web'` (any other browser: iPhone/Android/desktop — the phone layout).
* **Phone layout (app + web):** the 240x320 game screen sits at the top, crisp, integer-scaled where possible; below it a
  **virtual handheld scanner shell** (a nod to Skannerz / V-pets, goat_os grime): a scroll **wheel/dial** you swipe up/down
  (= wheel), an **A** button (= press), a **B** button (= hold/back; long-press B = hold), plus a big **SCAN** trigger
  that jumps to the scanner. Direct taps on menu rows keep working. Portrait only, respects notches/safe areas,
  no page scroll/zoom/bounce, works one-handed.
* **Boot (NOT the G1's):** must NOT feature Scrapwire. ~1.5 s nod to goat_os (green terminal lines, a few glyphs:
  e.g. `goat_os // spawning <title>.exe`), then CODEBEASTZ's own identity: a barcode materialises, a red laser sweeps it,
  the bars tear apart into claw marks / monster silhouettes (from the roster, not Scrapwire) rushing past, an egg cracks
  into the logo (`CB.TITLE`) + tagline "scan. hatch. fight. breed.". First launch ~7 s; later launches ~3 s; tap skips.
  Sound + haptics in sync. Then a short goat-styled loading screen while assets warm up.
* **Android app:** Capacitor wrapper (project in `apps/codebeastz-android/` at the repo root), built by GitHub Actions into
  an APK release `codebeastz-N`. Native barcode scanning via ML Kit (`@capacitor-mlkit/barcode-scanning`), falling back to
  the JS reader (`CB.reader` + `src/blurean.js`) if Play Services are missing. Haptics via `@capacitor/haptics`.
  Immersive full screen, app icon + adaptive icon, Android 12+ system splash = dark background + icon, then our boot.
  Signing: workflow uses secrets `CB_KEYSTORE_B64 / CB_KEYSTORE_PASS / CB_KEY_ALIAS / CB_KEY_PASS` when present (so
  friends can update over the top), else a debug build. Never put keys in the repo.
* **Web/iPhone:** `manifest.webmanifest`, service worker (offline after first load), iOS home-screen meta tags + icons, a
  one-time hint "Share → Add to Home Screen". Camera scanning uses the JS reader (phone cameras autofocus up close).
  Vibration where the browser allows (Android web yes, iOS no).
* **Online play is NOT in this phase** (friend codes / trades / battles come next) — but keep saves and the battle engine
  ready for it (no DOM in the engine, deterministic RNG).

---------------------------------------------------------------------------------------------------
## 9. LINK — playing with friends, no server, no accounts (added 2026-12-21 by the lead)

Owner: "Let's go" on online play for a friends trial. Zero cost, zero sign-up. Works on all three editions
(pocket / app / web) and across them (a pocket device can battle a phone). New home-menu item **LINK**.

1. **Ghost battles (async):** "share my team" makes a **team code** (compact, versioned, checksummed, prefix `DV1-T`),
   shown as a **QR code** on screen + a short text form + the share sheet (CB.platform.share). "fight a ghost": scan the
   QR with the normal scanner, or paste/type the text → battle an AI-controlled copy (no capture, XP + scrap only,
   uses the arena AI). Saved ghosts list (last 10) to rematch.
2. **Live link (sync, peer-to-peer WebRTC):** host shows a 5-letter **LINK CODE**, friend enters it (wheel letter picker /
   keyboard) → connected. Signalling via PeerJS's free public broker (vendored PeerJS client, no npm at runtime; public
   STUN). Then:
   * **live battle:** lockstep — host picks the RNG seed; each turn both sides lock in a choice, exchange choices, and
     BOTH run the deterministic CB.battle engine; compare a per-turn state hash, on desync show "signal corrupted" and end
     as a draw. Timeouts: 60 s per turn (auto-pick), disconnect = forfeit after 30 s. No capture; XP + scrap.
   * **live trade:** each side offers one beast (not the last one in the team, not a mega? — megas CAN be traded),
     both confirm, swap atomically (send, ack, then commit both saves). Traded beasts remember the original trainer name.
3. **Gift codes:** send one beast as a one-time code (prefix `DV1-G`, QR + text); it leaves your box when you make it;
   the receiver redeems it once (redeemed ids remembered locally). Honour system — this is a friends trial; saves are
   local and editable, so don't over-engineer anti-cheat. Checksums catch typos only.
4. **Player identity:** a trainer name (from the save) + a random 4-char tag; shown on link screens.
5. **Limits to say in the UI:** some networks (strict mobile carriers / CGNAT) can block direct links — then use ghost
   battles. Peers see each other's IP address (normal for P2P; fine between friends).
6. **Also this round:** make egg-warming on phones much less swipe-heavy (owner feedback) without changing the pocket feel.

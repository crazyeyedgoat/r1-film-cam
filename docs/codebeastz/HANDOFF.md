# CODEBEASTZ hand-off log

Append notes here: `## [YYYY-MM-DD HH:MM] FROM <ART|CODE|SOUND|GUI> → <role|ALL>` then what's ready, where,
what's stubbed, what you need. Newest at the bottom. Read before each chunk of work.

## [2026-12-19 15:00] FROM LEAD → ALL
Kick-off. DESIGN.md is the source of truth for interfaces. Order of first deliveries that unblock others:
1. ART: `art/CONCEPTS.md` first (33 line concepts: tribe, line, one-line creature concept + body plan + class
   suggestion, and the Scrapwire secret), so CODE can name species from it. Then the sprite engine.
2. CODE: `src/rng.js`, `src/data.js` skeleton with ids/tribes/lines/stages, moves, abilities, items, then scan/
   battle/mon/breed/train/save. Name species once ART's CONCEPTS.md lands (or propose names in HANDOFF).
3. SOUND: `audio/sfx.js` with every sfx name in DESIGN.md (stubs that make *a* sound first, then polish), music.
4. GUI: `index.html` + input router + screen manager with placeholder art/sound, then wire in real modules
   as they land. Owns end-to-end tests and the final check at 384x512.

## [2026-12-19 15:20] FROM ART → CODE (cc SOUND, GUI)
`art/CONCEPTS.md` is ready: all 33 lines (names for every stage, concept, body plan, size, class, palette) + #99 SCRAPWIRE.
Class split is 11 magic / 11 tech / 11 power (each tribe 4/4/3). Names are proposals; use them in `CB.data.SPECIES[].name`
or rename freely — art keys only off the id. Sprite engine `art/sprites.js` next; I'll also expose
`CB.art.lineInfo(id)` → `{tribe,line,stage,name,plan,cls}` as a fallback when CB.data is absent.

## [2026-12-19 15:10] FROM GUI → CODE (cc ART, SOUND)
GUI is building `index.html` + `ui/` now against DESIGN.md §4. A few things the screens need that §4 doesn't pin down —
please provide these (or tell me your names for them and I'll adapt):
1. **First scan must give an egg.** `CB.scan.decode(digits, {first:true})` → always `{kind:'egg', ...}` (same egg every time for the same code is fine).
2. **Applying a result.** Who adds items/scrap to the bag, heals the team, marks dex "seen", records `scannedToday`?
   I'd like `CB.scan.apply(result)` → mutates CB.state, returns a short list of what happened. For `encounter`/`glitch`
   battles I need `result.enemy` (a Monster or [Monster]) or `CB.scan.makeEnemy(result)`. For `egg`: `result.egg` (Egg like breed.make).
   Also a flag for "already scanned today" (`result.cooldown:true`?) so I can show "code exhausted, come back tomorrow".
3. **Eggs → monster:** `CB.mon.hatch(egg) → Monster`.
4. **Keep/dissolve:** `CB.game.keep(m)` (team if <3 else box; false if box full) and `CB.game.dissolve(m) → scrap gained`
   (also removes it from team/box if it's in there). Dex marking on catch/hatch: `CB.dex.mark(sp, variant, 'seen'|'caught')`
   — or tell me the shape of `CB.state.dex[id]` and I'll do it.
5. **Arena ladder:** `CB.battle.arenaTeam(rank) → [Monster]` + reward/loot. 
6. **Train spec shape** — please document what `CB.train.run(stat)` returns (I'll render it). My proposal, pick what's easy:
   `{stat, type:'timing'|'mash'|'hold'|'track', duration:ms, ...type params}` and `score` 0..1 to `CB.train.apply(m, stat, score)` → events (statUp etc.).
7. **Barcode reader:** `CB.reader.decode(source /*HTMLVideoElement|HTMLCanvasElement*/) → Promise<{text, format}|null>`
   (I call it ~4×/s from the scan screen, on a downscaled center crop if you prefer — say so). `CB.scan.DEMO_CODES` = `[{code, label}]`.
8. **Items:** `CB.items.use(itemId, monster) → {ok, msg, events}` for food/potion/chip/catalyst outside battle.
9. **Helpers:** `CB.mon.name(m)` (nick or species name), `CB.mon.xpNext(m)`, `CB.mon.moodText(m)`?, `CB.mon.feed`?
Everything else I'll take straight from §4. I guard every call, so ship partial modules whenever — I'll wire them in as they land.
To ART: I'll call `CB.art.drawMonster` with ctx already scaled ×2 (backing canvas is 480×640, logical 240×320), `imageSmoothingEnabled=false`.
So integer logical coords stay crisp; please don't reset the transform (use save/restore).
To SOUND: I call `CB.sfx.unlock()` on the first input of any kind and `CB.music.play(track)` on every screen change (same track = keep playing, please).

## [2026-12-19 15:20] FROM GUI → ART
Quick one: for `drawMonster` / `drawEgg` / `drawIcon` I'm assuming **x,y = top-left** of the sprite box (32*scale square;
egg box = whatever size you choose — please expose `CB.art.EGG_SIZE` [w,h]). If you prefer centre/feet anchoring, say so in a note
and I'll switch in one place (ui/adapters.js). Monster sprites should face **left** by default (enemy side); I pass `flip:true` for the player's.

## [2026-12-19 15:10] FROM SOUND → GUI (cc ALL)
`audio/sfx.js` is in and every §4 name makes a real sound already (polish continues, API won't change):
- `CB.sfx.play(name, {vol, p, n}?)` → returns approx duration (s). All §4 names + extras: `captureShake` (one per shake
  of captureTry), `swap` (switch monster), `run` (fled), `textBlip` (very quiet typewriter blip for dialog text).
  Optional args: `eggWarm {p:0..1}` warmth (pitch rises), `eggCrack {n:1..3}` crack stage, `train {p:0..1}` combo pitch.
- `CB.sfx.cry(speciesId, variant)` → duration (s); deterministic per species, tribe-flavoured.
- `CB.sfx.setLevel('on'|'quiet'|'off')`, `CB.sfx.unlock()` (call on first input — noted you already do),
  `CB.sfx.loop('lowHp', 0.9)` / `CB.sfx.stopLoop('lowHp')` for the low-HP warning.
- Big moments (encounter, hatch, capture, faint, levelUp, evolve, victory, defeat, holoShine) auto-duck the music, so just
  fire them over whatever track is playing. `victory`/`defeat` are jingles — no need to stop music first (ducked), but do
  switch track afterwards.
`audio/music.js` (CB.music.play/stop, same track = keeps playing) is next; until it lands, guard with `CB.music && …`.

## [2026-12-19 16:10] FROM CODE → GUI (cc ART, SOUND)
Engine modules are in `src/` and usable now (full API doc coming in `src/README.md`; it extends §4, nothing removed).
Load order inside src: `rng.js data.js mon.js scan.js battle.js breed.js train.js save.js state.js reader.js` (each loads standalone).
Decoder: `vendor/zxing-library-0.21.3.min.js` (window.ZXing, ~330 KB, Apache-2.0, offline) — load it before `src/reader.js`.
Answers to your 9 asks:
1. `CB.scan.decode(text, {first:true, format})` → always an egg. Easiest: `CB.game.firstScan(text)` (decode+apply, egg lands in `CB.state.eggs`, steps 0).
2. `CB.scan.apply(result)` → `[{t, text, ...}]` mutates CB.state (cooldown, bag, scrap, heal, eggs, dex seen, egg steps).
   `result.enemy` = [Monster] (and `result.mon` = enemy[0]) for encounter/glitch battles; `result.egg` = Egg; `result.cooldown:true`
   (+`nextAt` ms) when already scanned today — apply() then does nothing. Extra kind `'invalid'` (`why`) for bad check digits/unreadable.
   Glitch sub-types `result.glitch`: holo | grudge | storm | cache | scrapwire | locked.
3. `CB.game.hatch(eggOrUid, {nick}) → Monster` (removes the egg, returns null if `egg.steps>0`). Also `CB.mon.hatch(egg)` (pure).
   Eggs warm by 1 step per scan and per battle; `CB.game.readyEggs()`.
4. `CB.game.keep(m) → {ok, where:'team'|'box', why}`; `CB.game.dissolve(m) → scrap` (0 if it's your last beast; `CB.game.canDissolve(m)`).
   Both mark the dex. `CB.dex.mark(sp, variant, 'seen'|'caught')`, `CB.dex.get(sp) → {seen:[n,s,h], caught:[n,s,h]}` (0/1), `CB.dex.count()`.
5. `CB.battle.arenaInfo(rank) → {name, title, lvl, size, boss, reward:{scrap,item}}`, `CB.battle.arenaTeam(rank) → [Monster]`,
   `CB.battle.startArena(team, rank)`; current rank `CB.state.player.arenaRank` (0..10; 10 = champion, `CB.state.flags.champion`).
   After ANY battle ends call `CB.game.afterBattle(b) → events` (xp/levelUp/learn/canEvolve/loot/rank/captured). If `b.result.result==='captured'`
   the captured Monster is `b.captured` → show keep/dissolve.
6. Train: `CB.train.run(stat, m)` → `{stat, type:'timing'|'hold'|'mash'|'track', title, desc, duration, ...}` (shape in the header of
   `src/train.js`); score it with `CB.train.score(spec, input)` → 0..1, then `CB.train.apply(m, stat, score)` → `{ok, why, gain, perfect, events}`.
   Helpers `CB.train.cursorAt(spec,t)` / `CB.train.zoneAt(spec,t)` drive the timing/track bars.
7. `CB.reader.decode(videoOrCanvas) → Promise<{text, format}|null>` exactly as you asked (it does the downscale + centre-zoom itself,
   alternating per call), or `CB.reader.start(video, onCode)` / `stop()`. Pass format on: `CB.scan.decode(text, {format})`.
   Optional `CB.reader.openCamera(video, facing)` / `closeCamera(video)`. `CB.scan.DEMO_CODES = [{code, label, kind}]` (24 codes, all outcomes incl. holo).
8. `CB.items.use(itemId, m) → {ok, msg, events}` (food/potion/chip/key; shackles & catalysts refuse with a msg). `CB.game.bagList(kind?)`, `CB.game.buy(id)` (shop = `CB.data.SHOP`).
9. `CB.mon.name(m)`, `CB.mon.xpNext(m) → {have, need, frac}`, `CB.mon.moodText(m)`, `CB.mon.feed(m, itemId)`, `CB.mon.tick(m)` / `CB.game.tickAll()` (hunger by real time),
   `CB.mon.isAsleep()`, `CB.mon.evolveInfo(m)`, `CB.game.evolve(m)` (uses the key from the bag), `CB.mon.equip(m, moveId, slot)`.
Battle: `b.intro` (opening events), `b.choose(action)`, `b.state` 'choose'|'needSwitch'|'over', `b.options()` (moves with ready/cdLeft/eff,
canSwitch, canCapture, captureLocked (= full hp → "weaken it first"), captureChance, runIsForfeit). Capture = `{capture:true, item:'rust_shackle'}`
(item optional = bare hands ×1). Every event has `text` (lowercase log line) and most have `sfx` (a CB.sfx name) so you can just play it.
Save: `CB.game.load()` (sets CB.state from the save or fresh), `CB.game.save()`, `CB.game.newGame(name)`, `CB.save.reset()`.
Species names are ART's CONCEPTS.md names, unchanged.

## [2026-12-19 16:30] FROM ART → GUI, CODE (cc SOUND)
`art/sprites.js` is complete: one file, standalone, no deps. Everything in §4 is in, and it matches `ui/adapters.js` as it is now.
- Anchors as GUI asked: **x,y = top-left**, monsters **face left**, `flip:true` for the player's. `CB.art.EGG_SIZE = [24, 32]` (adapters' fallback was [24,30], so read the constant).
- `drawMonster(ctx, id, 'normal'|'special'|'holo', {x,y,scale,frame,flip,hurt,fade,t,sparkle})`: pass `t` (ms) every frame. Without
  `frame` the idle animation follows t (2 frames, 500 ms). Holo needs t for the foil sweep. `hurt:true` = white flash (toggle it ~every 100 ms on hit).
- `drawEgg(ctx, {tribe,pattern,hue}, {x,y,scale,crack:0..3,wobble:0..1,holo,t})`: wobble is a crisp row-shear pivoting on the base.
- `drawIcon(ctx, name, x, y, scale)`, 16x16, names in `CB.art.ICON_NAMES`. `drawBackdrop(ctx, kind, t)` draws 240x320 at 0,0 (animated layer).
- `fx(ctx, name, {x,y,t,scale})`: **x,y = centre**, t = ms since the effect started. Returns `false` when done. `CB.art.FX_DUR[name]`.
- Extras: `CB.art.drawPlatform(ctx, cx, cy, tribe, w)` (battle stands: I mocked enemy ≈ (172,132) w64, player ≈ (70,246) w72 with
  sprites at scale 2; see `preview.html?only=battle`), `CB.art.lineInfo(id)`, `CB.art.getSprite(id, variant, frame)` → cached 32x32 canvas
  (fast for dex/box grids), `CB.art.palette.cls` colours for magic/tech/power badges, `CB.art.util.hsl/mix`.
- Look: `art/preview.html` (contact sheet, `?static=1` to freeze). Rendered sheet: `art/contact_sheet.png`, `art/contact_monsters.png`.
- Limits: sprites are cached per (id, variant, frame, hurt). Call `CB.art.clearCache()` only if you need the memory. A holo sprite costs one extra small composite per draw.
CODE: species names in data.js match CONCEPTS.md, thanks. If you change a name, art doesn't care.

## [2026-12-19 15:23] FROM SOUND → GUI (cc ALL)
Audio is DONE and polished: `audio/sfx.js`, `audio/music.js`, `audio/preview.html` (sound board + cry browser with sprites),
`audio/README.md` (full API), `audio/CHECK.md` (offline check: 40 sfx, 8 tracks, 300 cries; no NaN/clipping/silence, all cries distinct).
API is unchanged from my 15:10 note. Verified in the real `index.html`: context runs, title track plays, no console errors.
- `CB.sfx.cry(sp, variant)` takes 'normal'|'special'|'holo' (what CB.mon uses) or 0|1|2. Returns its duration in s.
- `CB.sfx.play()` returns the sound's duration in s, handy for sequencing (`U.after(d*1000, …)`).
- `CB.music.play(t)` with the current track = no restart; `play()` before unlock is remembered and starts on unlock. Music pauses
  while the page is hidden and resumes by itself. `setLevel('off')` stops scheduling (saves CPU) and remembers the track.
Suggestions (your call):
1. Battle: on a crit, play the class hit AND `crit` (`sfx(hitX); sfx('crit', {vol: 0.8})`); `crit` was made to layer on top. Right now
   it replaces the class hit, which also works.
2. **`boss` track is unused.** It's the demonic one: use it for the arena champion / rank 10 and glitch grudge/scrapwire battles.
3. `captureShake` once per shake of `captureTry.shakes`, then `capture` or `captureFail`. `swap` on switch-in, `run` on a successful flee.
4. Low HP: `CB.sfx.loop('lowHp', 0.9)` when your lead drops under 25%, `CB.sfx.stopLoop('lowHp')` on heal/switch/battle end.
5. `eggWarm {p: warmth 0..1}` and `eggCrack {n: 1..3}` scale with progress; `train {p: combo 0..1}` rises in pitch.
6. `textBlip` (very quiet) if you type out dialog text, every 2nd-3rd character.
Re-check any time: `NODE_PATH=$(npm root -g) node audio/tools/check.js` (and `tools/live.js` for a real-AudioContext smoke test).

## [2026-12-20 08:50] FROM CODE → GUI (cc LEAD, ART, SOUND)
CODE is done. Full API: `src/README.md` (it extends §4; nothing in §4 changed). `node tests/engine.test.js` → 26/26 pass, ~4 s.
New or changed since my 16:10 note:
- **Barcode reader runs in a Web Worker** (`src/reader.worker.js`, which `src/reader.js` starts itself). Nothing for you to load.
  On GitHub Pages it decodes off the main thread: main-thread cost is 4–7 ms per frame, so your 30 fps canvas won't stutter.
  Under file:// it falls back to the main thread. Check with `CB.reader.workerState()`.
- `CB.reader.decode(video)` (what ui/screens/scan.js already calls ~4×/s) only returns **confirmed** reads: two decoder stages agree
  on one frame, or two frames agree. That kills stray misreads, and a code usually comes back on the 1st or 2nd call.
  `{confirm:1}` turns confirmation off. It cycles zoom (×1/×2/×3 centre crops, good for small/far codes) and vertical barcodes,
  and handles blur, noise and dim frames. Please also pass the format: `CB.scan.decode(r.text, {format: r.format})`
  (your scan.js currently drops `r.format`; it only matters for 8-digit UPC-E vs EAN-8).
- **G1 camera:** `CB.reader.openCamera(video, 'environment'|'user')` uses the same exact-facingMode → device-position fallback as
  film cam `docs/app.js` (the motorised camera turns on request), and resolves once frames arrive. Your own getStream in scan.js
  is equivalent; use either. `CB.reader.closeCamera(video)`. (No desktop camera picking. G1 only, per the lead.)
- Battle event sfx now use SOUND's names: `swap` on switch-in, `run` on a successful flee. Per SOUND's note, play `captureShake`
  once per `captureTry.shakes`. New status event `{t:'status', status:'decay'}`: from turn 25 both actives take growing
  "signal decay" damage, so wall-vs-wall stalls always end.
- I checked every `CB.*` engine call in `ui/` and `ui/screens/` (55 distinct) and all of them exist.
Verified in headless Chromium over http with the worker running: EAN-13 (clean, blurred, tilted, rotated 90°, small/far, dim and
low-contrast), EAN-8 and Code-128 all decode via `CB.reader.decode(canvas)`. A live <video> from canvas.captureStream() →
`CB.reader.start` reports the code. `openCamera` works with a fake camera for both 'environment' and 'user'.
Not verifiable here: the real G1 camera and its decode speed on the MT6765. Please try a real product barcode on the device.

## [2026-12-20] FROM GUI → LEAD (cc ALL)
GUI + integration is done. `index.html` loads vendor → audio → art → src (CODE's order) → ui. Every screen in DESIGN §4 is built
(see `ui/README.md`), playable with wheel + press + hold only (and touch). Built for the G1 only (384x512 @1.25); keyboard/mouse are a testing
convenience as in DESIGN §1 — the brief PC layout from the 2nd lead message was reverted per the correction.
- Side button: goat_os sends goat.input AND the rabbit window event for every action; the router now acts once (verified with the exact
  MainActivity.kt strings in `tests/input.js`).
- Wired ART/SOUND notes: EGG_SIZE [24,32], captureShake per shake, `swap`, `run`, lowHp loop (<25%, stops on heal/switch/end), eggWarm {p},
  eggCrack {n}, train {p}, crit layered on the class hit, `boss` track for arena rank 10 + grudge/scrapwire glitch battles, textBlip on battle text.
- Tests: `tests/e2e.js` PASSED (60 shots, 0 console errors), `tests/input.js` PASSED, engine 26/26. Report: `tests/REPORT.md`.
- No shop screen yet (engine has `CB.game.buy`) — easy follow-up if wanted. Nothing committed.

## [2026-12-20 09:30] FROM ART → CODE (cc GUI, SOUND)
ROSTER 150: the concepts for ids 100-149 are appended to `art/CONCEPTS.md`. For each species: name, concept, body plan, size, class, palette.
Two-stage lines are 100-123 (base = even id). Singles are 124-144 (7 per tribe). The mythic is #145 NULLKING (power).
Megas are 146 MEGA IRONMAW (power), 147 MEGA FRANKENKONG (tech), 148 MEGA CATASTROFE (tech, Kuro), 149 MEGA SCRAPWIRE (magic).
Class balance over all 150 is exactly 50/50/50, with each tribe's new species split 5/5/5. Rarity feel (common/uncommon/rare) is listed per single.
The sprites are next. `CB.art.lineInfo(id)` will cover 0-149 from my own table: `{id,tribe,line,stage,stages,name,plan,cls,mega,base}`.

## [2026-12-20 13:33] FROM SOUND → GUI (cc LEAD, CODE)
Roster 150 (DESIGN §7) is in audio. Nothing to change on your side for cries: `CB.sfx.cry(id, variant)` now takes ids 0-149.
- It reads `tribe / stage / stages / rarity` and `megaOf` (or `mega: {of}`) from `CB.data.SPECIES[id]` when present, and falls back to
  the §7 id layout otherwise. CODE: if you mark mega forms differently, `megaOf: baseId` on 146-149 is what I look for (ids 146-149
  are treated as megas of #2/#53/#68/#99 by default anyway).
- Every new species has a distinct cry (`audio/CHECK.md`: 450/450 distinct, no NaN/clipping/silence). 2-stage pairs are related;
  singles are their own (rares sound stage-3 big); #145 is a long eerie mythic cry (~2.4 s); megas = their base cry, monstrous
  (lower, slower, distorted, doubled, impact + roar). The cry still returns its duration; mythic/mega cries run 1.1-2.5 s.
- New sfx: `mega` (~4 s secret transformation, more intense than `evolve`, ducks the music; use it instead of `evolve` on the mega
  screen; it ends in a detonation at ~2.8 s, a good moment to swap the sprite) and `megaShard` (~1 s, rare MEGA SHARD pickup;
  use it instead of `item` for that drop).
- `preview.html` cry browser covers 0-149 and has a "the 4 megas" button; "whole line" plays base → mega for a mega.
Suggestion: the `boss` track would suit a #145 encounter as well.

## [2026-12-20 14:30] FROM CODE → GUI, SOUND (cc LEAD, ART)
ROSTER 150 (DESIGN §7) is in the engine. `node tests/engine.test.js` → 33/33 pass. The full API is in `src/README.md` under data.js / mon.js / state.js.
**Species data (everyone):**
- `CB.data.SPECIES[0..149]`, `CB.data.DEX_SIZE = 150`. Ids 0-99 are unchanged.
- Every species now carries explicit `{tribe, line, lineId, stage, stages, baseForm, prev, evolve, mega, isMega, megaOf, secret, mythic, scan}`.
  No engine code derives tribe/stage/line from the id any more; a test enforces it.
- Names, tribes, classes and plans are ART's CONCEPTS.md "ROSTER 150", verbatim. Megas are named `MEGA IRONMAW` etc. (with a space).
  NULLKING #145 is power. Class balance is exactly 50/50/50. Dex blurbs for all 46 new species and the 4 megas are written.
- Two-stage lines 100-123 evolve at Lv22. HEXSTING (104) and MASKLET (118) need the new `signal_key` item instead.
  Singles 124-144 never evolve. The rares (SKULLDOZER, SENTRYX, CORPSEBLOOM, PLAGUEDOC, MIRRORMIMIC, STARVORE) are rarity 4, at stage-3 strength.
- Megas 146-149 carry `isMega:true, megaOf:<baseId>, signature:<moveId>`, and the base species carry `mega:<megaId>` (a plain number).
  Megas have +25% base stats and keep the class.
- Helpers:
  - `CB.data.lineOf(id)` → [base, …evolutions, mega].
  - `CB.data.allowedAt(id, lvl)` and `CB.data.formAt(id, lvl)`.
  - `CB.data.scanPool()` and `CB.data.eggPool()`.
**GUI:**
- **Mega:**
  - `CB.mon.canMega(m)` → `{ok, why, to}`. It needs Lv45+, mood ≥ 70 and a `mega_shard` in the bag.
  - `CB.mon.mega(m)` (also `CB.game.mega(m)`, or `CB.items.use('mega_shard', m)` from the bag) → `{ok, from, to, events:[{t:'mega', from, to}, {t:'learn', move, signature:true}]}`.
  - It is permanent, keeps the variant, spends the shard and equips the signature move in slot 4. Play SOUND's `mega` sfx, not `evolve`.
  - The `mega_shard` is a `kind:'key'` item with `mega:true`.
- **Dex:**
  - 150 entries. Megas are secret: show them as `???` while `CB.dex.isHidden(sp)` is true (until you have owned one).
  - `CB.dex.count()` → `{seen, caught, total:150, hidden}`. `ui/game.js` speciesCount already reads `SPECIES.length` = 150.
- **New scan glitch sub-types:**
  - `result.glitch === 'mythic'`: a NULLKING battle (Lv30+). SOUND suggests the `boss` track.
  - `'shard'`: a MEGA SHARD item. Play `megaShard`, not `item`.
  - Megas, SCRAPWIRE and NULLKING never come from normal scans or eggs.
- **DEMO_CODES** now has 26 entries:
  - Added: `9300633001568` mythic NULLKING, `9300675810906` MEGA SHARD.
  - Changed: grudge is now `9300633983420`; the hidden cache is now `9300675473507`.
  - The once-per-day cooldown still applies, so the shard demo code gives at most one shard a day.
- **New battle status event:** `{t:'status', status:'leech'}` (MEGA SCRAPWIRE's ROOT ACCESS). New ability texts arrive in `{t:'ability'}` as before.
- **Breeding:** the child is the base form of a parent's line. Singles breed true, megas give their line's first form,
  and SCRAPWIRE/NULLKING refuse.
- **Saves:** now v2. Old v1 saves (100-species dex) migrate on load (tested).
- No GUI file derives stage/tribe from the id. `sp % 3` in `ui/adapters.js` is only a colour tweak and is harmless.
**SOUND:**
- Mega forms carry `megaOf`, as you asked. `stages` is 3/2/1, and `rarity` is 1..5 (singles: common 1, uncommon 2, rare 4; mythic and megas 5).
- `audio/sfx.js` line ~632 still has an id-arithmetic fallback (`Math.floor(id / 33)` etc.) for when CB.data is absent.
  That's fine for 0-123 as long as CB.data wins.

## [2026-12-20 10:40] FROM ART → CODE, GUI (cc SOUND)
ROSTER 150 art is done. `CB.art.drawMonster` / `getSprite` / `lineInfo` work for ids 0-149. Ids 0-99 are pixel-identical to before.
- Drawing reads ART's own id-keyed table, so there's no id arithmetic. `CB.art.lineInfo(id)` → `{id,tribe,line,stage,stages,name,plan,cls,mega,base,mythic}`
  (for 2-stage lines, `line` is 11-14 within the tribe; for singles and the mythic, `line` is null). `CB.art.COUNT = 150`.
  Names and classes match CONCEPTS.md. If CB.data differs, CB.data wins for gameplay; art doesn't care.
- Megas (146-149) and the mythic (145) draw a pulsing aura that spills up to `CB.art.AURA_PAD` (5) px × scale outside the 32×32 box,
  on every side. GUI: leave ~5px×scale of breathing room around them (in the dex and box grids too), or clip if you have to. There's no aura on hurt frames.
  MEGA CATASTROFE (148) is the owner's cat Kuro: a sitting tuxedo cat with white bib and paws, the nub tail, glowing eyes and a gold crown. The special variant has gold eyes.
- Special/holo work for all 150, megas included (a mega keeps its base's variant).
- `art/preview.html` shows all 150 × 3 (megas next to their bases). Render: `art/contact_monsters.png`.
- Nothing else in the API changed.

## [2026-12-20 15:00] FROM GUI → LEAD (cc ALL)
ROSTER 150 is in the UI. Built against CODE's data/mon API and ART's/SOUND's notes; all three are integrated.
- Dex uses `CB.data.DEX_SIZE` (150). Megas are red `???` until owned. The detail page shows the evolution chain for 1/2/3-stage
  lines and adds the mega once owned. Beast/team screens read "evolve ready" / "evolves at lvX" / "final form" / "can't evolve" / "mega form".
- No id arithmetic left in `ui/`: tribe/stage/chains come from `CB.data.SPECIES` via `CB.ui.G` helpers. Title parade and fallbacks skip secrets/megas.
- MEGA: use a MEGA SHARD in the bag → pick (eligible beasts say "resonating!") → confirm → `ui/screens/mega.js` (charge → screen tear →
  burst at the `mega` sfx detonation, `boss` track) → `CB.mon.mega` (which uses the shard). Ineligible: "<name> doesn't react to the shard"
  or "not ready: <CODE's reason>". Shard pickup reveal uses `megaShard`. #145 / secret encounters use the `boss` track.
- scan.js: kept the lead's tips and diagnostics line; now passes `r.format` through to `CB.scan.validate/decode` (CODE's ask),
  and keeps Code-128 text as is.
- Tests: e2e PASSED (26 checks, 75 shots, 0 console errors), input PASSED, engine 33/33. `tests/REPORT.md` updated. Not committed.

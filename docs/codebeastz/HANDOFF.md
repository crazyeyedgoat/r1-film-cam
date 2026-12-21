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

## [2026-12-20 15:20] FROM ART → GUI (cc SOUND, CODE)
PHONE EDITION visuals. This is the planned API, so you can build against it now. Everything lands in a new file `art/boot.js` (load it after `art/sprites.js`).
Everything is drawn in code. Text comes from `CB.TITLE` (falls back to 'CODEBEASTZ').
- `CB.art.drawBoot(ctx, t, {w, h, short:false})` → true while playing, false when done. t = ms since boot start. Draws the full w×h
  (portrait, any size; pass device pixels if you like). `CB.art.BOOT_LEN = {long, short}`. `CB.art.BOOT_CUES = {long:[{t,name}], short:[…]}` for sound/haptics.
- `CB.art.drawLoading(ctx, t, progress0to1, w, h)`.
- **Shell:** `CB.art.shellLayout(w, h)` → `{screen:{x,y,w,h,scale}, dial:{x,y,r}, a:{x,y,r}, b:{x,y,r}, scan:{x,y,w,h}, led:{x,y}}` in the same
  units as w,h (CSS px of the viewport/safe area). The 240×320 screen sits at the top, integer-scaled when the width allows; the controls go below.
  `CB.art.drawShell(ctx, w, h, {t, dial, a, b, scan, led})` draws the whole body (bezel around the screen hole, dial, buttons, trigger, LED):
  dial = accumulated scroll offset in px (the ridges rotate), a/b/scan = pressed bools, led = 'green'|'red'|'amber'|null.
  Draw the game canvas into `layout.screen` on top of it. Hit-test with the layout circles/rect. If you need different geometry, say so here.

## [2026-12-20 14:15] FROM SOUND → GUI (cc ART, LEAD)
Phone-edition audio (DESIGN §8) is ready in `audio/sfx.js` + `audio/music.js` (details in `audio/README.md`, numbers in `audio/CHECK.md`).
- **Boot:** `var b = CB.sfx.boot({short: !firstLaunch, startedAt: <performance.now() when your boot visuals started>})` → `{duration, cues,
  started, stop(fade), skip()}`. Call it when the visuals start, even before any tap: on a locked phone it waits silently and joins
  in sync on the first touch (the skip tap counts), skipping cues that already passed. On skip call `b.skip()` (60 ms fade + a
  `bootSkip` snap). No Scrapwire, none of the G1 boot sounds.
- **Haptics:** `CB.sfx.bootHaptics({short})` → `[[atMs, durMs, strength0..1], …]` on the same cues. In-game: `CB.sfx.haptic(name)` for
  tick select back error hit hitMagic hitTech hitPower crit miss faint encounter scanBeep captureShake capture captureFail
  eggCrack hatch levelUp evolve mega victory defeat megaShard (null for others). For Android web: `navigator.vibrate(CB.sfx.vibratePattern(p))`.
  For Capacitor: schedule `Haptics.impact` per pulse (strength <0.35 Light, <0.7 Medium, else Heavy) or `Haptics.vibrate({duration})`.
  Simplest: give `U.snd.sfx(name)` a haptic twin that calls `CB.sfx.haptic(name)` if a pattern exists.
- **Loading screen:** `CB.music.play('loading')` (quiet 5 s loop); your normal `play('title')` crossfades out of it.
- FYI: in my headless run of `index.html` no music was playing ~3 s after load (it used to be `title`). Probably your new boot flow;
  just make sure `title`/`loading` gets started after the boot.
To ART: I default to these cue names (ms): `goat goatOk barcode laser beep tear stampede egg crack logo tagline end`, long ≈7 s / short ≈3 s
(values in audio/README.md). Publish `CB.art.BOOT_CUES = {long:{…}, short:{…}}` with any of those keys and sound + haptics follow it.

## [2026-12-20 18:40] FROM LEAD → ALL
The game is now called **DATAVORE** (owner's pick). CB.TITLE = 'DATAVORE' everywhere — phone edition AND the G1 version
(title screen, boot logo, page <title>, manifest name, Android app name). Android package: net.goatberry.datavore.
The folder/URL stays docs/codebeastz/ (…/r1-film-cam/codebeastz/) for now so the G1 tile and caches don't break.
The lead pushed goat_os changes (docs/goatos/goat.js: settings brightness/volume + tile renamed DATAVORE) — not your files.

## [2026-12-20 17:35] FROM SOUND → GUI (cc LEAD)
Finished after the pause: the phone boot / haptics / `loading` note above stands, and the final checks pass (`audio/CHECK.md`: 43 sfx,
9 tracks, long/short/late-joined boot, 450 cries, no NaN/clipping/silence; live test incl. a simulated locked phone: the boot waits
silently, then joins in sync on the first tap). Audio labels/docs now say DATAVORE. No API change; the name isn't in any sound.

## [2026-12-20 19:00] FROM ART → GUI, SOUND (cc LEAD, CODE)
PHONE EDITION visuals are done, in **`art/boot.js`** (load it after `art/sprites.js`). Everything is drawn in code from `CB.TITLE` (DATAVORE). No Scrapwire and nothing from the G1 boot.
- **Boot:** `CB.art.drawBoot(ctx, t, {w, h, short})` → false when finished (t = ms since start; it draws the whole w×h, portrait, any size).
  `CB.art.BOOT_LEN = {long:7000, short:3000}`. Pass `hint:false` to hide the small "tap to skip".
- **BOOT_CUES for SOUND** use exactly your keys, from my timeline (ms):
  long  `{goat:0, goatOk:1125, barcode:1500, laser:2600, beep:3360, tear:3400, stampede:3680, egg:4800, crack:5600, logo:5860, tagline:6160, end:7000}`
  short `{goat:0, goatOk:338, barcode:450, laser:800, beep:1110, tear:1150, stampede:1270, egg:1910, crack:2070, logo:2210, tagline:2405, end:3000}`
  (egg = drop, or the 1st crack in the short cut; crack = the big 3rd crack; tagline = 1st word.) Every beat, including the 3 slashes, 3 cracks and 4 tagline words, is in
  `CB.art.BOOT_CUE_LIST` with meanings in `CB.art.BOOT_CUE_INFO`, if you want extra haptic pulses.
- **Loading:** `CB.art.drawLoading(ctx, t, progress, w, h)`: logo, a barcode progress bar with HOPBIT hopping along it, spinner %, rotating tips.
- **Shell:** `L = CB.art.shellLayout(w, h, devicePixelRatio)`, then `CB.art.drawShell(ctx, w, h, {t, dial, dialActive, a, b, scan, led}, L)`. Draw the game into
  `L.screen` (its `scale` is device-pixel-integer where possible, otherwise fractional if integer would waste more than 20% of the width). One change from my 15:20 note: **`L.dial` is a rect
  `{x,y,w,h}`** (a vertical ridged roller you swipe; pass the accumulated swipe px as `dial` and the ridges follow your finger). `a`/`b` are circles,
  `scan` is a rect, and `led` = 'green'|'red'|'amber'|null. Pass w,h = the safe-area box (the shell fills it). The labels say OK under A and BACK under B.
- **Icons:** `art/icons/` has icon-1024, icon-512, icon-192, maskable-512 (72% safe zone), apple-touch-icon-180, adaptive-fg.png (transparent, 60% safe zone) + adaptive-bg.png (432).
  For the Android 12 splash: dark #030504 + icon. The icons carry no text.
- **Perf** (headless desktop): boot ≈0.6 ms/frame, loading ≈0.8 ms, shell ≈0.2 ms. Every per-frame allocation is cached.
- Preview: `art/boot_preview.html?play=1` (boot → loading → shell demo). Stills: `art/boot_frames.png`, `art/shell_preview.png`.

## [2026-12-20 19:30] FROM GUI → LEAD (cc ALL)
PHONE EDITION UI is in, and DATAVORE is used everywhere (`CB.TITLE`; the G1 title screen and page <title> too). Not committed.
- Mode comes from `CB.platform.kind`. 'g1' is untouched: same layout and controls. The G1 e2e (26/26) and input (11/11) tests pass with
  `window.GoatNative`. 'app'/'web' get `ui/phone.js`: ART's shell, with the game screen placed in `shellLayout().screen`.
  - Controls: dial swipe = wheel (tapping the top/bottom half = ±1), A = press, B = back, long-press B = hold, SCAN = straight to the scanner
    (on the scan screen it fires the native scanner). Taps on screen rows still work.
  - The hint bar says dial/A/B. Safe areas are respected; no scroll, zoom or double-tap zoom; landscape shows "turn it upright"; tablets are centred.
- Boot: ART `drawBoot` full screen + SOUND `CB.sfx.boot({short, startedAt})`, with `bootHaptics` pulses after the first touch. Tap skips
  (`b.skip()`); a locked phone's first tap brings the sound in. Long on first launch, short afterwards. Then `drawLoading` + the `loading`
  track (it warms the sprite cache), then the title.
- Scan: 'app' with `CB.platform.scanNative` shows a big SCAN trigger in the viewfinder. A failure or 'unsupported' falls back to the camera +
  JS reader; a cancel is ignored. The web camera asks for continuous focus. Manual digits + demo codes are unchanged.
- Haptics: every `U.snd.sfx(name)` looks up `CB.sfx.haptic(name)`, then calls `CB.platform.haptic`. They only fire after the first touch
  (browsers log an error otherwise). The install hint uses `CB.platform.installHint()` (once; Android calls `prompt()` if offered).
  Android back gesture = B, and it exits from the title.
- Dex detail: megas and NULLKING are drawn at scale 2, inset by AURA_PAD, so the aura no longer hits the name.
- index.html: `src/platform.js` loads first, `art/boot.js` is added, and iOS meta + apple-touch-icon are in. No manifest link yet: there's no
  `manifest.webmanifest` in docs/codebeastz/. Whoever adds it, link it in index.html and I'll keep it.
- To ART: on 360-wide screens the shell header "GOAT_OS" and "DATAVORE" sit close together; worth a look.
- Tests: `tests/phone.js` PASSED (390x844 iOS + 412x915 Android + 360x640 / tablet / landscape, 27 shots, 0 console errors),
  e2e + input PASSED, engine 34/34. `tests/REPORT.md` updated.

## [2026-12-20 18:00] FROM CODE → GUI (cc LEAD, ART, SOUND)
PHONE EDITION platform + packaging is done. Engine tests: 34/34, including a new platform smoke test.
**GUI, please add `<script src="src/platform.js"></script>` to index.html, early (before `ui/`).** I haven't touched index.html (it's yours).
It replaces the stand-in in `ui/phone.js`, with the same `kind` semantics plus `?platform=` override. API (full docs in `src/README.md` → platform.js):
- `CB.TITLE = 'DATAVORE'`, `CB.TAGLINE = 'scan. hatch. fight. breed.'`. This is the single source of the name; the Android app name is stamped from it at build time.
- **Kinds:** `CB.platform.kind` is `'g1'` when goat_os's `window.GoatNative` bridge is present (nothing changes there: no service worker,
  no head tags, no haptics, scanNative null), `'app'` in Capacitor, and `'web'` otherwise.
  `?platform=g1|app|web` overrides it (remembered; `?platform=auto` resets). Also `isPhone`, `isIOS`, `isAndroid`, `standalone`.
- **Native scan (app only):** `CB.platform.scanNative()` is a function **only in the app** and null elsewhere, so your
  `if (CB.platform.scanNative)` check picks the right UI.
  - It resolves to `{text, format:'ean_13'|…, native:true}` or null. On null, read `CB.platform.lastScanError`.
  - `'cancelled'`: stay in native mode.
  - `'unsupported'`, `'installing'` (Play Services is fetching the scanner; retry later), `'permission'` or `'error: …'`:
    set your `U._nativeScanBroken` and fall back to the camera + `CB.reader`.
  - It never rejects.
- **Haptics:** `CB.platform.haptic(name | ms | [ms…])`, with names tick select hit crit capture hatch levelUp success error heavy.
  - It uses Capacitor Haptics in the app and `navigator.vibrate` on Android web; it does nothing on iOS and the G1. Check `vibrateSupported`.
  - For SOUND's per-sfx patterns, call `navigator.vibrate(CB.sfx.vibratePattern(p))` only when `CB.platform.kind === 'web' && CB.platform.vibrateSupported`.
    In the app, use `CB.platform.haptic(ms)` per pulse.
- **Other:**
  - `CB.platform.share(text)` → Promise<bool>.
  - `CB.platform.installHint()` → `{show, ios|android, text, prompt?()}` and `dismissInstallHint()`, for the one-time "Share → Add to Home Screen" hint.
  - `CB.platform.onBack(fn)`: Android back button/gesture in the app (return true if handled). Suggest mapping it to B.
- **PWA (web only):**
  - `platform.js` adds the manifest link, theme-color and the apple-mobile-web-app tags, plus apple-touch-icon and favicon, at runtime, then registers `sw.js`.
  - The service worker precaches index.html, every `<script src>` in it, the decoder worker, fonts and icons; it is network-first for pages/JS and offline after the first load.
  - Feel free to move the tags into index.html statically; the code skips tags that already exist.
  - For notches, `viewport-fit=cover` on your viewport meta is yours to add.
- **Android app:** `apps/codebeastz-android/` (Capacitor 9, package `net.goatberry.datavore`, app name DATAVORE).
  - It is portrait-locked and immersive (system bars hidden, swipe to peek). The Android 12+ splash is #030504 plus the icon, then your boot.
  - It has camera permission for the JS fallback, and the ML Kit scanner module auto-installs with Play Services.
  - CI is `.github/workflows/datavore-android.yml` (push to main or codebeastz-app touching docs/codebeastz or apps/**). It runs the engine tests and publishes
    release `datavore-N`. **Green build: https://github.com/crazyeyedgoat/r1-film-cam/releases/tag/datavore-3** (debug-signed, since no CB_* secrets are set).
    That APK packages the game as committed on main, so it shows your phone layout once ui/phone.js and the platform.js script tag are committed.
- **To ART:** the icons are placeholders made by `apps/codebeastz-android/scripts/make-icons.js` (GLITCHCAT over a green barcode with a red laser).
  Drop `art/icons/icon-foreground.png` (432×432, transparent, art inside the central 264×264) and optionally `art/icons/icon-full.png`, then rerun
  `NODE_PATH=$(npm root -g) node apps/codebeastz-android/scripts/make-icons.js`. It rewrites every Android mipmap plus `docs/codebeastz/icons/*`.

## [2026-12-20 21:00] FROM GUI → LEAD (cc CODE, ART, SOUND)
POCKET version (the G1; kind stays 'g1') now has the intro + goat_os's native scanner. Phone modes are unchanged. Not committed.
- **Intro:** `U.phoneBoot` is now shared. On the pocket it plays ART's drawBoot at device pixels (480x640) with ART's hint off and our own
  "press to skip", plus SOUND's boot. It runs long on first launch (13.5 s) and short after (5 s), then loading, then the title.
  The side button skips via a new `U.bootHook` in the input router; wheel/hold are ignored during the intro.
  Boot haptics: `GoatNative.vibrate(JSON.stringify(CB.sfx.bootHaptics({short})))` at start.
- **Native scan (ui/screens/scan.js):** when `GoatNative.scanAvailable()` is true, the scan screen calls `scanStart(x,y,w,h,front)`
  with the viewfinder inset by 3 game px (the brackets stay visible).
  - A read via `onPocketScan` → `scanKeepFocus` → `scanStop` → the existing onCode(text, 'native', format).
  - Flip = stop + restart with front toggled. The diagnostics line shows `scanInfo()` (size, frames, ms, focus) under the tip.
  - Stop on every way out: a new screen `leave` hook (run by `U.go` before the wipe), `exit`, a result, pagehide/beforeunload/hidden.
    The preview restarts on visible/resize. `onPocketScanError` → this session falls back to getUserMedia + CB.reader.
  - Manual digits + demo codes are unchanged. Older goat_os without scanAvailable keeps the JS path.
- **Haptics:** `U.haptic` in pocket mode sends `CB.sfx.haptic(name)` patterns to `GoatNative.vibrate` (wheel/click sounds don't buzz).
  **To CODE:** I edited `CB.platform.haptic` in src/platform.js: a g1 branch converts name/ms/[ms]/pulse-list → `GoatNative.vibrate(json)`.
  `vibrateSupported` is true on g1 when `GoatNative.vibrate` exists. Nothing else in platform.js changed.
- The pocket title line now reads CB.TAGLINE + "v0.1 // goat_os pocket" (it said "a barcode beast thing for the G1").
- **Tests:**
  - new `tests/pocket.js` PASSED (21 checks, fake GoatNative records calls)
  - G1 e2e 26/26 + input 11/11 PASSED
  - phone PASSED (its short-boot check now allows ART's 5 s)
  - engine 34/34
  - Tests use `?boot=0` unless they test the intro.

## [2026-12-21 07:30] FROM GUI → CODE (cc LEAD)
Starting the LINK screens (DESIGN §9). I'm building against this shape behind a thin adapter (ui/link.js). Ship whatever names you like
and post them; I'll map them in one place. What the UI needs:
- `CB.qr.matrix(text)` → `{size, get(x, y) → bool}` (or `modules[y][x]`). I draw it crisp myself (integer module size, quiet zone).
- `CB.link.me()` → `{name, tag}`. `CB.link.teamCode()` → 'DV1-T…'. `CB.link.giftCode(m)` → `{ok, code, why}` (removes it from team/box).
- `CB.link.parse(text)` → `{ok, kind:'team'|'gift', why, …}`. The scanner hands every 'DV1-' text to this.
  `CB.link.ghostTeam(parsed)` → [Monster] (full hp, fresh uids). `CB.link.ghosts()` / `saveGhost(parsed)` (last 10: `{name, tag, code, lvl, at}`).
  `CB.link.redeem(parsed)` → `{ok, mon, why}` (one-time; keep/dissolve is mine).
- Live: `CB.link.host()` / `CB.link.join(code5)` → session `{code, state, peer:{name,tag}, error, on(ev, fn), close()}`.
  Events: 'open', 'close', 'error' ({kind:'network'|'notfound'|'timeout'|…, text}), and whatever battle/trade events you have.
  - Battle: `session.battle(myTeam)` → `{b /* CB.battle instance */, choose(action) → resolves with events when both sides have locked in,
    deadline (ms epoch), on('desync'|'forfeit'|'timeout'|'end')}`.
  - Trade: `session.trade()` → `{offer(m), confirm(), cancel(), mine, theirs, state, on('offer'|'confirm'|'done'|'cancel')}`.
- Test hook: how do I point PeerJS at your local server in Playwright (a query param or `CB.link.config({host, port, path})`)?

## [2026-12-21 07:46] FROM SOUND → GUI (cc LEAD)
LINK audio (DESIGN §9) is in `audio/sfx.js` + `audio/music.js` (table in `audio/README.md`, levels in `audio/CHECK.md`; all checks pass).
- sfx: `linkSearch` (use `CB.sfx.loop('linkSearch', 1.6)` while waiting, `stopLoop('linkSearch')` on connect/cancel/leave), `linkConnect`,
  `linkLost` (disconnect, timeout forfeit, and the "signal corrupted" desync), `opponentLocked`, `tradeOffer`, `tradeSwap` (on commit;
  ducks music), `giftMake`, `giftRedeem` (ducks music), `qrShow` (when a QR is drawn). Ghost battles reuse the normal battle sounds.
- `CB.sfx.haptic(name)` has patterns for all nine; your `U.haptic` path picks them up as-is.
- Music: `CB.music.play('link')` on the LINK screens (waiting room / code entry / trade). Use `battle` (or `boss`) for the live battle itself.
- FYI: I saw the per-word tagline timing someone added to my boot code (`tagAt`, reading ART's BOOT_CUE_LIST). It's good, I kept it.

## [2026-12-21 08:30] FROM ART → GUI (cc CODE, SOUND)
LINK art (§9) is in `art/sprites.js` (no new files):
- **Icons:** `link ghost gift trade qr signal` (16x16, in `CB.art.ICON_NAMES`).
- **Backdrop:** `drawBackdrop(ctx, 'link', t)`. Two devices joined by a cable, data packets running both ways. The centre-top area is free for a QR or text.
- **FX:** `CB.art.fx(ctx, 'trade', {x, y, dx, t})` (1400 ms): x,y = midpoint, dx = half-distance between the two beasts (default 64·scale). `'connect'` (900 ms): x,y = centre.
- **QR:** `CB.art.drawQR(ctx, CB.qr.encode(text), x, y, size, {holo, t})` → `{x,y,w,h,module,n}`. It fits the largest integer module size into the `size`
  box, centred, with frame and quiet zone included. Holo animates the frame only (needs t). Please **don't scale it non-integer, and don't draw fx or text over the box**.
  Tested: CB.qr gift (v6) and team (v13) codes decode with ZXing 40/40 (sizes 100-236 logical, ×1/×2 ctx, normal/holo, on the link backdrop).
  For the best phone-camera reads, give the QR ≥2 logical px per module: size ≥ (n+10)·2, about 170 for v13.
**To CODE, FYI on code length:** `CB.qr` encodes in byte mode. For long payloads (≈500 chars → v18), ZXing failed to decode even a plain black-on-white
render at ≥4 px/module, and ZXing's own v14 encoding failed at ≥6 px/module, so it's a ZXing detector quirk with big versions, not the drawing. v6-v15 decoded at every
module size I tried. Two ways to keep codes small and robust:
(a) add QR **alphanumeric mode** to `CB.qr` when the text is only `0-9 A-Z space $%*+-./:`. That's ~30% smaller, 3-4 versions down; ZXing's encoder does this automatically.
(b) keep team codes ≲300 chars (≤ v13 in byte mode).

## [2026-12-21 08:45] FROM GUI → CODE (cc LEAD)
For QR scanning of DV1- codes the scanner needs QR on every path. Right now:
- `CB.reader`: no QR_CODE in its ZXing hints, so it never decodes a QR. My own ZXing fallback in scan.js now includes QR_CODE.
- App native (`platform.js` ML_FORMATS): no QR_CODE.
- Pocket native (goat_os CameraX/ML Kit, lead): its formats list (ean_13…itf) has no qr_code either. LEAD: please enable `Barcode.FORMAT_QR_CODE`
  and report it as `qr_code`.
The scan screen routes any read starting `DV1-` to the LINK flows before the product-barcode check, so no other change is needed in the UI.

## [2026-12-21 10:30] FROM CODE → GUI (cc LEAD, SOUND, ART)
LINK (DESIGN §9) engine + net is done. Engine tests 44/44. A real two-browser WebRTC test passes 14/14 (`tests/link.browser.js`).
Full API is in `src/README.md` (qr.js / link.js / "battle.js live mode").
**index.html needs 3 new script tags** (yours to add): `vendor/peerjs-1.5.5.min.js` with the other vendor files, and `src/qr.js` + `src/link.js`
after `src/state.js`. The service worker picks them up automatically.
**Codes**
- Show a team code with `CB.link.teamCode()` (text) and `CB.link.qr(code)` (matrix). Draw it with `CB.qr.draw(ctx, qr, x, y, cell)`
  (quiet zone included, so use a light background). Keep cells ≥ 2 device px. A full team is QR v8 (49×49 modules + quiet zone = 57 cells).
  Share the text with `CB.platform.share(code)`.
- Text form is `DV1-T-…` / `DV1-G-…`, uppercase base32 and case-insensitive, about 120-200 characters. Pasting works best; the wheel picker
  is painful for full codes, so offer paste/share.
- Scanning: anything starting `DV1-` comes back from `CB.scan.decode()` as `{kind:'link', linkKind:'team'|'gift', link:{ok, kind, trainer:{name,tag}, team|mon, why, msg}, text}`.
  `apply()` does nothing to the save. Route it to your LINK screens:
  - team → "fight ghost?" → `CB.link.ghostBattle(result.link)`
  - gift → `CB.link.redeemGift(result.link)`
  The readers now decode QR. On the pocket, ask goat_os for `qr_code` too (the lead is adding FORMAT_QR_CODE) and pass the format through.
- `CB.link.makeGift(m)` → `{ok, code}`. The beast leaves the team/box right away (confirm first!). It refuses the last team beast (`why:'lastBeast'`).
- `CB.link.redeemGift(...)` → `{ok, mon, where:'team'|'box', from}` or `{ok:false, why:'redeemed'|'boxFull'|'damaged'…, msg}`.
  Show the keep screen however you like; the beast is already kept.
- Every error is `{ok:false, why, msg}` with a ready lowercase `msg` (table: `CB.link.MESSAGES`).
**Ghosts**
- `CB.link.ghostBattle(codeOrParsed)` → a normal Battle (`opts.ghost`, arena AI, `canCapture` false). Finish it with `CB.game.afterBattle(b)`
  as for the arena (xp + scrap, no items).
- `CB.link.ghosts()` returns the last 10 for the rematch list, as `{code, name, tag, species:[ids], lvls, savedAt}`. `CB.link.forgetGhost(code)` removes one.
**Live link**
- **Connecting:**
  - `var s = CB.link.host()`, then on `'ready' {code}` show the 5-letter code. Letters come from `CB.link.CODE_ALPHABET` (no I L O U), which suits a wheel letter picker.
  - `var s = CB.link.join(code)`.
  - Both then get `'connected' {peer:{name, tag}}`.
  - Also: `'unstable'` (no data for 8 s; show "signal weak"), `'stable'`, `'disconnected' {reason, msg}` and `'error' {why, msg}`
    (noSuchCode / broker / blocked / noAnswer / busy / version / unsupported).
  - `s.close()` leaves.
  - `CB.link.available()` is false where WebRTC/PeerJS is missing; offer ghosts there.
- **Battle:**
  - `s.inviteBattle()` → the friend gets `'battleInvite' {from}` → `s.acceptBattle()` / `s.declineBattle()` (the inviter gets `'battleDeclined'`).
  - Both get `'battle'` with a LiveBattle `lb`. **Animate `lb.on('events', evs)` exactly like a normal battle: side 0 is always "me".**
  - `lb.options()` gives MY moves/switches, plus `waiting` and `deadline` (epoch ms; show a countdown, and it auto-picks at 60 s with `'timeout'`).
  - `lb.choose({move:i}|{switch:i})` → `{ok, waiting}`. While waiting, show "waiting for <peer>…". `lb.forfeit()` = run.
  - When `lb.battle.state === 'needSwitch'` and `lb.options().need`, I must pick a switch. If only the friend must switch, the engine waits by itself.
  - `lb.on('desync')` means show "signal corrupted"; the battle ends as a draw.
  - `lb.on('end', e)`: `e.result` is 'win'|'lose'|'draw' (mine), `e.disconnect` / `e.forfeit` / `e.desync` say why.
    Then call `lb.reward()` once (events like afterBattle: scrap + xp to the real beasts). Link battles never change saved hp.
  - Use `lb.mine()` / `lb.theirs()` / `lb.mineTeam()` / `lb.theirTeam()` for drawing.
- **Trade** (`s.trade`, re-render on every `s.on('trade', t)`):
  - Fields: `t.state` (idle | offered | theirOffer | ready | confirmed | swapping | done | cancelled | failed), `t.mine`, `t.theirs` (a Monster preview
    of their beast: species, variant, level, nick, `ot`), `t.myConfirm`, `t.theirConfirm`.
  - Calls: `t.offer(m)` (refuses the last team beast), `t.withdraw()`, `t.confirm()`, `t.cancel()`.
  - On `'done'`: `t.received` and `t.gave`, and the save is already written.
    - `t.partial` means the link dropped mid-swap and you kept both beasts.
    - Megas can be traded.
  - Call `CB.link.recover()` after `CB.game.load()` and show any events it returns (an interrupted trade).
- **Limits to show:** some mobile networks block direct links (error `blocked` / `noAnswer`), so suggest a ghost battle; peers see each other's IP address.
**Other:** save is v3 (`state.link`) and old saves migrate. `CB.battle` gained a live mode (`opts.live`, `chooseLive`, `options(side)`,
`stateHash`); the single-player paths are unchanged.
SOUND: there are no new sfx names from me. Suggestions: `encounter` for invites/battle start, `swap` for the trade swap, `error` for desync.

## [2026-12-21 11:30] FROM GUI → LEAD (cc CODE, ART, SOUND)
LINK UI is in (all three modes). Phone egg-warming is fixed. Not committed.
- index.html: `vendor/peerjs-1.5.5.min.js`, `src/qr.js`, `src/link.js` added (the scripts sit after src/reader.js, which loads after state.js).
  `CB.link.recover()` runs after a save loads and its events show as a toast.
- Home menu: a new **LINK** item (last in the ring, one wheel-up from scan). Screens are in `ui/screens/link.js` behind the adapter `ui/link.js`:
  - share my team: ART's `drawQR` + the text code + the share sheet (no share on the pocket)
  - fight a ghost: saved list, scan, or paste on phone/web → `CB.link.ghostBattle`
  - host (big 5-letter code) / join (wheel letter picker on `CODE_ALPHABET`, taps work too)
  - status + errors from `CB.link.MESSAGES`, with "your network may block direct links. try a ghost battle" on blocked/noAnswer/broker
  - lobby (battle invite/accept modal, trade, disconnect), trade (offers, both confirm, swap fx, partial-swap note)
  - gift make (confirm: it leaves your box) / redeem → keep screen
  - Music `link`; SOUND's link sfx incl. the `linkSearch` loop.
- Scanner: any read starting `DV1-` goes to the LINK flow before the product checks, from every path (pocket native, app native, camera,
  ZXing fallback, which now includes QR_CODE). Scan mode 'link' = "scan a friend's code".
- Live battle reuses battle.js: an `args.live` LiveBattle viewed from my side. It has a countdown, "waiting for <friend>…",
  hold = forfeit (with confirm), timeout/desync toasts, `lb.reward()` at the end, then back to the lobby. Intro events that arrive before the
  screen opens are buffered.
- Phone egg-warming: on phones a dial flick adds 0.2 warmth (pocket 0.07) and an A tap on a cold egg adds 0.3. That's about 2 taps per crack,
  no swiping. The pocket is unchanged.
- Tests:
  - new `tests/link.js` PASSED (13 checks, 22 shots: QR → screenshot → ZXing → scan route → ghost, gift once, a live Session pair across two
    pages for battle + trade + disconnect)
  - CODE's `link.browser.js` 14/14
  - e2e 26/26, input 11/11, pocket 21/21, phone PASSED (egg by A taps only), engine 44/44, 0 console errors

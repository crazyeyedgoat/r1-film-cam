# CODEBEASTZ engine (`src/`, owner: CODE)

Plain browser JS, one global `window.CB`, no build step, no DOM access (except `reader.js`, which reads camera
frames). Each file loads standalone. If another module is missing, the calls that need it are guarded.
This **extends DESIGN.md §4 without breaking it**: every §4 name exists with the §4 shape. The additions are listed
at the end.

```html
<script src="vendor/zxing-library-0.21.3.min.js"></script>  <!-- barcode decoder (Apache-2.0), offline -->
<script src="src/rng.js"></script>   <script src="src/data.js"></script>  <script src="src/mon.js"></script>
<script src="src/scan.js"></script>  <script src="src/battle.js"></script> <script src="src/breed.js"></script>
<script src="src/train.js"></script> <script src="src/save.js"></script>  <script src="src/state.js"></script>
<script src="src/reader.js"></script>   <!-- starts src/reader.worker.js on its own -->
```

Tests: `node tests/engine.test.js` (no deps, about 4 s). It covers check digits, scan determinism and distribution
over 10k codes, demo codes, mon/xp/evolution, 3000 random battles, class triangle, capture odds (checked against
real throws), AI strength, arena, breeding, training, items, save/load and migration, and the decoder on
barcodes drawn by an independent EAN/UPC/Code-128 encoder.

---------------------------------------------------------------------------------------------------
## rng.js — `CB.rng`
`CB.rng(seed)` (number or string) → `r()` in [0,1). Helpers: `r.int(n)`, `r.range(a,b)`, `r.chance(p)`, `r.pick(arr)`,
`r.weighted(arr, wFn)`, `r.shuffle(arr)`, `r.fork(tag)`, `r.state()`. `CB.rng.hash(str)` → uint32.

## data.js — `CB.data`  (ROSTER 150, DESIGN §7)
- `SPECIES[id]` for ids 0-149, `DEX_SIZE = 150`. Ids are frozen labels. **Read the fields; never derive anything from the id.**
  Each species is `{id, name, tribe 0..2, line (index within its tribe), lineId (global line index), stage (0-based form in its line),
  stages (forms in the line, megas not counted: 3 | 2 | 1), baseForm (id of the line's first form), prev (id of the previous form) | null,
  evolve:{at, to, item?} | null, mega (id of its secret mega) | null, isMega, megaOf (base id, on megas), signature (move id, on megas),
  secret, mythic, scan (can appear from scans/eggs), cls, rarity 1..5, base:{hp,atk,def,spd}, learn:[[lvl,moveId]],
  abilities:[normal, special], blurb, plan}`.

  | ids | what |
  |---|---|
  | 0-98 | the original 33 three-stage lines (evolve at Lv16 and Lv34). The top lines need a tribe key for stage 3 |
  | 99 | SCRAPWIRE (`secret`). Only from the secret code once you are champion |
  | 100-123 | 12 two-stage lines, evolving at Lv22. HEXSTING and MASKLET need a SIGNAL KEY instead |
  | 124-144 | 21 singles that never evolve. Commons beat a stage 1; the rares (rarity 4) are stage-3 strength |
  | 145 | NULLKING (`mythic`). Only from the `mythic` glitch event |
  | 146-149 | secret megas of IRONMAW, FRANKENKONG, CATASTROFE and SCRAPWIRE (`isMega`, `megaOf`) |

  Names, tribes, classes and plans come from `art/CONCEPTS.md`. Class balance is exactly 50/50/50.
- Line helpers:
  - `lineOf(id)` → ids in the line: base first, then evolutions, then the mega.
  - `lineBase(id)` → the line's base form.
  - `allowedAt(id, lvl)` → can this form exist at that level?
  - `formAt(id, lvl)` → the form a beast of that line has at that level.
  - `scanPool()` → species that can come from scans; `eggPool()` → base forms that can hatch.
- Mega constants: `MEGA_LEVEL` 45, `MEGA_MOOD` 70, `MEGA_MULT` 1.25. `TWO_STAGE_EVOLVE_AT` 22.
- `MOVES[id]` `{id, key, name, cls, power, acc, cool 0..2, effect|null, tribe, signature}`. There are 75 moves; 70-74 are signatures
  that are never generated into learnsets (IRON JAWS, LIGHTNING SURGERY, NUB TAIL FURY, ROOT KILL, and BLUE SCREEN for NULLKING).
  `effect` fields: `corrode` (chance), `stun` (chance), `shield` (turns), `drain` (fraction), `heal` (fraction), `cleanse`,
  `buff:{stat,n}`, `debuff:{stat,n,chance?}`, `hits:[min,max]`, `first`, `crit` (bonus), `recoil` (fraction).
  Move 60 `FLAIL` is used automatically when every move is on cooldown. Move 61 is SCRAPWIRE's signature.
- `ABILITIES[id]` `{id, key, name, desc}` (36). The new ones are BEAR TRAP, REANIMATE, NINE LIVES, ROOT ACCESS (the megas) and
  KERNEL PANIC (NULLKING). The UI only needs `name`/`desc`.
- `ITEMS[id]` (string ids) `{id, name, kind:'food'|'potion'|'chip'|'shackle'|'catalyst'|'key', desc, price, drop, ...}`.
  `SHOP` lists the ids that can be bought. New items:
  - `signal_key` — evolves the two key-gated two-stage lines.
  - `mega_shard` — kind `'key'`, `mega:true`. Never sold and never a normal drop: it only comes from the `shard` glitch.
- Constants and helpers: `TRIBES`, `TRIBE_NAMES`, `CLASSES`, `VARIANTS`, `VARIANT_MULT`, `RARITY_NAMES`, `TEAM_MAX` 3, `BOX_MAX` 60,
  `MAX_LEVEL` 50, `classMult(atkCls, defCls)` (×1.5 / ×0.67), `MOVE[key]`, `ABIL[key]`, `lineBase(sp)`, `speciesByStage(s)`.

## mon.js — `CB.mon`
Monster `{uid, sp, variant, nick, lvl, xp, hp, stats:{hp,atk,def,spd}, genes:{0..15}, moves:[≤4], known:[all learned],
ability, abilities:[active ids], mood 0..100, hunger 0..100 (0 = full), train:{hp,atk,def,spd 0..40}, born, from, wins, lastTick}`.
- `create(sp, {variant, level, genes, from, nick, extraMove})`. Stats come from base, genes, level and training, then the
  variant bonus (special +8%, holo +15%). Normal monsters get the normal ability, specials get the signature ability,
  holos get both.
- `gainXp(m, n)` → `[{t:'levelUp', lvl}, {t:'learn', move, full?}, {t:'canEvolve', to, item?}]`. When `full:true` the move was
  learned but not equipped; call `equip(m, moveId, slot)`.
- `evolve(m, itemId?)` → `{ok, why?, from, to, events}`. `evolveInfo(m)` → `{to, at, item, ready}`. `canEvolve(m, item?)`.
- `heal(m, frac?)` (no frac = full heal and revive), `calc(m)`, `xpFor(L)`, `xpNext(m)` → `{have, need, frac}`, `xpYield(m)`.
- **Mega:**
  - `canMega(m, {noItem})` → `{ok, why, to}`. It needs a mega form, Lv45+, mood ≥ 70 and a `mega_shard` in CB.state's bag.
  - `mega(m, {noItem})` → `{ok, why?, from, to, events:[{t:'mega'}, {t:'learn', signature:true}]}`. It spends the shard,
    is permanent, keeps the variant, equips the signature move into slot 4 and marks the dex.
  - Using `CB.items.use('mega_shard', m)` does the same.
  - Mega abilities: a normal mega gets the mega ability; a special adds the base form's signature ability; a holo also adds
    the base form's normal ability.
- `name(m)`, `species(m)`, `moodText(m)`, `feed(m, itemId)`, `tick(m, now)` (hunger rises 4/h of real time),
  `isAsleep(now)` (22:00–07:00 device clock), `hatch(egg, {nick})`, `scrapValue(m)`, `activeAbilities(sp, variant)`.

## scan.js — `CB.scan`
- `decode(text, {first, format, now, teamLevel})` → Result. It is **pure**: it never changes CB.state.
  The same code always gives the same result. Only the level follows your team, and the stage is clamped to that level.
  Odds: encounter 55% · egg 15% · item 20% · heal 5% · glitch 5%.
  Species are weighted by rarity over `scanPool()`, so megas, SCRAPWIRE and NULLKING never come from a normal scan.
  Each species is then shown in its line's form for that level (`formAt`). Variants: special 1/12, holo 1/64.
  Glitch sub-types by share of glitches: `holo` 30%, `grudge` 17%, `mythic` 3% (a NULLKING encounter, Lv30+), `storm` 25%,
  `cache` 19%, `shard` 6% (a MEGA SHARD).
  `{first:true}` always gives an egg with 0 steps.
  Result `{kind:'encounter'|'egg'|'item'|'heal'|'glitch'|'invalid', code, format:'ean13'|'upca'|'ean8'|'upce'|'code128', raw, text,
  cooldown, nextAt?, enemy?:[Monster], mon?, level?, egg?, item?:{id,n}, scrap?, glitch?:'holo'|'grudge'|'storm'|'cache'|'scrapwire'|'locked', why?}`.
  UPC-A and UPC-E codes normalise to the matching EAN-13, so one product gives one result whichever way it is read.
  Bad check digits give `kind:'invalid'`.
  The secret Code-128 texts `GOAT_OS` / `SCRAPWIRE` summon SCRAPWIRE once you are arena champion (`locked` before that).
- `apply(result, {now})` → `[{t, text, ...}]`. This mutates CB.state: it records the once-per-day cooldown, adds bag
  items and scrap, heals the team, stores eggs (max 6), marks the dex as seen and warms the eggs you carry.
  On cooldown it returns `[{t:'cooldown'}]` and changes nothing.
- `validate(text, formatHint)`, `checkDigit(body)`, `expandUPCE(c)`, `today(now)`, `teamLevel()`.
- `DEMO_CODES` — 26 `{code, label, kind}` entries covering every outcome: holo encounter, holo egg, all 6 glitch types
  (including mythic NULLKING and MEGA SHARD), UPC-A, EAN-8, UPC-E and Code-128.

## battle.js — `CB.battle`
```js
var b = CB.battle.start(team, enemyTeam, {wild:true, canCapture:true, arena?, ai?:0..2, seed?, bag?})
b.intro                // opening events
b.choose(action)       // {move:i} | {switch:i} | {item:id, target?:i} | {capture:true, item?:shackleId} | {run:true}  → events[]
b.state                // 'choose' | 'needSwitch' (send {switch:i}) | 'over'
b.options()            // {moves:[{i,id,name,cls,power,acc,cool,cdLeft,ready,eff}], flail, canSwitch:[i], canCapture,
                       //  captureLocked (full hp: "weaken it first"), captureChance, canRun, runIsForfeit}
b.active(side); b.result; b.captured; b.participants()
```
Events follow §4 exactly and add a few fields. Every event has `text` (a lowercase log line) and most have `sfx`
(a CB.sfx name):
`{t:'intro'}`, `{t:'turn', n}`, `{t:'move', side, move, moveName, dmg, eff, crit, miss, hits?, phased?, status?, target, hp, maxHp}`,
`{t:'status', side, status:'corrode'|'stun'|'shield'|'buff'|'debuff'|'cleanse'|'corrodeTick'|'stunSkip'|'shieldEnd'|'corrodeEnd'|'immune'|'fail'|'decay', stat?, n?, dmg?, hp?}`,
`{t:'heal', side, amount, hp, maxHp}`, `{t:'recoil', side, dmg, hp}`, `{t:'ability', side, ability}`, `{t:'faint', side}`,
`{t:'switch', side, i}`, `{t:'needSwitch', side:0}`, `{t:'item', side, item, target}`, `{t:'captureTry', shakes 0..3, ok, chance, item}`,
`{t:'run', ok, forfeit?}`, `{t:'end', result:'win'|'lose'|'run'|'captured', xp, loot:{scrap, items}}`, `{t:'error', why}`.
An `error` event means no turn was used.

Rules:
- Class triangle MAGIC > POWER > TECH > MAGIC.
- A move that matches the user's class gets ×1.2. Crit chance is 1/16 (×1.5 damage). Cooldowns last `cool` turns.
- Stat stages run from −3 to +3. Corrode deals 1/10 hp per turn for 4 turns. A stunned monster loses its next action.
  A shield halves damage.
- From turn 25, "signal decay" chip damage grows each turn so a battle can't stall forever.
- Capture works only against a single wild beast, and only after its hp is below max. The chance is
  `CAPTURE_BASE[rarity] × (3max−2hp)/(3max) × shackle`, ×1.3 if it's stunned or corroded, ÷1.3 for special and ÷1.8 for holo.
  It is clamped to 2–97%, and the null shackle always works. `captureChance(target, shackleId?)` gives the same number for the UI.
- Running from a trainer is a forfeit.
- The CPU AI scores KOs, damage, statuses, heals and buffs. Trainers (ai ≥ 1) switch out of bad matchups.

Arena: `ARENA` (10 trainers, Lv 4 → 44; rank 9 is the SYSADMIN boss, whose team includes a holo), `arenaInfo(rank)` → `{name,
title, lvl, size, boss, reward:{scrap,item}}`, `arenaTeam(rank)`, `startArena(team, rank)`, `startWild(team, enemy)`.

## breed.js — `CB.breed`
`canBreed(a, b, catalyst?)` → `{ok, why, cost}`. Both parents must be Lv 10+, not offline, rested (once per day each), and you
need the scrap. SCRAPWIRE refuses.
The child is always the **base form of a parent's line** (`baseForm`): singles breed true, a mega parent gives its line's first
form, and SCRAPWIRE and NULLKING refuse to breed.
`make(a, b, {catalyst, seed})` → Egg `{uid, sp, variant, genes, style:{tribe,pattern,hue,holo}, steps, stepsTotal, parents, extraMove, extraMoves}`.
The child is the stage-1 form of a parent line (3% mutation into any line). It inherits one parent move.
Special/holo odds go up with special/holo parents. Catalysts: `splice_gel` (half cost), `prism_catalyst` (×3 variant odds),
`mutagen` (any line of either tribe), `twin_catalyst` (a move from each parent). `make` is pure. `cost(a,b,cat)`, `odds(a,b,cat)`.

## train.js — `CB.train`
`run(stat, m)` → spec. The type depends on the stat:
- atk: `timing` (`rounds`, `period`, `zones[{c,w}]`)
- def: `hold` (`fill`, `zones[{lo,hi}]`)
- spd: `mash` (`duration`, `target`)
- hp: `track` (`duration`, `width`, `speed`, `step`)

`score(spec, input)` → 0..1, `cursorAt(spec,t)`, `zoneAt(spec,t)`, `canTrain(m)`.
`apply(m, stat, score)` → `{ok, why?, gain 0..3, perfect, xp, events:[statUp|statFail, trainPerfect?, levelUp...]}`.
Each session costs 12 hunger. Training caps at 40 points per stat.

## save.js — `CB.save`
Uses localStorage key `codebeastz:save`, saved as `{v, savedAt, state}`, now at **v2** (roster 150). v0 and v1 saves migrate:
the dex is keyed by id, so 100-species dexes stay valid; entries are normalised to 3-variant arrays and bad ids are dropped.
`load()` → migrated state or null (it does not assign CB.state). `save(state=CB.state)`, `reset()`, `exists()`, `migrate(env)`,
`exportString()` / `importString(s)`. Unversioned saves migrate forward, and missing monster fields are filled in.

## state.js — `CB.state`, `CB.game`, `CB.dex`, `CB.items`
`CB.state = {v, player:{name, scrap, bag, scannedToday, arenaRank, scans, created}, team, box, dex, eggs, flags:{started, champion, graveyard}, stats}`.
- Game: `newGame(name)`, `load()`, `save()`, `firstScan(code)`, `hatch(eggOrUid, {nick, force})`, `stepEggs(n)`, `readyEggs()`.
- Keep/dissolve: `keep(m)` → `{ok, where}`, `dissolve(m)` → scrap, `canDissolve(m)`.
- Team and box: `toBox(m)`, `toTeam(m, slot?)`, `swapTeam(i,j)`, `setLead(i)`, `healTeam()`, `tickAll()`, `find(m)`, `all()`, `lead()`.
- Bag: `addItem`, `hasItem`, `takeItem`, `bagList(kind?)`, `buy(id)`.
- Evolve and breed with the bag: `evolve(m)` (spends the key), `breed(a, b, catalyst?)` → `{ok, egg, cost}`.
- `afterBattle(b)` → events (xp, levelUp, learn, canEvolve, scrap, item, rank, champion, captured).
  Fainted monsters don't gain xp, and the bench gets 1/3. A loss costs 10% of your scrap and leaves the team at 1 hp.
  This call is idempotent.
- `CB.dex.mark(sp, variant, 'seen'|'caught')`, `get(sp)` → `{seen:[n,s,h], caught:[n,s,h]}`, `isSeen`, `isCaught`,
  `isHidden(sp)` (true for a mega you have never owned: show it as `???`), `count()` → `{seen, caught, total:150, hidden}`.
- `CB.game.mega(m)` is the same as `CB.mon.mega(m)`.
- `CB.items.use(itemId, m?)` → `{ok, msg, events}` for food, potions (`team_flush` needs no target), chips and keys.

## reader.js — `CB.reader` (camera barcodes)
There is no BarcodeDetector on the G1, so decoding uses the vendored ZXing, in a Web Worker (`reader.worker.js`) where it can
start (http/https, i.e. GitHub Pages). Under `file://` it falls back to the main thread.
- `openCamera(video, facing='environment'|'user')` → Promise<MediaStream>. This is the film-cam logic for the G1's motorised camera:
  facingMode exact first, then pick by position in the device list. `closeCamera(video)`.
- `start(video, onCode(text, format), {fps:4, repeatMs:3000, confirm:2})` → stop fn. `stop()`, `running()`.
- `decode(source, {confirm:2})` → Promise<{text, format}|null>. Call it about 4×/s. `source` can be a video, canvas or img.
- `decodeLuminance(lum,w,h,{hard})`, `decodeImageData(img)`: synchronous, full effort, no confirmation.
  `workerState()`, `available()`, `lastMs` (worker time per frame).
- Pass the format through: `CB.scan.decode(text, {format})`.

How each frame is read:
- **Strategy.** Each frame uses one strategy from a cycle: full frame, ×2 and ×3 centre zoom, the barcode held vertically,
  and a TRY_HARDER pass. Once a strategy reads a code, the reader sticks to it.
- **Stages.** Within a frame it tries:
  1. 4-row averaging (removes noise without smearing bars)
  2. the raw frame with local thresholds
  3. 8-row averaging plus sharpening (out of focus)
  4. TRY_HARDER on contrast-stretched rows (worker only)
- **Confirmation.** A code is reported once two different stages agree on one frame, or two frames agree. This stops
  stray misreads such as an EAN-8 "found" inside an EAN-13.

Measured on a desktop: main-thread cost is 4–7 ms per frame and worker time 11–40 ms. An empty frame never runs a full-image
TRY_HARDER pass on the main thread.

## platform.js — `CB.TITLE`, `CB.platform` (PHONE EDITION, DESIGN §8)
`CB.TITLE = 'DATAVORE'` and `CB.TAGLINE` are the only place the name lives. `copy-web.js` also stamps it into the Android app name.
Load `src/platform.js` early (before `ui/`). It has no dependencies.
- `kind`: `'g1'` when goat_os's `window.GoatNative` bridge is present (the G1 behaves exactly as before), `'app'` inside Capacitor,
  `'web'` everywhere else. Override with `?platform=g1|app|web`, which is remembered; `?platform=auto` clears it.
- Device info: `isPhone`, `isIOS`, `isAndroid`, `standalone`.
- `vibrateSupported`: true in the app and in Android browsers; false on iOS and on the G1.
- `haptic('tick'|'select'|'hit'|'crit'|'capture'|'hatch'|'levelUp'|'success'|'error'|'heavy' | ms | [ms…])`. In the app it uses Capacitor
  Haptics; on the web it uses `navigator.vibrate`; elsewhere it does nothing. Rapid tick/select buzzes are rate-limited.
- `scanNative(opts)` exists **only when kind is 'app'** (it is null elsewhere). It opens ML Kit's Google code scanner and resolves to
  `{text, format, native:true}` or null. When it is null, `lastScanError` says why:
  - `'cancelled'`: the user backed out, so stay in native mode.
  - `'installing'`: the scanner module is still downloading.
  - `'unsupported'`, `'permission'` or `'error: …'`: use the camera with `CB.reader`.
- `share(text)` → Promise<bool>. It uses the native share sheet, then Web Share, then the clipboard.
- `installHint()` → `{show, ios|android, text, prompt?()}` for a web-only "add to home screen" hint. `dismissInstallHint()` hides it for good.
- `onBack(fn)`: the Android back button in the app. Return true from `fn` if you handled it.
- Side effects:
  - It sets `<html data-platform>`.
  - In `'web'` only, it adds the manifest, theme colour and iOS home-screen tags, then registers `sw.js`.
  - It never registers the service worker on the G1 or in the app.

## qr.js — `CB.qr` (offline QR encoder)
- `CB.qr.encode(text, {mask?, verify?})` → `{size, version, mask, mode:'alnum'|'byte', modules:[[bool]], get(x,y)}`.
  - It uses error correction level M and picks the smallest version that fits.
  - It uses alphanumeric mode whenever the text allows (`0-9 A-Z space $%*+-./:`), which is what DV1 codes use; otherwise it uses byte mode (UTF-8).
  - It picks a mask by the standard penalty, avoiding the stripy masks 1 and 2. When `window.ZXing` is loaded, it keeps the first mask
    that ZXing reads back at 3 px and 4 px per module. ZXing is our weakest reader: its finder detector misses about 4% of
    otherwise valid codes.
- `CB.qr.draw(ctx, qr, x, y, cell, {dark, light, quiet:4})` draws the code including its quiet zone and returns the drawn size in px.
- A full 3-beast team code with maximum nicknames and trainer names is about 197 characters, which is **QR v8**. A gift is ≤ v6.

## link.js — `CB.link` (LINK, DESIGN §9: friends play without a server or accounts)
**Identity.** `CB.link.trainer()` → `{name, tag}`. The tag is 4 random characters saved in `CB.state.link.tag`.

**Codes.** Team codes look like `DV1-T-<base32>`; gift codes look like `DV1-G-<base32>`.
- The base32 is Crockford's alphabet (0-9 A-Z without I L O U), so codes are case-insensitive and typos like O/0 and I/1 are forgiven.
- They are bit-packed with a CRC-16, which catches typos (in the test, 400 of 400 single-character changes were caught).
- Functions:
  - `teamCode(team?)` → string.
  - `parse(text)` → `{ok:true, kind:'team', code, trainer, team:[Monster]}` or `{ok:true, kind:'gift', code, giftId, trainer, mon}`,
    otherwise `{ok:false, why, msg}`.
  - `isLinkCode(text)`.
  - `qr(code)` → a `CB.qr` matrix.
  - `makeGift(m)` → `{ok, code}`. The beast leaves your team/box immediately and is saved.
  - `redeemGift(textOrParsed)` → `{ok, mon, where, from}`. Each gift redeems once; the redeemed ids are saved, and a failed redeem doesn't burn the gift.
- `CB.scan.decode(text)` returns `{kind:'link', link: parse(text), linkKind}` for any `DV<n>-` text, and `CB.scan.apply()` leaves the
  save untouched for those. A link QR is never treated as a product barcode. The readers decode QR: ZXing hints include
  `QR_CODE` and BarcodeDetector includes `'qr_code'`. Pass the format through to the scanner as usual.
- Traded and gifted beasts carry `m.ot = {name, tag}` (original trainer).

**Ghosts.**
- `ghostBattle(codeOrParsed, team?, {seed, ai})` → a normal `CB.battle` against an AI copy of the team: arena AI, no capture,
  xp + scrap only, `opts.ghost`. Finish it with `CB.game.afterBattle(b)` as usual.
- `ghosts()` returns the last 10 ghosts fought, as `{code, name, tag, species, lvls, savedAt}`. `forgetGhost(code)` removes one.

**Live link (WebRTC through PeerJS; the client is vendored as `vendor/peerjs-1.5.5.min.js`).**
- **Config:** `CB.link.config` holds the broker (`host`, `port`, `path`, `secure`, `key`), defaulting to the free public `0.peerjs.com`. It also holds `iceServers`
  (public STUN), the id `prefix`, and the timings: `heartbeatMs` 2000, `unstableMs` 8000, `dropMs` 30000, `turnMs` 60000, `joinTimeoutMs` 20000.
- **Starting a link:**
  - `host()` → Session. It emits `'ready' {code}` once the 5-letter LINK CODE (letters from `CB.link.CODE_ALPHABET`) is registered.
  - `join(code)` → Session. The code is case-insensitive.
  - `available()` tells you whether the device can link at all. The in-memory `CB.link.pair()` / `Session` work without a network (used by the tests).
- **Session:**
  - Fields: `{role, code, state:'connecting'|'waiting'|'connected'|'closed', peer:{name,tag}, rtt, unstable}`.
  - Events:
    - Link state: `ready`, `connected {peer}`, `unstable`, `stable`, `disconnected {reason, msg}`, `error {why, msg}`.
    - Battle: `battleInvite {from}`, `battleDeclined`, `battle` (a LiveBattle).
    - Trade: `trade` (the Trade object, after every change).
  - Methods: `inviteBattle(team?)`, `acceptBattle(team?)`, `declineBattle()`, `trade`, `close()`.
- **LiveBattle (lockstep):**
  - The inviter is side 0. The seed and both teams arrive in one start message, and both peers run the same `CB.battle` in live mode (see battle.js).
  - Teams start at full hp, and the battle never touches the hp in your save.
  - API: `options()` (for **your** side, plus `waiting` and `deadline`), `choose({move:i}|{switch:i})` → `{ok, waiting}` or `{ok:false, error}`,
    `forfeit()`, `mine()`, `theirs()`, `mineTeam()`, `theirTeam()`, and `reward()` → events (XP and scrap to your real beasts; call it once).
  - Events:
    - `events`: battle events from **your** point of view (side 0 = you; `end.result` and `end.xp` are yours).
    - `waiting`, `timeout {action}` (it auto-picked after `turnMs`), `desync` ("signal corrupted", ends in a draw), and `end`.
  - Every choice message carries the hash of the state before that step; a mismatch means desync. The link dropping for `dropMs` ends
    the battle as a forfeit win for whoever stayed (`end.disconnect`).
- **Trade** (`session.trade`):
  - States: `idle`, `offered`, `theirOffer`, `ready`, `confirmed`, `swapping`, then `done` (`received`, `gave`, `partial`), `cancelled` or `failed`.
  - Methods: `offer(m)`, `withdraw()`, `confirm()`, `cancel()`. A confirmation only counts for exactly the two offers shown, so there's no bait-and-switch.
  - Swap: each side adds the partner's beast and journals it (`CB.state.link.pendingTrade`), then sends `got`. A side removes its own beast
    only after the partner's `got` arrives. A dropped link can therefore at worst duplicate a beast, never lose one.
  - Call `CB.link.recover()` after loading a save; it settles an interrupted trade.
- **Errors** (`why` → `msg` in `CB.link.MESSAGES`): notDatavore, newer, damaged, redeemed, boxFull, lastBeast, noBeast, notReady,
  noSuchCode, broker, blocked, noAnswer, version, busy, unsupported, peerLeft, timeout.

**battle.js live mode.**
- Start with `CB.battle.start(hostTeam, guestTeam, {live:true, seed, names:[a,b]})`, then call `b.chooseLive(hostAction, guestAction)`.
  - Actions are `{move}`, `{switch}`, `{run}` (forfeit), or `{none}` (for the side that doesn't need to switch).
  - Items and capture are refused.
- `b.need = [bool,bool]` says which sides must switch. `b.options(side)` gives the options for a side. `b.stateHash()` hashes the state for lockstep checks.
- The end event has `result` 'win'|'lose'|'draw' from side 0's point of view, plus `xpBySide`.

**Tests.**
- `node tests/engine.test.js` has 44 tests, including the LINK set (codes, QR ≤ v12 read back by ZXing, scan routing, gifts, ghosts,
  live battles in two separate games, desync, timeout, disconnect, trade, drop mid-swap, save v3).
- `NODE_PATH=$(npm root -g):/tmp/peersrv/node_modules node tests/link.browser.js` runs two real Chromium browsers over WebRTC with a local
  PeerJS broker (`npm i peer` in /tmp/peersrv). It covers connect, busy host, unknown code, a live battle, a trade, and leaving.
- Save is now **v3**: it adds `state.link = {tag, ghosts, redeemed, sent, pendingTrade}`.

## Packaging (CODE)
- **PWA:** `manifest.webmanifest`, `sw.js` and `icons/`. The service worker:
  - Precaches index.html, every script it lists, the decoder worker, fonts and icons.
  - Same-origin requests in this folder only.
  - Network-first for pages and scripts (3.5 s timeout), cache-first for the rest. Bump `VERSION` to reset the cache.
- **Android:** the Capacitor 9 project is in `apps/codebeastz-android` (package `net.goatberry.datavore`).
  - `scripts/copy-web.js` copies only the game files into `www/`.
  - `scripts/make-icons.js` builds every icon from ART's `art/icons/` when present, else a placeholder.
  - CI is `.github/workflows/datavore-android.yml`. It runs the engine tests, builds, and publishes a release `datavore-N`.

---------------------------------------------------------------------------------------------------
## Extensions beyond DESIGN.md §4 (nothing in §4 changed)
- **Scan:** `decode` also returns kind `'invalid'`, `cooldown`/`nextAt`, `enemy`/`mon`/`egg`/`item`/`scrap`/`glitch`/`text`.
  `decode(…, {first:true})`, `CB.scan.apply`, `DEMO_CODES`.
- **Monster fields:** monsters carry `known`, `abilities`, `train`, `wins`, `lastTick`. Eggs carry `uid`, `stepsTotal`, `parents`,
  `extraMove(s)`.
- **Battle:** extra event types (`intro`, `turn`, `heal`, `recoil`, `ability`, `needSwitch`, `item`, `run`, `error`). Extra fields
  `text`/`sfx`/`hp`/`maxHp` on every event. `b.intro`, `b.state`, `b.options()`, `{capture:true, item}`, plus arena helpers.
- **Battle aftermath:** `CB.battle` does not apply xp or loot itself. Call `CB.game.afterBattle(b)`.
- **Breeding:** `CB.breed.make` is pure. `CB.game.breed` pays the scrap and stores the egg.
- **Train:** `CB.train.run(stat, m?)` takes an optional monster (difficulty follows level). `apply` accepts a score of 0..1 or 0..100.
- **New namespaces:** `CB.game`, `CB.dex`, `CB.items`, `CB.reader`.
- **Roster 150 (§7):** explicit species fields, `lineOf`/`allowedAt`/`formAt`/`scanPool`/`eggPool`, `DEX_SIZE`, mega
  (`canMega`/`mega`, `dex.isHidden`), the new status events `'leech'` and `'decay'`, the glitch sub-types `mythic` and `shard`,
  and save v2.

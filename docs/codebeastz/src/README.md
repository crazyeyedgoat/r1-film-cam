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

## data.js — `CB.data`
- `SPECIES[id]` `{id, name, tribe 0..2, line 0..10, stage 0..2, cls, rarity 1..5, base:{hp,atk,def,spd}, learn:[[lvl,moveId]],
  abilities:[normal, special], evolve:{at, to, item?}|null, blurb, plan, prev}`. id = tribe·33 + line·3 + stage. #99 SCRAPWIRE (`secret:true`).
  Names and body plans come from `art/CONCEPTS.md`. Base-stat totals: stage 210 / 320 / 430, plus 15 per rarity step.
  Lines with line-rarity 3 need their tribe key (`rust_key` / `rot_key` / `void_key`) to reach stage 3.
- `MOVES[id]` `{id, key, name, cls, power, acc, cool 0..2, effect|null, tribe}`. There are 62 moves.
  `effect` fields: `corrode` (chance), `stun` (chance), `shield` (turns), `drain` (fraction), `heal` (fraction), `cleanse`,
  `buff:{stat,n}`, `debuff:{stat,n,chance?}`, `hits:[min,max]`, `first`, `crit` (bonus), `recoil` (fraction).
  Move 60 `FLAIL` is used automatically when every move is on cooldown. Move 61 is SCRAPWIRE's signature.
- `ABILITIES[id]` `{id, key, name, desc}` (31). The UI only needs `name`/`desc`.
- `ITEMS[id]` (string ids) `{id, name, kind:'food'|'potion'|'chip'|'shackle'|'catalyst'|'key', desc, price, drop, ...}`.
  `SHOP` lists the ids that can be bought.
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
- `name(m)`, `species(m)`, `moodText(m)`, `feed(m, itemId)`, `tick(m, now)` (hunger rises 4/h of real time),
  `isAsleep(now)` (22:00–07:00 device clock), `hatch(egg, {nick})`, `scrapValue(m)`, `activeAbilities(sp, variant)`.

## scan.js — `CB.scan`
- `decode(text, {first, format, now, teamLevel})` → Result. It is **pure**: it never changes CB.state.
  The same code always gives the same result. Only the level follows your team, and the stage is clamped to that level.
  Odds: encounter 55% · egg 15% · item 20% · heal 5% · glitch 5%. Species are weighted by rarity. Variants: special 1/12, holo 1/64.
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
- `DEMO_CODES` — 24 `{code, label, kind}` entries covering every outcome: holo encounter, holo egg, all 4 glitch types,
  UPC-A, EAN-8, UPC-E and Code-128.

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
Uses localStorage key `codebeastz:save`, saved as `{v, savedAt, state}`.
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
- `CB.dex.mark(sp, variant, 'seen'|'caught')`, `get(sp)` → `{seen:[n,s,h], caught:[n,s,h]}`, `isSeen`, `isCaught`, `count()`.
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

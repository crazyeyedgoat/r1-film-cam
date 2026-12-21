# CODEBEASTZ — art (owner: ART)

Everything visual is drawn in code. No image files are needed at runtime, there are no dependencies and nothing loads from the network.

| file | what |
|---|---|
| `sprites.js` | the whole `CB.art` module: monsters, eggs, icons, backdrops, platforms, fx, palette |
| `CONCEPTS.md` | all 150 species: 33 three-stage lines, #99 SCRAPWIRE, 12 two-stage lines (100-123), 21 singles (124-144), mythic #145 NULLKING, 4 megas (146-149) |
| `preview.html` | animated contact sheet: all 150 species × 3 variants, eggs, icons, backdrops, a battle mock-up, fx |
| `contact_sheet.png`, `contact_monsters.png` | headless renders of `preview.html` (for review; not needed at runtime) |
| `ref/scrapwire.png` | 48x48 goat_os mascot reference (the 32x32 SCRAPWIRE sprite is a hand downscale of it) |

## Preview
Open `art/preview.html` in any browser (it works from `file://`). Query params:
`?static=1&t=600` freezes the clock (for screenshots); `?only=monsters|stage3|eggs|icons|backdrops|battle|fx`.

Headless render:
```js
// NODE_PATH=$(npm root -g) node shot.js
const {chromium} = require('playwright');
(async () => { const b = await chromium.launch(), p = await b.newPage({viewport:{width:1400,height:900}});
  await p.goto('file://' + process.cwd() + '/docs/codebeastz/art/preview.html?static=1');
  await p.screenshot({path:'sheet.png', fullPage:true}); await b.close(); })();
```

## API (`window.CB.art`)
All draw calls save and restore the context and never reset its transform, so a pre-scaled ctx (GUI uses ×2) stays crisp.
Coordinates are logical pixels; `x,y` is the **top-left** of the box.

```js
CB.art.SIZE                    // 32: monster cell
CB.art.EGG_SIZE                // [24, 32]: egg box
CB.art.drawMonster(ctx, id, variant, {x, y, scale=1, frame, flip=false, hurt=false, fade=1, t, sparkle=true})
//  variant 'normal'|'special'|'holo'. Faces LEFT by default (enemy side); flip:true for the player's side.
//  frame 0/1 = idle frames; omit it and it follows t (500 ms per frame). hurt = white flash silhouette.
//  holo = animated rainbow foil + glint + white sparkles (needs t); special = alt palette + gold sparkle.
CB.art.drawEgg(ctx, {tribe, pattern:0..7, hue:0..1}, {x, y, scale=1, crack:0..3, wobble:0..1, holo=false, t, fade})
CB.art.drawIcon(ctx, name, x, y, scale=1)     // 16x16; names in CB.art.ICON_NAMES
CB.art.drawBackdrop(ctx, kind, t)             // 240x320 at (0,0); kinds in CB.art.BACKDROPS
CB.art.drawPlatform(ctx, cx, cy, tribe, w=56) // EXTRA: pixel battle stand (centre coords), tribe-coloured
CB.art.fx(ctx, name, {x, y, t, scale=1})      // t = ms since the effect started; returns false once finished
CB.art.FX_DUR[name]                           // durations in ms; names in CB.art.FX_NAMES
CB.art.palette = {ui:{...}, tribe:[{name, main, dark, light, accent, outline, bg} x3], cls:{magic, tech, power}}
CB.art.lineInfo(id) → {id, tribe, line, stage, stages, name, plan, cls, mega, base, mythic}  // 0-149, from ART's own table
CB.art.COUNT                                                      // 150
CB.art.AURA_PAD                                                   // 5: megas/mythic aura spills this many px (×scale) around the cell
CB.art.getSprite(id, variant, frame) → 32x32 canvas               // EXTRA: cached sprite canvas (no holo shimmer)
CB.art.clearCache()
```
Icons: scan team battle train breed dex bag options heart food potion chip shackle scrap heal glitch star holo magic tech power rust rot void lvlup.
Backdrops: home battle_rust battle_rot battle_void arena scan hatch breed lab.
FX: hit crit magic tech power heal capture dissolve sparkle levelup hatch_burst.

## Roster 150
Drawing is driven by an id-keyed table (`SPECIES_ART` in `sprites.js`); nothing is derived from id arithmetic.
Ids 0-99 are unchanged. 100-123 are 2-stage pairs (recipes `R2[k](g, stage, frame)`), 124-144 singles (`RS[k](g, frame)`),
145 NULLKING, 146-149 megas. Megas build on their base recipe/pixel map with extra armour/glow, and they and the mythic
get a pulsing, dithered aura (silhouette-dilated, cached in 4 phases) that spills up to 5px outside the 32x32 cell.
No aura is drawn on hurt frames.

## How the monsters are built
Each of the 33 lines has a recipe `R[line](g, stage, frame)` in `sprites.js` that draws its creature into a 32x32 indexed grid,
using shaded primitives (`ell`, `rect`, `poly`, `tri`, `limb`, `line`, `eye`). The light comes from the top-left, and 3-shade ramps give
volume. The recipe scales parts and adds horns, armour and extras with the stage. The engine then adds a 1px dark outline around
the silhouette (`{line:true}` draws separating lines inside the body) and maps the grid onto the line's palette:
normal, special (alt palette from CONCEPTS.md) or holo (pearl palette plus foil overlay at draw time).
Every sprite is rendered once per (id, variant, frame, hurt) into a cached 32x32 canvas, so each frame costs only one drawImage
(holo adds one small composite on a reused scratch canvas).

To tweak a creature: edit its `R[...]` recipe, open `preview.html` and look. The ids never change.

## Known limits
* The shading is procedural, not hand-painted. At scale 1, some stage-1 sprites are small (by design: they grow).
* The 32x32 SCRAPWIRE loses the very bottom pixel of its goatee on idle frame 1.
* Backdrops are cached at 240x320. Each call draws the cached base plus a few animated rects. Draw them with an identity or integer-scaled transform.

## Phone edition (DESIGN §8): `art/boot.js`
Load it after `sprites.js`. Every title string comes from `CB.TITLE` (DATAVORE), so a rename needs no new art.
```js
CB.art.drawBoot(ctx, t, {w, h, short=false, hint=true}) → false when done   // portrait, any w×h; t = ms since boot start
CB.art.BOOT_LEN = {long: 7000, short: 3000}
CB.art.BOOT_CUES = {long:{goat,goatOk,barcode,laser,beep,tear,stampede,egg,crack,logo,tagline,end}, short:{…}}  // read by audio/sfx.js
CB.art.BOOT_CUE_LIST = {long:[{t,name}], short:[…]}; CB.art.BOOT_CUE_INFO[name]  // every beat (term ticks, 3 slashes, 3 cracks, 4 tagline words)
CB.art.drawLoading(ctx, t, progress0to1, w, h)
CB.art.shellLayout(w, h, dpr) → {screen:{x,y,w,h,scale}, dial:{x,y,w,h}, a:{x,y,r}, b:{x,y,r}, scan:{x,y,w,h}, led:{x,y}, margin, bezel}
CB.art.drawShell(ctx, w, h, {t, dial, dialActive, a, b, scan, led}, layout?) → layout
CB.art.drawLogo(ctx, cx, cy, maxW, {glint:0..1}); CB.art.pixelText(ctx, str, x, y, scale, colour, align)
CB.art.drawAppIcon(ctx, size, {layer:'full'|'fg'|'bg', safe})
```
The boot sequence: goat_os terminal nod → the title's own barcode materialises → red laser lock → three claw slashes tear the bars apart while
roster silhouettes stampede past (never SCRAPWIRE, megas or the mythic) → an egg drops and cracks → flash → the DATAVORE logo slams in
(tall banded green chrome, blood extrusion, data drips, claw cuts, glint) → tagline "scan. hatch. fight. breed.".
It draws at 180 logical px wide, scaled up crisp, with terminal and tagline text at full resolution (VT323 if loaded, else monospace).
Preview: `art/boot_preview.html` (`?play=1` plays it live, `?short=1` for the short cut, `?w=&h=` sets the size). Renders: `boot_frames.png`, `shell_preview.png`.
Icons (name-free, no Scrapwire) in `art/icons/`: icon-1024 / 512 / 192, maskable-512, apple-touch-icon-180, adaptive-fg / adaptive-bg (432).
To regenerate them, open `boot_preview.html`: `window.ICONS` holds data URLs for each icon.

## LINK (DESIGN §9)
- Icons `link ghost gift trade qr signal`, painted procedurally in `sprites.js` and listed in `CB.art.ICON_NAMES`.
- Backdrop `link`: a handheld scanner and the orange pocket device joined by a cable, with signal arcs. Animated: data packets run both ways along the cable, the screens flicker, a signal ring pulses.
- FX: `trade` (1400 ms): cyan and magenta data streams arc between two points and cross in the middle. Pass `{x, y, dx}`, where x,y is the centre and dx is the half-distance (default 64·scale). `connect` (900 ms): rings plus two lock-in bars that snap together.
- `CB.art.drawQR(ctx, matrix, x, y, size, {holo, t, quiet=4})` → `{x, y, w, h, module, n}`.
  - Integer px per module, pure near-black on light `#f6f2e8`, a 4-module quiet zone, and a 1-module goat_os frame outside it (green corner brackets; holo = animated rainbow frame). The modules themselves are never styled.
  - Accepts `CB.qr.encode()` output, `[[bool]]` rows, `'0101'` strings, `{size, data}` flat, or a ZXing BitMatrix.
  - Verified headless with ZXing: `CB.qr` gift (v6) and team (v13) codes decode 40/40 across sizes 100-236, normal/holo, ×1/×2 ctx, on the busy link backdrop.

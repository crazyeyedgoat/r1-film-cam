# CODEBEASTZ audio (owner: SOUND)

Everything is synthesised live with WebAudio. No audio files, no libraries, no network. Two plain scripts, each
loads standalone (`window.CB = window.CB || {}`). Load order: `audio/sfx.js` then `audio/music.js`.

| file | what |
|---|---|
| `sfx.js` | `CB.sfx`: 42 sound effects + procedural cries for all 150 species × 3 variants |
| `music.js` | `CB.music`: 8 looping tracks on a small look-ahead step sequencer |
| `preview.html` | sound board: a button per sfx and per track, level switches, a species-cry browser for ids 0-149 (shows the sprite if `art/sprites.js` is there) |
| `CHECK.md` | offline check report: peak / loudness / RMS / duration per sound, per track, cry stats |
| `tools/check.js` | renders everything with OfflineAudioContext in headless Chromium and writes `CHECK.md` |
| `tools/tune.js` | level tuner: finds per-sound trims and per-line cry gains for the loudness targets (`--write` patches `sfx.js`) |
| `tools/live.js` | live smoke test with a real AudioContext: plays everything, switches tracks, checks for errors |
| `tools/spectro.js` | draws spectrograms of chosen sounds to a PNG, for checking by eye |
| `tools/sync-core.js` | copies the shared core block from `sfx.js` into `music.js` (run it after editing the core) |

Run the tools from `docs/codebeastz/`: `NODE_PATH=$(npm root -g) node audio/tools/check.js`.

## API

```js
CB.sfx.play(name, opts?)        // -> approx duration in seconds (0 when muted). opts: {vol}, plus per-sound args below
CB.sfx.cry(speciesId, variant)  // -> duration (s). variant: 'normal'|'special'|'holo' or 0|1|2
CB.sfx.setLevel('on'|'quiet'|'off');  CB.sfx.level
CB.sfx.unlock()                 // call on the first user input (autoplay rules). Also hooked on pointer/key/side-button events
CB.sfx.loop(name, everySec);  CB.sfx.stopLoop(name)   // e.g. CB.sfx.loop('lowHp', 0.9) while the lead is in the red
CB.sfx.names, CB.sfx.has(name)

CB.music.play(track, {fade}?)   // same track as now = keeps playing; other = crossfade (default 0.8 s)
CB.music.stop({fade}?);  CB.music.current() -> name|null
CB.music.setLevel('on'|'quiet'|'off');  CB.music.level;  CB.music.tracks
```

**Sfx names** (all of DESIGN.md §4, plus extras):
`tick select back error scanStart scanBeep scanFail encounter eggWarm eggCrack hatch keep dissolve capture captureFail
hitMagic hitTech hitPower crit miss faint statUp statDown heal levelUp evolve breed train trainPerfect victory defeat
holoShine specialShine item coin lowHp`, plus for the roster-150 update `mega` (the secret MEGA transformation, bigger and
nastier than `evolve`, ~4 s) and `megaShard` (rare MEGA SHARD pickup). Extras: `captureShake` (one per shake of a capture try), `swap` (switch
monster), `run` (fled), `textBlip` (very quiet blip for typed-out text).

Per-sound args: `eggWarm {p:0..1}` (warmth; the pitch rises), `eggCrack {n:1..3}` (crack stage), `train {p:0..1}`
(combo; the pitch rises).

**Tracks:** `title` (darksynth hook, A minor), `home` (slow music box over a drone, calm but eerie), `scan` (machine
thinking: 16th-note bass and data bleeps), `battle` (152 bpm E-minor gallop), `arena` (four-on-the-floor G-minor anthem),
`boss` (demonic: tritone riff, metal clanks, a choir pad, a chromatic scream in bars 5-8), `hatch` (heartbeat under a
music-box arpeggio), `evolve` (a whole-tone climb with a snare roll that builds each lap).

## How it sounds and why

* **One master chain** (shared by sfx and music, in `CB._audio`, copied identically in both files; the first to load wins):
  sfx → amplitude crush (~5-bit steps, the goat_os grit) → level; music → level → duck; then together → high-pass 90 Hz
  (the r1 speaker can't do bass) → low-pass 7.2 kHz → **limiter** (DynamicsCompressor, −10 dB, 20:1, 2 ms) →
  **soft-clip ceiling at 0.98**. Nothing can clip.
* **Ducking:** big moments (encounter, hatch, capture, faint, levelUp, evolve, victory, defeat, holoShine) dip the music
  automatically for their length. Fire them over whatever track is playing.
* **Classes:** magic = a ghost whoosh that swells into an inharmonic FM bell + whisper (eerie); tech = an electric zap
  with buzz, crackle and digital blips; power = a distorted thump + gravel. `crit` is a slash "shing" + impact + glitch
  stutter, made to layer on top of the class hit.
* **Who a species is (roster 150, DESIGN §7):** `cry()` reads `tribe / stage / stages / rarity` (and `megaOf` or `mega.of`
  for a mega form) from `CB.data.SPECIES[id]` when it's loaded. Without it, it falls back to the frozen §7 id layout:
  0-98 three-stage lines, 99 Scrapwire, 100-123 two-stage pairs, 124-144 singles, 145 mythic, 146-149 megas of
  #2 / #53 / #68 / #99. Cry identity (the seed) always comes from the id, so a cry never changes when data is added.
  `CB.sfx._describe(id)` shows what the cry code thinks a species is.
* **Cries** are deterministic. Line traits (contour, syllables, pitch centre, timbre) come from a PRNG seeded by
  tribe+line, so the 3 stages of a line sound related. Stage sets the pitch (stage 1 high and short, with a cute tail
  chirp; stage 3 an octave+ lower, longer, overlapping syllables, plus a growl layer). Tribe voices:
  RUST = metal FM + square ratchet tremolo + clank + servo whine; ROT = saw through a gurgling resonant filter, wide
  vibrato, wet drips; VOID = detuned sine/triangle ghost, often a reversed (swell-then-cut) envelope, gated stutter and
  stepped pitch jumps, whispering noise. Special = adds an eerie fifth harmony; holo = shimmer line + sparkle tail.
  2-stage pairs share line traits (the evolved form is a mid-size roar between a stage 2 and a stage 3). Singles get their own
  traits; commons sound mid-size, rares (rarity 4+) as big as a stage 3. **#145** (mythic) has its own voice: a reversed
  inhale, a detonation, a tritone choir from under the floor with a ghost scream on top, bells, then it gets sucked back into
  the code. **Megas** play their base form's cry pushed 4 semitones down and 35 % slower through distortion, doubled an octave
  below, over an impact and a roar, with a glitch tail: clearly the same beast, monstrous.
  Signature lines: BOLTPUP barks, SPARKIT squeaks, CHROMCHICK caws, LABCHIMP ooh-ooh-oohs, **GLITCHKIT meows** (vowel
  sweep with a glitch gate), PINGBAT sends sonar pings first, #99 **SCRAPWIRE** bleats like a goat through a broken
  vocoder.
* **Levels** are balanced by loudest-50 ms loudness (see `CHECK.md`): UI ticks about −31…−34 dB, menu blips about −24,
  medium events −15…−20, hits −10…−13, big moments −8…−11 (`mega` −7), cries ≈ −12 (mythic and megas ≈ −7.7, pinned at the limiter), music −14…−18 (under the sfx).
* **CPU:** the music schedules on AudioContext time with a 150 ms look-ahead pump (30 ms timer, no drift; if the timer
  starves it skips ahead rather than piling notes up). Drums are pre-rendered once into tiny crushed buffers; a note is
  1-2 oscillators; one shared echo. Scheduling pauses while the page is hidden and resumes the same track. Rendering the
  busiest 16 s of music takes ~0.25 s of CPU on the dev box (master chain included).
* **Autoplay:** sounds asked for while the context is still locked are dropped rather than all bursting out on unlock;
  `CB.music.play()` before unlock is remembered and starts as soon as the context runs.

## Tweaking

* Change a sound in `SOUNDS` in `sfx.js`, then run `tools/tune.js --write` (re-levels everything to the targets at the top
  of `tune.js`) and `tools/check.js --write` (refreshes `CHECK.md` and the `DUR` table that `play()` returns).
* Tracks are text patterns in `TRACKS` in `music.js` (format documented above the table): 16 tokens per bar,
  `"A4"`, `"A3+C4+E4"`, `"."` rest, `"-"` tie, or semitone offsets over a `root` list; drums `k s S h o c x m g b`.

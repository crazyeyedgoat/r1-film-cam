/* DATAVORE — music. Owner: SOUND. Tiny step sequencer, all synthesised (no files).
 *
 *   CB.music.play(track, {fade}?)  tracks: title home scan battle arena boss hatch evolve loading link
 *                                  same track already playing = keeps playing; another = crossfade (0.8 s default)
 *   CB.music.stop({fade}?)         CB.music.current() -> name|null
 *   CB.music.setLevel('on'|'quiet'|'off'), CB.music.level, CB.music.tracks
 *
 * Scheduling runs on AudioContext time with a look-ahead pump (no setInterval drift). Drums are pre-rendered
 * once into tiny AudioBuffers; each note is 1-2 oscillators, so it stays light on the r1's MediaTek.
 */
(function () {
  "use strict";
  var CB = window.CB = window.CB || {};

  /* ===== CB._audio: shared WebAudio core. IDENTICAL COPY in sfx.js and music.js (first loaded wins). ===== */
  if (!CB._audio) CB._audio = (function () {
    var LEVELS = { sfx: { on: 1, quiet: 0.32, off: 0 }, music: { on: 0.34, quiet: 0.12, off: 0 } };
    function curve(fn, n) { n = n || 2048; var c = new Float32Array(n); for (var i = 0; i < n; i++) c[i] = fn((i / (n - 1)) * 2 - 1); return c; }
    function softclip(s) { var a = Math.abs(s), k = 0.6, m = 0.98; if (a <= k) return s; var y = k + (m - k) * Math.tanh((a - k) / (m - k)); return s < 0 ? -y : y; }
    var CRUSH = null, CLIP = null;
    function chain(ctx) {
      var c = { ctx: ctx, cache: {} };
      CRUSH = CRUSH || curve(function (u) { return Math.round(u * 80) / 40; }, 4096);   // input pre-halved: +-2 range, 1/40 steps
      CLIP = CLIP || curve(function (u) { return softclip(u * 2); }, 4096);
      c.sfxIn = ctx.createGain();                                   // sounds connect here
      var half = ctx.createGain(); half.gain.value = 0.5;
      var crush = ctx.createWaveShaper(); crush.curve = CRUSH;
      c.sfxLevel = ctx.createGain(); c.sfxLevel.gain.value = LEVELS.sfx.on;
      c.musicIn = ctx.createGain();                                 // music connects here
      c.musicLevel = ctx.createGain(); c.musicLevel.gain.value = LEVELS.music.on;
      c.duckGain = ctx.createGain();
      var sum = ctx.createGain();
      c.sfxIn.connect(half); half.connect(crush); crush.connect(c.sfxLevel); c.sfxLevel.connect(sum);
      c.musicIn.connect(c.musicLevel); c.musicLevel.connect(c.duckGain); c.duckGain.connect(sum);
      var hp = ctx.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 90; hp.Q.value = 0.7;   // tiny speaker
      var lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 7200; lp.Q.value = 0.7;  // lo-fi top
      var lim = ctx.createDynamicsCompressor();                     // master limiter
      lim.threshold.value = -10; lim.knee.value = 2; lim.ratio.value = 20; lim.attack.value = 0.002; lim.release.value = 0.12;
      var pre = ctx.createGain(); pre.gain.value = 0.5;
      var clip = ctx.createWaveShaper(); clip.curve = CLIP; clip.oversample = "none";   // hard ceiling 0.98
      sum.connect(hp); hp.connect(lp); lp.connect(lim); lim.connect(pre); pre.connect(clip); clip.connect(ctx.destination);
      var nb = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate), d = nb.getChannelData(0), s = 22222;
      for (var i = 0; i < d.length; i++) { s = (s * 1103515245 + 12345) & 0x7fffffff; d[i] = (s / 0x3fffffff) - 1; }
      c.noise = nb;
      c.duck = function (amt, dur) {   // dip the music under a big moment
        var t = ctx.currentTime, g = c.duckGain.gain;
        g.cancelScheduledValues(t); g.setValueAtTime(Math.max(g.value, 0.0001), t);
        g.linearRampToValueAtTime(amt, t + 0.04);
        g.setValueAtTime(amt, t + Math.max(0.05, dur - 0.35));
        g.linearRampToValueAtTime(1, t + dur);
      };
      return c;
    }
    var live = null;
    function get() {
      if (live) return live;
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      try { live = chain(new AC({ latencyHint: "interactive" })); } catch (e) { try { live = chain(new AC()); } catch (e2) { return null; } }
      return live;
    }
    function unlock() {
      var c = get();
      if (c && c.ctx.state !== "running") { try { var p = c.ctx.resume(); if (p && p.catch) p.catch(function () {}); } catch (e) {} }
      return c;
    }
    ["pointerdown", "touchstart", "mousedown", "keydown", "sideClick", "scrollUp", "scrollDown", "longPressStart"].forEach(function (e) {
      try { window.addEventListener(e, unlock, { capture: true, passive: true }); } catch (x) {}
    });
    return { LEVELS: LEVELS, chain: chain, get: get, unlock: unlock, peek: function () { return live; }, curve: curve };
  })();
  /* ===== end shared core ===== */

  var AU = CB._audio;
  var M = { level: "on", tracks: [] };

  /* ------------------------------------------------------------------------------------------------
   * TRACKS. Each bar is a string of 1/2/4/8/16 space-separated tokens (16 = 16ths, 8 = 8ths, 1 = whole bar).
   *   note "A4" | chord "A3+C4+E4" | "." rest | "-" tie (extends the previous note).
   *   With `root:[...]` the tokens are semitone offsets from that bar's root ("0", "7", "12+19") (+ oct*12).
   *   Drums: k kick  s snare  S loud snare  h hat  o open hat  c clap  x crash  m metal clank  g glitch  b heartbeat
   *          several per step allowed ("kx"). Channel bars cycle independently (bar % n.length).
   * Instruments: lead pulse12 square arp bass tri pad bell
   * ------------------------------------------------------------------------------------------------ */
  var POW = "0 7 12 7 0 7 12 7 0 7 12 7 0 7 12 19";
  var TRACKS = {
    /* title — darksynth hook in A minor, E major turnaround (harmonic minor = a bit evil) */
    title: { bpm: 112, bars: 8, ch: [
      { i: "bass", v: 0.42, lp: 900, root: ["A2", "F2", "D2", "E2"], n: ["0 . 0 12 0 . 0 12 0 . 0 12 0 12 0 12"] },
      { i: "arp", v: 0.07, echo: 0.25, oct: 2, root: ["A2", "F2", "D2", "E2"], n: [POW] },
      { i: "pad", v: 0.07, lp: 1400, n: ["A3+C4+E4", "F3+A3+C4", "D3+F3+A3", "E3+G#3+B3"] },
      { i: "lead", v: 0.14, echo: 0.32, n: [
        "A4 - . A4 C5 - E5 - D5 - C5 - B4 - C5 -",
        "A4 - - - . . F4 G4 A4 - C5 - A4 - G4 -",
        "F4 - . F4 A4 - D5 - C5 - A4 - F4 - A4 -",
        "G#4 - - - B4 - - - E5 - - - D5 C5 B4 G#4",
        "A4 - . A4 C5 - E5 - D5 - C5 - B4 - C5 -",
        "A4 - - - . . F4 G4 A4 - C5 - A4 - G4 -",
        "F4 - . F4 A4 - D5 - C5 - A4 - F4 - A4 -",
        "E5 - - - G#5 - - - B5 - - - A5 - G#5 -"] },
      { i: "drums", v: 0.5, n: [
        "kx . h . s . h . k . h k s . h h",
        "k . h . s . h . k . h k s . h h",
        "k . h . s . h . k . h k s . h h",
        "k . h . s . h . k k h . s s S S"] }
    ] },
    /* home — calm but wrong: slow music box over a drone, a clock that ticks, the odd glitch */
    home: { bpm: 72, bars: 4, ch: [
      { i: "pad", v: 0.133, lp: 1100, n: ["D3+A3+E4", "Bb2+F3+A3", "G2+D3+Bb3", "A2+E3+C#4"] },
      { i: "tri", v: 0.247, n: ["D3", "Bb2", "G2", "A2"] },
      { i: "bell", v: 0.19, echo: 0.4, n: [
        "D5 . A5 . F5 E5 . .",
        "D5 . A5 . G5 F5 . E5",
        "Bb4 . D5 . F5 . E5 D5",
        "C#5 . E5 . A5 . G#5 ."] },
      { i: "drums", v: 0.532, n: [
        ". . h . . . h . . . h . . . h .",
        ". . h . . . h . . . h . . . h .",
        ". . h . . . h . . . h . . . h .",
        ". . h . . . h . . . h . g . h g"] }
    ] },
    /* scan — machine thinking: 16th bass ostinato, data bleeps */
    scan: { bpm: 128, bars: 4, ch: [
      { i: "bass", v: 0.34, lp: 1100, root: ["C3", "C3", "Ab2", "Bb2"], n: ["0 0 12 0 0 0 12 0 0 0 12 0 0 12 0 12"] },
      { i: "arp", v: 0.075, echo: 0.3, n: [
        "C6 . G5 . Eb6 . . Bb5 C6 . F6 . Eb6 . G5 .",
        "C6 . G5 . Bb5 . . G5 Eb6 . D6 . C6 . Bb5 .",
        "Ab5 . Eb5 . C6 . . Eb6 F6 . Eb6 . C6 . Ab5 .",
        "Bb5 . F5 . D6 . . F6 G6 . F6 . D6 . Bb5 ."] },
      { i: "pad", v: 0.05, lp: 1000, n: ["C4+G4", "C4+G4", "Ab3+Eb4", "Bb3+F4"] },
      { i: "drums", v: 0.42, n: [
        "k h h h k h h h k h h h k h s h",
        "k h h h k h h h k h h h k h s h",
        "k h h h k h h h k h h h k h s h",
        "k h h h k h h h k h s h s h s s"] }
    ] },
    /* battle — driving E minor gallop, hook + answer */
    battle: { bpm: 152, bars: 8, ch: [
      { i: "bass", v: 0.4, lp: 1200, root: ["E2", "C3", "D3", "B2"], n: ["0 . 0 0 12 . 0 0 0 . 0 0 12 . 12 0"] },
      { i: "arp", v: 0.06, oct: 2, root: ["E2", "C3", "D3", "B2"], n: [POW] },
      { i: "lead", v: 0.14, echo: 0.2, n: [
        "E5 - . E5 . G5 - . F#5 - E5 - D5 - B4 -",
        "C5 - . C5 . E5 - . G5 - F#5 - E5 - . .",
        "D5 - . D5 . F#5 - . A5 - G5 - F#5 - D5 -",
        "D#5 - - - F#5 - - - B5 - A5 - G5 - F#5 -",
        "B5 - . B5 . G5 - . A5 - B5 - A5 - G5 -",
        "E5 - . E5 . G5 - . C6 - B5 - G5 - . .",
        "F#5 - . F#5 . A5 - . D6 - C6 - A5 - F#5 -",
        "B5 - - - A5 - - - F#5 - D#5 - B4 - . ."] },
      { i: "drums", v: 0.5, n: [
        "kx . h . s . h k . k h . s . h s",
        "k . h . s . h k . k h . s . h s",
        "k . h . s . h k . k h . s . h s",
        "k . h . s . h k . k s . s s S S"] }
    ] },
    /* arena — four-on-the-floor G minor anthem for the ladder */
    arena: { bpm: 140, bars: 4, ch: [
      { i: "bass", v: 0.38, lp: 1000, root: ["G2", "Eb2", "Bb2", "F2"], n: ["0 . 12 . 0 . 12 . 0 . 12 . 0 . 12 12"] },
      { i: "arp", v: 0.055, oct: 2, root: ["G2", "Eb2", "Bb2", "F2"], n: ["0 12 7 12 0 12 7 12 0 12 7 12 0 12 7 19"] },
      { i: "pad", v: 0.06, lp: 1300, n: ["G3+Bb3+D4", "Eb3+G3+Bb3", "Bb3+D4+F4", "F3+A3+C4"] },
      { i: "square", v: 0.11, echo: 0.3, n: [
        "G4 - Bb4 - D5 - - - C5 - Bb4 - A4 - G4 -",
        "G4 - - - Eb5 - - - D5 - C5 - Bb4 - C5 -",
        "D5 - - - F5 - - - Bb5 - A5 - F5 - D5 -",
        "C5 - - - A4 - - - F5 - - - E5 - C5 -"] },
      { i: "drums", v: 0.5, n: [
        "kx . h . kc . h . k . h . kc . h h",
        "k . h . kc . h . k . h . kc . h h",
        "k . h . kc . h . k . h . kc . h h",
        "k . h . kc . h . k . h . kc c c c"] }
    ] },
    /* boss — demonic: Phrygian/tritone riff, chains, a choir that shouldn't be there, chromatic scream */
    boss: { bpm: 132, bars: 8, ch: [
      { i: "bass", v: 0.46, lp: 800, n: [
        "C2 . C2 C2 Db2 . C2 . F#2 - - . G2 . Db2 .",
        "C2 . C2 C2 Db2 . C2 . Eb2 - D2 - Db2 - C2 .",
        "C2 . C2 C2 Db2 . C2 . F#2 - - . G2 . Db2 .",
        "Ab1 . Ab1 Ab1 A1 . Ab1 . D2 - - . Db2 - C2 -"] },
      { i: "pad", v: 0.085, lp: 1200, n: ["C3+F#3+C4", "Db3+G3+C4", "C3+F#3+C4", "Ab2+D3+G3"] },
      { i: "lead", v: 0.12, echo: 0.3, n: [".", ".", ".", ".",
        "C6 - - - B5 - - - F#5 - - - G5 - - -",
        "Ab5 - G5 - F#5 - - - Db5 - - - C5 - - -",
        "C6 - - - B5 - - - F#5 - - - G5 - - -",
        "Eb6 - D6 - Db6 - C6 - B5 - Bb5 - A5 - Ab5 -"] },
      { i: "drums", v: 0.55, n: [
        "kx . . k m . . . s . k . m . k k",
        "k . . k m . . . s . k . m . k g",
        "k . . k m . . . s . k . m . k k",
        "k k k k s . k k s . k k S S S S"] }
    ] },
    /* hatch — heartbeat under a music-box arpeggio, hopeful with a shadow */
    hatch: { bpm: 96, bars: 4, ch: [
      { i: "drums", v: 0.9, n: ["b . b . . . . . b . b . . . . ."] },
      { i: "bell", v: 0.162, echo: 0.35, root: ["F4", "Db4", "Eb4", "C4"], n: ["0 . 4 . 7 . 12 . 7 . 4 . 12 . 16 ."] },
      { i: "pad", v: 0.108, lp: 1200, n: ["F3+C4", "Db3+Ab3", "Eb3+Bb3", "C3+G3+E4"] },
      { i: "tri", v: 0.216, n: ["F3", "Db3", "Eb3", "C3"] }
    ] },
    /* link — the waiting room: pulsing 8th bass, a sonar ping with long echo, a clock that won't stop, tension that never resolves */
    link: { bpm: 100, bars: 4, ch: [
      { i: "bass", v: 0.34, lp: 850, root: ["C#3", "C#3", "A2", "B2"], n: ["0 . 0 . 0 . 0 . 0 . 0 . 0 . 12 ."] },
      { i: "pad", v: 0.07, lp: 1000, n: ["C#3+G#3+E4", "C#3+G3+E4", "A2+E3+C4", "B2+F#3+D4"] },
      { i: "arp", v: 0.07, echo: 0.45, n: [
        "G#5 . . . . . . . . . . . . . . .",
        ". . . . . . . . G5 . . . . . . .",
        "E5 . . . . . . . . . . . . . . .",
        ". . . . . . . . F#5 . . . D6 . . ."] },
      { i: "drums", v: 0.36, n: [
        "k . h . . . h . k . h . . . h .",
        "k . h . . . h . k . h . . . h g",
        "k . h . . . h . k . h . . . h .",
        "k . h . s . h . k . h . s . h h"] }
    ] },
    /* loading — phone boot's waiting room: low hum, a drive seeking, terminal blips, nothing that demands attention */
    loading: { bpm: 96, bars: 2, ch: [
      { i: "pad", v: 0.209, lp: 800, n: ["E3+B3", "E3+C4"] },
      { i: "arp", v: 0.114, echo: 0.4, n: [
        "E6 . . . . . B5 . . . . . G6 . . .",
        ". . E6 . . . . . D6 . . . . . B5 ."] },
      { i: "drums", v: 0.57, n: [
        ". . h . . . h . . . h . . . h g",
        ". . h . . . h . . . h . g . h ."] }
    ] },
    /* evolve — whole-tone climb, snare roll builds every lap */
    evolve: { bpm: 132, bars: 4, ch: [
      { i: "bass", v: 0.34, lp: 1000, root: ["C3", "D3", "E3", "F#3"], n: ["0 . 0 . 0 . 0 . 0 . 0 . 0 . 0 12"] },
      { i: "arp", v: 0.075, echo: 0.2, oct: 1, root: ["C3", "D3", "E3", "F#3"], n: ["0 7 12 7 0 7 12 19 0 7 12 7 0 7 12 19"] },
      { i: "lead", v: 0.12, echo: 0.3, oct: 2, root: ["C3", "D3", "E3", "F#3"], n: ["12 - - - - - - - 19 - - - 16 - - -"] },
      { i: "drums", v: 0.5, n: [
        "k . . . k . . . k . . . k . . .",
        "k . h . k . h . k . h . k . h .",
        "k . s . k . s . k . s . k s s s",
        "k s s s k s s s s s s s S S S S"] }
    ] }
  };
  M.tracks = Object.keys(TRACKS);

  /* ---------- compile patterns into per-step event lists (once per track) ---------- */
  var NOTE = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  function midi(s) {
    var m = /^([A-G])([#b]?)(-?\d)$/.exec(s); if (!m) return null;
    return 12 * (+m[3] + 1) + NOTE[m[1]] + (m[2] === "#" ? 1 : m[2] === "b" ? -1 : 0);
  }
  function hz(m) { return 440 * Math.pow(2, (m - 69) / 12); }
  function compile(name) {
    var T = TRACKS[name]; if (T._steps) return T;
    var len = T.bars * 16, steps = []; for (var i = 0; i < len; i++) steps.push([]);
    T.ch.forEach(function (ch, ci) {
      for (var b = 0; b < T.bars; b++) {
        var toks = ch.n[b % ch.n.length].trim().split(/\s+/), mul = 16 / toks.length;
        if (mul !== Math.floor(mul)) { if (window.console) console.warn("[CB.music] bad bar", name, ci, b); continue; }
        var root = ch.root ? midi(ch.root[b % ch.root.length]) + 12 * (ch.oct || 0) : 0;
        for (var j = 0; j < toks.length; j++) {
          var tk = toks[j]; if (tk === "." || tk === "-") continue;
          var at = b * 16 + j * mul;
          if (ch.i === "drums") { steps[at].push({ c: ci, d: tk }); continue; }
          var L = 1; while (j + L < toks.length && toks[j + L] === "-") L++;
          var fs = tk.split("+").map(function (x) { return ch.root ? hz(root + parseInt(x, 10)) : hz(midi(x)); });
          steps[at].push({ c: ci, f: fs, len: L * mul });
        }
      }
    });
    T._steps = steps; T._len = len;
    return T;
  }

  /* ---------- drum kit: rendered once per context into small crushed buffers ---------- */
  function makeDrums(ctx) {
    var sr = ctx.sampleRate, s = 987654321;
    function rn() { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x3fffffff - 1; }
    function buf(sec, fn) {
      var N = Math.floor(sr * sec), b = ctx.createBuffer(1, N, sr), d = b.getChannelData(0), st = { p: 0, x: 0, y: 0 }, hold = 0;
      for (var i = 0; i < N; i++) { if (i % 2 === 0) hold = Math.round(fn(i / sr, st) * 48) / 48; d[i] = hold; }   // 6-bit, half-rate grit
      var fade = Math.min(N, Math.floor(sr * 0.004)); for (var k = 0; k < fade; k++) d[N - 1 - k] *= k / fade;
      return b;
    }
    function hpN(st, a) { var x = rn(); st.y = a * (st.y + x - st.x); st.x = x; return st.y; }
    var TAU = Math.PI * 2;
    return {
      k: buf(0.32, function (t, st) { var f = 46 + 130 * Math.exp(-t * 30); st.p += TAU * f / sr; var y = Math.sin(st.p) * Math.exp(-t * 9); if (t < 0.004) y += rn() * 0.5 * (1 - t / 0.004); return Math.tanh(1.8 * y) * 0.95; }),
      s: buf(0.22, function (t, st) { return 0.45 * Math.sin(TAU * 185 * t) * Math.exp(-t * 28) + 0.75 * hpN(st, 0.8) * Math.exp(-t * 17); }),
      h: buf(0.06, function (t, st) { return hpN(st, 0.55) * Math.exp(-t * 70); }),
      o: buf(0.3, function (t, st) { return 0.8 * hpN(st, 0.55) * Math.exp(-t * 11); }),
      c: buf(0.22, function (t, st) { var e = (t < 0.03 ? Math.exp(-((t % 0.01) * 300)) : 0) + Math.exp(-Math.max(0, t - 0.02) * 22) * (t >= 0.02 ? 1 : 0); return 0.8 * hpN(st, 0.75) * e; }),
      x: buf(1.1, function (t, st) { return 0.55 * hpN(st, 0.5) * Math.exp(-t * 3.2); }),
      m: buf(0.45, function (t) { var F = [205, 304, 369, 522, 540, 800], y = 0; for (var i = 0; i < 6; i++) y += (Math.sin(TAU * F[i] * t) > 0 ? 1 : -1); return (y / 6) * Math.exp(-t * 8) * 0.9; }),
      g: buf(0.09, function (t) { var seg = Math.floor(t * 90), f = [1800, 300, 2400, 700, 1200, 3000, 150, 900, 2000][seg % 9]; return (Math.sin(TAU * f * t) > 0 ? 0.5 : -0.5) * (seg % 3 === 1 ? 0.2 : 1); }),
      b: buf(0.25, function (t, st) { var f = 42 + 30 * Math.exp(-t * 20); st.p += TAU * f / sr; return Math.sin(st.p) * Math.exp(-t * 13); })
    };
  }
  var DRUM_VOL = { k: 1, s: 0.75, S: 1.05, h: 0.3, o: 0.35, c: 0.65, x: 0.45, m: 0.55, g: 0.35, b: 1 };

  /* ---------- per-chain music fx (one shared echo) ---------- */
  function fx(c) {
    if (c.mfx) return c.mfx;
    var X = c.ctx, d = X.createDelay(1.0), fb = X.createGain(), lp = X.createBiquadFilter(), wet = X.createGain();
    d.delayTime.value = 0.3; fb.gain.value = 0.33; lp.type = "lowpass"; lp.frequency.value = 2400; wet.gain.value = 0.7;
    d.connect(lp); lp.connect(fb); fb.connect(d); lp.connect(wet); wet.connect(c.musicIn);
    c.mfx = { echo: d, drums: makeDrums(X), waves: {} };
    return c.mfx;
  }
  function bassWave(X, F) {   // saw + a quiet square an octave up, in ONE oscillator (audible on a tiny speaker, half the nodes)
    if (F.waves.bass) return F.waves.bass;
    var N = 40, re = new Float32Array(N), im = new Float32Array(N);
    for (var i = 1; i < N; i++) { im[i] = 1 / i; if (i % 4 === 2) im[i] += 0.3 * (4 / Math.PI) / (i / 2); }
    return (F.waves.bass = X.createPeriodicWave(re, im));
  }
  function pulseWave(X, F, duty) {
    var k = "p" + duty; if (F.waves[k]) return F.waves[k];
    var N = 32, re = new Float32Array(N), im = new Float32Array(N);
    for (var i = 1; i < N; i++) { re[i] = (2 / (i * Math.PI)) * Math.sin(2 * Math.PI * i * duty); im[i] = (2 / (i * Math.PI)) * (1 - Math.cos(2 * Math.PI * i * duty)); }
    return (F.waves[k] = X.createPeriodicWave(re, im));
  }

  /* ---------- a playing instance of a track ---------- */
  function Inst(c, name, t0) {
    var X = c.ctx, T = compile(name), F = fx(c);
    this.c = c; this.X = X; this.F = F; this.T = T; this.name = name;
    this.sd = 60 / T.bpm / 4;
    this.out = X.createGain(); this.out.connect(c.musicIn);
    this.buses = T.ch.map(function (ch) {
      var g = X.createGain(); g.gain.value = ch.v;
      var head = g;
      if (ch.lp) { var f = X.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = ch.lp; f.Q.value = 1.2; g.connect(f); head = f; }
      head.connect(this.out);
      if (ch.echo) { var e = X.createGain(); e.gain.value = ch.echo; head.connect(e); e.connect(F.echo); }
      return g;
    }, this);
    F.echo.delayTime.setTargetAtTime(Math.min(0.9, this.sd * 3), t0, 0.08);   // dotted 8th; glides on a track change (tape warp, no click)
    this.step = 0; this.next = t0; this.stopAt = Infinity;
  }
  Inst.prototype.pump = function (until) {
    var now = this.X.currentTime;
    while (this.next < now - 0.05) { this.next += this.sd; this.step++; }   // timer starved (background tab): skip, don't pile up
    while (this.next < until && this.next < this.stopAt) {
      var ev = this.T._steps[this.step % this.T._len];
      for (var i = 0; i < ev.length; i++) this.fire(ev[i], this.next);
      this.next += this.sd; this.step++;
    }
  };
  Inst.prototype.fire = function (e, t) {
    var X = this.X, ch = this.T.ch[e.c], dest = this.buses[e.c];
    if (e.d) {
      for (var k = 0; k < e.d.length; k++) {
        var key = e.d[k], b = this.F.drums[key === "S" ? "s" : key]; if (!b) continue;
        var s = X.createBufferSource(), g = X.createGain(); s.buffer = b; g.gain.value = DRUM_VOL[key] || 0.5;
        s.connect(g); g.connect(dest); s.start(t);
      }
      return;
    }
    var dur = e.len * this.sd, i = ch.i, nv = e.f.length, v = 1 / Math.sqrt(nv);
    for (var j = 0; j < nv; j++) this.note(i, e.f[j], t, dur, v, dest);
  };
  Inst.prototype.osc = function (type) {
    var o = this.X.createOscillator();
    if (type === "bass") o.setPeriodicWave(bassWave(this.X, this.F)); else if (type === "p25") o.setPeriodicWave(pulseWave(this.X, this.F, 0.25)); else if (type === "p12") o.setPeriodicWave(pulseWave(this.X, this.F, 0.125)); else o.type = type;
    return o;
  };
  Inst.prototype.note = function (inst, f, t, dur, v, dest) {
    var X = this.X, g = X.createGain(), end, o, o2;
    g.connect(dest);
    switch (inst) {
      case "arp":
        o = this.osc("p12"); end = t + 0.16;
        g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.001, end); break;
      case "bell":
        o = this.osc("triangle"); end = t + 1.1;
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + 0.004); g.gain.exponentialRampToValueAtTime(0.001, end);
        var b2 = X.createOscillator(); b2.frequency.value = f * 4; var g2 = X.createGain(); g2.gain.setValueAtTime(v * 0.25, t); g2.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
        b2.connect(g2); g2.connect(dest); b2.start(t); b2.stop(t + 0.25); break;
      case "pad":
        o = this.osc("sawtooth"); o2 = this.osc("sawtooth"); o.detune.value = -9; o2.detune.value = 9;
        var a = Math.min(0.35, dur * 0.4); end = t + dur + 0.45;
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v * 0.5, t + a);
        g.gain.setValueAtTime(v * 0.5, t + dur); g.gain.exponentialRampToValueAtTime(0.001, end); break;
      case "bass":
        o = this.osc("bass"); end = t + dur + 0.05;
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + 0.004); g.gain.exponentialRampToValueAtTime(v * 0.6, t + Math.min(0.1, dur));
        g.gain.setValueAtTime(v * 0.6, t + dur - 0.01); g.gain.exponentialRampToValueAtTime(0.001, end); break;
      default:   // lead / square / pulse12 / tri: sustained with a short release
        o = this.osc(inst === "lead" ? "p25" : inst === "pulse12" ? "p12" : inst === "tri" ? "triangle" : "square");
        end = t + dur + 0.08;
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + 0.006);
        g.gain.linearRampToValueAtTime(v * 0.7, t + Math.max(0.01, dur * 0.9)); g.gain.exponentialRampToValueAtTime(0.001, end);
        if (inst === "lead" && dur > 0.3) {
          var l = X.createOscillator(), lg = X.createGain(); l.frequency.value = 5.5;
          lg.gain.setValueAtTime(0, t); lg.gain.linearRampToValueAtTime(16, t + Math.min(0.25, dur));
          l.connect(lg); lg.connect(o.detune); l.start(t); l.stop(end);
        }
    }
    o.frequency.value = f; o.connect(g); o.start(t); o.stop(end + 0.02);
    if (o2) { o2.frequency.value = f; o2.connect(g); o2.start(t); o2.stop(end + 0.02); }
  };
  Inst.prototype.fadeTo = function (target, sec) {
    var t = this.X.currentTime, g = this.out.gain;
    g.cancelScheduledValues(t); g.setValueAtTime(Math.max(0.0001, g.value), t); g.linearRampToValueAtTime(target, t + Math.max(0.02, sec));
  };

  /* ---------- scheduler ---------- */
  var LOOK = 0.15, TICK = 30;
  var insts = [], cur = null, timer = null, wanted = null;
  function pumpAll() {
    timer = null;
    var c = AU.peek(); if (!c) return;
    var now = c.ctx.currentTime;
    insts = insts.filter(function (I) {
      if (now > I.stopAt + 0.6) { try { I.out.disconnect(); } catch (e) {} return false; }
      I.pump(now + LOOK); return true;
    });
    if (insts.length) timer = setTimeout(pumpAll, TICK);
  }
  function start(name, fade) {
    var c = AU.unlock(); if (!c) return;
    var X = c.ctx;
    if (cur) { cur.fadeTo(0, fade); cur.stopAt = X.currentTime + fade; }
    var I = new Inst(c, name, X.currentTime + 0.06);
    I.out.gain.setValueAtTime(0.0001, X.currentTime);
    I.out.gain.linearRampToValueAtTime(1, X.currentTime + (cur ? Math.max(0.05, fade) : 0.05));
    insts.push(I); cur = I;
    if (!timer) pumpAll();
  }

  M.play = function (name, opts) {
    if (!TRACKS[name]) return false;
    wanted = name;
    if (M.level === "off" || hidden) return true;               // remembered; starts when audible again
    if (cur && cur.name === name && cur.stopAt === Infinity) return true;   // same track keeps playing
    start(name, opts && opts.fade != null ? opts.fade : 0.8);
    return true;
  };
  M.stop = function (opts) {
    wanted = null;
    var fade = opts && opts.fade != null ? opts.fade : 0.6;
    if (cur) { cur.fadeTo(0, fade); cur.stopAt = cur.X.currentTime + fade; cur = null; }
  };
  M.current = function () { return cur ? cur.name : null; };
  M.setLevel = function (l) {
    M.level = AU.LEVELS.music[l] !== undefined ? l : "on";
    var c = AU.peek(); if (c) c.musicLevel.gain.setTargetAtTime(AU.LEVELS.music[M.level] || 0.0001, c.ctx.currentTime, 0.05);
    if (M.level === "off") { var w = wanted; M.stop({ fade: 0.2 }); wanted = w; }   // stop burning CPU, remember the track
    else if (wanted && !cur) M.play(wanted);
    return M.level;
  };

  // pause scheduling while the page is hidden (battery), resume the same track when back
  var hidden = false;
  try {
    document.addEventListener("visibilitychange", function () {
      hidden = document.hidden;
      if (hidden) { var w = wanted; M.stop({ fade: 0.1 }); wanted = w; }
      else if (wanted && M.level !== "off") M.play(wanted, { fade: 0.4 });
    });
  } catch (e) {}

  /* ---------- offline render for tests: CB.music._render(track, seconds) -> Promise<AudioBuffer> ---------- */
  M._render = function (name, seconds, sr) {
    sr = sr || 44100;
    var oc = new (window.OfflineAudioContext || window.webkitOfflineAudioContext)(1, Math.ceil(sr * seconds), sr);
    var c = AU.chain(oc), I = new Inst(c, name, 0.02), CH = 0.25;
    // schedule progressively like the live look-ahead pump (suspend every 0.25 s), so the graph stays as small as it is live
    function fill(upto) { while (I.next < Math.min(upto, seconds)) { var ev = I.T._steps[I.step % I.T._len]; for (var i = 0; i < ev.length; i++) I.fire(ev[i], I.next); I.next += I.sd; I.step++; } }
    fill(CH + LOOK);
    if (oc.suspend) for (var k = 1; k * CH < seconds; k++) (function (k) { oc.suspend(k * CH).then(function () { fill((k + 1) * CH + LOOK); oc.resume(); }); })(k);
    else fill(seconds);
    return oc.startRendering();
  };
  M._loopSeconds = function (name) { var T = compile(name); return T._len * 60 / T.bpm / 4; };
  M._TRACKS = TRACKS;

  CB.music = M;
})();

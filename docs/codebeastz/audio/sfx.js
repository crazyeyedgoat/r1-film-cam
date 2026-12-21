/* DATAVORE — sound effects. Owner: SOUND. Everything is synthesised live with WebAudio (no files).
 *
 *   CB.sfx.play(name, {vol, p, n}?) -> approx duration in seconds (0 if muted / unknown)
 *   CB.sfx.cry(speciesId, variant)  -> duration in seconds. Deterministic per species; tribe-flavoured.
 *   CB.sfx.setLevel('on'|'quiet'|'off'), CB.sfx.level, CB.sfx.unlock(), CB.sfx.names, CB.sfx.has(name)
 *   CB.sfx.loop(name, everySec) / CB.sfx.stopLoop(name)   (e.g. lowHp while the lead is in the red)
 *
 * House style (goat_os): voices -> 5-bit-ish amplitude crush -> soft clip -> lo-fi band-limit -> limiter.
 * Chunky 2001 LCD toy crossed with grimy cyber / demonic glitch.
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
  var S = { level: "on" };

  /* ---------- current render target (live chain or an offline one) ---------- */
  var C = null, O = null, NB = null, CH = null;
  function prng(seed) { var a = seed >>> 0; return function () { a = (a + 0x6D2B79F5) >>> 0; var t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  var R = prng((Date.now() ^ 0x5bd1e995) >>> 0);
  function rnd(a, b) { return a + R() * (b - a); }
  function pick(arr) { return arr[Math.floor(R() * arr.length) % arr.length]; }
  function n(m) { return 440 * Math.pow(2, (m - 69) / 12); }   // midi -> Hz

  /* ---------- building blocks ---------- */
  function wave(duty) {
    var k = "pw" + duty; if (CH.cache[k]) return CH.cache[k];
    var N = 40, re = new Float32Array(N), im = new Float32Array(N);
    for (var i = 1; i < N; i++) { re[i] = (2 / (i * Math.PI)) * Math.sin(2 * Math.PI * i * duty); im[i] = (2 / (i * Math.PI)) * (1 - Math.cos(2 * Math.PI * i * duty)); }
    return (CH.cache[k] = C.createPeriodicWave(re, im));
  }
  function osc(type) {
    var o = C.createOscillator();
    if (type === "pulse25") o.setPeriodicWave(wave(0.25)); else if (type === "pulse12") o.setPeriodicWave(wave(0.125)); else o.type = type;
    return o;
  }
  function env(g, t, a, peak, d) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0002), t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  }
  function tone(type, f0, f1, t, a, d, peak, dest) {
    var o = osc(type), g = C.createGain();
    o.frequency.setValueAtTime(f0, t);
    if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + a + d);
    env(g, t, a, peak, d); o.connect(g); g.connect(dest || O);
    o.start(t); o.stop(t + a + d + 0.05);
    return o;
  }
  // reverse envelope: slow swell, abrupt cut (sounds backwards / ghostly)
  function rtone(type, f0, f1, t, dur, peak, dest) {
    var o = osc(type), g = C.createGain();
    o.frequency.setValueAtTime(f0, t); if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak * 0.12, t + Math.min(0.02, dur * 0.2)); g.gain.exponentialRampToValueAtTime(peak, t + dur); g.gain.linearRampToValueAtTime(0, t + dur + 0.015);
    o.connect(g); g.connect(dest || O); o.start(t); o.stop(t + dur + 0.05);
    return o;
  }
  function noise(t, a, d, peak, ftype, f0, f1, q, dest) {
    var s = C.createBufferSource(), f = C.createBiquadFilter(), g = C.createGain();
    s.buffer = NB; s.loop = true; s.playbackRate.value = 0.6 + R() * 0.8;
    f.type = ftype; f.Q.value = q || 1; f.frequency.setValueAtTime(f0, t);
    if (f1 && f1 !== f0) f.frequency.exponentialRampToValueAtTime(f1, t + a + d);
    env(g, t, a, peak, d); s.connect(f); f.connect(g); g.connect(dest || O);
    s.start(t, R() * 0.9); s.stop(t + a + d + 0.05);
  }
  // 2-op FM: inharmonic ratios = metal / bells, low ratios = growls
  function fm(type, f0, f1, ratio, index, t, a, d, peak, dest) {
    var c = osc(type), m = C.createOscillator(), mg = C.createGain(), g = C.createGain();
    m.type = "sine";
    c.frequency.setValueAtTime(f0, t); m.frequency.setValueAtTime(f0 * ratio, t);
    if (f1 && f1 !== f0) { c.frequency.exponentialRampToValueAtTime(f1, t + a + d); m.frequency.exponentialRampToValueAtTime(f1 * ratio, t + a + d); }
    mg.gain.setValueAtTime(f0 * index, t); mg.gain.exponentialRampToValueAtTime(Math.max(1, f0 * index * 0.15), t + a + d);
    m.connect(mg); mg.connect(c.frequency);
    env(g, t, a, peak, d); c.connect(g); g.connect(dest || O);
    c.start(t); m.start(t); c.stop(t + a + d + 0.05); m.stop(t + a + d + 0.05);
    return c;
  }
  function vib(o, rate, depth, t, dur, rate1) {   // frequency wobble (Hz depth)
    var l = C.createOscillator(), lg = C.createGain();
    l.frequency.setValueAtTime(rate, t); if (rate1) l.frequency.linearRampToValueAtTime(rate1, t + dur);
    lg.gain.value = depth; l.connect(lg); lg.connect(o.frequency); l.start(t); l.stop(t + dur + 0.05);
  }
  function filt(type, f0, f1, t, dur, q, dest) {
    var f = C.createBiquadFilter(); f.type = type; f.Q.value = q || 1;
    f.frequency.setValueAtTime(f0, t); if (f1 && f1 !== f0) f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    f.connect(dest || O); return f;
  }
  function dist(k, dest) {   // grit bus
    var key = "d" + k;
    if (!CH.cache[key]) CH.cache[key] = AU.curve(function (x) { return Math.tanh(k * x) / Math.tanh(k); }, 1024);
    var w = C.createWaveShaper(); w.curve = CH.cache[key]; w.connect(dest || O); return w;
  }
  function bus(vol, dest) { var g = C.createGain(); g.gain.value = vol; g.connect(dest || O); return g; }
  function boom(t, f0, f1, d, peak, dest) { return tone("sine", f0, f1, t, 0.002, d, peak, dest); }
  function arp(type, notes, t, step, d, peak, dest) { for (var i = 0; i < notes.length; i++) tone(type, n(notes[i]), 0, t + i * step, 0.002, d, peak, dest); }
  // a wet drop: a quick falling sine "bloop" + a tiny splash
  function drip(t, f, peak, dest) {
    tone("sine", f * 2.4, f * 0.55, t, 0.002, 0.09, peak, dest);
    tone("triangle", f * 1.2, f * 0.4, t + 0.01, 0.002, 0.06, peak * 0.35, dest);
    noise(t + 0.06, 0.001, 0.03, peak * 0.3, "bandpass", f * 3, 0, 6, dest);
  }
  // broken buffer: stuttering blips and static
  function stutter(t, count, peak, dest) {
    for (var i = 0, s = t; i < count; i++) {
      if (R() < 0.5) noise(s, 0.001, 0.018, peak * 2.4, "bandpass", rnd(400, 5000), 0, 6, dest);
      else tone("square", rnd(90, 1600), rnd(90, 1600), s, 0.001, 0.018, peak, dest);
      s += rnd(0.016, 0.04);
    }
  }
  var SPARK = [84, 86, 88, 91, 93, 96, 98, 100, 103];
  function sparkle(t, count, spread, peak, dest) {
    for (var i = 0; i < count; i++) {
      var s = t + (i / count) * spread + rnd(0, 0.03), f = n(pick(SPARK));
      tone("sine", f, 0, s, 0.002, rnd(0.1, 0.22), peak, dest);
      tone("sine", f * 2.01, 0, s, 0.002, 0.06, peak * 0.3, dest);
    }
  }
  function duck(amt, dur) { if (CH && CH.duck && CH !== offlineChain) CH.duck(amt, dur); }
  var offlineChain = null;

  /* ---------- the sounds ---------- */
  var lastTick = -1;
  var SOUNDS = {
    /* ---- UI ---- */
    tick: function (t) {                       // wheel notch: dry relay click + tiny pitched tick
      if (CH !== offlineChain && t - lastTick < 0.028) return; lastTick = t;
      noise(t, 0.001, 0.016, 0.3, "bandpass", rnd(2700, 3400), 0, 5);
      tone("pulse25", rnd(1750, 1950), 0, t, 0.001, 0.012, 0.07);
    },
    textBlip: function (t) { tone("pulse25", rnd(760, 880), 0, t, 0.001, 0.022, 0.07); },
    select: function (t) {                     // LCD toy "bip-bip" + chunky relay
      noise(t, 0.001, 0.018, 0.28, "bandpass", 1800, 0, 3);
      tone("pulse25", n(84), 0, t, 0.001, 0.035, 0.13);
      tone("pulse25", n(91), 0, t + 0.045, 0.001, 0.05, 0.13);
    },
    back: function (t) {
      noise(t, 0.001, 0.018, 0.22, "bandpass", 1300, 0, 3);
      tone("pulse25", n(84), 0, t, 0.001, 0.035, 0.12);
      tone("pulse25", n(76), n(74), t + 0.045, 0.001, 0.06, 0.12);
    },
    error: function (t) {                      // mains buzz, twice
      for (var i = 0; i < 2; i++) {
        var s = t + i * 0.15;
        tone("sawtooth", 98, 92, s, 0.003, 0.11, 0.3); tone("square", 104, 101, s, 0.003, 0.11, 0.13);
      }
    },

    /* ---- scanning ---- */
    scanStart: function (t) {                  // laser diode spins up: swept saw through a resonant band, whine, ready chirp
      var bp = filt("bandpass", 350, 4200, t, 0.36, 6);
      tone("sawtooth", 160, 1500, t, 0.01, 0.34, 0.45, bp);
      var w = tone("sine", 900, 3800, t, 0.03, 0.3, 0.06); vib(w, 30, 60, t, 0.33);
      noise(t, 0.02, 0.32, 0.1, "highpass", 1800, 7000, 1);
      tone("square", 62, 60, t, 0.01, 0.3, 0.05);          // power hum underneath
      noise(t + 0.36, 0.001, 0.02, 0.3, "bandpass", 3000, 0, 5);
      tone("pulse25", n(96), 0, t + 0.36, 0.001, 0.045, 0.1);
    },
    scanBeep: function (t) {                   // decoded: crisp till beep, decoding chatter, resolve
      tone("square", 1975, 0, t, 0.002, 0.09, 0.12); tone("sine", 1975, 0, t, 0.002, 0.1, 0.18);
      var P = [72, 75, 77, 79, 82, 84, 87, 89, 91, 94];
      for (var i = 0; i < 11; i++) tone("square", n(pick(P)), 0, t + 0.12 + i * 0.021, 0.001, 0.014, 0.06);
      noise(t + 0.12, 0.01, 0.22, 0.05, "bandpass", 2400, 4000, 3);
      tone("pulse25", n(88), 0, t + 0.37, 0.002, 0.05, 0.12);
      tone("pulse25", n(95), 0, t + 0.43, 0.002, 0.13, 0.12);
    },
    scanFail: function (t) {                   // beep cut off, sputter, "nuh-uh" buzz down
      tone("square", 1975, 0, t, 0.001, 0.04, 0.1);
      stutter(t + 0.045, 6, 0.08);
      var lp = filt("lowpass", 1600, 400, t + 0.18, 0.3, 2);
      tone("sawtooth", 150, 70, t + 0.18, 0.003, 0.28, 0.4, lp); tone("square", 157, 73, t + 0.18, 0.003, 0.28, 0.15, lp);
    },

    /* ---- encounter: reverse swell -> demonic impact + dissonant stab + glitch ---- */
    encounter: function (t) {
      duck(0.2, 1.7);
      noise(t, 0.42, 0.03, 0.28, "bandpass", 250, 3200, 2);
      rtone("sawtooth", 55, 98, t, 0.42, 0.1, filt("lowpass", 300, 1400, t, 0.42, 3));
      var h = t + 0.44;
      var d = dist(3);
      boom(h, 120, 30, 0.9, 0.55, d);
      noise(h, 0.001, 0.45, 0.45, "lowpass", 2600, 180, 1, d);
      var lp = filt("lowpass", 3400, 260, h, 1.15, 3);
      [40, 46, 47, 52, 58, 59].forEach(function (m) { tone("sawtooth", n(m), n(m) * 0.96, h, 0.004, 1.1, 0.1, lp); });
      fm("sawtooth", 55, 46, 1.5, 3, h, 0.02, 1.0, 0.18, lp);   // growl
      stutter(h + 0.06, 7, 0.07);
      tone("sine", n(83), n(82), h + 0.1, 0.3, 0.7, 0.025);    // thin ghost whistle on top
    },

    /* ---- eggs ---- */
    eggWarm: function (t, o) {                 // o.p 0..1 = warmth: soft purr that rises as it warms
      var p = Math.max(0, Math.min(1, o.p == null ? 0.5 : o.p)), f = 170 + p * 330;
      var w = tone("triangle", f, f * 1.12, t, 0.04, 0.16, 0.2); vib(w, 9, f * 0.03, t, 0.2);
      noise(t, 0.02, 0.12, 0.05, "lowpass", 500 + p * 800, 0, 1);
    },
    eggCrack: function (t, o) {                // o.n 1..3 = crack stage (bigger each time)
      var k = Math.max(1, Math.min(3, o.n || 1));
      tone("sawtooth", 230, 180, t, 0.01, 0.07, 0.05);       // shell creak
      for (var i = 0; i < k + 1; i++) {
        var s = t + 0.04 + i * rnd(0.022, 0.04);
        noise(s, 0.001, 0.035 + k * 0.01, 0.4 + k * 0.08, "highpass", 2600, 0, 1);
        tone("triangle", rnd(850, 1050), 380, s, 0.001, 0.035, 0.22);   // shell "tok"
        noise(s, 0.001, 0.03, 0.22, "bandpass", rnd(1200, 2200), 0, 4);
        tone("square", rnd(300, 520), 110, s, 0.001, 0.035, 0.08);
      }
    },
    hatch: function (t) {                      // shatter, shards, fanfare, little creature chirp
      duck(0.3, 1.5);
      noise(t, 0.001, 0.24, 0.5, "highpass", 2500, 6500, 1);
      boom(t, 170, 60, 0.25, 0.45);
      for (var i = 0; i < 10; i++) noise(t + 0.02 + i * rnd(0.015, 0.045), 0.001, 0.02, rnd(0.18, 0.35), "bandpass", rnd(2000, 7000), 0, 6);
      arp("pulse25", [72, 76, 79, 84], t + 0.2, 0.07, 0.09, 0.15);
      var h = tone("pulse25", n(88), 0, t + 0.48, 0.005, 0.4, 0.15); vib(h, 6, 12, t + 0.55, 0.35);
      tone("triangle", n(48), 0, t + 0.48, 0.005, 0.4, 0.22);
      tone("triangle", 700, 1350, t + 0.55, 0.01, 0.08, 0.22);  // pip
      tone("triangle", 1150, 800, t + 0.67, 0.01, 0.11, 0.2);   // wee
      tone("triangle", 900, 1600, t + 0.83, 0.01, 0.1, 0.17);   // ip!
      sparkle(t + 0.5, 6, 0.6, 0.045);
    },

    /* ---- keep / dissolve ---- */
    keep: function (t) {                       // "saved to disk": two-tone up, write chirps, latch
      tone("pulse25", n(79), 0, t, 0.002, 0.06, 0.14);
      tone("pulse25", n(86), 0, t + 0.07, 0.002, 0.13, 0.14);
      for (var i = 0; i < 5; i++) tone("square", rnd(1500, 2600), 0, t + 0.2 + i * 0.019, 0.001, 0.012, 0.05);
      noise(t + 0.3, 0.001, 0.02, 0.3, "bandpass", 2500, 0, 5);
    },
    dissolve: function (t) {                   // melts into data: falling FM goo, fizz, grains, gross drips
      var lp = filt("lowpass", 3200, 180, t, 1.1, 5);
      var g = fm("sawtooth", 440, 50, 0.5, 4, t, 0.01, 1.0, 0.24, lp); vib(g, 11, 25, t, 1.0, 3);
      noise(t, 0.05, 0.9, 0.13, "bandpass", 3000, 260, 3);
      for (var i = 0; i < 14; i++) tone("square", 2200 * Math.pow(0.84, i) * rnd(0.8, 1.2), 0, t + i * 0.055 * rnd(0.7, 1.2), 0.001, 0.02, 0.06);
      drip(t + 0.32, 950, 0.24); drip(t + 0.58, 720, 0.22); drip(t + 0.84, 520, 0.2); drip(t + 1.02, 380, 0.16);
    },

    /* ---- capture ---- */
    captureShake: function (t) {               // shackle rattles once
      for (var i = 0; i < 3; i++) fm("square", rnd(480, 700), 0, 3.1, 3, t + i * 0.045, 0.001, 0.04, 0.09);
      tone("sine", 95, 70, t, 0.005, 0.16, 0.35);
      noise(t, 0.001, 0.05, 0.15, "lowpass", 900, 0, 1);
    },
    capture: function (t) {                    // clamp clank, ratchet locks, success jingle + glints
      duck(0.3, 1.4);
      fm("square", 220, 0, 2.76, 6, t, 0.001, 0.25, 0.22);
      noise(t, 0.001, 0.06, 0.45, "bandpass", 2500, 0, 4);
      for (var i = 0; i < 3; i++) { noise(t + 0.13 + i * 0.06, 0.001, 0.02, 0.35, "bandpass", 4000, 0, 6); tone("square", 300, 200, t + 0.13 + i * 0.06, 0.001, 0.03, 0.06); }
      arp("pulse25", [67, 71, 74, 79, 83], t + 0.36, 0.06, 0.08, 0.15);
      var h = tone("pulse25", n(86), 0, t + 0.68, 0.005, 0.45, 0.15); vib(h, 6, 14, t + 0.75, 0.4);
      tone("triangle", n(55), 0, t + 0.68, 0.005, 0.45, 0.25);
      sparkle(t + 0.7, 5, 0.4, 0.04);
    },
    captureFail: function (t) {                // chains snap, it roars and slips free
      noise(t, 0.001, 0.12, 0.55, "highpass", 2000, 0, 1);
      fm("square", 300, 0, 2.76, 8, t, 0.001, 0.15, 0.22);
      var lp = filt("lowpass", 2200, 300, t + 0.08, 0.45, 3);
      tone("sawtooth", 420, 80, t + 0.08, 0.005, 0.4, 0.3, lp); tone("square", 430, 82, t + 0.08, 0.005, 0.4, 0.12, lp);
      fm("sawtooth", 82, 60, 1.5, 2.5, t + 0.15, 0.02, 0.4, 0.16, lp);
      stutter(t + 0.3, 6, 0.07);
    },

    /* ---- battle ---- */
    hitMagic: function (t) {                   // eerie: ghost whoosh swells into an inharmonic bell + whisper
      noise(t, 0.08, 0.02, 0.2, "bandpass", 700, 4200, 4);
      var h = t + 0.08;
      fm("sine", 880, 620, 3.5, 4, h, 0.002, 0.45, 0.24);
      fm("sine", 1245, 880, 1.41, 3, h, 0.002, 0.35, 0.13);
      var s = tone("sine", 1760, 1650, h, 0.002, 0.4, 0.05); vib(s, 14, 40, h, 0.4);
      noise(h, 0.001, 0.32, 0.12, "bandpass", 5200, 1800, 8);
      rtone("triangle", 330, 660, h + 0.15, 0.2, 0.06);           // backwards sigh at the tail
    },
    hitTech: function (t) {                    // electric zap: buzz-FM saw, crackle, digital blips
      var z = tone("sawtooth", 1700, 180, t, 0.001, 0.2, 0.4, filt("lowpass", 6000, 1200, t, 0.2, 2));
      var bz = tone("square", 110, 98, t, 0.002, 0.17, 0.22, dist(5)); vib(bz, 50, 40, t, 0.17);   // arc buzz
      noise(t, 0.002, 0.16, 0.25, "bandpass", 3200, 1500, 2);
      var m = C.createOscillator(), mg = C.createGain(); m.type = "square"; m.frequency.value = 73; mg.gain.value = 900;
      m.connect(mg); mg.connect(z.frequency); m.start(t); m.stop(t + 0.25);
      for (var i = 0; i < 7; i++) noise(t + i * rnd(0.008, 0.028), 0.001, 0.012, rnd(0.25, 0.45), "highpass", 4000, 0, 1);
      for (var j = 0; j < 4; j++) tone("square", rnd(1000, 3200), 0, t + 0.06 + j * 0.026, 0.001, 0.015, 0.08);
      tone("square", 120, 60, t, 0.001, 0.08, 0.12);
    },
    hitPower: function (t) {                   // heavy crunch: distorted thump + gravel
      var d = dist(4);
      boom(t, 150, 38, 0.3, 0.6, d);
      noise(t, 0.001, 0.12, 0.45, "lowpass", 1900, 300, 1, d);
      tone("square", 92, 48, t, 0.001, 0.09, 0.22, d);
      noise(t + 0.01, 0.001, 0.06, 0.3, "bandpass", 700, 0, 1.2);
      noise(t + 0.05, 0.001, 0.09, 0.15, "bandpass", 300, 0, 2);   // debris
    },
    crit: function (t) {                       // layer on top of a hit: slash "shing", ting, impact, glitch
      noise(t, 0.001, 0.16, 0.35, "highpass", 9000, 2600, 1);
      fm("sine", 2637, 0, 2.0, 1, t, 0.001, 0.25, 0.1);
      boom(t + 0.03, 190, 40, 0.35, 0.5, dist(3));
      tone("sawtooth", n(76), n(74), t + 0.03, 0.002, 0.12, 0.1);
      stutter(t + 0.09, 5, 0.07);
    },
    miss: function (t) {                       // whoosh past
      noise(t, 0.03, 0.16, 0.25, "bandpass", 600, 2800, 3);
      noise(t + 0.12, 0.02, 0.1, 0.1, "bandpass", 2600, 900, 3);
      tone("sine", 520, 300, t + 0.02, 0.01, 0.15, 0.04);
    },
    faint: function (t) {                      // dying wail, wobble slows, buffer breaks, thud
      duck(0.35, 1.3);
      var lp = filt("lowpass", 3000, 240, t, 1.0, 3);
      var o = tone("sawtooth", 520, 70, t, 0.01, 0.9, 0.3, lp); vib(o, 10, 22, t, 0.9, 2);
      tone("square", 528, 71, t, 0.01, 0.9, 0.08, lp);
      stutter(t + 0.75, 5, 0.06);
      boom(t + 0.95, 120, 40, 0.3, 0.55);
      noise(t + 0.95, 0.001, 0.1, 0.2, "lowpass", 800, 0, 1);
    },
    statUp: function (t) {
      arp("pulse25", [72, 76, 79, 84], t, 0.05, 0.07, 0.13);
      tone("sine", 1500, 3600, t, 0.01, 0.28, 0.05);
      tone("triangle", n(60), n(72), t, 0.01, 0.25, 0.12);
    },
    statDown: function (t) {
      for (var i = 0, M = [79, 75, 72, 66]; i < 4; i++) { var o = tone("pulse25", n(M[i]), n(M[i]) * 0.97, t + i * 0.07, 0.002, 0.09, 0.13); vib(o, 18, 20, t + i * 0.07, 0.1); }
      tone("sawtooth", 400, 140, t, 0.01, 0.32, 0.06, filt("lowpass", 900, 300, t, 0.3, 2));
    },
    heal: function (t) {                       // bubbling chime + restore sweep
      arp("triangle", [72, 76, 79, 84, 88, 91], t, 0.06, 0.25, 0.13);
      for (var i = 0; i < 6; i++) { var f = rnd(500, 1100); tone("sine", f, f * 1.7, t + 0.05 + i * 0.08, 0.002, 0.05, 0.07); }
      noise(t, 0.2, 0.5, 0.05, "bandpass", 1800, 6000, 4);
    },
    levelUp: function (t) {                    // the jingle everybody waits for
      duck(0.25, 1.3);
      var L = [[72, 0, 0.07], [76, 0.08, 0.07], [79, 0.16, 0.07], [84, 0.24, 0.1], [79, 0.36, 0.07], [84, 0.44, 0.5]];
      L.forEach(function (x) { var o = tone("pulse25", n(x[0]), 0, t + x[1], 0.003, x[2], 0.15); if (x[2] > 0.3) vib(o, 6, 14, t + x[1] + 0.12, 0.4); });
      tone("pulse12", n(91), 0, t + 0.44, 0.003, 0.5, 0.05);
      tone("triangle", n(48), 0, t, 0.003, 0.22, 0.25); tone("triangle", n(55), 0, t + 0.24, 0.003, 0.18, 0.25); tone("triangle", n(48), 0, t + 0.44, 0.003, 0.5, 0.25);
      noise(t + 0.44, 0.05, 0.4, 0.05, "highpass", 5000, 9000, 1);
      sparkle(t + 0.5, 4, 0.35, 0.035);
    },
    evolve: function (t) {                     // 2.3 s riser (pitch + filter + speeding tremolo) -> bright burst
      duck(0.12, 3.4);
      var R0 = 2.25, lp = filt("lowpass", 350, 6500, t, R0, 4);
      var trem = C.createGain(); trem.gain.value = 0.55; trem.connect(lp);
      var lfo = C.createOscillator(), lg = C.createGain(); lfo.type = "square"; lfo.frequency.setValueAtTime(3, t); lfo.frequency.exponentialRampToValueAtTime(26, t + R0);
      lg.gain.value = 0.45; lfo.connect(lg); lg.connect(trem.gain); lfo.start(t); lfo.stop(t + R0 + 0.05);
      [n(48), n(48) * 1.008, n(55), n(60) * 0.995].forEach(function (f) { rtone("sawtooth", f, f * 4, t, R0, 0.09, trem); });
      noise(t, R0, 0.02, 0.18, "bandpass", 400, 7000, 2);
      var h = t + R0 + 0.02, d = dist(2.5);
      boom(h, 160, 35, 0.6, 0.6, d);
      noise(h, 0.001, 0.9, 0.3, "highpass", 3000, 9000, 1);
      [72, 76, 79, 86].forEach(function (m) { var o = tone("pulse25", n(m), 0, h, 0.004, 0.95, 0.07); vib(o, 5.5, 4, h + 0.2, 0.8); });
      [60, 67].forEach(function (m) { tone("sawtooth", n(m), 0, h, 0.004, 0.9, 0.06, filt("lowpass", 2400, 900, h, 0.9, 1)); });
      sparkle(h + 0.05, 10, 0.8, 0.045);
    },
    mega: function (t) {                       // SECRET MEGA: 2.8 s of dread (tritone cluster climbing, heartbeat speeding up,
      duck(0.08, 4.4);                         // the buffer tearing) -> a distorted detonation, a roar, shattering, a cursed chord
      var R0 = 2.8, lp = filt("lowpass", 250, 5000, t, R0, 5);
      var trem = C.createGain(); trem.gain.value = 0.5; trem.connect(lp);
      var lfo = C.createOscillator(), lg = C.createGain(); lfo.type = "square"; lfo.frequency.setValueAtTime(2, t); lfo.frequency.exponentialRampToValueAtTime(32, t + R0);
      lg.gain.value = 0.5; lfo.connect(lg); lg.connect(trem.gain); lfo.start(t); lfo.stop(t + R0 + 0.05);
      [n(36), n(42), n(43) * 1.01, n(48) * 0.993].forEach(function (f) { rtone("sawtooth", f, f * 3, t, R0, 0.1, trem); });
      var gr = fm("sawtooth", 55, 82, 1.5, 3, t, R0 * 0.8, R0 * 0.2, 0.12, filt("lowpass", 600, 1400, t, R0, 2));
      vib(gr, 5, 4, t, R0, 14);
      var beat = 0.62; for (var x = 0.05; x < R0 - 0.05; x += beat) { boom(t + x, 95, 42, 0.12, 0.4); boom(t + x + beat * 0.28, 85, 40, 0.1, 0.3); beat = Math.max(0.17, beat * 0.84); }
      for (var j = 0; j < 4; j++) stutter(t + 0.9 + j * 0.45, 3 + j * 2, 0.05 + j * 0.01);
      noise(t, R0, 0.02, 0.2, "bandpass", 300, 8000, 2);
      var h = t + R0 + 0.03, d = dist(5);
      boom(h, 170, 26, 0.9, 0.7, d);
      noise(h, 0.001, 0.6, 0.5, "lowpass", 4000, 200, 1, d);
      noise(h, 0.001, 1.0, 0.3, "highpass", 3000, 9000, 1);
      for (var k = 0; k < 14; k++) noise(h + 0.03 + k * rnd(0.02, 0.06), 0.001, 0.025, rnd(0.15, 0.3), "bandpass", rnd(2500, 8000), 0, 7);   // shards
      fm("sawtooth", 70, 40, 1.5, 6, h + 0.05, 0.03, 1.1, 0.22, filt("lowpass", 1600, 300, h, 1.2, 3));   // roar
      [60, 66, 72, 79, 84].forEach(function (m) { var o = tone("sawtooth", n(m), n(m) * 0.985, h + 0.08, 0.005, 1.3, 0.05, filt("lowpass", 3800, 900, h, 1.3, 1)); vib(o, 5.5, 3, h + 0.3, 1); });
      [84, 90].forEach(function (m) { tone("pulse25", n(m), 0, h + 0.1, 0.004, 1.1, 0.05); });
      sparkle(h + 0.3, 10, 0.9, 0.04);
      rtone("sine", 200, 1600, h + 1.25, 0.3, 0.06);
      boom(h + 1.57, 120, 35, 0.35, 0.4);
    },
    megaShard: function (t) {                  // rare drop: a cursed crystal. dark hum, glassy FM bell arpeggio, shimmer
      var hm = tone("sawtooth", n(38), n(38), t, 0.15, 1.0, 0.07, filt("lowpass", 500, 0, t, 1, 2)); vib(hm, 6, 2, t, 1.1);
      noise(t, 0.001, 0.25, 0.2, "highpass", 6000, 10000, 1);
      [88, 95, 94, 100, 106].forEach(function (m, i) { fm("sine", n(m), 0, 3.5, 1.2, t + 0.05 + i * 0.075, 0.002, 0.45, 0.07); });
      tone("pulse12", n(82), 0, t + 0.45, 0.003, 0.6, 0.05);
      var a = tone("sine", n(100), 0, t + 0.42, 0.01, 0.7, 0.05), b = tone("sine", n(100) * 1.007, 0, t + 0.42, 0.01, 0.7, 0.05);
      vib(a, 7, 20, t + 0.45, 0.7); vib(b, 8.5, 20, t + 0.45, 0.7);
      sparkle(t + 0.15, 9, 0.7, 0.05);
    },
    breed: function (t) {                      // heartbeats, two voices converge, egg pops out
      [0, 0.16, 0.6, 0.76].forEach(function (x, i) { boom(t + x, 95, 50, 0.12, i % 2 ? 0.35 : 0.5); });
      var a = tone("triangle", n(64), n(70), t, 0.05, 0.85, 0.12), b = tone("triangle", n(77), n(70), t, 0.05, 0.85, 0.12);
      vib(a, 5, 6, t, 0.9); vib(b, 6.5, 6, t, 0.9);
      tone("sine", 300, 1300, t + 0.95, 0.002, 0.06, 0.3);
      noise(t + 0.95, 0.001, 0.03, 0.2, "bandpass", 2500, 0, 4);
      arp("pulse25", [82, 86, 89], t + 1.02, 0.06, 0.2, 0.12);
    },

    /* ---- training ---- */
    train: function (t, o) {                   // one rep; o.p 0..1 raises the pitch with the combo
      var p = Math.max(0, Math.min(1, o.p || 0));
      tone("pulse25", n(72 + Math.round(p * 12)), 0, t, 0.001, 0.06, 0.13);
      noise(t, 0.001, 0.045, 0.25, "bandpass", 1200 + p * 2200, 0, 2);
      boom(t, 140, 60, 0.06, 0.3);
    },
    trainPerfect: function (t) {
      boom(t, 160, 50, 0.12, 0.45, dist(3));
      arp("pulse25", [84, 88, 91, 96], t, 0.045, 0.08, 0.14);
      tone("pulse12", n(100), 0, t + 0.18, 0.003, 0.3, 0.05);
      sparkle(t + 0.1, 6, 0.35, 0.045);
    },

    /* ---- outcomes ---- */
    victory: function (t) {                    // short gritty fanfare
      duck(0.12, 2.0);
      var L = [[67, 0, 0.08], [72, 0.1, 0.08], [76, 0.2, 0.08], [79, 0.3, 0.24], [77, 0.6, 0.08], [81, 0.7, 0.08], [84, 0.8, 0.65]];
      L.forEach(function (x) { var o = tone("pulse25", n(x[0]), 0, t + x[1], 0.004, x[2], 0.15); if (x[2] > 0.3) vib(o, 6, 16, t + x[1] + 0.15, 0.5); });
      tone("pulse12", n(79), 0, t + 0.8, 0.004, 0.65, 0.06);
      [[48, 0, 0.5], [53, 0.6, 0.18], [55, 0.8, 0.2], [48, 1.02, 0.45]].forEach(function (x) { tone("triangle", n(x[0]), 0, t + x[1], 0.003, x[2], 0.28); });
      [0, 0.3, 0.6, 0.8].forEach(function (x) { boom(t + x, 140, 45, 0.12, 0.4); });
      noise(t + 0.3, 0.001, 0.12, 0.22, "bandpass", 1800, 0, 1);
      noise(t + 0.8, 0.001, 0.7, 0.15, "highpass", 4000, 0, 1);
    },
    defeat: function (t) {                     // sour, sagging, crumbles to static
      duck(0.12, 2.2);
      var lp = filt("lowpass", 2600, 500, t, 1.6, 1.5);
      [[76, 0, 0.2], [75, 0.24, 0.2], [74, 0.48, 0.2], [73, 0.72, 0.75]].forEach(function (x, i) {
        var f = n(x[0]), f1 = i === 3 ? f * 0.84 : f;
        tone("sawtooth", f, f1, t + x[1], 0.005, x[2], 0.13, lp); tone("pulse25", f * 1.012, f1 * 1.012, t + x[1], 0.005, x[2], 0.08, lp);
      });
      [[45, 0, 0.22], [44, 0.24, 0.22], [43, 0.48, 0.22], [42, 0.72, 0.8]].forEach(function (x) { tone("triangle", n(x[0]), 0, t + x[1], 0.004, x[2], 0.3); });
      stutter(t + 1.3, 8, 0.06);
      boom(t + 1.55, 110, 35, 0.35, 0.5);
    },

    /* ---- shines ---- */
    holoShine: function (t) {                  // full holographic shimmer: shing + sparkle cloud + chorus swell
      duck(0.35, 1.5);
      noise(t, 0.001, 0.4, 0.22, "highpass", 6000, 11000, 1);
      sparkle(t + 0.02, 16, 0.9, 0.08);
      var a = rtone("triangle", n(88), n(88), t, 0.35, 0.05), b = rtone("triangle", n(88) * 1.007, n(88) * 1.007, t, 0.35, 0.05);
      var c1 = tone("sine", n(95), 0, t + 0.36, 0.005, 0.8, 0.07), c2 = tone("sine", n(95) * 1.006, 0, t + 0.36, 0.005, 0.8, 0.07);
      vib(c1, 7, 18, t + 0.4, 0.75); vib(c2, 8.5, 18, t + 0.4, 0.75);
      tone("sine", n(100), 0, t + 0.36, 0.005, 0.6, 0.04);
    },
    specialShine: function (t) {               // a smaller glint
      noise(t, 0.001, 0.18, 0.15, "highpass", 6000, 9000, 1);
      sparkle(t, 5, 0.3, 0.07);
      tone("pulse12", n(88), 0, t + 0.1, 0.003, 0.15, 0.08);
      tone("pulse12", n(95), 0, t + 0.22, 0.003, 0.3, 0.08);
    },

    /* ---- loot ---- */
    item: function (t) {
      tone("pulse25", n(83), 0, t, 0.002, 0.07, 0.15);
      tone("pulse25", n(88), 0, t + 0.08, 0.002, 0.26, 0.15);
      tone("triangle", n(52), 0, t, 0.002, 0.3, 0.22);
      for (var i = 0; i < 3; i++) tone("square", rnd(1800, 2800), 0, t + 0.12 + i * 0.02, 0.001, 0.012, 0.04);
    },
    coin: function (t) {                       // scrap data
      noise(t, 0.001, 0.015, 0.2, "bandpass", 3500, 0, 5);
      tone("square", n(83), 0, t, 0.001, 0.05, 0.11);
      tone("square", n(88), 0, t + 0.055, 0.001, 0.2, 0.11);
    },
    lowHp: function (t) {                      // warning pip-pip (use CB.sfx.loop('lowHp', 0.9))
      tone("pulse25", n(81), 0, t, 0.002, 0.07, 0.1);
      tone("pulse25", n(81), 0, t + 0.12, 0.002, 0.07, 0.1);
    },

    bootSkip: function (t) {                   // tap-to-skip the boot: a CRT snap-off zap
      tone("sine", 3200, 200, t, 0.002, 0.14, 0.1); noise(t, 0.001, 0.08, 0.25, "bandpass", 4000, 500, 3);
      boom(t + 0.02, 120, 45, 0.15, 0.3);
    },
    /* ---- LINK (DESIGN §9) ---- */
    linkSearch: function (t) {                 // waiting for a friend: a sonar ping + a faint carrier warble (CB.sfx.loop('linkSearch', 1.6))
      fm("sine", n(88), 0, 2.0, 0.6, t, 0.002, 0.5, 0.12);
      tone("sine", n(88) * 0.5, 0, t + 0.004, 0.002, 0.3, 0.04);
      var w = tone("triangle", 1200, 1210, t + 0.12, 0.08, 0.3, 0.025); vib(w, 11, 90, t + 0.12, 0.4);
    },
    linkConnect: function (t) {                // modem handshake: dial pairs, carrier screech, two-way chirp, locked
      [[697, 1209], [770, 1336], [852, 1477]].forEach(function (p, i) { var s = t + i * 0.09; tone("sine", p[0], 0, s, 0.003, 0.06, 0.08); tone("sine", p[1], 0, s, 0.003, 0.06, 0.08); });
      var s1 = t + 0.3;
      tone("sine", 2100, 0, s1, 0.005, 0.16, 0.07);
      for (var i = 0; i < 8; i++) { var f = [1200, 2400, 980, 1800, 1650, 2250, 1080, 2000][i]; tone("square", f, f * rnd(0.9, 1.1), s1 + 0.17 + i * 0.03, 0.001, 0.028, 0.05); }
      noise(s1 + 0.17, 0.01, 0.25, 0.08, "bandpass", 1800, 2600, 3);
      tone("pulse25", n(84), 0, s1 + 0.48, 0.002, 0.06, 0.12); tone("pulse25", n(91), 0, s1 + 0.55, 0.002, 0.06, 0.12);
      tone("pulse25", n(96), 0, s1 + 0.62, 0.002, 0.18, 0.12); tone("triangle", n(60), 0, s1 + 0.62, 0.002, 0.2, 0.2);
      noise(s1 + 0.62, 0.001, 0.02, 0.25, "bandpass", 3000, 0, 5);
    },
    linkLost: function (t) {                   // signal drop: carrier sags, static crackle, dying buzz
      var c = tone("sine", 2100, 300, t, 0.002, 0.45, 0.1); vib(c, 18, 60, t, 0.45);
      noise(t + 0.05, 0.01, 0.4, 0.2, "bandpass", 3000, 600, 1.5);
      for (var i = 0; i < 6; i++) noise(t + 0.08 + i * rnd(0.03, 0.07), 0.001, 0.015, rnd(0.2, 0.4), "highpass", 3500, 0, 1);
      tone("sawtooth", 104, 62, t + 0.3, 0.004, 0.4, 0.2, filt("lowpass", 900, 300, t + 0.3, 0.4, 1));
      stutter(t + 0.55, 4, 0.05);
    },
    opponentLocked: function (t) {             // their move is locked in: a clack + low-high bleep
      noise(t, 0.001, 0.02, 0.35, "bandpass", 1600, 0, 3);
      tone("square", 220, 200, t, 0.001, 0.04, 0.08);
      tone("pulse25", n(76), 0, t + 0.05, 0.002, 0.05, 0.11); tone("pulse25", n(83), 0, t + 0.11, 0.002, 0.08, 0.11);
    },
    tradeOffer: function (t) {                 // put a beast on the table: presenting chime + data
      arp("pulse25", [79, 83, 86], t, 0.06, 0.12, 0.11);
      for (var i = 0; i < 4; i++) tone("square", rnd(1500, 2600), 0, t + 0.22 + i * 0.02, 0.001, 0.012, 0.04);
      tone("sine", n(91), 0, t + 0.2, 0.005, 0.3, 0.06);
    },
    tradeSwap: function (t) {                  // the swap: two beams cross, meet in a bright chord, a solid thunk
      duck(0.3, 1.6);
      tone("sine", 300, 2400, t, 0.01, 0.4, 0.12); tone("sine", 2400, 300, t, 0.01, 0.4, 0.12);
      noise(t, 0.05, 0.35, 0.12, "bandpass", 500, 4000, 3); noise(t, 0.05, 0.35, 0.12, "bandpass", 4000, 500, 3);
      var h = t + 0.42;
      boom(h, 150, 50, 0.25, 0.5, dist(2.5));
      noise(h, 0.001, 0.03, 0.4, "bandpass", 2500, 0, 4);
      [72, 76, 79, 84].forEach(function (m) { var o = tone("pulse25", n(m), 0, h + 0.02, 0.004, 0.75, 0.06); vib(o, 5.5, 4, h + 0.25, 0.5); });
      tone("triangle", n(48), 0, h + 0.02, 0.004, 0.6, 0.22);
      sparkle(h + 0.05, 7, 0.55, 0.045);
    },
    giftMake: function (t) {                   // pack a beast into a code: data compresses down, seal click, glint
      for (var i = 0; i < 10; i++) tone("square", 2600 * Math.pow(0.86, i), 0, t + i * 0.025, 0.001, 0.02, 0.06);
      noise(t, 0.01, 0.25, 0.08, "bandpass", 4000, 800, 3);
      noise(t + 0.3, 0.001, 0.02, 0.35, "bandpass", 3000, 0, 5); tone("square", 300, 180, t + 0.3, 0.001, 0.04, 0.08);
      tone("pulse12", n(88), 0, t + 0.36, 0.003, 0.25, 0.07);
      sparkle(t + 0.35, 4, 0.3, 0.04);
    },
    giftRedeem: function (t) {                 // unwrap: data unpacks upward, pop, it's yours
      duck(0.35, 1.1);
      for (var i = 0; i < 8; i++) tone("square", 700 * Math.pow(1.17, i), 0, t + i * 0.03, 0.001, 0.02, 0.06);
      tone("sine", 300, 1300, t + 0.27, 0.002, 0.06, 0.3); noise(t + 0.27, 0.001, 0.03, 0.25, "bandpass", 2500, 0, 4);
      arp("pulse25", [76, 79, 84, 88], t + 0.32, 0.06, 0.12, 0.13);
      var o = tone("pulse25", n(91), 0, t + 0.56, 0.004, 0.35, 0.12); vib(o, 6, 12, t + 0.65, 0.3);
      [64, 67, 72].forEach(function (m) { tone("triangle", n(m), 0, t + 0.3, 0.02, 0.65, 0.12); });   // warm body under the reveal
      tone("triangle", n(48), 0, t + 0.3, 0.01, 0.5, 0.2);
      sparkle(t + 0.4, 6, 0.4, 0.045);
    },
    qrShow: function (t) {                     // the QR rasters onto the screen: a line-printer buzz that climbs, then a tick
      for (var i = 0; i < 12; i++) { tone("square", 400 + i * 120, 0, t + i * 0.022, 0.001, 0.018, 0.05); noise(t + i * 0.022, 0.001, 0.01, 0.08, "bandpass", 3000 + i * 200, 0, 4); }
      tone("pulse25", n(93), 0, t + 0.3, 0.002, 0.08, 0.1);
    },
    /* ---- extras ---- */
    swap: function (t) {                       // recall / send out: teleport zap down then up
      tone("sine", 2400, 300, t, 0.003, 0.14, 0.12); noise(t, 0.003, 0.14, 0.1, "bandpass", 4000, 600, 3);
      tone("sine", 300, 2400, t + 0.18, 0.003, 0.16, 0.12); noise(t + 0.18, 0.003, 0.16, 0.1, "bandpass", 600, 4000, 3);
      tone("pulse25", n(91), 0, t + 0.36, 0.002, 0.05, 0.08);
    },
    run: function (t) {                        // got away: scurry + whoosh
      for (var i = 0; i < 5; i++) noise(t + i * 0.06, 0.001, 0.03, 0.3, "lowpass", 700, 0, 2);
      noise(t + 0.25, 0.03, 0.2, 0.2, "bandpass", 500, 3000, 2);
    }
  };

  /* per-sound trims (level balancing from audio/CHECK.md) and approx durations (s) for GUI sequencing */
  var TRIM = {"tick":5.48,"textBlip":3.57,"select":2.26,"back":1.96,"error":2.03,"scanStart":2.01,"scanBeep":2.33,"scanFail":0.83,"encounter":1,"eggWarm":1.05,"eggCrack":5.95,"hatch":3,"keep":1.83,"dissolve":2.02,"captureShake":1,"capture":3.32,"captureFail":2.43,"hitMagic":2.29,"hitTech":1.91,"hitPower":0.55,"crit":0.9,"miss":4.01,"faint":0.83,"statUp":2.47,"statDown":4.08,"heal":1.82,"levelUp":2,"evolve":1,"breed":1,"train":2.42,"trainPerfect":1,"victory":1.43,"defeat":0.74,"holoShine":4.18,"mega":1.28,"megaShard":2.94,"bootSkip":0.87,"linkSearch":1.18,"linkConnect":2.34,"linkLost":2.06,"opponentLocked":5.12,"tradeOffer":2.66,"tradeSwap":0.6,"giftMake":4.83,"giftRedeem":1.89,"qrShow":3.62,"specialShine":2.82,"item":1.96,"coin":1.66,"lowHp":3.63,"swap":1.62,"run":4.65};
  var DUR = {"tick":0.08,"textBlip":0.09,"select":0.15,"back":0.15,"error":0.29,"scanStart":0.46,"scanBeep":0.56,"scanFail":0.38,"encounter":1.11,"eggWarm":0.18,"eggCrack":0.19,"hatch":1.18,"keep":0.38,"dissolve":1.16,"captureShake":0.19,"capture":1.2,"captureFail":0.52,"hitMagic":0.52,"hitTech":0.22,"hitPower":0.25,"crit":0.31,"miss":0.25,"faint":1.16,"statUp":0.26,"statDown":0.34,"heal":0.55,"levelUp":0.94,"evolve":3.17,"mega":4.05,"megaShard":0.95,"breed":1.28,"train":0.12,"trainPerfect":0.51,"victory":1.3,"defeat":1.77,"holoShine":1.04,"specialShine":0.44,"item":0.27,"coin":0.21,"lowHp":0.23,"bootSkip":0.16,"linkSearch":0.34,"linkConnect":1.1,"linkLost":0.71,"opponentLocked":0.23,"tradeOffer":0.4,"tradeSwap":1.05,"giftMake":0.75,"giftRedeem":0.89,"qrShow":0.42,"swap":0.46,"run":0.44};

  /* ---------- species cries ---------- */
  // contour shapes: [time fraction, pitch multiplier]
  var CONTOURS = [
    [[0, 0.85], [0.35, 1.25], [1, 0.7]],                          // rise-fall
    [[0, 1.3], [1, 0.62]],                                        // fall
    [[0, 0.75], [0.8, 1.3], [1, 1.18]],                           // rise
    [[0, 1], [0.25, 1.16], [0.5, 0.94], [0.75, 1.16], [1, 0.85]], // warble
    [[0, 1.55], [0.15, 1.0], [1, 0.9]],                           // chirp-drop
    [[0, 0.7], [0.5, 1.0], [1, 1.06]]                             // howl
  ];
  var SYL = [1, 0.84, 1.12, 0.94];
  function contourAt(pts, x) {
    for (var i = 1; i < pts.length; i++) if (x <= pts[i][0]) { var a = pts[i - 1], b = pts[i], u = (x - a[0]) / Math.max(1e-6, b[0] - a[0]); return a[1] * Math.pow(b[1] / a[1], u); }
    return pts[pts.length - 1][1];
  }
  function contour(p, f, pts, t, d) { p.setValueAtTime(f * pts[0][1], t); for (var i = 1; i < pts.length; i++) p.exponentialRampToValueAtTime(f * pts[i][1], t + d * pts[i][0]); }
  function susEnv(g, t, d, peak, att) {
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + Math.min(att, d * 0.4));
    g.gain.linearRampToValueAtTime(peak * 0.72, t + d * 0.72); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
  }

  function voiceRust(t, d, f, pts, P, peak, dest) {
    var lp = filt("lowpass", 3400, 0, t, d, 1.5, dest);
    var trem = C.createGain(); trem.gain.value = 0.62; trem.connect(lp);
    var lfo = C.createOscillator(), lg = C.createGain(); lfo.type = "square"; lfo.frequency.value = P.ratchet; lg.gain.value = 0.38;
    lfo.connect(lg); lg.connect(trem.gain);
    var c = osc(P.wave), m = C.createOscillator(), mg = C.createGain(), g = C.createGain();
    contour(c.frequency, f, pts, t, d); contour(m.frequency, f * P.ratio, pts, t, d);
    mg.gain.value = f * P.index; m.connect(mg); mg.connect(c.frequency);
    susEnv(g, t, d, peak, 0.012); c.connect(g); g.connect(trem);
    c.start(t); m.start(t); lfo.start(t); c.stop(t + d + 0.05); m.stop(t + d + 0.05); lfo.stop(t + d + 0.05);
    noise(t, 0.001, 0.03, peak * 1.6, "bandpass", P.clank, 0, 8, dest);              // clank
    tone("sawtooth", f * 2.5, f * 3.2, t, 0.005, d * 0.5, peak * 0.12, lp);          // servo whine
  }
  function voiceRot(t, d, f, pts, P, peak, dest) {
    var lp = C.createBiquadFilter(); lp.type = "lowpass"; lp.Q.value = P.q; lp.frequency.value = f * 2.6; lp.connect(dest);
    var gl = C.createOscillator(), gg = C.createGain(); gl.type = P.gurgleWave; gl.frequency.value = P.gurgle; gg.gain.value = f * 1.5;
    gl.connect(gg); gg.connect(lp.frequency);
    var o = osc("sawtooth"), g = C.createGain();
    contour(o.frequency, f, pts, t, d); vib(o, P.vib, f * 0.035, t, d);
    susEnv(g, t, d, peak, 0.05); o.connect(g); g.connect(lp);
    if (P.sub) { var s = osc("square"); contour(s.frequency, f * 0.5, pts, t, d); var sg = C.createGain(); susEnv(sg, t, d, peak * 0.4, 0.06); s.connect(sg); sg.connect(lp); s.start(t); s.stop(t + d + 0.05); }
    o.start(t); gl.start(t); o.stop(t + d + 0.05); gl.stop(t + d + 0.05);
    for (var i = 0; i < P.bubbles; i++) drip(t + d * (0.15 + 0.75 * R()), f * (1.5 + R() * 1.5), peak * 0.55, dest);
  }
  function voiceVoid(t, d, f, pts, P, peak, dest) {
    var g = C.createGain(), gate = C.createGain(), slices = P.slices, sl = d / slices;
    gate.connect(dest); g.connect(gate);
    var a = osc("sine"), b = osc("triangle");
    for (var i = 0; i < slices; i++) {
      var s = t + i * sl, ff = f * contourAt(pts, i / slices) * P.jumps[i % P.jumps.length];
      a.frequency.setValueAtTime(ff, s); b.frequency.setValueAtTime(ff * P.det, s);
      gate.gain.setValueAtTime(1, s); gate.gain.setValueAtTime(1, s + sl * P.duty); gate.gain.linearRampToValueAtTime(0.05, s + sl * P.duty + 0.004);
    }
    if (P.rev) { g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak * 0.18, t + 0.012); g.gain.exponentialRampToValueAtTime(peak, t + d * 0.94); g.gain.linearRampToValueAtTime(0, t + d); }
    else susEnv(g, t, d, peak, 0.01);
    a.connect(g); b.connect(g);
    a.start(t); b.start(t); a.stop(t + d + 0.05); b.stop(t + d + 0.05);
    noise(t, d * 0.6, d * 0.4, peak * 0.5, "bandpass", f * 6, f * 2, 9, dest);    // whisper
    if (R() < 0.6) tone("square", f * 4, f * 0.5, t + d * 0.9, 0.001, 0.03, peak * 0.3, dest);  // tail glitch
  }
  // GLITCHKIT line (tuxedo cat, nub tail): a real "mee-OW" vowel sweep, chopped by the void glitch gate
  function voiceMeow(t, d, f, pts, P, peak, dest) {
    var bp = C.createBiquadFilter(); bp.type = "bandpass"; bp.Q.value = 4.5; bp.connect(dest);
    bp.frequency.setValueAtTime(f * 1.6, t); bp.frequency.exponentialRampToValueAtTime(f * 4.2, t + d * 0.35); bp.frequency.exponentialRampToValueAtTime(f * 1.8, t + d);
    var gate = C.createGain(); gate.connect(bp);
    var o = osc("sawtooth"), g = C.createGain();
    contour(o.frequency, f, [[0, 0.82], [0.3, 1.22], [1, 0.72]], t, d); vib(o, 6, f * 0.02, t, d);
    susEnv(g, t, d, peak * 2.4, 0.03); o.connect(g); g.connect(gate);
    for (var i = 0; i < 3; i++) { var s = t + d * (0.55 + i * 0.13); gate.gain.setValueAtTime(1, s); gate.gain.setValueAtTime(0.15, s + 0.025); gate.gain.setValueAtTime(1, s + 0.045); }
    o.start(t); o.stop(t + d + 0.05);
    tone("square", f * 3, f * 0.7, t + d * 0.92, 0.001, 0.03, peak * 0.3, dest);   // pixel tear at the end
  }
  var LINE_FX = {   // a few lines get a signature: [tribe*11+line] -> tweaks applied after the generic traits
    0: function (P) { P.contour = CONTOURS[4]; P.syl = 2; P.len = 0.7; },                  // BOLTPUP: ruff-ruff
    2: function (P) { P.contour = CONTOURS[2]; P.semis = 7; P.len = 0.75; },                // SPARKIT: squeak
    4: function (P) { P.contour = CONTOURS[1]; P.syl = 2; P.wave = "sawtooth"; },           // CHROMCHICK: caw caw
    17: function (P) { P.contour = CONTOURS[2]; P.syl = 3; P.len = 1.1; },                  // LABCHIMP: ooh-ooh-ooh
    22: function (P) { P.voice = voiceMeow; P.syl = 1; P.len = 1.15; P.semis = 0; },        // GLITCHKIT: meow
    30: function (P) { P.ping = true; P.semis = 6; }                                         // PINGBAT: sonar pings
  };
  function growl(t, d, f, peak, dest) {         // stage-3 weight: rough sub voice
    var lp = filt("lowpass", 900, 500, t, d, 2, dest);
    var o = fm("sawtooth", f * 0.5, f * 0.42, 0.07, 6, t, 0.03, d, peak, lp);
    return o;
  }

  // variant: 0|1|2 or 'normal'|'special'|'holo' (CB.mon / CB.art use the strings)
  function vnum(v) { return v === "holo" || v === 2 ? 2 : v === "special" || v === 1 ? 1 : 0; }
  var TRIBE_PEAK = [0.2, 0.26, 0.24];
  // per-line cry loudness normalisation (from tools/tune.js)
  var LINE_GAIN = {"0":1.6,"1":1.11,"2":1.16,"3":3.05,"4":3.03,"5":2.61,"6":3.02,"7":1.32,"8":1.43,"9":2.86,"10":1.42,"11":0.57,"12":0.86,"13":0.84,"14":0.75,"15":0.62,"16":0.7,"17":0.71,"18":0.69,"19":0.81,"20":0.92,"21":0.68,"22":1.83,"23":0.65,"24":2.44,"25":0.57,"26":0.83,"27":0.95,"28":0.59,"29":0.87,"30":0.61,"31":0.81,"32":0.67,"100":1.33,"101":3,"102":1.34,"103":2.82,"104":0.85,"105":0.81,"106":0.93,"107":0.81,"108":0.59,"109":0.61,"110":0.7,"111":0.81,"324":1.95,"325":2.74,"326":3.07,"327":1.11,"328":2.95,"329":2.22,"330":2.99,"331":0.61,"332":0.66,"333":0.58,"334":0.52,"335":0.52,"336":0.71,"337":0.83,"338":0.72,"339":0.76,"340":0.43,"341":0.53,"342":1.5,"343":0.7,"344":0.57,"myth":0.4,"m146":0.95,"m147":0.95,"m148":0.95,"m149":0.95};
  var SCRAP_GAIN = 4;
  /* ---- who is this species? CB.data.SPECIES fields win; the frozen DESIGN §7 id layout is the fallback ---- */
  var MEGA_BASE = { 146: 2, 147: 53, 148: 68, 149: 99 };
  function layout(id) {
    if (id < 99) return { kind: "line", tribe: Math.floor(id / 33), stage: id % 3, stages: 3, key: Math.floor(id / 33) * 11 + Math.floor((id % 33) / 3) };
    if (id === 99) return { kind: "scrap", tribe: 2, stage: 0, stages: 1, key: "scrap" };
    if (id <= 123) { var k = (id - 100) >> 1; return { kind: "line", tribe: k >> 2, stage: (id - 100) & 1, stages: 2, key: 100 + k }; }
    if (id <= 144) return { kind: "single", tribe: id <= 130 ? 0 : id <= 137 ? 1 : 2, stage: 0, stages: 1, key: id + 200 };
    if (id === 145) return { kind: "myth", tribe: 2, stage: 0, stages: 1, key: "myth" };
    return { kind: "mega", tribe: [0, 1, 2, 2][id - 146], stage: 0, stages: 1, base: MEGA_BASE[id], key: "m" + id };
  }
  function describe(id) {
    var d = layout(id), sp = CB.data && CB.data.SPECIES && CB.data.SPECIES[id];
    if (sp) {
      if (sp.tribe === 0 || sp.tribe === 1 || sp.tribe === 2) d.tribe = sp.tribe;
      if (sp.stages >= 1 && sp.stages <= 3) d.stages = sp.stages;
      if (sp.stage >= 0 && sp.stage < d.stages) d.stage = sp.stage;
      if (sp.rarity) d.rarity = sp.rarity;
      var mb = sp.megaOf != null ? sp.megaOf : (sp.mega && typeof sp.mega === "object" && sp.mega.of != null) ? sp.mega.of : null;
      if (mb != null && mb !== id) { d.kind = "mega"; d.base = mb; d.key = "m" + id; }
    }
    if (d.kind === "single" && d.rarity == null) d.rarity = prng(id * 7717 + 5)() < 0.3 ? 4 : 2;
    return d;
  }
  // size profiles: pitch (semis), length, syllable gap, ratchet scale, FM index add, sub voice, peak, extra syllables, growl, cute chirp, extra length
  function prof(semi, total, gap, ratchet, idx, sub, peak, syl, growl, chirp, dPlus) { return { semi: semi, total: total, gap: gap, ratchet: ratchet, idx: idx, sub: sub, peak: peak, syl: syl, growl: growl, chirp: chirp, dPlus: dPlus }; }
  var PROF = {
    s0: prof(8, 0.3, 0.035, 1.4, 0, false, 0.85, 0, 0, true, 0),        // stage 1 (baby)
    s1: prof(0, 0.46, 0.03, 1, 0.8, false, 1, 0, 0, false, 0),          // middle of 3
    s2: prof(-12, 0.78, -0.02, 0.6, 1.6, true, 1.05, 1, 0.55, false, 0.04), // final of 3: one overlapping roar
    t2: prof(-6, 0.62, 0, 0.75, 1.2, true, 1.03, 1, 0.4, false, 0.03),  // final of a 2-stage line
    sc: prof(2, 0.42, 0.03, 1.1, 0.4, false, 1, 0, 0, false, 0),        // common single
    sr: prof(-9, 0.72, -0.01, 0.7, 1.4, true, 1.05, 1, 0.5, false, 0.03) // rare single (stage-3 strength)
  };
  function profileOf(d) {
    if (d.kind === "single" || d.stages === 1) return d.rarity >= 4 ? PROF.sr : PROF.sc;
    if (d.stage === 0) return PROF.s0;
    if (d.stages === 2) return PROF.t2;
    return d.stage === 1 ? PROF.s1 : PROF.s2;
  }

  // mod (megas): {semi, len, dest, gain}
  function cryImpl(id, variant, t, mod) {
    id = Math.max(0, Math.min(149, id | 0)); variant = vnum(variant);
    var saved = R, D = describe(id);
    try {
      if (D.kind === "scrap") { R = prng(0x60A7); return scrapwire(t, variant, mod); }
      if (D.kind === "myth") { R = prng(0x145145); return mythic(t, variant); }
      if (D.kind === "mega") return megaCry(id, D, variant, t);
      var tribe = D.tribe, key = D.key, Q = profileOf(D);
      var L = prng(7919 * key + 1013);                           // line traits (shared by every stage of the line)
      R = prng(104729 * id + 77);                                 // per-species texture
      var P = {
        contour: CONTOURS[Math.floor(L() * CONTOURS.length)],
        syl: 1 + Math.floor(L() * 2.6),
        semis: Math.floor(L() * 11) - 4,
        len: 0.8 + L() * 0.45,
        wave: L() < 0.5 ? "square" : "sawtooth", ratio: [1.41, 2.76, 3.14, 1.73, 0.5][Math.floor(L() * 5)], index: 1.2 + L(),
        ratchet: 14 + L() * 26, clank: 2200 + L() * 2200,
        q: 7 + L() * 8, gurgle: 7 + L() * 9, gurgleWave: L() < 0.5 ? "sine" : "square", vib: 4 + L() * 4, bubbles: 1 + Math.floor(L() * 3),
        slices: 3 + Math.floor(L() * 4), det: 1.006 + L() * 0.012, duty: 0.55 + L() * 0.35, rev: L() < 0.6,
        jumps: [1, [1.5, 0.75, 2, 1.333][Math.floor(L() * 4)], 1, [0.5, 1.26, 1.5][Math.floor(L() * 3)]]
      };
      if (typeof key === "number" && LINE_FX[key]) LINE_FX[key](P);
      var spSemi = (R() * 2 - 1) * 1.2;
      var tribeSemi = [0, -3, 3][tribe];
      var base = 440 * Math.pow(2, (P.semis + tribeSemi + Q.semi + spSemi + (mod ? mod.semi : 0)) / 12);
      var syl = Math.min(4, P.syl + Q.syl);
      var total = Q.total * P.len * (mod ? mod.len : 1), sd = total / syl, gap = Q.gap;
      P.ratchet *= Q.ratchet; P.index += Q.idx; P.sub = Q.sub;
      var peak = TRIBE_PEAK[tribe] * Q.peak;
      var V = P.voice || [voiceRust, voiceRot, voiceVoid][tribe];
      var out = bus((LINE_GAIN[key] || 1) * (mod ? mod.gain : 1), mod && mod.dest);
      if (P.ping) { tone("sine", base * 6, 0, t, 0.001, 0.05, 0.12, out); tone("sine", base * 6, 0, t + 0.09, 0.001, 0.05, 0.07, out); t += 0.16; }
      for (var i = 0; i < syl; i++) {
        var s = t + i * (sd + gap), f = base * SYL[i % SYL.length], d = sd * (i === syl - 1 ? 1.25 : 1) + Q.dPlus;
        V(s, d, f, P.contour, P, peak, out);
        if (variant >= 1) V(s, d, f * 1.498, P.contour, P, peak * 0.32, out);   // special: eerie fifth harmony
        if (Q.growl) growl(s, d, f, peak * Q.growl, out);
      }
      var end = t + syl * (sd + gap) + sd * 0.25;
      if (Q.chirp && !mod) tone("triangle", base * 1.5, base * 2.3, end - 0.02, 0.005, 0.05, peak * 0.6, out);   // cute tail chirp
      if (variant === 2) { sparkle(end - 0.05, 7, 0.45, 0.05, out); var sh = tone("sine", base * 4, base * 4.05, t, 0.05, end - t + 0.2, 0.025, out); vib(sh, 9, 30, t, end - t + 0.2); }
      return end - t + (variant === 2 ? 0.5 : 0.08) + (P.ping ? 0.16 : 0);
    } finally { R = saved; }
  }

  // MEGA: the base cry pushed down and slowed through a distortion bus, doubled an octave below, with an impact and a roar
  function megaCry(id, D, variant, t) {
    var out = bus(LINE_GAIN[D.key] || 1), d = dist(3.5, filt("lowpass", 5200, 0, t, 1, 0.8, out));
    var low = filt("lowpass", 900, 0, t, 1, 1.5, out);
    boom(t, 150, 30, 0.7, 0.5, d);
    noise(t, 0.001, 0.35, 0.35, "lowpass", 3000, 300, 1, d);
    var t1 = t + 0.08;
    var a = cryImpl(D.base, variant, t1, { semi: -4, len: 1.35, gain: 0.85, dest: d });
    cryImpl(D.base, 0, t1 + 0.015, { semi: -16, len: 1.35, gain: 0.5, dest: low });       // shadow an octave below
    var body = Math.max(0.6, a - (variant === 2 ? 0.5 : 0.08));
    var g = fm("sawtooth", 62, 44, 1.5, 4, t1, 0.05, body, 0.16, low);                   // roar underneath
    vib(g, 7, 6, t1, body);
    rtone("sawtooth", 110, 165, t1 + body * 0.55, body * 0.45, 0.06, d);                 // swelling dread
    stutter(t1 + body, 7, 0.08, out);
    boom(t1 + body + 0.1, 110, 32, 0.4, 0.35, out);
    return 0.08 + Math.max(a, body + 0.55);
  }

  // #145: the mythic. a choir from under the floor, a ghost's scream on top, bells that shouldn't ring
  function mythic(t, variant) {
    var out = bus(LINE_GAIN.myth || 1);
    noise(t, 0.55, 0.04, 0.22, "bandpass", 200, 2600, 3, out);                            // reverse inhale
    rtone("triangle", 1760, 880, t, 0.55, 0.05, out);
    var h = t + 0.58, d = dist(2.5, out), B = 1.75;
    boom(h, 120, 28, 1.0, 0.5, d);
    var form = C.createBiquadFilter(); form.type = "bandpass"; form.Q.value = 3; form.connect(out);
    form.frequency.setValueAtTime(700, h); form.frequency.exponentialRampToValueAtTime(1300, h + 0.6); form.frequency.exponentialRampToValueAtTime(450, h + B);
    [n(36), n(42), n(48), n(55), n(36) * 1.006].forEach(function (f, i) {                 // choir: root, tritone, octave, fifth
      var o = osc("sawtooth"), g = C.createGain();
      o.frequency.setValueAtTime(f, h); o.frequency.exponentialRampToValueAtTime(f * 0.94, h + B); vib(o, 4.5 + i * 0.7, f * 0.012, h, B);
      susEnv(g, h, B, 0.12, 0.25); o.connect(g); g.connect(form); o.start(h); o.stop(h + B + 0.05);
    });
    voiceVoid(h + 0.12, 1.1, 820, CONTOURS[0], { slices: 7, jumps: [1, 1.5, 0.75, 1.335], det: 1.012, duty: 0.8, rev: false }, 0.2, out);
    fm("sine", 1245, 990, 3.5, 3, h + 0.2, 0.002, 1.3, 0.07, out);
    fm("sine", 1661, 1500, 2.76, 2, h + 0.55, 0.002, 1.0, 0.05, out);
    fm("sawtooth", 55, 41, 1.5, 3, h, 0.05, B, 0.15, filt("lowpass", 700, 300, h, B, 2, out));
    if (variant >= 1) { var x = tone("sine", 1318, 1244, h, 0.4, 1.2, 0.04, out); vib(x, 6, 20, h, 1.6); }
    stutter(h + B - 0.1, 9, 0.08, out);
    rtone("sine", 300, 2400, h + B + 0.15, 0.25, 0.05, out);                                // sucked back into the code
    if (variant === 2) sparkle(h + B, 10, 0.6, 0.05, out);
    return 0.58 + B + 0.45 + (variant === 2 ? 0.25 : 0);
  }
  function scrapwire(t, variant, mod) {        // #99: the cyber-goat. a flutter-bleat through a broken vocoder
    var P = mod ? Math.pow(2, mod.semi / 12) : 1, K = mod ? mod.len : 1;
    var out = bus(SCRAP_GAIN * (mod ? mod.gain : 1), mod && mod.dest);
    var f1 = filt("bandpass", 1100, 0, t, 1, 3, out), f2 = filt("bandpass", 2500, 0, t, 1, 5, out);
    [[0, 0.42, 1], [0.48, 0.55, 0.86]].forEach(function (x) {
      var s = t + x[0] * K, d = x[1] * K, f = 330 * x[2] * P;
      var o = osc("sawtooth"), g = C.createGain(), tr = C.createGain(), l = C.createOscillator(), lg = C.createGain();
      o.frequency.setValueAtTime(f * 1.1, s); o.frequency.exponentialRampToValueAtTime(f, s + 0.08); o.frequency.exponentialRampToValueAtTime(f * 0.82, s + d);
      l.frequency.value = 23; lg.gain.value = 0.55; tr.gain.value = 0.45; l.connect(lg); lg.connect(tr.gain);
      susEnv(g, s, d, 0.55, 0.02); o.connect(g); g.connect(tr); tr.connect(f1); tr.connect(f2);
      o.start(s); l.start(s); o.stop(s + d + 0.05); l.stop(s + d + 0.05);
      fm("square", f * 0.5, f * 0.4, 2.76, 2, s, 0.01, d, 0.07, out);     // the metal in its throat
    });
    growl(t + 0.48 * K, 0.55 * K, 330 * P, 0.12, out);
    stutter(t + 1.05 * K, 6, 0.07, out);
    tone("pulse25", n(91) * P, n(79) * P, t + 1.2 * K, 0.002, 0.12, 0.08, out);
    if (variant >= 1) tone("sine", 990, 1320, t, 0.3, 0.7, 0.04, out);
    if (variant === 2) sparkle(t + 0.9, 8, 0.5, 0.05, out);
    return (variant === 2 ? 1.9 : 1.4) * K;
  }

  /* ---------- PHONE BOOT (DESIGN §8): soundtrack + haptics synced to the boot's cue times ---------- */
  // Default cues (ms). CB.art.BOOT_CUES ({long:{...}, short:{...}} or a flat table) overrides any key it has.
  var BOOT_DEFAULT = {
    long:  { goat: 0, goatOk: 1250, barcode: 1500, laser: 2000, beep: 2750, tear: 2950, stampede: 3350, egg: 5000, crack: 5650, logo: 6000, tagline: 6450, end: 7000 },
    short: { goat: 0, goatOk: 420,  barcode: 480,  laser: 620,  beep: 1050, tear: 1180, stampede: 1380, egg: 1950, crack: 2150, logo: 2300, tagline: 2550, end: 3000 }
  };
  var STAMPEDE = { long: [[5, 0], [50, 300], [80, 620], [35, 950]], short: [[50, 0], [80, 230]] };   // [species, ms after 'stampede'] — roster beasts, never Scrapwire
  function bootCues(o) {
    var short = !!(o && o.short), c = {}, k, base = BOOT_DEFAULT[short ? "short" : "long"];
    var src = (o && o.cues) || (CB.art && CB.art.BOOT_CUES);
    if (src && (src.long || src.short)) src = src[short ? "short" : "long"];
    for (k in base) c[k] = base[k];
    if (src) for (k in src) if (typeof src[k] === "number" && isFinite(src[k])) c[k] = src[k];
    return c;
  }
  function bootEvents(c, short) {
    var E = [];
    function at(ms, fn) { E.push([ms, fn]); }
    var span = function (a, b) { return Math.max(0.05, (c[b] - c[a]) / 1000); };
    // 1. goat_os nod: CRT hum, terminal line clicks, matrix-rain glyph blips, "ok" chirp
    at(c.goat, function (t) { var hm = tone("sawtooth", 60, 61, t, 0.2, span("goat", "barcode"), 0.05, filt("lowpass", 500, 0, t, 1, 1)); vib(hm, 7, 1.5, t, span("goat", "barcode")); });
    var lineMs = short ? 70 : 115;
    for (var m = c.goat + 40, i = 0; m < c.goatOk - 30; m += lineMs, i++) (function (m, i) {
      at(m, function (t) {
        noise(t, 0.001, 0.012, 0.22, "bandpass", 2800 + (i % 3) * 300, 0, 5);
        for (var j = 0; j < (short ? 2 : 3); j++) { var f = n(pick([84, 87, 89, 91, 94, 96])); tone("square", f, f * 0.62, t + 0.02 + j * 0.026, 0.001, 0.022, 0.045); }
      });
    })(m, i);
    at(c.goatOk, function (t) { tone("pulse25", n(88), 0, t, 0.002, 0.05, 0.08); tone("pulse25", n(95), 0, t + 0.06, 0.002, 0.08, 0.08); });
    // 2. barcode materialises: a swelling glitch shimmer
    at(c.barcode, function (t) {
      var d = span("barcode", "laser");
      rtone("pulse12", n(76), n(88), t, d, 0.06); noise(t, d, 0.02, 0.1, "bandpass", 500, 5000, 3);
      for (var j = 0; j < 6; j++) tone("square", rnd(600, 2400), 0, t + d * (j / 6) * (j / 6), 0.001, 0.015, 0.04 + j * 0.008);
    });
    // 3. red laser sweeps the bars, then the scanner beep + decode chatter
    at(c.laser, function (t) {
      var d = span("laser", "beep"), bp = filt("bandpass", 300, 4500, t, d, 6);
      [["sawtooth", 150, 1600, 0.4, bp], ["sine", 900, 3600, 0.06, O]].forEach(function (v) {   // held sweep, cut by the beep
        var o = osc(v[0]), g = C.createGain(); o.frequency.setValueAtTime(v[1], t); o.frequency.exponentialRampToValueAtTime(v[2], t + d);
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v[3], t + 0.03); g.gain.setValueAtTime(v[3], t + d - 0.02); g.gain.linearRampToValueAtTime(0, t + d);
        o.connect(g); g.connect(v[4]); o.start(t); o.stop(t + d + 0.02); if (v[0] === "sine") vib(o, 30, 60, t, d);
      });
      var bz = tone("square", 118, 122, t, 0.02, d, 0.05, filt("lowpass", 900, 0, t, 1, 1)); vib(bz, 50, 6, t, d);
    });
    at(c.beep, function (t) {
      tone("square", 1975, 0, t, 0.002, 0.09, 0.12); tone("sine", 1975, 0, t, 0.002, 0.1, 0.18);
      for (var j = 0; j < (short ? 4 : 7); j++) tone("square", n(pick([84, 87, 89, 91, 94])), 0, t + 0.11 + j * 0.02, 0.001, 0.013, 0.05);
    });
    // 4. the bars tear apart: glitchy rip, claw slashes, sub hit
    at(c.tear, function (t) {
      var d = dist(4);
      noise(t, 0.003, 0.36, 0.45, "bandpass", 6500, 220, 2, d);
      fm("sawtooth", 900, 55, 2.3, 5, t, 0.003, 0.4, 0.14, d);
      [0, 0.06, 0.12].forEach(function (x, j) { noise(t + x, 0.001, 0.07, 0.3, "highpass", 7000 - j * 1500, 2000, 1); });
      boom(t + 0.02, 140, 32, 0.4, 0.45, d);
      stutter(t + 0.12, short ? 5 : 8, 0.07);
    });
    // 5. stampede: thunder underfoot, whoosh, roster cries rushing past
    at(c.stampede, function (t) {
      var d = span("stampede", "egg"), step = 0.105, k = 0;
      for (var x = 0; x < d - 0.05; x += step, k++) { var v = Math.sin(Math.PI * Math.min(1, x / d)); boom(t + x, 75, 38, 0.1, 0.12 + 0.3 * v); noise(t + x, 0.001, 0.05, 0.05 + 0.12 * v, "lowpass", 700, 0, 1); }
      noise(t, d * 0.45, d * 0.55, 0.12, "bandpass", 400, 2600, 1.5);
    });
    STAMPEDE[short ? "short" : "long"].forEach(function (sp) {
      at(c.stampede + sp[1], function (t) {
        var rush = C.createGain(), lp = C.createBiquadFilter(); lp.type = "lowpass"; lp.Q.value = 0.8;
        rush.connect(lp); lp.connect(O);
        rush.gain.setValueAtTime(0.0001, t); rush.gain.exponentialRampToValueAtTime(0.8, t + 0.18); rush.gain.exponentialRampToValueAtTime(0.0001, t + 1.1);
        lp.frequency.setValueAtTime(900, t); lp.frequency.exponentialRampToValueAtTime(6500, t + 0.2); lp.frequency.exponentialRampToValueAtTime(1100, t + 1.1);
        cryImpl(sp[0], 0, t, { semi: 0, len: short ? 0.8 : 1, gain: 1, dest: rush });
      });
    });
    // 6. the egg: a couple of wobble knocks (long only), then it cracks wide open
    if (!short) [0, 260].forEach(function (x) { at(c.egg + x, function (t) { var w = tone("triangle", 260, 300, t, 0.02, 0.14, 0.18); vib(w, 9, 8, t, 0.16); boom(t, 120, 70, 0.06, 0.25); }); });
    at(c.crack, function (t) {
      for (var j = 0; j < 4; j++) { var s2 = t + j * 0.035; noise(s2, 0.001, 0.045, 0.4, "highpass", 2600, 0, 1); tone("triangle", rnd(850, 1050), 380, s2, 0.001, 0.035, 0.2); }
      noise(t + 0.13, 0.001, 0.22, 0.4, "highpass", 2500, 6500, 1);
    });
    // 7. logo stinger: reverse suck in, distorted detonation, power chord, glint
    at(c.logo - 260, function (t) { noise(t, 0.25, 0.01, 0.2, "bandpass", 300, 5000, 2); rtone("sawtooth", 82, 165, t, 0.25, 0.06, filt("lowpass", 500, 3000, t, 0.25, 2)); });
    at(c.logo, function (t) {
      var d = dist(3.5), L = short ? 0.8 : 1.3;
      boom(t, 170, 28, L, 0.6, d);
      noise(t, 0.001, L * 0.7, 0.3, "highpass", 3000, 9000, 1);
      var lp = filt("lowpass", 4200, 700, t, L, 1.2);
      [40, 47, 52, 59].forEach(function (mm) { tone("sawtooth", n(mm), n(mm) * 0.99, t, 0.004, L, 0.08, lp); });
      [76, 83, 88].forEach(function (mm) { var o = tone("pulse25", n(mm), 0, t, 0.004, L * 0.9, 0.06); vib(o, 5.5, 4, t + 0.2, L); });
      sparkle(t + 0.1, short ? 6 : 10, L * 0.7, 0.045);
    });
    // 8. tagline "scan. hatch. fight. breed." — one blip per word
    var step = short ? 0.1 : 0.13;
    var tagAt = function (j) {             // follow the visuals' own word timings when ART publishes them
      var L = CB.art && CB.art.BOOT_CUE_LIST && CB.art.BOOT_CUE_LIST[short ? 'short' : 'long'];
      var e = L && L.filter(function (q) { return q.name === 'tag' + (j + 1); })[0];
      return e ? e.t : c.tagline + j * step * 1000;
    };
    [76, 79, 83, 88].forEach(function (mm, j) { at(tagAt(j), function (t) { tone("pulse25", n(mm), 0, t, 0.002, j === 3 ? 0.22 : 0.06, 0.1); noise(t, 0.001, 0.012, 0.2, "bandpass", 3000, 0, 5); }); });
    return E;
  }
  function scheduleBoot(c, short, T, fromMs) {
    var E = bootEvents(c, short);
    for (var i = 0; i < E.length; i++) if (E[i][0] >= fromMs - 25) E[i][1](T + E[i][0] / 1000);
  }

  // haptic patterns: [atMs, durationMs, strength 0..1]
  function bootHaptics(o) {
    var short = !!(o && o.short), c = bootCues(o), H = [];
    for (var m = c.goat + 40; m < c.goatOk - 30; m += short ? 140 : 230) H.push([m, 8, 0.15]);
    H.push([c.beep, 25, 0.45]);
    H.push([c.tear, 70, 0.85], [c.tear + 90, 30, 0.5]);
    for (var x = 0, d = c.egg - c.stampede; x < d - 50; x += short ? 210 : 105) H.push([c.stampede + x, 20, 0.25 + 0.45 * Math.sin(Math.PI * x / d)]);
    if (!short) H.push([c.egg, 15, 0.3], [c.egg + 260, 15, 0.3]);
    H.push([c.crack, 30, 0.6], [c.crack + 130, 45, 0.8]);
    H.push([c.logo, 160, 1]);
    var LL = CB.art && CB.art.BOOT_CUE_LIST && CB.art.BOOT_CUE_LIST[short ? 'short' : 'long'];
    for (var j = 0; j < 4; j++) { var e = LL && LL.filter(function (q) { return q.name === 'tag' + (j + 1); })[0]; H.push([e ? e.t : c.tagline + j * (short ? 100 : 130), 10, 0.25]); }
    return H.map(function (h) { return [Math.round(h[0]), h[1], Math.round(h[2] * 100) / 100]; }).sort(function (a, b) { return a[0] - b[0]; });
  }
  var HAPTICS = {
    tick: [[0, 6, 0.12]], select: [[0, 12, 0.25]], back: [[0, 10, 0.2]], error: [[0, 40, 0.5], [80, 40, 0.5]],
    hit: [[0, 30, 0.55]], hitMagic: [[0, 25, 0.45]], hitTech: [[0, 15, 0.5], [40, 15, 0.5]], hitPower: [[0, 45, 0.8]],
    crit: [[0, 60, 1], [100, 30, 0.6]], miss: [[0, 8, 0.15]], faint: [[0, 80, 0.7], [140, 160, 0.4]],
    encounter: [[0, 40, 0.5], [440, 120, 1]], scanBeep: [[0, 20, 0.4]],
    captureShake: [[0, 25, 0.4]], capture: [[0, 40, 0.7], [140, 30, 0.5], [360, 90, 0.9]], captureFail: [[0, 70, 0.9]],
    eggCrack: [[0, 25, 0.5]], hatch: [[0, 60, 0.9], [200, 30, 0.4], [500, 30, 0.4]],
    levelUp: [[0, 20, 0.4], [240, 20, 0.5], [440, 80, 0.7]], evolve: [[0, 40, 0.3], [1100, 40, 0.5], [2250, 200, 1]],
    mega: [[0, 40, 0.3], [620, 40, 0.4], [1140, 40, 0.5], [1580, 40, 0.6], [1950, 40, 0.7], [2260, 40, 0.8], [2830, 300, 1], [3200, 120, 0.6]],
    victory: [[0, 30, 0.5], [300, 30, 0.5], [800, 100, 0.8]], defeat: [[0, 120, 0.5], [1550, 80, 0.6]], megaShard: [[0, 30, 0.5], [150, 30, 0.4]],
    linkSearch: [[0, 10, 0.2]], linkConnect: [[0, 15, 0.3], [90, 15, 0.3], [180, 15, 0.3], [920, 70, 0.75]], linkLost: [[0, 80, 0.6], [160, 140, 0.3]],
    opponentLocked: [[0, 20, 0.4]], tradeOffer: [[0, 15, 0.3]], tradeSwap: [[0, 25, 0.35], [420, 90, 0.9]],
    giftMake: [[0, 15, 0.3], [300, 40, 0.6]], giftRedeem: [[0, 15, 0.3], [270, 70, 0.8]], qrShow: [[0, 10, 0.2]]
  };
  S.bootHaptics = bootHaptics;
  S.bootCues = bootCues;
  S.haptic = function (name) { var h = HAPTICS[name]; return h ? h.map(function (x) { return x.slice(); }) : null; };
  S.haptics = Object.keys(HAPTICS);
  // navigator.vibrate can't do strength: on/off pattern [buzz, gap, buzz, ...]; weak pulses (<minStrength) are dropped
  S.vibratePattern = function (pattern, minStrength) {
    var out = [], tEnd = 0, ms = minStrength == null ? 0.2 : minStrength;
    (pattern || []).forEach(function (h) {
      if (h[2] < ms) return;
      var on = Math.max(8, Math.round(h[1] * (0.6 + 0.4 * h[2])));
      if (!out.length) { if (h[0] > 0) out.push(0, h[0]); out.push(on); }
      else { var gap = h[0] - tEnd; if (gap < 10) { out[out.length - 1] += on; } else out.push(gap, on); }
      tEnd = Math.max(tEnd, h[0] + on);
    });
    return out;
  };

  /* CB.sfx.boot({short, startedAt, vol, cues}) -> controller {duration, cues, started, stop(fadeSec), skip()}.
   * startedAt = performance.now() when the boot VISUALS started (default: now). If audio is still locked (phones want a tap),
   * the soundtrack starts on the first touch / key / the skip tap, joined at the visual's current position: cues already
   * passed are skipped, nothing bursts. The boot bus fades in over 40 ms so a late join can't click. */
  S.boot = function (o) {
    o = o || {};
    var short = !!o.short, c = bootCues(o), t0 = o.startedAt != null ? o.startedAt : now();
    var ctl = { duration: c.end / 1000, cues: c, started: false, stop: function () {}, skip: function () {} }, busNode = null, ch = null, done = false;
    function now() { return (window.performance && performance.now) ? performance.now() : Date.now(); }
    function go() {
      if (done || ctl.started || S.level === "off" || !ch || ch.ctx.state !== "running") return;
      var el = Math.max(0, now() - t0);
      if (el > c.end - 250) { done = true; return; }   // too late to be worth it
      ctl.started = true; detach();
      var vol = o.vol == null ? 1 : o.vol;
      withChain(ch, vol, function () {
        busNode = O; var T = ch.ctx.currentTime + 0.03;
        O.gain.setValueAtTime(0.0001, T - 0.02); O.gain.linearRampToValueAtTime(vol, T + 0.04);
        scheduleBoot(c, short, T - el / 1000, el);
      });
    }
    function kick() { ch = AU.unlock(); if (!ch) return; if (ch.ctx.state === "running") go(); else { try { var p = ch.ctx.resume(); if (p && p.then) p.then(go, function () {}); } catch (e) {} } }
    var EV = ["pointerdown", "touchstart", "touchend", "mousedown", "keydown", "click"];
    function detach() { EV.forEach(function (e) { try { window.removeEventListener(e, kick, true); } catch (x) {} }); }
    EV.forEach(function (e) { try { window.addEventListener(e, kick, { capture: true, passive: true }); } catch (x) {} });
    ctl.stop = function (fade) {
      done = true; detach();
      if (busNode && ch) { var g = busNode.gain, t = ch.ctx.currentTime; g.cancelScheduledValues(t); g.setValueAtTime(Math.max(0.0001, g.value), t); g.linearRampToValueAtTime(0, t + (fade == null ? 0.08 : fade)); }
    };
    ctl.skip = function () { var was = ctl.started; ctl.stop(0.06); if (was || (ch && ch.ctx.state === "running")) S.play("bootSkip"); };
    kick();
    setTimeout(function () { if (!ctl.started) detach(); }, c.end + 200);   // the boot is over; stop waiting for a tap
    return ctl;
  };

  /* ---------- running a sound on a chain ---------- */
  function withChain(ch, vol, fn) {
    var sC = C, sO = O, sNB = NB, sCH = CH;
    C = ch.ctx; NB = ch.noise; CH = ch;
    O = C.createGain(); O.gain.value = vol; O.connect(ch.sfxIn);
    try { return fn(); } catch (e) { if (window.console) console.warn("[CB.sfx]", e); return 0; }
    finally { C = sC; O = sO; NB = sNB; CH = sCH; }
  }
  function whenRunning(ch, fn) {
    if (ch.ctx.state === "running") return fn();
    var asked = Date.now();   // if the context only unlocks later, drop stale requests instead of bursting them all at once
    try { var p = ch.ctx.resume(); if (p && p.then) p.then(function () { if (ch.ctx.state === "running" && Date.now() - asked < 350) fn(); }, function () {}); } catch (e) {}
  }

  S.names = Object.keys(SOUNDS);
  S.has = function (name) { return !!SOUNDS[name]; };
  S.play = function (name, opts) {
    if (S.level === "off" || !SOUNDS[name]) return 0;
    var ch = AU.unlock(); if (!ch) return 0;
    opts = opts || {};
    var vol = (opts.vol == null ? 1 : opts.vol) * (TRIM[name] || 1);
    whenRunning(ch, function () { withChain(ch, vol, function () { SOUNDS[name](ch.ctx.currentTime + 0.01, opts); }); });
    return DUR[name] || 0.3;
  };
  S.cry = function (speciesId, variant, opts) {
    if (S.level === "off") return 0;
    var ch = AU.unlock(); if (!ch) return 0;
    var vol = (opts && opts.vol != null ? opts.vol : 1), d = 0;
    if (ch.ctx.state === "running") d = withChain(ch, vol, function () { return cryImpl(speciesId, variant, ch.ctx.currentTime + 0.01); });
    else whenRunning(ch, function () { withChain(ch, vol, function () { return cryImpl(speciesId, variant, ch.ctx.currentTime + 0.01); }); });
    return d || 0.8;
  };
  S.setLevel = function (l) {
    S.level = AU.LEVELS.sfx[l] !== undefined ? l : "on";
    var ch = AU.peek(); if (ch) ch.sfxLevel.gain.setTargetAtTime(AU.LEVELS.sfx[S.level], ch.ctx.currentTime, 0.02);
    if (S.level === "off") for (var k in loops) S.stopLoop(k);
    return S.level;
  };
  S.unlock = function () { var ch = AU.unlock(); return !!(ch && ch.ctx.state === "running"); };
  var loops = {};
  S.loop = function (name, every) {
    S.stopLoop(name); if (!SOUNDS[name]) return;
    S.play(name); loops[name] = setInterval(function () { S.play(name); }, Math.max(150, (every || 1) * 1000));
  };
  S.stopLoop = function (name) { if (loops[name]) { clearInterval(loops[name]); delete loops[name]; } };

  /* ---------- offline rendering (tests / CHECK.md). what = sfx name | {cry:id, variant} ---------- */
  S._render = function (what, seconds, opts) {
    var sr = (opts && opts.sampleRate) || 44100;
    var oc = new (window.OfflineAudioContext || window.webkitOfflineAudioContext)(1, Math.ceil(sr * seconds), sr);
    var ch = AU.chain(oc); offlineChain = ch;
    var seedSaved = R; R = prng(12345);
    try {
      withChain(ch, typeof what === "string" ? (TRIM[what] || 1) : 1, function () {
        if (typeof what === "string") SOUNDS[what](0.02, (opts && opts.args) || {});
        else if (what.boot) { var bc = bootCues({ short: what.boot === "short" }); scheduleBoot(bc, what.boot === "short", 0.02, what.from || 0); }
        else cryImpl(what.cry, what.variant || 0, 0.02);
      });
    } finally { R = seedSaved; }
    return oc.startRendering();
  };
  S._TRIM = TRIM; S._DUR = DUR; S._LINE_GAIN = LINE_GAIN; S._describe = describe;
  S._cryGroups = function () {   // species grouped by the gain key they share (for tools/tune.js)
    var g = {}; for (var i = 0; i < 150; i++) { var k = String(describe(i).key); (g[k] = g[k] || []).push(i); }
    return Object.keys(g).map(function (k) { return { key: k, ids: g[k] }; });
  }; S._setScrapGain = function (g) { SCRAP_GAIN = g; };

  CB.sfx = S;
})();

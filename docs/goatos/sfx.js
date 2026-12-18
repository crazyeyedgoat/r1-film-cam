/* goat_os sound: every sound is synthesised live with Web Audio (no files).
 * One grimy chain for all of it: voices -> bitcrush (amplitude quantise) -> soft clip -> lo-fi low-pass -> out.
 * Think cheap 90s hardware: relay clicks, servo whine, CRT hum, radio squelch, dial-up chirps.
 *   SFX.play("tick" | "edge" | "open" | "close" | "select" | "plugIn" | "unplug" | "lowBatt" | "talkOn" |
 *            "talkOff" | "reply" | "error" | "boot" | "glitch" | "offline" | "online" | "kuro" | "eject" | "shutter" | "lock" | "unlock")
 *   SFX.level = "on" | "quiet" | "off"
 */
(function () {
  "use strict";
  let ctx = null, out = null, noiseBuf = null;
  const LEVELS = { on: 0.55, quiet: 0.2, off: 0 };
  const S = { level: "on" };

  function curve(fn, n = 2048) { const c = new Float32Array(n); for (let i = 0; i < n; i++) c[i] = fn((i / (n - 1)) * 2 - 1); return c; }

  function init() {
    if (ctx) return ctx.state === "suspended" ? ctx.resume().then(() => true, () => false) : Promise.resolve(true);
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return Promise.resolve(false);
    ctx = new AC();
    out = ctx.createGain(); out.gain.value = LEVELS[S.level];
    const crush = ctx.createWaveShaper(); crush.curve = curve((x) => Math.round(x * 24) / 24);   // ~5-bit steps
    const clip = ctx.createWaveShaper(); clip.curve = curve((x) => Math.tanh(x * 2.2) / Math.tanh(2.2)); clip.oversample = "none";
    const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 5200; lp.Q.value = 0.9;
    const hp = ctx.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 70;       // the r1 speaker can't do bass anyway
    out.connect(crush); crush.connect(clip); clip.connect(lp); lp.connect(hp); hp.connect(ctx.destination);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return ctx.state === "suspended" ? ctx.resume().then(() => true, () => false) : Promise.resolve(true);
  }
  // browsers want a gesture first; the r1 launcher doesn't
  ["pointerdown", "keydown", "touchstart"].forEach((e) => addEventListener(e, () => init(), { capture: true, passive: true }));

  /* ---------- building blocks ---------- */
  function env(g, t, a, peak, d, end = 0.0001) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(end, t + a + d);
  }
  function tone(type, f0, f1, t, a, d, peak = 0.4, dest = out) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t);
    if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + a + d);
    env(g, t, a, peak, d); o.connect(g); g.connect(dest);
    o.start(t); o.stop(t + a + d + 0.05);
    return o;
  }
  function noise(t, a, d, peak, type, f0, f1, q = 1, dest = out) {
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noiseBuf; s.loop = true; s.playbackRate.value = 0.6 + Math.random() * 0.8;
    f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t);
    if (f1 && f1 !== f0) f.frequency.exponentialRampToValueAtTime(f1, t + a + d);
    env(g, t, a, peak, d); s.connect(f); f.connect(g); g.connect(dest);
    s.start(t, Math.random()); s.stop(t + a + d + 0.05);
  }
  // a hum with a slow wobble, for anything powered
  function hum(t, f, dur, peak, rise) {
    const o = ctx.createOscillator(), g = ctx.createGain(), w = ctx.createOscillator(), wg = ctx.createGain();
    o.type = "sawtooth"; o.frequency.setValueAtTime(f, t);
    if (rise) o.frequency.exponentialRampToValueAtTime(f * rise, t + dur);
    w.frequency.value = 7; wg.gain.value = f * 0.02; w.connect(wg); wg.connect(o.frequency);
    const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 900;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + dur * 0.35); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(lp); lp.connect(g); g.connect(out);
    o.start(t); w.start(t); o.stop(t + dur + 0.05); w.stop(t + dur + 0.05);
  }
  const rnd = (a, b) => a + Math.random() * (b - a);

  /* ---------- the sounds ---------- */
  let lastTick = 0;
  const SOUNDS = {
    // wheel notch: a dry relay click with a tiny pitched tick, never the same twice
    tick(t) {
      if (t - lastTick < 0.028) return; lastTick = t;
      noise(t, 0.001, 0.025, 0.35, "bandpass", rnd(2600, 3400), 0, 4);
      tone("square", rnd(1700, 1900), 0, t, 0.001, 0.012, 0.08);
    },
    // ran out of list: dull thunk, like hitting a stop
    edge(t) { tone("triangle", 140, 70, t, 0.002, 0.09, 0.5); noise(t, 0.001, 0.04, 0.25, "lowpass", 600, 0, 1); },
    // opening a card: servo whine up, then a latch
    open(t) {
      tone("sawtooth", 260, 820, t, 0.005, 0.11, 0.13);
      noise(t, 0.003, 0.1, 0.12, "bandpass", 900, 3000, 3);
      noise(t + 0.12, 0.001, 0.03, 0.4, "bandpass", 3200, 0, 5);
    },
    // backing out: the same servo going down, softer latch
    close(t) {
      tone("sawtooth", 700, 230, t, 0.005, 0.1, 0.11);
      noise(t + 0.1, 0.001, 0.03, 0.28, "bandpass", 2200, 0, 5);
    },
    // side-button press: chunky double relay
    select(t) {
      noise(t, 0.001, 0.02, 0.45, "bandpass", 1800, 0, 3);
      noise(t + 0.035, 0.001, 0.025, 0.35, "bandpass", 1300, 0, 3);
      tone("square", 520, 0, t, 0.001, 0.03, 0.08);
    },
    // charger in: sparks, then a rising power hum (god mode)
    plugIn(t) {
      noise(t, 0.001, 0.05, 0.5, "highpass", 3000, 0, 1);
      noise(t + 0.06, 0.001, 0.03, 0.35, "highpass", 4000, 0, 1);
      hum(t + 0.05, 55, 0.9, 0.35, 3.2);
      tone("square", 220, 880, t + 0.1, 0.01, 0.45, 0.07);
      tone("sine", 1320, 0, t + 0.62, 0.005, 0.2, 0.12);
    },
    // charger out: the hum spins down and dies with a pop
    unplug(t) {
      hum(t, 170, 0.75, 0.32, 0.25);
      tone("square", 660, 110, t, 0.01, 0.5, 0.06);
      noise(t + 0.72, 0.001, 0.04, 0.3, "lowpass", 800, 0, 1);
    },
    // battery crossing 25% / 10%: distorted two-tone klaxon
    lowBatt(t) {
      for (let i = 0; i < 2; i++) { tone("square", 440, 0, t + i * 0.22, 0.004, 0.14, 0.16); tone("square", 330, 0, t + i * 0.22 + 0.08, 0.004, 0.1, 0.14); }
    },
    // hold to talk: radio squelch open / close
    talkOn(t) { noise(t, 0.003, 0.09, 0.35, "bandpass", 1500, 2400, 2); tone("sine", 1200, 1600, t, 0.002, 0.05, 0.12); },
    talkOff(t) { tone("sine", 1500, 900, t, 0.002, 0.05, 0.12); noise(t + 0.03, 0.002, 0.18, 0.3, "bandpass", 2200, 700, 2); },
    // claude's reply landing: a short dial-up data burst
    reply(t) {
      for (let i = 0; i < 6; i++) tone("square", rnd(900, 2600), 0, t + i * 0.035, 0.001, 0.025, 0.06);
      tone("sine", 1760, 0, t + 0.23, 0.003, 0.12, 0.1);
    },
    // anything failing: harsh mains buzz
    error(t) { tone("sawtooth", 98, 92, t, 0.004, 0.3, 0.35); tone("square", 104, 0, t, 0.004, 0.3, 0.12); },
    // boot: CRT degauss thunk, then the tube humming up and a ready chirp
    boot(t) {
      tone("sine", 90, 40, t, 0.002, 0.35, 0.7);
      noise(t, 0.002, 0.25, 0.3, "lowpass", 1200, 200, 1);
      hum(t + 0.15, 60, 1.3, 0.2, 1.05);
      noise(t + 0.3, 0.5, 0.6, 0.05, "bandpass", 9000, 0, 8);   // the high whine of an old tube
      tone("square", 660, 0, t + 1.3, 0.002, 0.05, 0.1); tone("square", 990, 0, t + 1.38, 0.002, 0.08, 0.1);
    },
    // cyberpsychosis: a stuttering, broken buffer
    glitch(t) {
      for (let i = 0; i < 9; i++) {
        const s = t + i * rnd(0.018, 0.04);
        if (Math.random() < 0.5) noise(s, 0.001, 0.02, 0.4, "bandpass", rnd(300, 5000), 0, 6);
        else tone("square", rnd(80, 1600), rnd(80, 1600), s, 0.001, 0.02, 0.12);
      }
    },
    offline(t) { tone("sine", 800, 0, t, 0.003, 0.12, 0.12); tone("sine", 400, 0, t + 0.15, 0.003, 0.2, 0.12); noise(t + 0.1, 0.01, 0.3, 0.1, "bandpass", 2000, 400, 2); },
    online(t) { tone("sine", 400, 0, t, 0.003, 0.08, 0.12); tone("sine", 800, 0, t + 0.1, 0.003, 0.14, 0.12); },
    // double click: eject. two clunks and a pneumatic hiss
    eject(t) {
      noise(t, 0.001, 0.03, 0.45, "bandpass", 1100, 0, 3);
      tone("square", 300, 150, t, 0.001, 0.05, 0.1);
      noise(t + 0.06, 0.001, 0.035, 0.4, "bandpass", 800, 0, 3);
      noise(t + 0.08, 0.02, 0.22, 0.18, "highpass", 5000, 2500, 1);
    },
    // triple click: film camera. mirror slap, shutter, motor-drive wind
    shutter(t) {
      noise(t, 0.001, 0.02, 0.55, "bandpass", 2400, 0, 2);
      noise(t + 0.045, 0.001, 0.03, 0.5, "bandpass", 3600, 0, 3);
      for (let i = 0; i < 5; i++) tone("sawtooth", 180 + i * 6, 0, t + 0.12 + i * 0.045, 0.002, 0.035, 0.12);
      noise(t + 0.12, 0.01, 0.22, 0.12, "bandpass", 1400, 1800, 2);
    },
    // lock: the tube collapses to a line and dies
    lock(t) {
      tone("sine", 6000, 300, t, 0.002, 0.3, 0.06);
      noise(t, 0.002, 0.12, 0.2, "bandpass", 3000, 500, 2);
      tone("sine", 110, 45, t + 0.18, 0.002, 0.25, 0.6);
      noise(t + 0.2, 0.001, 0.05, 0.25, "lowpass", 700, 0, 1);
    },
    // wake from lock: a short spark-up
    unlock(t) {
      noise(t, 0.001, 0.04, 0.3, "highpass", 3500, 0, 1);
      tone("square", 220, 660, t + 0.02, 0.005, 0.16, 0.09);
      tone("sine", 990, 0, t + 0.2, 0.003, 0.08, 0.1);
    },
    // kuro's tile: a tiny, slightly broken synth "mrrp"
    kuro(t) { tone("triangle", 520, 880, t, 0.02, 0.12, 0.18); tone("triangle", 880, 620, t + 0.14, 0.01, 0.16, 0.15); },
  };

  S.play = function (name) {
    if (S.level === "off" || !SOUNDS[name]) return;
    init().then((ok) => { if (ok && ctx.state === "running") { try { SOUNDS[name](ctx.currentTime + 0.005); } catch (e) {} } });
  };
  S.setLevel = function (l) { S.level = LEVELS[l] !== undefined ? l : "on"; if (out) out.gain.value = LEVELS[S.level]; };
  window.SFX = S;
})();

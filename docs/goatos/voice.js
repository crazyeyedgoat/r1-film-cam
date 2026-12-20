/* goat_os voice: Scrapwire talks through a busted speaker.
 * The lab on the Pi makes a clean Piper voice (POST /api/tts -> WAV); this adds the grime with Web Audio:
 * slowed tape (lower pitch), chest boost, drive, bitcrush, a radio band, ring-mod rattle and a tin-can slapback.
 *   GoatVoice.play(arrayBuffer, "grit" | "heavy" | "clean") -> Promise (resolves when he stops talking)
 *   GoatVoice.stop()
 *   GoatVoice.chain(ctx, audioBuffer, preset, dest) -> { src, dur }   (also works on an OfflineAudioContext)
 */
(function () {
  "use strict";
  const P = {
    //        tape   drive  crush steps / wet   band (hp, lp)  ring Hz / depth  slap s / fb   hiss
    clean: { rate: 1.00, drive: 0,   steps: 0,  wet: 0,   hp: 80,  lp: 9000, ring: 0,  depth: 0,   slap: 0,     fb: 0,   hiss: 0 },
    grit:  { rate: 0.88, drive: 1.8, steps: 28, wet: .35, hp: 110, lp: 5200, ring: 0,  depth: 0,   slap: 0.022, fb: .18, hiss: .010 },
    heavy: { rate: 0.82, drive: 3.5, steps: 12, wet: .55, hp: 260, lp: 3400, ring: 47, depth: .35, slap: 0.035, fb: .32, hiss: .030 },
  };
  function curve(fn, n = 2048) { const c = new Float32Array(n); for (let i = 0; i < n; i++) c[i] = fn((i / (n - 1)) * 2 - 1); return c; }

  function chain(ctx, buf, name, dest) {
    const p = P[name] || P.grit, t = ctx.currentTime;
    const src = ctx.createBufferSource(); src.buffer = buf; src.playbackRate.value = p.rate;
    const dur = buf.duration / p.rate;
    const hp = ctx.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = p.hp;
    const chest = ctx.createBiquadFilter(); chest.type = "peaking"; chest.frequency.value = 170; chest.Q.value = .9; chest.gain.value = name === "clean" ? 0 : 5;
    src.connect(hp); hp.connect(chest);
    let node = chest;
    if (p.drive) {                                              // soft clip: the cone is tired
      const d = ctx.createWaveShaper(); d.curve = curve((x) => Math.tanh(x * p.drive) / Math.tanh(p.drive)); d.oversample = "2x";
      node.connect(d); node = d;
    }
    const mix = ctx.createGain(); mix.gain.value = name === "clean" ? 1 : .8;
    if (p.steps) {                                              // bitcrush, blended with the dry voice
      const cr = ctx.createWaveShaper(); cr.curve = curve((x) => Math.round(x * p.steps) / p.steps);
      const wet = ctx.createGain(); wet.gain.value = p.wet; const dry = ctx.createGain(); dry.gain.value = 1 - p.wet;
      node.connect(cr); cr.connect(wet); wet.connect(mix); node.connect(dry); dry.connect(mix);
    } else node.connect(mix);
    node = mix;
    if (p.ring) {                                               // ring-mod rattle: loose wiring
      const rg = ctx.createGain(); rg.gain.value = 1 - p.depth;
      const o = ctx.createOscillator(); o.frequency.value = p.ring; const og = ctx.createGain(); og.gain.value = p.depth;
      o.connect(og); og.connect(rg.gain); o.start(t); o.stop(t + dur + .3);
      node.connect(rg); node = rg;
    }
    const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = p.lp; lp.Q.value = .8;
    node.connect(lp); node = lp;
    const out = ctx.createGain(); out.gain.value = .95;
    node.connect(out);
    if (p.slap) {                                               // tin-can slapback off the chassis
      const dl = ctx.createDelay(.2); dl.delayTime.value = p.slap; const fb = ctx.createGain(); fb.gain.value = p.fb;
      const sl = ctx.createGain(); sl.gain.value = .35;
      node.connect(dl); dl.connect(fb); fb.connect(dl); dl.connect(sl); sl.connect(out);
    }
    if (p.hiss) {                                               // line noise under the voice
      const nb = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate), d = nb.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (Math.random() < .002 ? 6 : 1);   // with the odd crackle
      const ns = ctx.createBufferSource(); ns.buffer = nb; ns.loop = true;
      const nf = ctx.createBiquadFilter(); nf.type = "bandpass"; nf.frequency.value = 2500; nf.Q.value = .5;
      const ng = ctx.createGain(); ng.gain.value = p.hiss;
      ns.connect(nf); nf.connect(ng); ng.connect(out); ns.start(t); ns.stop(t + dur + .3);
    }
    out.connect(dest);
    src.start(t);
    return { src, dur };
  }

  let ctx = null, live = null;
  function stop() { if (live) { try { live.src.onended = null; live.src.stop(); } catch (e) {} const r = live.done; live = null; r(); } }
  async function play(arrayBuffer, name) {
    stop();
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!ctx) ctx = new AC();
    if (ctx.state === "suspended") await ctx.resume();
    const buf = await ctx.decodeAudioData(arrayBuffer);
    return new Promise((res) => {
      const c = chain(ctx, buf, name, ctx.destination);
      live = { src: c.src, done: res };
      c.src.onended = () => { if (live && live.src === c.src) { live = null; res(); } };
    });
  }
  window.GoatVoice = { play, stop, chain, presets: Object.keys(P) };
})();

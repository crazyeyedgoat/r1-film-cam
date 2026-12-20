/* CODEBEASTZ — ui/phone.js (owner: GUI)
 * PHONE EDITION (DESIGN §8): only active when CB.platform.kind is 'app' or 'web'. In 'g1' mode this file does nothing,
 * so the G1 stays exactly as it was.
 *  - handheld shell (ART: CB.art.shellLayout / drawShell) on a full-viewport canvas, the 240x320 game screen placed in its hole
 *  - shell input → the same router as goat.input: dial swipe = wheel, A = press, B = back (long-press B = hold), SCAN trigger
 *  - boot (ART drawBoot + SOUND CB.sfx.boot / bootHaptics), tap to skip, then the loading screen
 *  - haptics on key moments, iPhone "Add to Home Screen" hint, landscape → "turn it upright"
 */
(function () {
  'use strict';
  var CB = window.CB = window.CB || {};
  var U = CB.ui = CB.ui || {};

  // ---------------- platform (CODE ships CB.platform; this is only a stand-in until/unless it's there) ----------------
  function detectKind() {
    var q = new URLSearchParams(location.search).get('platform');
    if (q === 'g1' || q === 'app' || q === 'web') return q;
    if (window.GoatNative) return 'g1';
    if (window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform()) return 'app';
    return 'web';
  }
  if (!CB.platform) {
    var isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    CB.platform = {
      kind: detectKind(), stub: true,
      haptic: function (ms) { try { if (navigator.vibrate) navigator.vibrate(ms || 12); } catch (e) { } },
      installHint: function () { return isIOS && !(navigator.standalone || (window.matchMedia && matchMedia('(display-mode: standalone)').matches)) ? 'ios' : null; }
    };
  }
  var P = CB.platform;
  U.mode = function () { return (P && P.kind) || 'web'; };
  U.isPhone = function () { var k = U.mode(); return k === 'app' || k === 'web'; };

  // ---------------- haptics (phone only) ----------------
  // sfx name → SOUND haptic name. Called from CB.ui.snd.sfx, so every action that has a sound gets a buzz where it matters.
  var HAP = { select: 'tap', tick: 'tick', back: 'tap', error: 'error', scanBeep: 'scan', scanFail: 'error', encounter: 'encounter',
    eggCrack: 'crack', hatch: 'hatch', capture: 'capture', captureShake: 'tick', captureFail: 'error', crit: 'crit', hitPower: 'hit', hitTech: 'hit',
    hitMagic: 'hit', faint: 'faint', levelUp: 'levelUp', evolve: 'evolve', mega: 'mega', megaShard: 'megaShard', victory: 'victory',
    defeat: 'error', holoShine: 'holo', dissolve: 'dissolve', trainPerfect: 'levelUp', breed: 'hatch' };
  var VIB = { tap: 8, tick: 4, error: [30, 40, 30], scan: 20, encounter: [40, 30, 80], crack: 25, hatch: [30, 30, 120], capture: [20, 40, 60],
    crit: [15, 20, 40], hit: 14, faint: 60, levelUp: [20, 30, 20, 30, 60], evolve: [40, 60, 40, 60, 160], mega: [80, 60, 80, 60, 300],
    megaShard: [20, 30, 120], victory: [30, 40, 90], holo: [10, 20, 10, 20, 10], dissolve: 40, boot: 30 };
  // browsers refuse vibrate() before the first touch (and log an error), so wait for one
  var gestured = false;
  ['pointerdown', 'touchstart', 'keydown'].forEach(function (ev) { window.addEventListener(ev, function () { gestured = true; }, { capture: true, passive: true }); });
  U.gestured = function () { return gestured; };
  // POCKET (G1): goat_os's GoatNative.vibrate(json [[atMs, durMs, strength], ...]) schedules a pattern natively
  function pocketVibrate(list) { try { var N = window.GoatNative; if (N && typeof N.vibrate === 'function' && list && list.length) N.vibrate(JSON.stringify(list)); } catch (e) { } }
  U.pocketVibrate = pocketVibrate;
  var POCKET_QUIET = ['tick', 'select', 'back', 'captureShake'];      // the wheel and side button already click: don't buzz on every notch
  U.haptic = function (name) {
    if (U.mode() === 'g1') {
      if (!name || POCKET_QUIET.indexOf(name) >= 0 || (U.snd && U.snd.level && U.snd.level() === 'off')) return;
      try { var pp = CB.sfx && CB.sfx.haptic ? CB.sfx.haptic(name) : null; if (pp && pp.length) pocketVibrate(pp); } catch (e) { }
      return;
    }
    if (!gestured || !U.isPhone() || !name || U.snd && U.snd.level && U.snd.level() === 'off') return;
    try {
      if (P.vibrateSupported === false) return;
      var pat = CB.sfx && CB.sfx.haptic ? CB.sfx.haptic(name) : null;          // SOUND's pattern [[atMs, durMs, strength], ...] or null
      if (pat && pat.length) { playPulses(pat, 0); return; }
      if (P.haptic) P.haptic(VIB[name] || 10);
    } catch (e) { }
  };
  // SOUND names its haptics after the sfx; fall back to our own map for the rest
  var SOUND_HAP = ['tick', 'select', 'back', 'error', 'hit', 'hitMagic', 'hitTech', 'hitPower', 'crit', 'miss', 'faint', 'encounter', 'scanBeep', 'captureShake',
    'capture', 'captureFail', 'eggCrack', 'hatch', 'levelUp', 'evolve', 'mega', 'victory', 'defeat', 'megaShard'];
  U.hapticFor = function (sfx) { if (SOUND_HAP.indexOf(sfx) >= 0 && CB.sfx && CB.sfx.haptic) U.haptic(sfx); else if (HAP[sfx]) U.haptic(HAP[sfx]); };
  // pulses [[atMs, durMs, strength], ...] relative to now (skip ones already past `since` ms)
  function playPulses(pat, since) {
    pat.forEach(function (q) {
      var at = q[0] - (since || 0); if (at < -20) return;
      setTimeout(function () { try { P.haptic(q[2] != null && q[2] >= 0.7 ? 'heavy' : q[2] != null && q[2] < 0.35 ? Math.max(6, q[1] | 0) : Math.max(8, q[1] | 0)); } catch (e) { } }, Math.max(0, at));
    });
  }
  U.playPulses = playPulses;

  // ---------------- boot + loading (full screen) ----------------
  var BOOT_KEY = 'codebeastz:booted';
  // shared by the phone edition and the POCKET version (G1). Pocket: the side button press skips (via U.bootHook),
  // haptics go to goat_os natively (GoatNative.vibrate), drawn at device pixels on the 480x640 panel.
  U.phoneBoot = function (done) {
    var pocketMode = U.mode() === 'g1';
    var first = !localStorage.getItem(BOOT_KEY), short = !first;
    var lens = (CB.art && CB.art.BOOT_LEN) || { long: 7000, short: 3000 }, len = short ? lens.short : lens.long;
    var cv = document.createElement('canvas'); cv.id = 'bootcv'; document.body.appendChild(cv);
    var g = cv.getContext('2d'), dpr = Math.min(3, window.devicePixelRatio || 1), W = 0, H = 0;
    function size() { W = window.innerWidth; H = window.innerHeight; cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    size(); window.addEventListener('resize', size);
    var t0 = performance.now(), phase = 'boot', loadT = 0, ended = false, cueI = 0, bs = null, needTap = false;
    var cues = (CB.art && CB.art.BOOT_CUES && CB.art.BOOT_CUES[short ? 'short' : 'long']) || [];
    if (!Array.isArray(cues)) cues = Object.keys(cues).map(function (k) { return { t: cues[k], name: k }; }).sort(function (a, b) { return a.t - b.t; });
    // SOUND: starts now if audio is allowed, else waits silently and joins in sync on the first touch
    try { if (CB.sfx && CB.sfx.boot) bs = CB.sfx.boot({ short: short, startedAt: t0 }); } catch (e) { console.warn('[boot sfx]', e.message); }
    needTap = !!(bs && bs.started === false);           // locked: the first tap brings the sound in, the next one skips
    var pulses = null; try { pulses = CB.sfx && CB.sfx.bootHaptics ? CB.sfx.bootHaptics({ short: short }) : null; } catch (e) { }
    var pulsed = false;
    function pulseNow() {
      if (pulsed || !pulses) return;
      if (pocketMode) { pulsed = true; pocketVibrate(pulses); return; }        // goat_os schedules the whole list natively
      if (P.vibrateSupported === false || !gestured) return; pulsed = true; playPulses(pulses, performance.now() - t0);
    }
    pulseNow();
    function skip() {
      if (phase !== 'boot') return;
      phase = 'load'; loadT = performance.now();
      try { if (bs && bs.skip) bs.skip(); } catch (e) { }
      try { if (CB.music && CB.music.play) CB.music.play('loading'); } catch (e) { }
    }
    function onTap(e) {
      if (e && e.preventDefault) e.preventDefault();
      gestured = true;
      if (needTap) { needTap = false; try { CB.sfx && CB.sfx.unlock && CB.sfx.unlock(); } catch (er) { } pulseNow(); return; }
      skip();
    }
    cv.addEventListener('pointerdown', onTap);
    // pocket: the side button (goat.input 'press') skips; wheel/hold do nothing during the intro
    U.bootHook = function (kind) { if (kind === 'press' || kind === 'tap') onTap(null); };
    // warm the sprite cache while the loading bar runs
    var warm = (U.G && U.G.paradeIds ? U.G.paradeIds() : []).slice(0, 40), wi = 0;
    function frame(ts) {
      if (ended) return;
      var t = ts - t0;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (phase === 'boot') {
        var playing = true;
        try { playing = CB.art && CB.art.drawBoot ? CB.art.drawBoot(g, t, { w: W, h: H, short: short, hint: !pocketMode }) !== false : stubBoot(g, t, W, H, len); } catch (e) { console.warn('[boot]', e.message); playing = false; }
        if (!pulses && !pocketMode) while (cueI < cues.length && cues[cueI].t <= t) { U.haptic('tick'); cueI++; }
        if (pocketMode && t > 900) { g.globalAlpha = 0.55 + 0.25 * Math.sin(t / 300); g.fillStyle = '#3fa868'; g.font = '14px VT323, monospace'; g.textAlign = 'center'; g.textBaseline = 'bottom'; g.fillText(needTap ? 'press for sound · press again to skip' : 'press to skip', W / 2, H - 6); g.globalAlpha = 1; }
        else if (needTap && t > 600) { g.fillStyle = 'rgba(0,0,0,0.6)'; g.fillRect(0, H - 44, W, 30); g.fillStyle = (t / 500 | 0) % 2 ? '#7dffa0' : '#3fa868'; g.font = '18px VT323, monospace'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('tap for sound · tap again to skip', W / 2, H - 29); }
        if (!playing || t > len + 400) skip();
      } else {
        var lt = ts - loadT, p = Math.min(1, lt / 900);
        for (var k = 0; k < 4 && wi < warm.length; k++, wi++) { try { CB.art && CB.art.getSprite && CB.art.getSprite(warm[wi], 'normal', 0); } catch (e) { } }
        p = Math.min(p, warm.length ? (wi / warm.length) * 0.5 + 0.5 : 1);
        try { if (CB.art && CB.art.drawLoading) CB.art.drawLoading(g, lt, p, W, H); else stubLoading(g, lt, p, W, H); } catch (e) { stubLoading(g, lt, p, W, H); }
        if (p >= 1 && lt > 900) { finish(); return; }
      }
      requestAnimationFrame(frame);
    }
    function finish() {
      ended = true; U.bootHook = null; localStorage.setItem(BOOT_KEY, '1');
      cv.style.transition = 'opacity 0.25s'; cv.style.opacity = '0';
      setTimeout(function () { cv.remove(); window.removeEventListener('resize', size); }, 260);
      U.bootDone = true;
      done && done();
      try { if (CB.music && CB.music.play) CB.music.play('title'); } catch (e) { }
    }
    U.bootInfo = function () { return { phase: phase, first: first, len: len, needTap: needTap, t: performance.now() - t0 }; };
    requestAnimationFrame(frame);
  };
  function stubBoot(g, t, W, H, len) {
    g.fillStyle = '#030504'; g.fillRect(0, 0, W, H);
    g.font = '18px VT323, monospace'; g.textAlign = 'left'; g.textBaseline = 'top';
    var lines = ['goat_os // boot', 'goat_os // mounting /dev/barcode', 'goat_os // spawning ' + U.title().toLowerCase() + '.exe'];
    for (var i = 0; i < lines.length; i++) { var n = Math.floor((t - i * 350) / 25); if (n > 0) { g.fillStyle = '#3fa868'; g.fillText(lines[i].slice(0, n), 16, 40 + i * 22); } }
    if (t > 1500) {
      var a = Math.min(1, (t - 1500) / 600);
      g.globalAlpha = a; g.textAlign = 'center';
      g.fillStyle = '#7dffa0'; g.font = Math.round(Math.min(W / 6.5, 64)) + 'px VT323, monospace'; g.fillText(U.title().toUpperCase(), W / 2, H * 0.42);
      g.fillStyle = '#e07a2a'; g.font = '20px VT323, monospace'; g.fillText('scan. hatch. fight. breed.', W / 2, H * 0.42 + Math.min(W / 6.5, 64) + 6);
      var ly = H * 0.42 - 20 + ((t / 4) % 120); g.fillStyle = 'rgba(255,74,87,0.7)'; g.fillRect(W * 0.15, ly, W * 0.7, 2);
      g.globalAlpha = 1;
    }
    return t < len;
  }
  function stubLoading(g, t, p, W, H) {
    g.fillStyle = '#030504'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#3fa868'; g.font = '18px VT323, monospace'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('loading beasts...', W / 2, H / 2 - 24);
    g.strokeStyle = '#1f5a3a'; g.strokeRect(W * 0.2, H / 2, W * 0.6, 10);
    g.fillStyle = '#7dffa0'; g.fillRect(W * 0.2 + 2, H / 2 + 2, (W * 0.6 - 4) * p, 6);
  }


  if (!U.isPhone()) return;           // ======== everything below is phone-only ========

  document.documentElement.classList.add('phone', 'mode-' + U.mode());

  // ---------------- safe area ----------------
  var probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;left:0;top:0;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)';
  function safe() {
    if (!probe.parentNode) document.body.appendChild(probe);
    var cs = getComputedStyle(probe);
    return { t: parseFloat(cs.paddingTop) || 0, r: parseFloat(cs.paddingRight) || 0, b: parseFloat(cs.paddingBottom) || 0, l: parseFloat(cs.paddingLeft) || 0 };
  }

  // ---------------- shell geometry (ART's, or a stand-in) ----------------
  function stubLayout(w, h) {
    var pad = Math.round(w * 0.035), bez = Math.round(w * 0.045);
    var maxW = w - 2 * (pad + bez), maxH = h * 0.6 - 2 * bez;
    var sw = Math.min(maxW, maxH * 0.75), si = Math.floor(sw / 240);
    if (si >= 1 && si * 240 / sw >= 0.92) sw = si * 240;
    var sh = sw * 4 / 3, sx = (w - sw) / 2, sy = pad + bez + Math.round(w * 0.03);
    var y0 = sy + sh + bez + pad, ah = h - y0 - pad;
    var r = Math.max(34, Math.min(ah * 0.36, w * 0.2));
    return {
      screen: { x: sx, y: sy, w: sw, h: sh, scale: sw / 240 },
      scan: { x: w * 0.3, y: y0 + ah * 0.04, w: w * 0.4, h: Math.max(30, ah * 0.13) },
      dial: { x: w * 0.27, y: y0 + ah * 0.58, r: r },
      a: { x: w * 0.79, y: y0 + ah * 0.45, r: r * 0.52 },
      b: { x: w * 0.6, y: y0 + ah * 0.72, r: r * 0.4 },
      led: { x: sx + 8, y: sy - bez * 0.55 }
    };
  }
  function rr(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
  function stubShell(g, w, h, st) {
    var L = stubLayout(w, h);
    var gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, '#1a201b'); gr.addColorStop(1, '#0b0f0c');
    g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
    rr(g, 4, 4, w - 8, h - 8, 28); g.fillStyle = gr; g.fill();
    g.strokeStyle = '#2c3a2f'; g.lineWidth = 2; g.stroke();
    var s = L.screen, bz = 12;
    rr(g, s.x - bz, s.y - bz - 10, s.w + 2 * bz, s.h + 2 * bz + 10, 14); g.fillStyle = '#050706'; g.fill(); g.strokeStyle = '#1f5a3a'; g.stroke();
    g.fillStyle = '#3fa868'; g.font = '13px VT323, monospace'; g.textAlign = 'right'; g.textBaseline = 'middle';
    g.fillText(U.title().toUpperCase() + ' // goat_os', s.x + s.w, s.y - bz - 1);
    g.fillStyle = st.led === 'red' ? '#ff4a57' : st.led === 'amber' ? '#ffae5a' : '#7dffa0'; g.beginPath(); g.arc(L.led.x, L.led.y, 3, 0, 7); g.fill();
    var sc = L.scan; rr(g, sc.x, sc.y + (st.scan ? 2 : 0), sc.w, sc.h, sc.h / 2); g.fillStyle = st.scan ? '#7a0d18' : '#a3121f'; g.fill();
    g.fillStyle = '#ffd6d9'; g.font = Math.round(sc.h * 0.6) + 'px VT323, monospace'; g.textAlign = 'center'; g.fillText('SCAN', sc.x + sc.w / 2, sc.y + sc.h / 2 + (st.scan ? 2 : 0));
    var d = L.dial; g.fillStyle = '#060807'; g.beginPath(); g.arc(d.x, d.y, d.r + 6, 0, 7); g.fill();
    g.fillStyle = '#222b24'; g.beginPath(); g.arc(d.x, d.y, d.r, 0, 7); g.fill();
    g.strokeStyle = '#3c4a3f'; g.lineWidth = 3;
    for (var i = 0; i < 18; i++) { var a = i / 18 * Math.PI * 2 + (st.dial || 0) / d.r; g.beginPath(); g.moveTo(d.x + Math.cos(a) * d.r * 0.62, d.y + Math.sin(a) * d.r * 0.62); g.lineTo(d.x + Math.cos(a) * d.r * 0.95, d.y + Math.sin(a) * d.r * 0.95); g.stroke(); }
    g.fillStyle = '#3fa868'; g.font = '12px VT323, monospace'; g.fillText('▲', d.x, d.y - d.r * 0.3); g.fillText('▼', d.x, d.y + d.r * 0.3);
    [['a', '#d11a2a', 'A'], ['b', '#2a332c', 'B']].forEach(function (k) {
      var c = L[k[0]], down = st[k[0]];
      g.fillStyle = '#050706'; g.beginPath(); g.arc(c.x, c.y + 3, c.r + 3, 0, 7); g.fill();
      g.fillStyle = k[1]; g.beginPath(); g.arc(c.x, c.y + (down ? 3 : 0), c.r, 0, 7); g.fill();
      g.fillStyle = '#e8e2d0'; g.font = Math.round(c.r * 0.9) + 'px VT323, monospace'; g.fillText(k[2], c.x, c.y + (down ? 3 : 0));
    });
  }
  function layoutFor(w, h) { try { if (CB.art && CB.art.shellLayout) return CB.art.shellLayout(w, h, Math.min(3, window.devicePixelRatio || 1)); } catch (e) { console.warn('[shell]', e.message); } return stubLayout(w, h); }
  function drawShell(g, w, h, st) {
    try { if (CB.art && CB.art.drawShell) { CB.art.drawShell(g, w, h, st, L); return; } } catch (e) { console.warn('[shell]', e.message); }
    stubShell(g, w, h, st);
  }

  // ---------------- shell canvas + layout ----------------
  var shell, sg, box = { x: 0, y: 0, w: 360, h: 640 }, L = null, st = { t: 0, dial: 0, a: false, b: false, scan: false, led: 'green' }, dirty = true;
  U.shellState = st;
  function computeBox(vw, vh) {
    var s = safe(), aw = vw - s.l - s.r, ah = vh - s.t - s.b;
    var w = Math.min(aw, ah * 0.62, 560), h = Math.min(ah, w / 0.46);       // portrait handheld proportions; tablets/desktop: centred
    return { x: s.l + (aw - w) / 2, y: s.t + (ah - h) / 2, w: w, h: h };
  }
  U.phoneRect = function (vw, vh) {
    box = computeBox(vw, vh);
    L = layoutFor(box.w, box.h);
    if (shell) {
      var dpr = Math.min(3, window.devicePixelRatio || 1);
      shell.style.left = box.x + 'px'; shell.style.top = box.y + 'px'; shell.style.width = box.w + 'px'; shell.style.height = box.h + 'px';
      shell.width = Math.round(box.w * dpr); shell.height = Math.round(box.h * dpr); shell._dpr = dpr; dirty = true;
    }
    return { x: box.x + L.screen.x, y: box.y + L.screen.y, w: L.screen.w, h: L.screen.h };
  };
  function render() {
    if (!shell) return;
    var d = shell._dpr || 1;
    sg.setTransform(d, 0, 0, d, 0, 0);
    sg.clearRect(0, 0, box.w, box.h);
    st.t = U.now || 0;
    drawShell(sg, box.w, box.h, st);
    dirty = false;
  }
  var lastDraw = 0;
  function tick(ts) {
    requestAnimationFrame(tick);
    var anim = st.a || st.b || st.scan || dialVel !== 0;
    if (dirty || anim || ts - lastDraw > 120) { lastDraw = ts; render(); }       // ~8 fps idle (LED/grime), full rate while touched
    if (dialVel) { st.dial += dialVel; dialVel *= 0.8; if (Math.abs(dialVel) < 0.2) dialVel = 0; }
  }

  // ---------------- shell input ----------------
  var ptr = null, bT = 0, bHeld = false, dialVel = 0, DIAL_STEP = 22;
  function hit(x, y) {
    if (!L) return null;
    function inC(c, k) { var dx = x - c.x, dy = y - c.y; return dx * dx + dy * dy <= Math.pow(c.r * (k || 1.25), 2); }
    var s = L.scan;
    if (x >= s.x - 6 && x <= s.x + s.w + 6 && y >= s.y - 6 && y <= s.y + s.h + 6) return 'scan';
    if (inC(L.a)) return 'a';
    if (inC(L.b)) return 'b';
    var d = L.dial;
    if (d.w != null) { if (x >= d.x - 14 && x <= d.x + d.w + 14 && y >= d.y - 10 && y <= d.y + d.h + 10) return 'dial'; }
    else if (inC(d, 1.15)) return 'dial';
    return null;
  }
  function local(e) { var r = shell.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
  function input(kind, arg) { U.input(kind, arg, 'shell'); }
  function down(e) {
    var p = local(e), w = hit(p.x, p.y);
    if (!w) return;
    e.preventDefault();
    try { shell.setPointerCapture(e.pointerId); } catch (er) { }
    ptr = { id: e.pointerId, w: w, y0: p.y, ly: p.y, moved: 0 };
    if (w === 'a') { st.a = true; U.haptic('tap'); }
    else if (w === 'scan') { st.scan = true; U.haptic('tap'); }
    else if (w === 'b') {
      st.b = true; bHeld = false; U.haptic('tap');
      clearTimeout(bT); bT = setTimeout(function () { if (ptr && ptr.w === 'b') { bHeld = true; U.haptic('tick'); input('holdStart'); } }, 380);
    }
    dirty = true;
  }
  function move(e) {
    if (!ptr || ptr.id !== e.pointerId || ptr.w !== 'dial') return;
    var p = local(e), dy = p.y - ptr.ly;
    ptr.moved = Math.max(ptr.moved, Math.abs(p.y - ptr.y0));
    st.dial += dy * 1.4; dirty = true;
    while (Math.abs(p.y - ptr.ly) >= DIAL_STEP) {
      var dir = p.y > ptr.ly ? 1 : -1;            // drag down = wheel down (+1)
      ptr.ly += dir * DIAL_STEP; input('wheel', dir); U.haptic('tick');
    }
  }
  function up(e) {
    if (!ptr || ptr.id !== e.pointerId) return;
    var w = ptr.w, p = local(e);
    if (w === 'a') { st.a = false; if (hit(p.x, p.y) === 'a') input('press'); }
    else if (w === 'scan') { st.scan = false; if (hit(p.x, p.y) === 'scan') U.scanButton(); }
    else if (w === 'b') { st.b = false; clearTimeout(bT); if (bHeld) input('holdEnd'); else { input('holdStart'); input('holdEnd'); } }
    else if (w === 'dial' && ptr.moved < 6) { var dir = p.y < (L.dial.h != null ? L.dial.y + L.dial.h / 2 : L.dial.y) ? -1 : 1; input('wheel', dir); dialVel = dir * 6; U.haptic('tick'); }
    ptr = null; dirty = true;
  }

  // SCAN trigger: straight to the scanner from anywhere calm; on the scan screen it fires the scanner itself
  var CALM = ['home', 'team', 'box', 'mon', 'bag', 'dex', 'options', 'arena', 'train', 'breed', 'moves'];
  U.scanButton = function () {
    var c = U.cur(); if (!c) return;
    if (c.s.onScan) { c.s.onScan(); return; }
    var stt = U.G && U.G.state(), started = stt && stt.team && stt.team.length;
    if (c.name === 'intro') { U.snd.sfx('select'); U.go('scan', { mode: 'first' }); return; }
    if (started && CALM.indexOf(c.name) >= 0) { U.snd.sfx('scanStart'); U.go('scan', {}); return; }
    if (c.name === 'title') { U.input('press', 0, 'shell'); return; }
    U.snd.sfx('error'); st.led = 'red'; dirty = true; setTimeout(function () { st.led = 'green'; dirty = true; }, 400);
  };

  // ---------------- install hint (iPhone web) ----------------
  U.maybeInstallHint = function () {
    try {
      if (localStorage.getItem('codebeastz:installHint')) return;
      var h = P.installHint ? P.installHint() : null;
      if (!h || h.show === false) return;
      localStorage.setItem('codebeastz:installHint', '1');
      var txt = h.text || (typeof h === 'string' && h.length > 8 ? h : 'tap Share, then "Add to Home Screen" to play full screen and offline');
      U.push('msg', { title: 'install', text: txt, then: function () { try { P.dismissInstallHint && P.dismissInstallHint(); if (h.prompt) h.prompt(); } catch (e) { } } });
    } catch (e) { }
  };

  // ---------------- setup ----------------
  U.phoneInit = function () {
    shell = document.createElement('canvas'); shell.id = 'shell';
    document.body.insertBefore(shell, document.getElementById('stage'));
    sg = shell.getContext('2d');
    shell.addEventListener('pointerdown', down);
    shell.addEventListener('pointermove', move);
    shell.addEventListener('pointerup', up);
    shell.addEventListener('pointercancel', up);
    var rot = document.createElement('div'); rot.id = 'rotate'; rot.textContent = 'turn it upright'; document.body.appendChild(rot);
    // no pinch / double-tap zoom / bounce
    ['gesturestart', 'gesturechange', 'dblclick'].forEach(function (ev) { document.addEventListener(ev, function (e) { e.preventDefault(); }, { passive: false }); });
    document.addEventListener('touchmove', function (e) { e.preventDefault(); }, { passive: false });
    // Android app: the system back gesture = B (back); on the title it leaves the app
    if (P.onBack) P.onBack(function () { if (U.curName() === 'title') return false; input('holdStart'); input('holdEnd'); return true; });
    U.fit();
    requestAnimationFrame(tick);
  };
  U.shellLayout = function () { return { box: box, L: L }; };
})();

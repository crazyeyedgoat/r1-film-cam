/* CODEBEASTZ — ui/core.js (owner: GUI)
 * Canvas, fit-to-window, 30 fps loop, screen manager, input router, draw helpers.
 *
 * Logical canvas is 240x320. The backing store is 240*RES x 320*RES (RES=2 on the G1 → 480x640, 1:1 with
 * the panel at DPR 1.25), and the context is pre-scaled by RES, so everything draws in logical px while
 * text renders at native resolution.
 *
 * Screens:  CB.ui.screen('name', { music, enter(args), exit(), update(dt), draw(g, t), input(kind, arg) })
 *   kind = 'wheel' (arg ±1) | 'press' | 'holdStart' | 'holdEnd' | 'tap' (arg {x, y} logical) | 'back'
 *   CB.ui.go(name, args)      replace the current screen (with a short wipe)
 *   CB.ui.push(name, args)    open a modal on top;  CB.ui.pop(result) closes it → previous screen's resume(result)
 */
(function () {
  'use strict';
  var CB = window.CB = window.CB || {};
  var U = CB.ui = CB.ui || {};
  var W = U.W = 240, H = U.H = 320;

  // ---- palette (goat_os) ----
  var C = U.C = {
    bg: '#030504', bg2: '#08100b', bg3: '#0d1a12',
    g: '#7dffa0', g2: '#3fa868', g3: '#1f5a3a', g4: '#0f2a1c',
    red: '#d11a2a', red2: '#ff4a57', rust: '#e07a2a', rust2: '#ffae5a',
    bone: '#e8e2d0', teal: '#5aa0b0', cyan: '#5ff4ff', magenta: '#ff4fd8',
    yellow: '#ffd23a', dim: '#5d6e63', ink: '#000000',
    magic: '#b77dff', tech: '#5ff4ff', power: '#ff8a3a',
    tribe: ['#e07a2a', '#9be34a', '#5ff4ff']
  };
  U.FONT = 'VT323, "Share Tech Mono", monospace';
  U.title = function () { return (CB.TITLE || 'CODEBEASTZ'); };          // the game's name lives in ONE constant (CB.TITLE)

  // ---- DOM ----
  var stage, cv, g, video, RES = 2;
  U.init = function () {
    stage = document.getElementById('stage');
    cv = document.getElementById('cv');
    video = document.getElementById('cam');
    g = U.g = cv.getContext('2d', { alpha: true });
    fit();
    window.addEventListener('resize', fit);
    bindInputs();
    requestAnimationFrame(loop);
  };

  function fit() {
    var vw = window.innerWidth || W, vh = window.innerHeight || H;
    var sc = Math.min(vw / W, vh / H);
    var cw = Math.floor(W * sc), ch = Math.floor(H * sc);
    var pr = U.phoneRect ? U.phoneRect(vw, vh) : null;          // phone edition: the shell decides where the screen goes
    if (pr) { cw = Math.round(pr.w); ch = Math.round(pr.h); sc = cw / W; stage.style.left = Math.round(pr.x) + 'px'; stage.style.top = Math.round(pr.y) + 'px'; }
    else { stage.style.left = Math.floor((vw - cw) / 2) + 'px'; stage.style.top = Math.floor((vh - ch) / 2) + 'px'; }
    stage.style.width = cw + 'px'; stage.style.height = ch + 'px';
    U.scale = sc;
    var dpr = window.devicePixelRatio || 1;
    var res = Math.max(2, Math.min(4, pr ? Math.ceil(cw * dpr / W - 0.05) : Math.round(cw * dpr / W)));
    if (pr) cv.style.imageRendering = Math.abs(cw * dpr - W * res) < 1 ? 'pixelated' : 'auto';   // exact → pixels; downscale → smooth
    if (res !== RES || cv.width !== W * res) { RES = res; cv.width = W * RES; cv.height = H * RES; overlay = null; }
    U.RES = RES;
  }
  // scanlines + vignette, pre-rendered once per resolution
  var overlay = null;
  function buildOverlay() {
    overlay = document.createElement('canvas'); overlay.width = W * RES; overlay.height = H * RES;
    var o = overlay.getContext('2d');
    o.fillStyle = 'rgba(0,0,0,0.22)';
    for (var y = 0; y < H * RES; y += RES) o.fillRect(0, y + RES - Math.max(1, RES >> 1), W * RES, Math.max(1, RES >> 1));
    var vg = o.createRadialGradient(W * RES / 2, H * RES / 2, H * RES * 0.35, W * RES / 2, H * RES / 2, H * RES * 0.75);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.45)');
    o.fillStyle = vg; o.fillRect(0, 0, W * RES, H * RES);
  }
  U.fit = fit;

  // ---- screens ----
  var screens = U.screens = {};
  var stack = [];           // [{name, s}]
  var trans = null;         // {t, dur, phase, next}
  U.screen = function (name, def) { def.name = name; screens[name] = def; return def; };
  U.busy = function () { return !!trans; };
  U.cur = function () { return stack.length ? stack[stack.length - 1] : null; };
  U.curName = function () { var c = U.cur(); return c ? c.name : ''; };
  function enter(name, args) {
    var s = screens[name];
    if (!s) { console.warn('no screen', name); return; }
    stack.push({ name: name, s: s });
    s.t = 0;
    if (s.enter) s.enter(args || {});
    if (s.music !== undefined && U.snd) U.snd.music(typeof s.music === 'function' ? s.music(args || {}) : s.music);
  }
  U.go = function (name, args, opt) {
    opt = opt || {};
    var lv = U.cur(); if (lv && lv.s.leave) { try { lv.s.leave(); } catch (e) { console.error(e); } }
    if (opt.instant || !stack.length) { swap(name, args); return; }
    trans = { t: 0, dur: opt.dur || 140, phase: 0, name: name, args: args };
  };
  function swap(name, args) {
    fx.toast = null;                                  // toasts belong to the screen that raised them
    while (stack.length) { var o = stack.pop(); if (o.s.exit) o.s.exit(); }
    enter(name, args);
  }
  U.push = function (name, args) { enter(name, args); };
  U.pop = function (result) {
    var o = stack.pop(); if (o && o.s.exit) o.s.exit();
    var c = U.cur();
    if (c) {
      if (c.s.music !== undefined && U.snd) U.snd.music(typeof c.s.music === 'function' ? c.s.music({}) : c.s.music);
      if (c.s.resume) c.s.resume(result);
    }
  };

  // ---- effects ----
  var fx = { shake: 0, shakeT: 0, flash: null, toast: null, timers: [] };
  U.shake = function (mag, ms) { fx.shake = Math.max(fx.shake, mag || 3); fx.shakeT = Math.max(fx.shakeT, ms || 240); };
  U.flash = function (color, ms) { fx.flash = { c: color || '#fff', t: 0, d: ms || 160 }; };
  U.toast = function (msg, ms, color) { fx.toast = { m: msg, t: 0, d: ms || 1600, c: color || C.g }; };
  U.after = function (ms, fn) { fx.timers.push({ at: U.now + ms, fn: fn }); };
  U.clearTimers = function () { fx.timers.length = 0; };
  U.now = 0;

  // ---- loop ----
  var last = 0, acc = 0, FRAME = 1000 / 30;
  U.frameTimes = [];
  function loop(ts) {
    requestAnimationFrame(loop);
    if (!last) last = ts;
    var el = ts - last;
    if (el < FRAME - 4) return;       // ~30 fps cap
    last = ts;
    var dt = Math.min(el, 100);
    U.now += dt;
    var t0 = performance.now();
    try { step(dt); render(); } catch (e) { console.error(e); }
    var ft = performance.now() - t0;
    U.frameTimes.push(ft); if (U.frameTimes.length > 120) U.frameTimes.shift();
  }
  function step(dt) {
    for (var i = fx.timers.length - 1; i >= 0; i--) {
      if (U.now >= fx.timers[i].at) { var f = fx.timers[i].fn; fx.timers.splice(i, 1); try { f(); } catch (e) { console.error(e); } }
    }
    if (trans) {
      trans.t += dt;
      if (trans.phase === 0 && trans.t >= trans.dur) { swap(trans.name, trans.args); trans.phase = 1; trans.t = 0; }
      else if (trans.phase === 1 && trans.t >= trans.dur) trans = null;
    }
    // update every screen in the stack? only the top one (modals freeze what's under)
    var c = U.cur();
    if (c) { c.s.t = (c.s.t || 0) + dt; if (c.s.update) c.s.update(dt); }
    if (fx.shakeT > 0) { fx.shakeT -= dt; if (fx.shakeT <= 0) fx.shake = 0; }
    if (fx.flash) { fx.flash.t += dt; if (fx.flash.t > fx.flash.d) fx.flash = null; }
    if (fx.toast) { fx.toast.t += dt; if (fx.toast.t > fx.toast.d) fx.toast = null; }
  }
  function render() {
    g.setTransform(RES, 0, 0, RES, 0, 0);
    g.imageSmoothingEnabled = false;
    g.globalAlpha = 1;
    g.clearRect(0, 0, W, H);
    var sx = 0, sy = 0;
    if (fx.shake) { sx = Math.round((Math.random() * 2 - 1) * fx.shake); sy = Math.round((Math.random() * 2 - 1) * fx.shake); }
    g.translate(sx, sy);
    // draw the stack from the deepest non-transparent screen up (modals draw over the one below)
    var from = stack.length - 1;
    while (from > 0 && stack[from].s.modal) from--;
    for (var i = Math.max(0, from); i < stack.length; i++) {
      var s = stack[i].s;
      g.save();
      if (s.draw) s.draw(g, s.t || 0);
      g.restore();
    }
    g.setTransform(RES, 0, 0, RES, 0, 0);
    if (fx.flash) { g.globalAlpha = 1 - fx.flash.t / fx.flash.d; g.fillStyle = fx.flash.c; g.fillRect(0, 0, W, H); g.globalAlpha = 1; }
    if (fx.toast) drawToast(fx.toast);
    if (U.scanlines !== false) { if (!overlay) buildOverlay(); g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(overlay, 0, 0); g.setTransform(RES, 0, 0, RES, 0, 0); }
    if (trans) {
      var p = trans.phase === 0 ? trans.t / trans.dur : 1 - trans.t / trans.dur;
      p = Math.max(0, Math.min(1, p));
      // venetian wipe: horizontal bars closing
      g.fillStyle = C.bg;
      var bh = 8;
      for (var y = 0; y < H; y += bh) g.fillRect(0, y, W, Math.ceil(bh * p));
    }
    if (U.debug) { text(g, (avgFt()).toFixed(1) + 'ms', W - 2, 2, { size: 10, align: 'right', color: C.yellow }); }
  }
  function avgFt() { var a = U.frameTimes, s = 0; for (var i = 0; i < a.length; i++) s += a[i]; return a.length ? s / a.length : 0; }
  U.avgFrame = avgFt;

  function drawToast(t) {
    var a = Math.min(1, t.t / 120, (t.d - t.t) / 200);
    g.globalAlpha = Math.max(0, a);
    var lines = wrap(t.m, 200, 14);
    var h = lines.length * 13 + 8, y = 34;
    g.fillStyle = 'rgba(3,5,4,0.92)'; g.fillRect(14, y, W - 28, h);
    g.fillStyle = t.c; g.fillRect(14, y, W - 28, 1); g.fillRect(14, y + h - 1, W - 28, 1);
    for (var i = 0; i < lines.length; i++) text(g, lines[i], W / 2, y + 4 + i * 13, { size: 14, align: 'center', color: t.c });
    g.globalAlpha = 1;
  }

  // ---- text ----
  function text(ctx, str, x, y, o) {
    o = o || {};
    var size = o.size || 14;
    ctx.font = size + 'px ' + (o.font || U.FONT);
    ctx.textAlign = o.align || 'left';
    ctx.textBaseline = o.baseline || 'top';
    str = String(str);
    if (o.shadow !== false) { ctx.fillStyle = o.shadowColor || 'rgba(0,0,0,0.85)'; ctx.fillText(str, x + 0.5 * (o.sh || 1), y + 0.5 * (o.sh || 1)); }
    if (o.glow) { ctx.globalAlpha *= 0.35; ctx.fillStyle = o.glow; ctx.fillText(str, x - 0.5, y); ctx.fillText(str, x + 0.5, y); ctx.globalAlpha /= 0.35; }
    ctx.fillStyle = o.color || C.g;
    ctx.fillText(str, x, y);
  }
  U.text = text;
  function measure(str, size) { g.font = (size || 14) + 'px ' + U.FONT; return g.measureText(String(str)).width; }
  U.measure = measure;
  function wrap(str, maxW, size) {
    var out = [];
    String(str).split('\n').forEach(function (para) {
      var words = para.split(' '), line = '';
      for (var i = 0; i < words.length; i++) {
        var test = line ? line + ' ' + words[i] : words[i];
        if (measure(test, size) > maxW && line) { out.push(line); line = words[i]; } else line = test;
      }
      out.push(line);
    });
    return out;
  }
  U.wrap = wrap;
  U.textBox = function (ctx, str, x, y, w, o) {
    o = o || {}; var size = o.size || 14, lh = o.lh || Math.round(size * 0.9);
    var lines = wrap(str, w, size);
    if (o.max && lines.length > o.max) { lines = lines.slice(0, o.max); }
    for (var i = 0; i < lines.length; i++) text(ctx, lines[i], o.align === 'center' ? x + w / 2 : x, y + i * lh, o);
    return lines.length * lh;
  };

  // ---- draw helpers ----
  U.rect = function (ctx, x, y, w, h, c) { ctx.fillStyle = c; ctx.fillRect(x, y, w, h); };
  U.frame = function (ctx, x, y, w, h, c) { ctx.fillStyle = c; ctx.fillRect(x, y, w, 1); ctx.fillRect(x, y + h - 1, w, 1); ctx.fillRect(x, y, 1, h); ctx.fillRect(x + w - 1, y, 1, h); };
  // cyberpunk panel: dark fill, 1px border, clipped corners, optional title tab
  U.panel = function (ctx, x, y, w, h, o) {
    o = o || {};
    var b = o.border || C.g3, f = o.fill || 'rgba(3,6,4,0.9)', k = o.notch == null ? 4 : o.notch;
    ctx.fillStyle = f;
    ctx.beginPath();
    ctx.moveTo(x + k, y); ctx.lineTo(x + w, y); ctx.lineTo(x + w, y + h - k); ctx.lineTo(x + w - k, y + h); ctx.lineTo(x, y + h); ctx.lineTo(x, y + k); ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = b; ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x + k + 0.5, y + 0.5); ctx.lineTo(x + w - 0.5, y + 0.5); ctx.lineTo(x + w - 0.5, y + h - k - 0.5); ctx.lineTo(x + w - k - 0.5, y + h - 0.5); ctx.lineTo(x + 0.5, y + h - 0.5); ctx.lineTo(x + 0.5, y + k + 0.5); ctx.closePath();
    ctx.stroke();
    if (o.title) {
      var tw = measure(o.title, 12) + 10;
      ctx.fillStyle = b; ctx.fillRect(x + 6, y - 6, tw, 11);
      text(ctx, o.title, x + 11, y - 6, { size: 12, color: o.titleColor || C.bg, shadow: false });
    }
  };
  U.bar = function (ctx, x, y, w, h, frac, c, back) {
    frac = Math.max(0, Math.min(1, frac || 0));
    ctx.fillStyle = back || '#0a140e'; ctx.fillRect(x, y, w, h);
    ctx.fillStyle = c; ctx.fillRect(x, y, Math.round(w * frac), h);
    // segment ticks
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    for (var i = x + 4; i < x + w; i += 4) ctx.fillRect(i, y, 1, h);
  };
  U.hpColor = function (f) { return f > 0.5 ? C.g : f > 0.2 ? C.yellow : C.red2; };

  // vertical list with scroll window. items: [{label, sub, right, color, disabled, icon}] or strings
  U.list = function (ctx, items, sel, x, y, w, rows, o) {
    o = o || {}; var rh = o.rh || 16, size = o.size || 14;
    var top = Math.max(0, Math.min(sel - Math.floor(rows / 2), items.length - rows));
    for (var i = 0; i < Math.min(rows, items.length); i++) {
      var k = top + i, it = items[k]; if (it == null) continue;
      if (typeof it === 'string') it = { label: it };
      var yy = y + i * rh, on = k === sel;
      if (on) {
        ctx.fillStyle = o.selFill || 'rgba(125,255,160,0.14)'; ctx.fillRect(x, yy, w, rh - 1);
        ctx.fillStyle = o.selColor || C.g; ctx.fillRect(x, yy, 2, rh - 1);
        var bl = (U.now / 400 | 0) % 2;
        text(ctx, bl ? '>' : '>', x + 4, yy + (rh - size) / 2 + 1, { size: size, color: o.selColor || C.g });
      }
      var tx = x + 12;
      if (it.icon && U.gfx) { U.gfx.icon(ctx, it.icon, tx, yy + (rh - 16) / 2 + 0, 1); tx += 18; }
      var col = it.disabled ? C.dim : (on ? (it.color || C.g) : (it.color ? it.color : C.g2));
      text(ctx, it.label, tx, yy + (rh - size) / 2 + 1, { size: size, color: col });
      if (it.right != null) text(ctx, it.right, x + w - 4, yy + (rh - size) / 2 + 1, { size: size, color: it.rightColor || (on ? C.g : C.g2), align: 'right' });
    }
    // scroll pips
    if (items.length > rows) {
      var th = rows * rh, kh = Math.max(6, th * rows / items.length), ky = y + (th - kh) * (top / Math.max(1, items.length - rows));
      ctx.fillStyle = C.g4; ctx.fillRect(x + w + 1, y, 2, th);
      ctx.fillStyle = C.g2; ctx.fillRect(x + w + 1, Math.round(ky), 2, Math.round(kh));
    }
    return { top: top, rh: rh };
  };
  // which list row was tapped (or -1)
  U.listHit = function (p, x, y, w, rh, top, n, rows) {
    if (!p || p.x < x || p.x > x + w || p.y < y) return -1;
    var i = Math.floor((p.y - y) / rh); if (i >= rows) return -1;
    var k = top + i; return k < n ? k : -1;
  };

  // hint bar at the very bottom: [['wheel','pick'],['press','ok'],['hold','back']]
  U.hints = function (ctx, arr, y) {
    y = y == null ? H - 13 : y;
    ctx.fillStyle = 'rgba(3,5,4,0.9)'; ctx.fillRect(0, y - 1, W, 14);
    ctx.fillStyle = C.g4; ctx.fillRect(0, y - 1, W, 1);
    var ph = U.isPhone && U.isPhone();      // phone shell: name the real buttons
    var parts = arr.map(function (a) { var k = a[0]; if (ph) k = { wheel: 'dial', press: 'A', hold: a[1] === 'charge' ? 'hold B' : 'B', release: 'let go' }[k] || k; return k + ':' + a[1]; }).join('  ');
    text(ctx, parts, W / 2, y + 1, { size: 12, align: 'center', color: C.g3 === C.g3 ? '#4f8f66' : C.g2, shadow: false });
  };

  // scanline + vignette overlay (drawn by CSS, see index.html); screen-level grime dither helper
  U.dither = function (ctx, x, y, w, h, c, step) {
    ctx.fillStyle = c; step = step || 2;
    for (var yy = y; yy < y + h; yy += step) for (var xx = x + ((yy / step) % 2 ? step / 2 : 0); xx < x + w; xx += step) ctx.fillRect(xx, yy, 1, 1);
  };

  U.ease = { out: function (p) { return 1 - (1 - p) * (1 - p); }, inOut: function (p) { return p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2; }, back: function (p) { var c = 1.7; return 1 + (c + 1) * Math.pow(p - 1, 3) + c * Math.pow(p - 1, 2); } };
  U.clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
  U.lerp = function (a, b, p) { return a + (b - a) * p; };
  U.pad = function (n, k) { n = String(n); while (n.length < k) n = '0' + n; return n; };

  // ---- input router ----
  var lastKind = {}, sawGoat = false, inputLock = 0;
  U.lockInput = function (ms) { inputLock = Math.max(inputLock, U.now + ms); };
  function route(kind, arg, src) {
    if (src === 'goat') sawGoat = true;
    if (src === 'rabbit') {
      if (sawGoat) return;                              // goat_os sends both: goat.input wins
      var k = kind + (kind === 'wheel' ? arg : '');
      if (performance.now() - (lastKind[k] || 0) < 250) return;
    }
    lastKind[kind + (kind === 'wheel' ? arg : '')] = performance.now();
    if (U.snd) U.snd.unlock();
    U.lastInput = { kind: kind, arg: arg, at: U.now };
    if (U.bootHook) { try { U.bootHook(kind, arg); } catch (e) { console.error(e); } return; }    // the intro owns input while it plays
    if (trans && trans.phase === 0) return;          // old screen is wiping out; the new one takes input as soon as it's in
    if (U.now < inputLock && kind !== 'holdEnd') return;
    var c = U.cur();
    if (!c || !c.s.input) return;
    try { c.s.input(kind, arg); } catch (e) { console.error(e); }
  }
  U.input = route;
  window.goat = window.goat || {};
  window.goat.input = function (kind, arg) {
    if (kind === 'double' || kind === 'triple') return;   // reserved by goat_os
    route(kind, kind === 'wheel' ? (arg < 0 ? -1 : 1) : arg, 'goat');
  };
  window.goat.back = function () { route('holdStart', 0, 'goat'); route('holdEnd', 0, 'goat'); };

  function bindInputs() {
    window.addEventListener('scrollUp', function () { route('wheel', -1, 'rabbit'); });
    window.addEventListener('scrollDown', function () { route('wheel', 1, 'rabbit'); });
    window.addEventListener('sideClick', function () { route('press', 0, 'rabbit'); });
    window.addEventListener('longPressStart', function () { route('holdStart', 0, 'rabbit'); });
    window.addEventListener('longPressEnd', function () { route('holdEnd', 0, 'rabbit'); });

    // keyboard (testing convenience, DESIGN.md §1): arrows = wheel, space/enter = press, esc = hold (back), B held = hold
    var bDown = 0, bHold = false, bT = 0;
    window.addEventListener('keydown', function (e) {
      if (e.target && e.target.tagName === 'INPUT') return;
      var k = e.key;
      if (k === 'ArrowUp' || k === 'ArrowLeft') { e.preventDefault(); route('wheel', -1, 'key'); }
      else if (k === 'ArrowDown' || k === 'ArrowRight') { e.preventDefault(); route('wheel', 1, 'key'); }
      else if (k === ' ' || k === 'Enter') { e.preventDefault(); if (!e.repeat) route('press', 0, 'key'); }
      else if (k === 'Escape' || k === 'Backspace') { e.preventDefault(); if (!e.repeat) { route('holdStart', 0, 'key'); route('holdEnd', 0, 'key'); } }
      else if (k === 'b' || k === 'B') {
        if (e.repeat || bDown) return; bDown = 1; bHold = false;
        bT = setTimeout(function () { bHold = true; route('holdStart', 0, 'key'); }, 380);
      } else if (k === '`') U.debug = !U.debug;
    });
    window.addEventListener('keyup', function (e) {
      if ((e.key === 'b' || e.key === 'B') && bDown) { clearTimeout(bT); bDown = 0; if (bHold) route('holdEnd', 0, 'key'); else route('press', 0, 'key'); }
    });
    // mouse wheel
    var acc = 0;
    window.addEventListener('wheel', function (e) { acc += e.deltaY; if (Math.abs(acc) > 40) { route('wheel', acc > 0 ? 1 : -1, 'mouse'); acc = 0; } }, { passive: true });
    // touch / click: tap → 'tap' {x,y}; long touch → hold; vertical drag → wheel steps
    var tDown = null, tHoldT = 0, tHeld = false, tMoved = 0;
    function lp(ev) {
      var r = stage.getBoundingClientRect();
      var p = ev.touches ? (ev.touches[0] || ev.changedTouches[0]) : ev;
      return { x: (p.clientX - r.left) / r.width * W, y: (p.clientY - r.top) / r.height * H };
    }
    function down(ev) {
      if (ev.target && ev.target.tagName === 'INPUT') return;
      ev.preventDefault();
      tDown = lp(ev); tHeld = false; tMoved = 0; tDown.ly = tDown.y;
      clearTimeout(tHoldT);
      tHoldT = setTimeout(function () { if (tDown && tMoved < 6) { tHeld = true; route('holdStart', 0, 'touch'); } }, 500);
    }
    function move(ev) {
      if (!tDown) return;
      var p = lp(ev), dy = p.y - tDown.ly;
      tMoved = Math.max(tMoved, Math.abs(p.y - tDown.y), Math.abs(p.x - tDown.x));
      if (Math.abs(dy) >= 18) { route('wheel', dy < 0 ? 1 : -1, 'touch'); tDown.ly = p.y; clearTimeout(tHoldT); }
    }
    function up(ev) {
      if (!tDown) return;
      clearTimeout(tHoldT);
      var p = tDown; tDown = null;
      if (tHeld) { route('holdEnd', 0, 'touch'); return; }
      if (tMoved < 8) route('tap', { x: p.x, y: p.y }, 'touch');
    }
    stage.addEventListener('touchstart', down, { passive: false });
    stage.addEventListener('touchmove', move, { passive: true });
    stage.addEventListener('touchend', up);
    stage.addEventListener('mousedown', function (e) { if (e.button === 0) down(e); });
    window.addEventListener('mousemove', function (e) { if (tDown && e.buttons) move(e); });
    window.addEventListener('mouseup', up);
    document.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  }

  // generic "menu" behaviour used by many screens: wheel moves sel, press = choose, tap picks a row
  U.menuInput = function (m, kind, arg, n, onPick, onBack) {
    if (kind === 'wheel') { var o = m.sel; m.sel = (m.sel + arg + n) % n; if (o !== m.sel && U.snd) U.snd.sfx('tick'); return true; }
    if (kind === 'press') { if (onPick) { U.snd && U.snd.sfx('select'); onPick(m.sel); } return true; }
    if (kind === 'holdStart' || kind === 'back') { if (onBack) { U.snd && U.snd.sfx('back'); onBack(); } return true; }
    return false;
  };
})();

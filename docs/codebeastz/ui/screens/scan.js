/* CODEBEASTZ — ui/screens/scan.js (owner: GUI)
 * scan (camera + live decode) · digits (manual entry with the wheel) · demo (demo codes) · reveal (result)
 */
(function () {
  'use strict';
  var U = CB.ui, C = U.C, T = U.text, G = function () { return U.G; };
  var VF = { x: 20, y: 44, w: 200, h: 150 };     // viewfinder, logical px

  // ---------------- camera ----------------
  var cam = { stream: null, facing: 'environment', cams: [], ready: false, err: '' };
  U.cam = cam;
  function videoEl() { return document.getElementById('cam'); }
  function placeVideo(show) {
    var v = videoEl(); if (!v) return;
    if (!show) { v.style.display = 'none'; return; }
    v.style.display = 'block';
    v.style.left = (VF.x / 240 * 100) + '%'; v.style.top = (VF.y / 320 * 100) + '%';
    v.style.width = (VF.w / 240 * 100) + '%'; v.style.height = (VF.h / 320 * 100) + '%';
    v.style.transform = cam.facing === 'user' ? 'scaleX(-1)' : '';
  }
  async function openStream(facing) {
    var size = { width: { ideal: 1280 }, height: { ideal: 960 } };
    try {
      return await navigator.mediaDevices.getUserMedia({ video: Object.assign({ facingMode: { exact: facing } }, size), audio: false });
    } catch (e) {
      if (e && e.name === 'NotAllowedError') throw e;
      // no exact match: fall back to picking a camera by position in the device list (same as film_cam)
      if (!cam.cams.length) cam.cams = (await navigator.mediaDevices.enumerateDevices()).filter(function (d) { return d.kind === 'videoinput'; });
      var pick = cam.cams.length > 1 ? cam.cams[facing === 'user' ? 1 : 0] : cam.cams[0];
      return navigator.mediaDevices.getUserMedia({ video: pick ? Object.assign({ deviceId: { exact: pick.deviceId } }, size) : Object.assign({ facingMode: facing }, size), audio: false });
    }
  }
  cam.start = async function () {
    cam.stop(); cam.err = ''; cam.ready = false; cam.starting = true;
    var v = videoEl();
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw { name: 'NoCamera' };
      var s = await openStream(cam.facing);
      try {                                   // ask for continuous autofocus where the camera supports it (close-up barcodes)
        var tr = s.getVideoTracks()[0], caps = tr.getCapabilities ? tr.getCapabilities() : {};
        if (caps.focusMode && caps.focusMode.indexOf('continuous') >= 0) { await tr.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }); cam.focus = 'auto'; }
        else if (caps.focusDistance && caps.focusDistance.max > caps.focusDistance.min) cam.sweep(tr, caps.focusDistance);   // the G1: manual focus only
        else cam.focus = caps.focusMode ? caps.focusMode.join('/') : 'fixed';
      } catch (e) { cam.focus = 'n/a'; }
      if (!cam.starting) { s.getTracks().forEach(function (t) { t.stop(); }); return; }   // left the screen meanwhile
      cam.stream = s; v.srcObject = s;
      if (U.isPhone && U.isPhone()) { try { s.getVideoTracks()[0].applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(function () { }); } catch (e) { } }
      await v.play().catch(function () { });
      await new Promise(function (r) { if (v.readyState >= 2) r(); else v.addEventListener('loadeddata', r, { once: true }); setTimeout(r, 3000); });
      cam.ready = v.readyState >= 2;
      if (!cam.ready) cam.err = 'no picture';
    } catch (e) {
      cam.ready = false;
      cam.err = e && e.name === 'NotAllowedError' ? 'camera blocked' : 'camera offline';
    }
    cam.starting = false;
  };
  // No autofocus (the G1's camera is manual-only): hunt through the focus range ourselves, ~0.45 s per step,
  // so some frames come out sharp at whatever distance the barcode is. Starts at the last distance that worked.
  cam.sweep = function (tr, rng) {
    clearInterval(cam.sweepT);
    var lo = rng.min, hi = rng.max, n = 10, steps = [], saved = null;
    for (var i = 0; i < n; i++) { var u = i / (n - 1); steps.push(lo + (hi - lo) * u * u * 0.6 + (hi - lo) * u * 0.4); }   // denser at one end
    try { saved = parseFloat(localStorage.getItem('codebeastz:focus')); } catch (e) { }
    if (saved >= lo && saved <= hi) steps = [saved, saved].concat(steps.filter(function (v) { return Math.abs(v - saved) > (hi - lo) * 0.04; }));
    var k = 0, apply = function () {
      var v = steps[k % steps.length]; k++;
      cam.fd = v; cam.focus = 'sweep ' + (+v).toFixed(2) + ' [' + (+lo).toFixed(1) + '-' + (+hi).toFixed(1) + ']';
      tr.applyConstraints({ advanced: [{ focusMode: 'manual', focusDistance: v }] }).catch(function () { clearInterval(cam.sweepT); cam.focus = 'no focus ctl'; });
    };
    apply(); cam.sweepT = setInterval(apply, 450);
  };
  cam.keepFocus = function () {           // a barcode just read: remember this focus for next time
    if (cam.fd != null) { try { localStorage.setItem('codebeastz:focus', String(cam.fd)); } catch (e) { } }
  };
  cam.stop = function () {
    cam.starting = false; clearInterval(cam.sweepT); cam.fd = null;
    var v = videoEl();
    if (cam.stream) { cam.stream.getTracks().forEach(function (t) { t.stop(); }); cam.stream = null; }
    if (v) v.srcObject = null;
    cam.ready = false;
  };

  // decode one frame: CB.reader if CODE shipped it, else ZXing straight from vendor/
  var grab = document.createElement('canvas'), gg = grab.getContext('2d', { willReadFrequently: true });
  var zx = null;
  function zxDecode(canvas) {
    var Z = window.ZXing; if (!Z) return null;
    if (!zx) {
      zx = new Z.MultiFormatReader(); var hints = new Map();
      hints.set(Z.DecodeHintType.POSSIBLE_FORMATS, [Z.BarcodeFormat.EAN_13, Z.BarcodeFormat.EAN_8, Z.BarcodeFormat.UPC_A, Z.BarcodeFormat.UPC_E, Z.BarcodeFormat.CODE_128, Z.BarcodeFormat.QR_CODE]);
      hints.set(Z.DecodeHintType.TRY_HARDER, true); zx.setHints(hints);
    }
    try { var src = new Z.HTMLCanvasElementLuminanceSource(canvas); return zx.decode(new Z.BinaryBitmap(new Z.HybridBinarizer(src))).getText(); }
    catch (e) { return null; }
  }
  async function decodeFrame() {
    var v = videoEl(); if (!cam.ready || !v.videoWidth) return null;
    if (CB.reader && CB.reader.decode) {
      try { var r = await CB.reader.decode(v); return r ? { text: String(r.text || r), format: r.format } : null; } catch (e) { return null; }
    }
    // centre crop, downscaled to ≤640 wide
    var vw = v.videoWidth, vh = v.videoHeight, cw = Math.round(vw * 0.8), ch = Math.round(vh * 0.6);
    var sc = Math.min(1, 640 / cw);
    grab.width = Math.round(cw * sc); grab.height = Math.round(ch * sc);
    gg.drawImage(v, (vw - cw) / 2, (vh - ch) / 2, cw, ch, 0, 0, grab.width, grab.height);
    var t = zxDecode(grab); return t ? { text: t } : null;
  }

  // shared: draw a fake barcode from digits (for the reveal/decompress animation)
  U.drawBarcode = function (g, digits, x, y, w, h, p, color) {
    var bits = '', s = String(digits || '0');
    for (var i = 0; i < s.length; i++) { var d = +s[i] || 0; bits += ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'][d]; }
    bits = '101' + bits + '101';
    var bw = w / bits.length; g.fillStyle = color || C.bone;
    var lim = Math.floor(bits.length * (p == null ? 1 : p));
    for (var k = 0; k < lim; k++) if (bits[k] === '1') g.fillRect(Math.round(x + k * bw), y, Math.max(1, Math.round(bw)), h);
  };

  // ---------------- POCKET (G1) native scanner: goat_os CameraX + ML Kit, a native preview laid over the WebView ----------------
  //   GoatNative.scanAvailable() · scanStart(x, y, w, h, front) (CSS px) · scanStop() · scanKeepFocus() · scanInfo() → JSON
  //   results: window.onPocketScan(text, format) · errors: window.onPocketScanError(msg)
  var pocket = { on: false, front: false, info: null, infoAt: 0, onCode: null };
  U.pocketScan = pocket;
  function GN() { return window.GoatNative || null; }
  pocket.available = function () {
    try { return U.mode && U.mode() === 'g1' && !U._pocketScanBroken && GN() && typeof GN().scanAvailable === 'function' && !!GN().scanAvailable(); } catch (e) { return false; }
  };
  pocket.rect = function () {          // viewfinder in CSS px, inset so the brackets stay visible around the native preview
    var st = document.getElementById('stage'), r = st.getBoundingClientRect(), k = r.width / 240, ins = 3;
    return { x: Math.round(r.left + (VF.x + ins) * k), y: Math.round(r.top + (VF.y + ins) * k), w: Math.round((VF.w - 2 * ins) * k), h: Math.round((VF.h - 2 * ins) * k) };
  };
  pocket.start = function (onCode, onFail) {
    pocket.stop();
    pocket.onCode = onCode; pocket.onFail = onFail;
    var R = pocket.rect();
    try { GN().scanStart(R.x, R.y, R.w, R.h, !!pocket.front); pocket.on = true; }
    catch (e) { pocket.on = false; if (onFail) onFail(String(e && e.message || e)); }
  };
  pocket.stop = function () {
    var was = pocket.on; pocket.on = false; pocket.onCode = null; pocket.onFail = null;
    if (was) { try { GN().scanStop(); } catch (e) { } }
  };
  pocket.stats = function () {
    if (!pocket.on) return null;
    if (U.now - pocket.infoAt > 400) { pocket.infoAt = U.now; try { pocket.info = JSON.parse(GN().scanInfo() || '{}'); } catch (e) { pocket.info = null; } }
    return pocket.info;
  };
  window.onPocketScan = function (text, format) {
    if (!pocket.on || !pocket.onCode) return;
    try { GN().scanKeepFocus(); } catch (e) { }
    pocket.onCode(String(text || ''), format);
  };
  window.onPocketScanError = function (msg) {
    var f = pocket.onFail; pocket.stop();
    if (f) f(String(msg || 'scanner error'));
  };
  // never leave a native preview over the UI: stop it whenever the page goes away or hides
  ['pagehide', 'beforeunload'].forEach(function (ev) { window.addEventListener(ev, function () { pocket.stop(); }); });
  document.addEventListener('visibilitychange', function () { if (document.hidden) pocket.stop(); else if (U.curName() === 'scan' && U.screens.scan.pocket && !U.screens.scan.got) U.screens.scan.pocketGo(); });
  window.addEventListener('resize', function () { if (pocket.on && U.curName() === 'scan') U.screens.scan.pocketGo(); });

  // ---------------- scan screen ----------------
  U.screen('scan', {
    music: 'scan',
    enter: function (a) {
      this.mode = a.mode || 'normal'; this.sel = 0; this.got = null; this.gotT = 0; this.busy = false; this.lastTry = 0; this.t0 = U.now;
      // phone app: the native (ML Kit) scanner when the platform has it; everything else uses the camera + JS reader
      this.native = !!(U.isPhone && U.isPhone() && CB.platform && CB.platform.scanNative && !U._nativeScanBroken);
      // pocket (G1): goat_os's native scanner when the build has it; otherwise the camera + JS reader as before
      this.pocket = !this.native && pocket.available();
      if (this.native) { this.sel = 2; placeVideo(false); }
      else if (this.pocket) { placeVideo(false); this.pocketGo(); }
      else { cam.start(); placeVideo(true); }
      U.snd.sfx('scanStart');
    },
    pocketGo: function () {
      var self = this;
      pocket.start(function (text, format) {
        if (self.got || U.curName() !== 'scan') return;
        var raw = text.trim();
        self.onCode(/^[0-9 ]+$/.test(raw) ? raw.replace(/\D/g, '') : raw, 'native', format);
      }, function (msg) {
        // the native scanner failed: fall back to the camera + JS reader for this session
        U._pocketScanBroken = true; self.pocket = false;
        if (U.curName() === 'scan' && !self.got) { cam.start(); placeVideo(true); U.toast('native eye failed. using the web camera', 1600); }
      });
    },
    // leaving by any route (back, result, double-press exit): stop the native preview before the wipe starts
    leave: function () { pocket.stop(); },
    // phone: the shell's SCAN trigger (and A on 'open scanner') lands here
    onScan: function () {
      if (this.got) return;
      if (!this.native) { U.snd.sfx('tick'); U.toast(cam.ready ? 'aim the camera at a barcode' : 'camera offline. type the digits', 1200); return; }
      if (this.nativeBusy) return;
      var self = this; this.nativeBusy = true; U.snd.sfx('scanStart');
      Promise.resolve().then(function () { return CB.platform.scanNative(); }).then(function (r) {
        self.nativeBusy = false;
        if (U.curName() !== 'scan') return;
        if (r && (r.text || typeof r === 'string')) { var raw = String(r.text || r).trim(); self.onCode(/^[0-9 ]+$/.test(raw) ? raw.replace(/\D/g, '') : raw, 'native', r.format); }
        else U.toast('no code read', 1000);
      }, function (e) {
        self.nativeBusy = false;
        var msg = String(e && (e.message || e.code || e) || '');
        if (/cancel/i.test(msg)) return;
        U._nativeScanBroken = true; self.native = false; cam.start(); placeVideo(true);
        U.toast('native scanner unavailable. using the camera', 1600);
      });
    },
    exit: function () { pocket.stop(); cam.stop(); placeVideo(false); },
    items: function () {
      return [{ label: 'type digits' }, { label: 'demo codes' }, this.native ? { label: 'open scanner', color: C.red2 } : { label: 'flip camera' }, { label: this.mode === 'first' || this.mode === 'link' ? 'back' : 'home' }];
    },
    update: function (dt) {
      if (this.got) {
        this.gotT += dt;
        if (this.gotT > 1000 && !this.left) { this.left = true; U.go('reveal', { digits: this.got, mode: this.mode, format: this.gotFormat }); }
        return;
      }
      if (this.native || this.pocket) return;
      placeVideo(true);
      if (cam.ready && !this.busy && U.now - this.lastTry > 250) {
        var self = this; this.busy = true; this.lastTry = U.now;
        decodeFrame().then(function (txt) {
          self.busy = false;
          if (txt && !self.got && U.curName() === 'scan') { var raw = txt.text.trim(); self.onCode(/^[0-9 ]+$/.test(raw) ? raw.replace(/\D/g, '') : raw, 'camera', txt.format); }
        });
      }
    },
    onCode: function (digits, src, format) {
      if (!digits || digits.length < 6) return;
      // LINK: a DATAVORE code (team ghost / gift) from a friend's QR, not a product barcode
      if (U.LK && U.LK.isCode(digits)) {
        if (this.got) return;
        this.got = 'link'; this.left = true;
        U.snd.sfx('scanBeep'); U.flash(C.cyan, 180);
        pocket.stop(); cam.stop(); placeVideo(false);
        U.go('linkCode', { text: String(digits).trim() });
        return;
      }
      if (this.mode === 'link') { U.snd.sfx('scanFail'); U.toast('that\'s a product code. scan a friend\'s datavore qr', 1600, C.red2); return; }
      var chk = G().checkCode(digits, format);
      if (!chk.ok) { U.snd.sfx('scanFail'); U.toast(chk.why || 'bad code', 1400, C.red2); return; }
      this.got = digits; this.gotFormat = format; this.gotT = 0; this.left = false;
      U.snd.sfx('scanBeep'); U.flash(C.g, 180);
      if (src !== 'manual' && src !== 'native') cam.keepFocus();
      pocket.stop(); cam.stop(); placeVideo(false);
    },
    draw: function (g, t) {
      U.gfx.backdrop(g, 'scan', t);
      T(g, this.mode === 'first' ? 'scan your first code' : this.mode === 'link' ? 'scan a friend\'s code' : 'scan', 12, 10, { size: 22, color: this.mode === 'link' ? C.cyan : C.g });
      U.rect(g, 12, 32, 216, 1, C.g3);
      var V = VF;
      if (this.got) {
        U.rect(g, V.x, V.y, V.w, V.h, '#020604');
        var p = Math.min(1, this.gotT / 600);
        U.drawBarcode(g, this.got, V.x + 20, V.y + 30, V.w - 40, 60, p, C.g);
        var shown = this.got.split('').map(function (c, i) { return i < p * 14 ? c : String.fromCharCode(48 + ((t / 40 + i * 3) % 10 | 0)); }).join('');
        T(g, shown, 120, V.y + 98, { size: 20, align: 'center', color: C.bone });
        T(g, 'decoding...', 120, V.y + 122, { size: 14, align: 'center', color: C.g2 });
      } else if (this.native) {
        // native scanner: a big trigger in the viewfinder
        U.rect(g, V.x, V.y, V.w, V.h, '#050a07');
        var pul = 0.5 + 0.5 * Math.sin(t / 260);
        g.fillStyle = 'rgba(209,26,42,' + (0.25 + 0.2 * pul).toFixed(3) + ')'; g.fillRect(V.x + 30, V.y + 40, V.w - 60, 70);
        U.frame(g, V.x + 30, V.y + 40, V.w - 60, 70, C.red2);
        T(g, this.nativeBusy ? 'scanning...' : 'SCAN', 120, V.y + 52, { size: 40, align: 'center', color: C.bone, glow: C.red });
        T(g, 'tap here or hit the SCAN trigger', 120, V.y + 118, { size: 14, align: 'center', color: C.g2 });
      } else if (this.pocket) {
        // the native preview sits on top of this box; what's drawn here only shows while it starts up
        U.rect(g, V.x, V.y, V.w, V.h, '#020604');
        T(g, 'waking the eye...', 120, V.y + V.h / 2 - 8, { size: 16, align: 'center', color: C.g2 });
        var ly2 = V.y + 2 + ((Math.sin(t / 380) + 1) / 2) * (V.h - 4);
        g.fillStyle = C.red2; g.fillRect(V.x - 6, Math.round(ly2), 4, 1); g.fillRect(V.x + V.w + 2, Math.round(ly2), 4, 1);   // laser ticks either side
      } else if (cam.ready) {
        g.clearRect(V.x, V.y, V.w, V.h);     // the <video> shows through
        // laser
        var ly = V.y + 8 + ((Math.sin(t / 380) + 1) / 2) * (V.h - 16);
        g.fillStyle = 'rgba(255,74,87,0.25)'; g.fillRect(V.x + 4, Math.round(ly) - 2, V.w - 8, 5);
        g.fillStyle = C.red2; g.fillRect(V.x + 4, Math.round(ly), V.w - 8, 1);
        T(g, 'live', V.x + 6, V.y + 4, { size: 12, color: (t / 400 | 0) % 2 ? C.red2 : C.red });
      } else {
        // static noise
        U.rect(g, V.x, V.y, V.w, V.h, '#050a07');
        for (var i = 0; i < 120; i++) { var nx = (Math.random() * V.w) | 0, ny = (Math.random() * V.h) | 0; g.fillStyle = Math.random() < 0.5 ? C.g4 : C.g3; g.fillRect(V.x + nx, V.y + ny, 2, 1); }
        T(g, cam.starting || (!cam.err) ? 'waking the eye...' : cam.err, 120, V.y + V.h / 2 - 14, { size: 16, align: 'center', color: cam.err ? C.red2 : C.g2 });
        if (cam.err) T(g, 'type the digits instead', 120, V.y + V.h / 2 + 4, { size: 14, align: 'center', color: C.g2 });
      }
      // corner brackets
      g.fillStyle = C.g;
      var L = 12;
      [[V.x, V.y, 1, 1], [V.x + V.w, V.y, -1, 1], [V.x, V.y + V.h, 1, -1], [V.x + V.w, V.y + V.h, -1, -1]].forEach(function (c) {
        g.fillRect(c[2] > 0 ? c[0] - 2 : c[0] - L + 2, c[3] > 0 ? c[1] - 2 : c[1], L, 2);
        g.fillRect(c[2] > 0 ? c[0] - 2 : c[0], c[3] > 0 ? c[1] - 2 : c[1] - L + 2, 2, L);
      });
      // the pocket device's lenses are FIXED focus (camera2: AF off only, min focus 0): close-ups are always blurry,
      // so on the pocket version the advice is to hold it back, and it shows from the start
      var TIPS = this.pocket ? ['hold it 30-40 cm back', 'fixed lens: no close-ups', 'bars across the box', 'hold still a sec', 'more light helps']
                             : ['back off a hand-width', 'fill the box with the bars', 'hold still a sec', 'more light helps', 'try it sideways'];
      var tipAfter = this.pocket ? 0 : 4000;
      var waited = U.now - (this.t0 || U.now), tip = !this.got && waited > tipAfter ? TIPS[Math.floor((waited - tipAfter) / 2500) % TIPS.length] : null;
      T(g, this.got ? 'got it' : (tip || 'aim at a barcode'), 120, V.y + V.h + 6, { size: 15, align: 'center', color: this.got ? C.g : (tip ? C.amber || C.g2 : C.g2) });
      var ps = this.pocket && !this.got ? pocket.stats() : null;
      if (this.pocket && !this.got) {          // pocket diagnostics from goat_os's scanInfo(), drawn under the tip (the preview covers the box)
        T(g, ps ? ('native ' + (ps.size || '?') + ' ' + (ps.frames || 0) + 'f ' + (ps.ms || 0) + 'ms af:' + (ps.focus != null ? ps.focus : '?')) : 'native eye starting', 120, V.y + V.h + 19, { size: 9, align: 'center', color: C.g3 || C.g2 });
      } else if (CB.reader && CB.reader.stats) {      // tiny diagnostics: camera size, decode attempts, time per try, worker, focus
        var st = CB.reader.stats, wk = CB.reader.workerState ? CB.reader.workerState() : '?';
        T(g, (st.w ? st.w + 'x' + st.h : 'no frames') + ' ' + st.frames + 'f ' + st.ms + 'ms wk:' + wk + ' af:' + (cam.focus || '?'),
          120, V.y + V.h - 9, { size: 9, align: 'center', color: C.g3 || C.g2 });
      }
      U.panel(g, 20, 222, 200, 4 * 17 + 10, {});
      U.list(g, this.items(), this.sel, 24, 228, 192, 4, { rh: 17, size: 16 });
      U.hints(g, [['wheel', 'move'], ['press', 'ok'], ['hold', 'back']]);
    },
    back: function () { U.go(this.mode === 'first' ? 'intro' : this.mode === 'link' ? 'ghosts' : 'home'); },
    input: function (k, a) {
      if (this.got) return;
      var self = this;
      if (k === 'tap' && this.native && a.y >= VF.y && a.y <= VF.y + VF.h) { this.onScan(); return; }
      if (k === 'tap') { var i = U.listHit(a, 24, 228, 192, 17, 0, 4, 4); if (i < 0) return; this.sel = i; k = 'press'; }
      U.menuInput(this, k, a, 4, function (i) {
        if (i === 0) U.go('digits', { mode: self.mode });
        else if (i === 1) U.go('demo', { mode: self.mode });
        else if (i === 2 && self.native) self.onScan();
        else if (i === 2 && self.pocket) { pocket.front = !pocket.front; U.toast(pocket.front ? 'eye: turning to you' : 'eye: turning out', 1000); self.pocketGo(); }
        else if (i === 2) { cam.facing = cam.facing === 'user' ? 'environment' : 'user'; U.toast(cam.facing === 'user' ? 'eye: turning to you' : 'eye: turning out', 1000); cam.start(); }
        else self.back();
      }, function () { self.back(); });
    }
  });

  // ---------------- manual digit entry ----------------
  var PICK = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', 'del', 'ok'];
  U.screen('digits', {
    music: 'scan',
    enter: function (a) { this.mode = a.mode; this.d = ''; this.sel = 0; this.err = ''; },
    draw: function (g, t) {
      U.gfx.backdrop(g, 'scan', t);
      T(g, 'type the digits', 12, 10, { size: 22, color: C.g });
      U.rect(g, 12, 32, 216, 1, C.g3);
      T(g, 'the numbers under the barcode', 12, 38, { size: 14, color: C.g2 });
      // slots (13)
      U.panel(g, 8, 60, 224, 62, {});
      var n = 13, sw = 16, x0 = 120 - n * sw / 2;
      for (var i = 0; i < n; i++) {
        var ch = this.d[i], cur = i === this.d.length;
        U.rect(g, x0 + i * sw + 2, 98, sw - 4, 2, cur && (t / 300 | 0) % 2 ? C.g : (i < this.d.length ? C.g2 : C.g4));
        if (ch) T(g, ch, x0 + i * sw + sw / 2, 74, { size: 22, align: 'center', color: C.bone });
      }
      T(g, this.d.length + ' / 8, 12 or 13', 120, 104, { size: 12, align: 'center', color: C.g3 });
      U.drawBarcode(g, this.d || '0', 40, 128, 160, 22, 1, C.g3);
      // wheel picker
      U.panel(g, 8, 160, 224, 64, {});
      var m = PICK.length;
      for (var dd = -4; dd <= 4; dd++) {
        var k = (this.sel + dd + m) % m, c = PICK[k], x = 120 + dd * 24, on = dd === 0;
        g.globalAlpha = on ? 1 : 0.8 - Math.abs(dd) * 0.14;
        if (on) { U.rect(g, x - 13, 172, 26, 30, 'rgba(125,255,160,0.15)'); U.frame(g, x - 13, 172, 26, 30, C.g); }
        var col = c === 'ok' ? C.g : c === 'del' ? C.red2 : C.bone;
        T(g, c, x, on ? 174 : 179, { size: c.length > 1 ? (on ? 16 : 12) : (on ? 26 : 18), align: 'center', color: col, shadow: false });
      }
      g.globalAlpha = 1;
      if (this.err) T(g, this.err, 120, 232, { size: 15, align: 'center', color: C.red2 });
      else T(g, PICK[this.sel] === 'ok' ? 'press: scan it' : PICK[this.sel] === 'del' ? 'press: delete' : 'press: add ' + PICK[this.sel], 120, 232, { size: 15, align: 'center', color: C.g2 });
      U.hints(g, [['wheel', 'digit'], ['press', 'add'], ['hold', 'back']]);
    },
    input: function (k, a) {
      var m = PICK.length;
      if (k === 'tap') {
        if (a.y > 160 && a.y < 224) { var d = Math.round((a.x - 120) / 24); if (d === 0) k = 'press'; else { this.sel = (this.sel + d + m) % m; U.snd.sfx('tick'); return; } } else return;
      }
      if (k === 'wheel') { this.sel = (this.sel + a + m) % m; U.snd.sfx('tick'); this.err = ''; }
      else if (k === 'press') {
        var c = PICK[this.sel];
        if (c === 'del') { if (this.d) { this.d = this.d.slice(0, -1); U.snd.sfx('back'); } else U.snd.sfx('error'); }
        else if (c === 'ok') {
          var L = this.d.length;
          if (L !== 8 && L !== 12 && L !== 13) { this.err = 'needs 8, 12 or 13 digits'; U.snd.sfx('error'); return; }
          var chk = G().checkCode(this.d);
          if (!chk.ok) { this.err = chk.why || 'bad check digit'; U.snd.sfx('scanFail'); U.shake(2, 150); return; }
          U.snd.sfx('scanBeep'); U.flash(C.g, 150);
          U.go('reveal', { digits: this.d, mode: this.mode });
        } else if (this.d.length < 13) {
          this.d += c; U.snd.sfx('select');
          if (this.d.length === 13) this.sel = m - 1;
        } else U.snd.sfx('error');
      } else if (k === 'holdStart') { U.snd.sfx('back'); U.go('scan', { mode: this.mode }); }
    }
  });

  // ---------------- demo codes ----------------
  U.screen('demo', {
    music: 'scan',
    enter: function (a) {
      this.mode = a.mode; this.sel = 0;
      var list = (CB.scan && CB.scan.DEMO_CODES) || [{ code: '9300633603216', label: 'demo' }];
      this.codes = list.map(function (c) { return typeof c === 'string' ? { code: c, label: '' } : { code: String(c.code || c.digits), label: c.label || c.name || c.note || '' }; });
    },
    draw: function (g, t) {
      U.gfx.backdrop(g, 'scan', t);
      T(g, 'demo codes', 12, 10, { size: 22, color: C.g });
      U.rect(g, 12, 32, 216, 1, C.g3);
      var items = this.codes.map(function (c) { return { label: c.code, right: c.label.slice(0, 14).toLowerCase(), rightColor: C.g3 }; });
      U.panel(g, 8, 42, 224, 13 * 17 + 10, {});
      this.lt = U.list(g, items, this.sel, 12, 48, 212, 13, { rh: 17, size: 15 });
      U.hints(g, [['wheel', 'move'], ['press', 'scan'], ['hold', 'back']]);
    },
    input: function (k, a) {
      var self = this, n = this.codes.length;
      if (k === 'tap') { var i = U.listHit(a, 12, 48, 212, 17, this.lt ? this.lt.top : 0, n, 13); if (i < 0) return; this.sel = i; k = 'press'; }
      U.menuInput(this, k, a, n, function (i) { U.snd.sfx('scanBeep'); U.flash(C.g, 150); U.go('reveal', { digits: self.codes[i].code, mode: self.mode }); },
        function () { U.go('scan', { mode: self.mode }); });
    }
  });

  // ---------------- reveal: what came out of the code ----------------
  U.screen('reveal', {
    music: function (a) { return null; },
    enter: function (a) {
      this.a = a; this.pt = 0; this.done = false;
      var res = this.res = G().scanCode(a.digits, a.mode === 'first', a.format);
      this.kind = res.cooldown ? 'cooldown' : res.kind;
      this.info = G().applyScan(res);           // items added, heal done, dex seen, etc. → {lines:[], enemy, egg}
      var self = this;
      U.after(700, function () {
        var k = self.kind;
        if (k === 'encounter' || (k === 'glitch' && self.info.enemy)) { U.snd.sfx('encounter'); U.shake(3, 300); U.flash(C.red, 200); if (self.info.enemy) { var e = self.info.enemy[0]; U.after(500, function () { U.snd.cry(e.sp, e.variant); if (e.variant === 'holo') U.snd.sfx('holoShine'); }); } }
        else if (k === 'egg') U.snd.sfx('item');
        else if (k === 'item') U.snd.sfx('item');
        else if (k === 'heal') { U.snd.sfx('heal'); U.flash(C.g, 250); }
        else if (self.info.mega) { U.snd.sfx('megaShard'); U.shake(4, 600); U.flash(C.red, 300); }
        else if (k === 'glitch') { U.snd.sfx('scanFail'); U.shake(4, 500); U.flash(C.magenta, 250); }
        else if (k === 'cooldown') U.snd.sfx('error');
      });
    },
    update: function (dt) { this.pt += dt; },
    draw: function (g, t) {
      var k = this.kind, p = this.pt, info = this.info;
      var bd = k === 'encounter' && info.enemy ? (['battle_rust', 'battle_rot', 'battle_void'][G().sp(info.enemy[0].sp).tribe] || 'battle_void') : 'scan';
      U.gfx.backdrop(g, bd, t);
      if (k === 'glitch') { for (var i = 0; i < 18; i++) { g.fillStyle = ['rgba(255,79,216,0.25)', 'rgba(95,244,255,0.25)', 'rgba(0,0,0,0.5)'][i % 3]; g.fillRect(0, (i * 37 + t / 3) % 320 | 0, 240, 3 + (i % 4)); } }
      // header: the code
      U.rect(g, 0, 0, 240, 34, 'rgba(3,5,4,0.85)');
      U.drawBarcode(g, this.a.digits, 10, 6, 70, 20, 1, C.g3);
      T(g, this.a.digits, 230, 9, { size: 16, align: 'right', color: C.g2 });
      if (p < 700) {
        // decompress: scrolling hex
        for (var r = 0; r < 14; r++) { var s = ''; for (var c = 0; c < 22; c++) s += ((r * 7 + c * 13 + (t / 30 | 0)) % 16).toString(16); T(g, s, 120, 50 + r * 14, { size: 14, align: 'center', color: r % 3 ? C.g4 : C.g3, shadow: false }); }
        T(g, 'decompressing...', 120, 150, { size: 18, align: 'center', color: C.g });
        return;
      }
      var q = Math.min(1, (p - 700) / 400);
      if (info.mega) { k = 'mega'; }
      var head = { mega: 'MEGA SHARD', encounter: 'wild encounter!', egg: 'egg found', item: 'loot', heal: 'heal code', glitch: 'glitch!!', cooldown: 'code exhausted' }[k] || k;
      var hc = { mega: C.red2, encounter: C.red2, egg: C.rust2, item: C.yellow, heal: C.g, glitch: C.magenta, cooldown: C.dim }[k] || C.g;
      if ((k === 'encounter' || (k === 'glitch' && info.enemy)) && p < 1300 && (t / 80 | 0) % 2) { g.fillStyle = 'rgba(209,26,42,0.18)'; g.fillRect(0, 34, 240, 286); }
      T(g, head, 120, 44, { size: 26, align: 'center', color: hc, glow: hc });
      var cy = 150;
      if (info.enemy) {
        var e = info.enemy[0], sc = 3, s = U.ease.back(q);
        g.save(); g.translate(120, cy + 40); g.scale(s, s);
        g.fillStyle = 'rgba(0,0,0,0.5)'; g.beginPath(); g.ellipse(0, 0, 34, 7, 0, 0, Math.PI * 2); g.fill();
        if (q < 1) U.gfx.silhouette(g, e.sp, e.variant, { x: -48, y: -94, scale: sc, t: t }, k === 'glitch' ? C.magenta : C.red);
        else U.gfx.monster(g, e.sp, e.variant, { x: -48, y: -94, scale: sc, frame: (t / 450 | 0) % 2, t: t });
        g.restore();
      } else if (info.egg) {
        var sz = U.gfx.EGG(), es = 3, drop = (1 - U.ease.out(q)) * -120;
        U.gfx.egg(g, info.egg.style, { x: Math.round(120 - sz[0] * es / 2), y: Math.round(cy + 40 - sz[1] * es + drop), scale: es, wobble: q >= 1 ? 0.4 : 0, holo: info.egg.variant === 'holo', t: t });
      } else if (info.icon) {
        var bump = U.ease.back(q);
        if (info.mega) {
          for (var ri = 0; ri < 3; ri++) { var rp = ((t / 800) + ri / 3) % 1; g.strokeStyle = 'rgba(255,74,87,' + (1 - rp).toFixed(2) + ')'; g.lineWidth = 2; g.beginPath(); g.arc(120, cy, 16 + rp * 70, 0, Math.PI * 2); g.stroke(); }
          for (var bi = 0; bi < 12; bi++) { var ba = bi / 12 * Math.PI * 2 + t / 900; U.rect(g, Math.round(120 + Math.cos(ba) * 44), Math.round(cy + Math.sin(ba) * 44), 2, 2, bi % 2 ? C.red2 : C.rust2); }
          bump *= 1 + 0.06 * Math.sin(t / 120);
        }
        g.save(); g.translate(120, cy); g.scale(bump, bump); U.gfx.icon(g, info.icon, -24, -24, 3); g.restore();
        if (k === 'heal') { g.strokeStyle = 'rgba(125,255,160,' + (1 - ((t % 900) / 900)).toFixed(2) + ')'; g.lineWidth = 2; g.beginPath(); g.arc(120, cy, 20 + (t % 900) / 900 * 80, 0, Math.PI * 2); g.stroke(); }
      }
      // text panel
      U.panel(g, 8, 224, 224, 70, { border: hc });
      var lines = info.lines || [], yy = 229, room = 4;
      for (var li = 0; li < lines.length && room > 0; li++) {
        var wl = U.wrap(lines[li], 206, 15).slice(0, room);
        for (var w = 0; w < wl.length; w++) T(g, wl[w], 16, yy + w * 14, { size: 15, color: li === 0 ? C.bone : C.g2 });
        yy += wl.length * 14; room -= wl.length;
      }
      if (p > 1200 && (t / 500 | 0) % 2) T(g, '>', 222, 278, { size: 14, color: C.g });
      U.hints(g, [['press', info.enemy ? 'fight' : info.egg && info.hatchNow ? 'hatch' : 'ok']].concat(info.egg && info.hatchNow && this.a.mode !== 'first' ? [['hold', 'later']] : []));
    },
    input: function (k) {
      if (this.pt < 1100 || this.done) return;
      var info = this.info, mode = this.a.mode;
      if (k === 'press' || k === 'tap') {
        this.done = true; U.snd.sfx('select');
        if (info.enemy) U.go('battle', { enemy: info.enemy, wild: true, canCapture: info.canCapture !== false, kind: info.battleKind || 'wild', from: 'scan' });
        else if (info.egg && info.hatchNow) U.go('hatch', { egg: info.egg, from: mode === 'first' ? 'first' : 'scan' });
        else if (info.egg) U.go('home', { toast: 'egg added to your rack (bag)' });
        else U.go(mode === 'first' ? 'scan' : 'home', mode === 'first' ? { mode: 'first' } : {});
      } else if (k === 'holdStart' && info.egg && info.hatchNow && mode !== 'first') {
        this.done = true; U.snd.sfx('back'); G().stashEgg(info.egg); U.go('home', { toast: 'egg stored. hatch it from the bag' });
      }
    }
  });
})();

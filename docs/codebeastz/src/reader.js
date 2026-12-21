/* CODEBEASTZ — src/reader.js (owner: CODE)
 * Camera barcode reader. No BarcodeDetector on the G1 (no Play Services), so we decode in JS with the vendored
 * ZXing library (vendor/zxing-library-0.21.3.min.js → window.ZXing, Apache-2.0). Works offline.
 *
 *   CB.reader.available()                    → true if the decoder is loaded
 *   CB.reader.start(videoEl, onCode, opts?)  → grabs frames from a playing <video> ~4×/s and calls onCode(text, format)
 *                                              once per new code. opts {fps:4, repeatMs:3000, confirm:2, native:true}.
 *                                              Returns stop().
 *   CB.reader.stop()
 *   CB.reader.decode(source, {confirm:2})    → Promise<{text, format}|null>  (source: <video>, <canvas>, <img>, ImageBitmap)
 *                                              call ~4×/s; a code is returned once confirmed: two decoder stages agree on one
 *                                              frame, or two frames agree (confirm:1 = first read)
 *   CB.reader.decodeImageData(imageData)     → {text, format}|null   sync, ImageData-like {data, width, height}
 *   CB.reader.decodeLuminance(lum, w, h)     → {text, format}|null   sync, 8-bit greyscale, full effort (all stages +
 *                                              rotation). decodeImageData / decodeLuminance never confirm.
 *   CB.reader.openCamera(videoEl, facing?)   → Promise<MediaStream>  (G1 rotating camera: 'environment' | 'user')
 *   CB.reader.closeCamera(videoEl)
 *   CB.reader.workerState()                  → 'none'|'starting'|'ready'|'failed'. Frames are decoded in src/reader.worker.js
 *                                              when it can start (http/https), else on the main thread (file://).
 * format is lower-case ZXing naming: 'ean_13' | 'ean_8' | 'upc_a' | 'upc_e' | 'code_128' | 'code_39' | 'itf' ...
 * Pass it to CB.scan.decode(text, {format}) as the hint.
 */
(function (root) {
  var CB = root.CB = root.CB || {};
  var reader = CB.reader = CB.reader || {};
  var Z = function () { return root.ZXing || null; };
  var SCRIPT_URL = (typeof document !== 'undefined' && document.currentScript && document.currentScript.src) || null;
  var IN_WORKER = typeof importScripts === 'function' && typeof document === 'undefined';

  var zx = null;   // {reader, hints}
  function init() {
    if (zx) return zx;
    var ZX = Z();
    if (!ZX) return null;
    var F = ZX.BarcodeFormat, hints = new Map();
    hints.set(ZX.DecodeHintType.POSSIBLE_FORMATS, [F.EAN_13, F.EAN_8, F.UPC_A, F.UPC_E, F.CODE_128, F.CODE_39, F.ITF, F.QR_CODE]);   // QR: DATAVORE link codes (DV1-…)
    // no TRY_HARDER: it scans every row (~250 ms per empty 640x480 frame on a desktop, seconds on the G1). Without it
    // zxing scans 15 rows around the middle (~5 ms). We make up for it by alternating zoom / binarizer / rotation per frame.
    var r = new ZX.MultiFormatReader();
    r.setHints(hints);
    // a second reader with TRY_HARDER (scans every row) for the occasional "hard" pass on low-contrast/blurry frames.
    // ~50x slower, so it only runs every few frames, ideally in the worker.
    var hh = new Map(hints); hh.set(ZX.DecodeHintType.TRY_HARDER, true);
    var rh = new ZX.MultiFormatReader(); rh.setHints(hh);
    zx = { reader: r, hard: rh, hints: hints, ZX: ZX };
    return zx;
  }
  reader.available = function () { return !!Z() || workerState === 'ready'; };

  function fmtName(f) {
    var ZX = Z(), n = ZX && ZX.BarcodeFormat[f];
    return (typeof n === 'string' ? n : String(f)).toLowerCase();
  }

  function tryOne(lum, w, h, global, hard) {
    var z = zx, ZX = z.ZX, rd = hard ? z.hard : z.reader;
    try {
      var src = new ZX.RGBLuminanceSource(lum, w, h);
      var bin = global ? new ZX.GlobalHistogramBinarizer(src) : new ZX.HybridBinarizer(src);
      var res = rd.decodeWithState(new ZX.BinaryBitmap(bin));
      return res ? { text: res.getText(), format: fmtName(res.getBarcodeFormat()) } : null;
    } catch (e) {
      return null;   // NotFound / Checksum / Format exceptions are normal "no code in this frame"
    } finally {
      try { rd.reset(); } catch (e2) { }
    }
  }
  function transpose(lum, w, h) {
    var out = new Uint8ClampedArray(w * h);
    for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) out[x * h + (h - 1 - y)] = lum[y * w + x];
    return out;
  }
  // 1D bars are vertical: averaging vf rows kills sensor noise without smearing the bars; an optional horizontal
  // unsharp mask counters focus blur. Returns a shorter image (h / vf rows).
  // stretch the 2nd..98th luminance percentile to 0..255 (dim, low-contrast webcam frames)
  function stretchContrast(a) {
    var hist = new Uint32Array(256), n = a.length, i;
    for (i = 0; i < n; i++) hist[a[i]]++;
    var lo = 0, hi = 255, c = 0;
    for (i = 0; i < 256; i++) { c += hist[i]; if (c >= n * 0.02) { lo = i; break; } }
    c = 0;
    for (i = 255; i >= 0; i--) { c += hist[i]; if (c >= n * 0.02) { hi = i; break; } }
    if (hi - lo < 8 || (lo < 10 && hi > 245)) return a;
    var k = 255 / (hi - lo);
    for (i = 0; i < n; i++) a[i] = (a[i] - lo) * k;
    return a;
  }
  function prep(lum, w, h, vf, amt, rad, stretch) {
    var h2 = Math.max(1, Math.floor(h / vf)), out = new Uint8ClampedArray(w * h2), x, y, k;
    for (y = 0; y < h2; y++) {
      var o = y * w, base = y * vf * w;
      for (x = 0; x < w; x++) { var s = 0; for (k = 0; k < vf; k++) s += lum[base + k * w + x]; out[o + x] = s / vf; }
    }
    if (stretch) stretchContrast(out);
    if (!amt) return { lum: out, w: w, h: h2 };
    var sh = new Uint8ClampedArray(w * h2);
    for (y = 0; y < h2; y++) {
      var oo = y * w;
      for (x = 0; x < w; x++) {
        var t = 0, n = 0;
        for (k = -rad; k <= rad; k++) { var xx = x + k < 0 ? 0 : x + k >= w ? w - 1 : x + k; t += out[oo + xx]; n++; }
        var v = out[oo + x]; sh[oo + x] = v + amt * (v - t / n);
      }
    }
    return { lum: sh, w: w, h: h2 };
  }
  // staged attempts, cheapest / most likely first. Each is ~1-5 ms on a desktop for a 720 px frame.
  var STAGES = [
    { vf: 4, global: true },                    // denoised rows (best all-rounder)
    { vf: 1, global: false },                   // raw frame, local thresholds (uneven light / shadows)
    { vf: 8, amt: 1.5, rad: 2, global: true },  // heavy denoise + sharpen (out-of-focus)
    { vf: 8, stretch: true, global: true, hard: true }  // TRY_HARDER (every row) on denoised, contrast-stretched rows: every row, local thresholds (low contrast; slow, see HARD)
  ];
  reader.HARD_STAGE = 3;
  function attempt(lum, w, h, st) {
    if (st.vf === 1 && !st.amt && !st.stretch) return tryOne(lum, w, h, st.global, st.hard);
    var p = prep(lum, w, h, st.vf, st.amt, st.rad, st.stretch);
    return p.h >= 8 ? tryOne(p.lum, p.w, p.h, st.global, st.hard) : null;
  }
  function scanLum(lum, w, h, stages) {
    for (var i = 0; i < stages.length; i++) { var r = attempt(lum, w, h, STAGES[stages[i]]); if (r) { r.stage = stages[i]; return r; } }
    return null;
  }
  // a second, different stage agreeing on the same frame = a confirmed read (stray misreads don't repeat across stages)
  function verify(lum, w, h, r) {
    for (var i = 0; i < STAGES.length; i++) {
      if (i === r.stage || STAGES[i].hard) continue;
      var x = attempt(lum, w, h, STAGES[i]);
      if (x && x.text === r.text) return true;
    }
    return false;
  }
  // decodeLuminance(lum, w, h, {rotate:true, hard:false, stages:[0,1,2], verify:false}) → {text, format, stage, rotated?, verified?}|null
  reader.decodeLuminance = function (lum, w, h, opts) {
    opts = opts || {};
    if (!init()) return null;
    var stages = opts.stages || (opts.hard ? [0, 1, 2, 3] : [0, 1, 2]);
    var r = opts.onlyRotated ? null : scanLum(lum, w, h, stages), L = lum, W = w, H = h;
    if (!r && (opts.rotate !== false || opts.onlyRotated)) {   // barcode held vertically
      L = transpose(lum, w, h); W = h; H = w;
      r = scanLum(L, W, H, stages);
      if (r) r.rotated = true;
    }
    if (r && opts.verify) r.verified = verify(L, W, H, r);
    // last resort for the G1's soft close-up focus: the blur-tolerant EAN/UPC fitter (src/blurean.js)
    if (!r && opts.blur && root.CB && root.CB.blurean) {
      try { r = root.CB.blurean.decode(lum, w, h, { rotate: opts.rotate !== false }); } catch (e) { r = null; }
    }
    return r;
  };
  function toLum(data, w, h) {
    var n = w * h, lum = new Uint8ClampedArray(n);
    for (var i = 0, j = 0; i < n; i++, j += 4) lum[i] = (data[j] * 77 + data[j + 1] * 150 + data[j + 2] * 29) >> 8;
    return lum;
  }
  reader.decodeImageData = function (img, opts) {
    return reader.decodeLuminance(toLum(img.data, img.width, img.height), img.width, img.height, opts);
  };

  // ---------------- frame grabbing ----------------
  var cv = null, cx = null, frameNo = 0;
  function canvas() {
    if (!cv) {
      cv = (typeof OffscreenCanvas !== 'undefined') ? new OffscreenCanvas(640, 480) : document.createElement('canvas');
      cx = cv.getContext('2d', { willReadFrequently: true });
    }
    return cx;
  }
  function srcSize(s) {
    return { w: s.videoWidth || s.naturalWidth || s.width || 0, h: s.videoHeight || s.naturalHeight || s.height || 0 };
  }
  // grab a centre region (1/zoom of the frame), scaled so its long side ≤ maxW
  function grab(source, zoom, maxW) {
    var sz = srcSize(source);
    if (!sz.w || !sz.h) return null;
    var sw = sz.w / zoom, sh = sz.h / zoom, sx = (sz.w - sw) / 2, sy = (sz.h - sh) / 2;
    var scale = Math.min(zoom > 1 ? 2 : 1, maxW / Math.max(sw, sh));   // zoomed crops may upscale (small/far codes)
    var w = Math.max(1, Math.round(sw * scale)), h = Math.max(1, Math.round(sh * scale));
    var c = canvas();
    if (cv.width !== w) cv.width = w;
    if (cv.height !== h) cv.height = h;
    c.imageSmoothingEnabled = true;
    c.drawImage(source, sx, sy, sw, sh, 0, 0, w, h);
    return c.getImageData(0, 0, w, h);
  }
  // Per-frame strategies (zoom = centre crop factor, rot = barcode held vertically). We cycle through them, one per
  // frame, so each frame stays cheap on the G1; once one reads a code we stick to it for the next frames.
  // `hard` adds the TRY_HARDER stage (dim / low contrast frames): only in the worker, where it can't stutter the UI,
  // and only on the smaller zoomed crop to keep that frame affordable on the G1's MT6765.
  reader.STRATEGIES = [{ zoom: 1 }, { zoom: 1.6 }, { zoom: 1.3, hard: true }, { zoom: 2.2 }, { zoom: 1, hard: true }, { zoom: 1.6, hard: true }];
  var sticky = null;
  function pickStrategy() {
    frameNo++;
    var S = reader.STRATEGIES;
    return sticky && Date.now() - sticky.at < 2500 ? sticky.st : S[frameNo % S.length];
  }
  function noteResult(st, r) {
    if (r) { sticky = { st: st, at: Date.now() }; r.zoom = st.zoom; }
    else if (sticky && sticky.st === st) sticky = null;   // it stopped working: go back to cycling
    return r;
  }
  function frameJob(source) {
    var st = pickStrategy();
    var img = grab(source, st.zoom, frameNo % 4 === 0 || st.hard ? 640 : 800);
    if (!img) return null;
    return { st: st, lum: toLum(img.data, img.width, img.height), w: img.width, h: img.height,
      opts: { rotate: true, verify: true, blur: frameNo % 4 === 0, stages: st.hard && workerState === 'ready' && frameNo % 2 === 0 ? [0, 1, 2, 3] : [0, 1, 2] } };
  }
  // sync, main thread
  reader.decodeFrame = function (source) {
    if (!init()) return null;
    var job = frameJob(source);
    if (!job) return null;
    return noteResult(job.st, reader.decodeLuminance(job.lum, job.w, job.h, job.opts));
  };

  // ---------------- worker (off main thread) ----------------
  var worker = null, workerState = 'none', jobs = {}, jobId = 0;   // none | starting | ready | failed
  reader.useWorker = true;
  function workerUrl() { return SCRIPT_URL ? SCRIPT_URL.replace(/reader\.js(\?.*)?$/, 'reader.worker.js') : null; }
  function startWorker() {
    if (workerState !== 'none' || IN_WORKER || !reader.useWorker || typeof Worker === 'undefined') { if (workerState === 'none') workerState = 'failed'; return; }
    var url = workerUrl();
    if (!url) { workerState = 'failed'; return; }
    try {
      workerState = 'starting';
      worker = new Worker(url);
      worker.onmessage = function (e) {
        var d = e.data || {};
        if (d.ready) { workerState = d.zxing ? 'ready' : 'failed'; return; }
        var j = jobs[d.id]; if (!j) return;
        delete jobs[d.id];
        reader.lastMs = d.ms;
        j.resolve(noteResult(j.st, d.r));
      };
      worker.onerror = function () { workerState = 'failed'; for (var k in jobs) { jobs[k].resolve(null); delete jobs[k]; } };
      setTimeout(function () { if (workerState === 'starting') workerState = 'failed'; }, 4000);
    } catch (e) { workerState = 'failed'; worker = null; }
  }
  reader.workerState = function () { return workerState; };
  // async frame decode: worker when ready, else main thread
  reader.stats = { frames: 0, hits: 0, ms: 0, w: 0, h: 0, last: '' };
  function stat(source, r, ms) {
    var S = reader.stats, sz = srcSize(source); S.frames++; S.w = sz.w; S.h = sz.h; if (ms != null) S.ms = ms;
    if (r) { S.hits++; S.last = r.format + ':' + r.text; }
    return r;
  }
  reader.decodeFrameAsync = function (source) {
    if (!init() && workerState !== 'ready') return Promise.resolve(null);
    if (workerState === 'none') startWorker();
    if (workerState !== 'ready') {
      var t0 = Date.now(), r0 = reader.decodeFrame(source);
      reader.lastMs = Date.now() - t0;
      return Promise.resolve(stat(source, r0, reader.lastMs));
    }
    var job = frameJob(source);
    if (!job) return Promise.resolve(null);
    return new Promise(function (resolve) {
      var id = ++jobId;
      var t1 = Date.now(); jobs[id] = { resolve: function (r) { resolve(stat(source, r, Date.now() - t1)); }, st: job.st };
      worker.postMessage({ id: id, lum: job.lum, w: job.w, h: job.h, opts: job.opts }, [job.lum.buffer]);
    });
  };

  // Confirmation: a code is only reported once it has been read `confirm` times within `windowMs`. Single stray
  // misreads (e.g. an EAN-8 "found" inside half of an EAN-13) are then dropped. confirm:1 disables it.
  function confirmer(confirm, windowMs) {
    var seen = {};
    return function (r) {
      if (!r) return null;
      if (confirm <= 1) return r;
      if (!r.blur && /^(ean_13|upc_a)$/.test(r.format) && /^\d{12,13}$/.test(r.text)) return r;   // blur fits still need 2 frames
      var now = Date.now(), k = r.text, e = seen[k];
      for (var key in seen) if (now - seen[key].at > windowMs) delete seen[key];
      var w = r.verified ? 2 : 1;
      if (!e) { e = seen[k] = { n: 0, at: now }; }
      e.n += w; e.at = now;
      if (e.n >= confirm) { delete seen[k]; return r; }
      return null;
    };
  }
  var decodeConfirm = null, decodeConfirmN = 0;
  // decode(source, {confirm:2}) → Promise<{text, format}|null>. Call it repeatedly (e.g. 4×/s); with the default
  // confirm:2 a code comes back on the second matching read (~0.25-0.5 s), never from a single stray read.
  reader.decode = function (source, opts) {
    opts = opts || {};
    var n = opts.confirm == null ? 2 : opts.confirm;
    if (!decodeConfirm || decodeConfirmN !== n) { decodeConfirm = confirmer(n, 2000); decodeConfirmN = n; }
    return reader.decodeFrameAsync(source).then(function (r) { return decodeConfirm(r); }, function () { return null; });
  };

  // ---------------- continuous scanning ----------------
  var loop = null;
  reader.start = function (video, onCode, opts) {
    reader.stop();
    opts = opts || {};
    var fps = opts.fps || 4, repeatMs = opts.repeatMs == null ? 3000 : opts.repeatMs;
    var last = { text: null, at: 0 }, busy = false;
    var conf = confirmer(opts.confirm == null ? 2 : opts.confirm, 2000);
    var native = null;
    if (opts.native !== false && root.BarcodeDetector) {   // use the platform detector where it exists (desktop Chrome)
      try { native = new root.BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'itf', 'qr_code'] }); } catch (e) { native = null; }
    }
    var me = { stopped: false };
    function hit(r) {
      if (!r || !r.text) return;
      var now = Date.now();
      if (r.text === last.text && now - last.at < repeatMs) { last.at = now; return; }
      last = { text: r.text, at: now };
      try { onCode(r.text, r.format); } catch (e) { if (root.console) console.error(e); }
    }
    function tick() {
      if (me.stopped) return;
      me.timer = setTimeout(tick, 1000 / fps);
      if (busy || !video || video.readyState < 2) return;
      busy = true;
      if (native) {
        native.detect(video).then(function (codes) {
          busy = false;
          if (codes && codes.length) hit({ text: codes[0].rawValue, format: codes[0].format });
          else return reader.decodeFrameAsync(video).then(function (r) { hit(conf(r)); });
        }, function () { busy = false; native = null; });
      } else {
        reader.decodeFrameAsync(video).then(function (r) { busy = false; hit(conf(r)); }, function () { busy = false; });
      }
    }
    tick();
    loop = me;
    return reader.stop;
  };
  reader.stop = function () {
    if (loop) { loop.stopped = true; clearTimeout(loop.timer); loop = null; }
  };
  reader.running = function () { return !!loop; };

  // ---------------- camera helpers (optional; GUI may use its own) ----------------
  // The G1's eye is one camera on a motor: asking for the front ('user') or rear ('environment') camera is what turns it.
  // Same logic as film cam docs/app.js openStream(): facingMode exact first, else pick by position in the device list.
  //   CB.reader.openCamera(video, facing='environment') → Promise<MediaStream> (resolves once the video has frames)
  //   CB.reader.closeCamera(video)
  var cams = [];
  reader.openCamera = function (video, facing) {
    facing = facing || 'environment';
    var md = root.navigator && navigator.mediaDevices;
    if (!md || !md.getUserMedia) return Promise.reject(new Error('no camera api'));
    var size = { width: { ideal: 1280 }, height: { ideal: 960 } };
    reader.closeCamera(video);
    return md.getUserMedia({ video: { facingMode: { exact: facing }, width: size.width, height: size.height }, audio: false })
      .catch(function (e) {
        if (e && e.name === 'NotAllowedError') throw e;
        return (cams.length ? Promise.resolve(cams) : md.enumerateDevices().then(function (d) { cams = d.filter(function (x) { return x.kind === 'videoinput'; }); return cams; }))
          .then(function (list) {
            var pick = list.length > 1 ? list[facing === 'user' ? 1 : 0] : list[0];
            return md.getUserMedia({ video: pick ? { deviceId: { exact: pick.deviceId }, width: size.width, height: size.height } : { facingMode: facing }, audio: false });
          });
      })
      .then(function (stream) {
        video.setAttribute('playsinline', ''); video.muted = true;
        video.srcObject = stream;
        var p = video.play(); if (p && p.catch) p.catch(function () { });
        return new Promise(function (res) {
          if (video.readyState >= 2) return res(stream);
          var done = false, fin = function () { if (!done) { done = true; res(stream); } };
          video.addEventListener('loadeddata', fin, { once: true });
          setTimeout(fin, 3000);
        });
      });
  };
  reader.closeCamera = function (video) {
    if (video && video.srcObject) { video.srcObject.getTracks().forEach(function (t) { t.stop(); }); video.srcObject = null; }
  };
})(typeof window !== 'undefined' ? window : globalThis);

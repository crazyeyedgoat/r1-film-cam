/* CODEBEASTZ — src/platform.js (owner: CODE)
 * The one place that knows where the game is running. Loads standalone, no dependencies.
 *
 *   CB.TITLE / CB.TAGLINE        the game's name and tagline (rename the game HERE, nowhere else)
 *   CB.platform.kind             'g1'  (goat_os launcher on the r1: window.GoatNative bridge, behaviour unchanged)
 *                                'app' (Capacitor Android app)
 *                                'web' (any other browser: iPhone / Android / desktop → phone layout)
 *                                override for testing: ?platform=g1|app|web  (remembered in localStorage 'codebeastz:platform';
 *                                ?platform=auto clears it)
 *   CB.platform.isPhone          app, or a touch phone browser
 *   CB.platform.isIOS / isAndroid / standalone (installed to the home screen / running as the app)
 *   CB.platform.vibrateSupported true where haptic() can actually buzz (app; Android browsers; never iOS Safari, never the G1)
 *   CB.platform.haptic(p)        p: 'tick'|'select'|'hit'|'crit'|'capture'|'hatch'|'levelUp'|'error'|'success'|'heavy' | ms | [ms...]
 *   CB.platform.scanNative(opts) → Promise<{text, format, native:true}|null>. App only (the property is null on 'g1'/'web'):
 *                                ML Kit's full-screen Google code scanner. Resolves null when cancelled or unavailable;
 *                                CB.platform.lastScanError says why: 'cancelled' (user backed out: stay in native mode) or
 *                                'unsupported' | 'installing' | 'permission' | 'error: ...' (switch to the camera + CB.reader).
 *   CB.platform.share(text)      → Promise<boolean>  (native share sheet / Web Share / clipboard)
 *   CB.platform.installHint()    → {show, ios, android, text, prompt?()}  one-time "add to home screen" hint (web only)
 *   CB.platform.dismissInstallHint()
 *   CB.platform.onBack(fn)       Android back button / gesture in the app (fn() → true if handled); default: nothing
 * Side effects on load: sets <html data-platform="..."> and, in 'web' mode only, registers the offline service worker (sw.js).
 */
(function (root) {
  var CB = root.CB = root.CB || {};
  CB.TITLE = 'DATAVORE';
  CB.TAGLINE = 'scan. hatch. fight. breed.';

  var P = CB.platform = CB.platform || {};
  var nav = root.navigator || {}, ua = String(nav.userAgent || '');
  var LS = 'codebeastz:platform';

  function store() { try { return root.localStorage || null; } catch (e) { return null; } }
  function cap() { return root.Capacitor || null; }
  function plugin(name) { var c = cap(); return c && c.Plugins ? c.Plugins[name] : null; }
  P.plugin = plugin;

  function detect() {
    var q = null;
    try { q = root.location && /[?&]platform=(g1|app|web|auto)\b/.exec(root.location.search); } catch (e) { }
    var s = store();
    if (q) { if (s) { try { if (q[1] === 'auto') s.removeItem(LS); else s.setItem(LS, q[1]); } catch (e) { } } if (q[1] !== 'auto') return q[1]; }
    else if (s) { try { var o = s.getItem(LS); if (o === 'g1' || o === 'app' || o === 'web') return o; } catch (e) { } }
    if (root.GoatNative) return 'g1';                                         // goat_os injects this bridge into its WebView
    var c = cap();
    if (c && ((c.isNativePlatform && c.isNativePlatform()) || c.platform === 'android')) return 'app';
    return 'web';
  }
  P.detect = detect;
  P.kind = detect();
  P.isIOS = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && nav.maxTouchPoints > 1);
  P.isAndroid = /Android/.test(ua);
  var coarse = false;
  try { coarse = !!(root.matchMedia && root.matchMedia('(pointer: coarse)').matches); } catch (e) { }
  P.isPhone = P.kind === 'app' || (P.kind === 'web' && (P.isIOS || P.isAndroid || /Mobi/.test(ua) || coarse));
  P.standalone = P.kind === 'app' || !!nav.standalone ||
    (function () { try { return root.matchMedia('(display-mode: standalone)').matches; } catch (e) { return false; } })();
  P.vibrateSupported = P.kind === 'app' ? true : P.kind === 'web' ? (typeof nav.vibrate === 'function' && !P.isIOS)
    : !!(root.GoatNative && typeof root.GoatNative.vibrate === 'function');      // g1/pocket: newer goat_os builds only

  // ---------------- haptics ----------------
  var PATTERNS = {   // [impact style for the app, vibrate pattern for the web]
    tick: ['LIGHT', 8], select: ['LIGHT', 14], hit: ['MEDIUM', 28], crit: ['HEAVY', [40, 30, 60]], capture: ['HEAVY', [30, 60, 30, 60, 90]],
    hatch: ['HEAVY', [20, 40, 20, 40, 120]], levelUp: ['success', [20, 30, 20, 30, 60]], success: ['success', [20, 40, 60]],
    error: ['error', [60, 40, 60]], heavy: ['HEAVY', 70]
  };
  var lastBuzz = 0;
  P.haptic = function (p) {
    // POCKET (g1, edited by GUI): goat_os ≥ the scanner build has GoatNative.vibrate(json [[atMs, durMs, strength0..1], ...]), scheduled natively
    if (P.kind === 'g1') {
      var GN = root.GoatNative;
      if (!GN || typeof GN.vibrate !== 'function' || p == null) return false;
      var list = Array.isArray(p) && Array.isArray(p[0]) ? p
        : Array.isArray(p) ? p.map(function (ms, i) { var at = 0; for (var k = 0; k < i; k++) at += p[k]; return i % 2 ? null : [at, ms, 0.6]; }).filter(Boolean)
        : typeof p === 'number' ? [[0, p, 0.6]] : [[0, p === 'heavy' || p === 'crit' ? 60 : p === 'tick' ? 8 : 25, p === 'heavy' ? 1 : 0.6]];
      try { GN.vibrate(JSON.stringify(list)); return true; } catch (e) { return false; }
    }
    if (!P.vibrateSupported || p == null) return false;
    var now = Date.now();
    if (now - lastBuzz < 25 && (p === 'tick' || p === 'select')) return false;   // no buzz-storms when spinning the dial
    lastBuzz = now;
    var spec = typeof p === 'string' ? PATTERNS[p] : null;
    try {
      if (P.kind === 'app') {
        var H = plugin('Haptics');
        if (!H) return false;
        if (spec && (spec[0] === 'success' || spec[0] === 'error')) H.notification({ type: spec[0] === 'success' ? 'SUCCESS' : 'ERROR' });
        else if (spec) H.impact({ style: spec[0] });
        else H.vibrate({ duration: Array.isArray(p) ? p.reduce(function (a, b) { return a + b; }, 0) : +p || 20 });
        return true;
      }
      return nav.vibrate(spec ? spec[1] : p);
    } catch (e) { return false; }
  };

  // ---------------- native scanning (app) ----------------
  var ML_FORMATS = ['EAN_13', 'EAN_8', 'UPC_A', 'UPC_E', 'CODE_128', 'CODE_39', 'ITF'];
  P.lastScanError = null;
  P.scanNativeAvailable = function () { return P.kind === 'app' && !!plugin('BarcodeScanner'); };
  var scanNative = function (opts) {
    opts = opts || {};
    var B = plugin('BarcodeScanner');
    if (P.kind !== 'app' || !B) { P.lastScanError = 'unsupported'; return Promise.resolve(null); }
    function fail(why) { P.lastScanError = why; return null; }
    return Promise.resolve(B.isSupported ? B.isSupported() : { supported: true })
      .then(function (s) {
        if (s && s.supported === false) throw { cb: 'unsupported' };
        // the Google code scanner is a Play Services module: if it isn't installed yet, start the download and fall back
        if (!B.isGoogleBarcodeScannerModuleAvailable) return null;
        return B.isGoogleBarcodeScannerModuleAvailable().then(function (r) {
          if (r && r.available === false) {
            try { B.installGoogleBarcodeScannerModule(); } catch (e) { }
            throw { cb: 'installing' };
          }
        });
      })
      .then(function () { return B.scan({ formats: opts.formats || ML_FORMATS }); })
      .then(function (res) {
        var b = res && res.barcodes && res.barcodes[0];
        if (!b || !(b.rawValue || b.displayValue)) return fail('cancelled');
        P.lastScanError = null;
        return { text: String(b.rawValue || b.displayValue), format: String(b.format || '').toLowerCase(), native: true };
      })
      .catch(function (e) {
        if (e && e.cb) return fail(e.cb);
        var msg = String((e && (e.message || e.code)) || e || '').toLowerCase();
        if (/cancel/.test(msg)) return fail('cancelled');
        if (/permission|denied/.test(msg)) return fail('permission');
        if (/play services|google|module|unavailable|not available/.test(msg)) return fail('unsupported');
        return fail('error: ' + msg.slice(0, 80));
      });
  };
  // only the app has a native scanner: elsewhere scanNative is null, so `if (CB.platform.scanNative)` picks the right UI
  // The owner prefers scanning inside the game (keeps the look and the music): the Google scanner is OFF.
  // The in-game camera still decodes natively where the WebView has BarcodeDetector (see src/reader.js).
  // Flip USE_GOOGLE_SCANNER to true to bring the ML Kit full-screen scanner back.
  var USE_GOOGLE_SCANNER = false;
  P.scanNative = P.kind === 'app' && USE_GOOGLE_SCANNER ? scanNative : null;
  P.scanNativeAny = P.kind === 'app' ? scanNative : null;     // still reachable for tests / a future option

  // ---------------- share ----------------
  P.share = function (text, title) {
    title = title || CB.TITLE;
    try {
      var S = P.kind === 'app' ? plugin('Share') : null;
      if (S) return S.share({ title: title, text: text, dialogTitle: title }).then(function () { return true; }, function () { return false; });
      if (nav.share) return nav.share({ title: title, text: text }).then(function () { return true; }, function () { return false; });
      if (nav.clipboard && nav.clipboard.writeText) return nav.clipboard.writeText(text).then(function () { return true; }, function () { return false; });
    } catch (e) { }
    return Promise.resolve(false);
  };

  // ---------------- install hint (web) ----------------
  var deferredPrompt = null;
  if (P.kind === 'web' && root.addEventListener) {
    root.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); deferredPrompt = e; });
  }
  P.installHint = function () {
    var s = store(), dismissed = false;
    try { dismissed = !!(s && s.getItem('codebeastz:installHint')); } catch (e) { }
    if (P.kind !== 'web' || P.standalone || dismissed) return { show: false };
    if (P.isIOS) return { show: true, ios: true, text: 'tap Share, then "Add to Home Screen" to install ' + CB.TITLE.toLowerCase() };
    if (deferredPrompt) return { show: true, android: true, text: 'install ' + CB.TITLE.toLowerCase() + ' as an app',
      prompt: function () { var d = deferredPrompt; deferredPrompt = null; d.prompt(); return d.userChoice; } };
    if (P.isAndroid) return { show: true, android: true, text: 'menu ⋮ → "Add to Home screen" to install ' + CB.TITLE.toLowerCase() };
    return { show: false };
  };
  P.dismissInstallHint = function () { var s = store(); try { if (s) s.setItem('codebeastz:installHint', '1'); } catch (e) { } };

  // ---------------- app: back button, full screen ----------------
  var backFns = [];
  P.onBack = function (fn) { backFns.push(fn); return function () { backFns = backFns.filter(function (f) { return f !== fn; }); }; };
  if (P.kind === 'app') {
    var A = plugin('App');
    if (A && A.addListener) A.addListener('backButton', function () {
      for (var i = backFns.length - 1; i >= 0; i--) { try { if (backFns[i]()) return; } catch (e) { } }
    });
    var SB = plugin('StatusBar');
    if (SB) { try { SB.setOverlaysWebView({ overlay: true }); SB.setStyle({ style: 'DARK' }); SB.hide(); } catch (e) { } }
  }

  // ---------------- page markers + offline (web only; the G1 and the app never get a service worker) ----------------
  try { if (root.document && root.document.documentElement) root.document.documentElement.setAttribute('data-platform', P.kind); } catch (e) { }
  // web: manifest + iOS home-screen tags + theme colour (added here so the G1's page stays exactly as it was)
  P.addWebHeadTags = function () {
    var d = root.document; if (!d || !d.head) return;
    function tag(name, attrs) {
      var sel = name + Object.keys(attrs).filter(function (k) { return k === 'rel' || k === 'name'; }).map(function (k) { return '[' + k + '="' + attrs[k] + '"]'; }).join('');
      if (d.head.querySelector(sel)) return;
      var el = d.createElement(name); for (var k in attrs) el.setAttribute(k, attrs[k]); d.head.appendChild(el);
    }
    tag('link', { rel: 'manifest', href: 'manifest.webmanifest' });
    tag('meta', { name: 'theme-color', content: '#030504' });
    tag('meta', { name: 'mobile-web-app-capable', content: 'yes' });
    tag('meta', { name: 'apple-mobile-web-app-capable', content: 'yes' });
    tag('meta', { name: 'apple-mobile-web-app-status-bar-style', content: 'black-translucent' });
    tag('meta', { name: 'apple-mobile-web-app-title', content: CB.TITLE });
    tag('link', { rel: 'apple-touch-icon', href: 'icons/apple-touch-icon.png' });
    tag('link', { rel: 'icon', href: 'icons/favicon-32.png' });
  };
  if (P.kind === 'web') { try { P.addWebHeadTags(); } catch (e) { } }
  P.serviceWorker = null;
  if (P.kind === 'web' && !P.noServiceWorker && nav.serviceWorker && root.location && /^https:$|^http:$/.test(root.location.protocol) &&
      (root.location.protocol === 'https:' || /^(localhost|127\.0\.0\.1)$/.test(root.location.hostname))) {
    var reg = function () {
      nav.serviceWorker.register('sw.js').then(function (r) { P.serviceWorker = r; }, function () { });
    };
    if (root.document && root.document.readyState === 'complete') reg(); else root.addEventListener('load', reg);
  }
})(typeof window !== 'undefined' ? window : globalThis);

/* CODEBEASTZ — src/blurean.js (lead)
 * A blur-tolerant EAN-13 / UPC-A decoder for the G1's soft close-up camera.
 * ZXing binarises first, so it fails once the blur is more than ~half a bar wide. This one never binarises:
 * it averages a band of rows into a 1-D light curve, finds the barcode's extent, then FITS the 95-module EAN
 * model to the curve (start position x module width x blur), correlating every digit against blurred
 * templates, and only accepts a result whose parity pattern and check digit are valid.
 *   CB.blurean.decode(lum, w, h, {rotate:true}) -> {text, format:'ean_13'|'upc_a', score} | null
 */
(function (root) {
  'use strict';
  var CB = root.CB = root.CB || {};
  var L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'];
  var G = L.map(function (p) { return p.split('').reverse().map(function (b) { return b === '1' ? '0' : '1'; }).join('').split('').reverse().join(''); });
  // G codes are the bitwise complement of R, reversed; R = complement of L
  var R = L.map(function (p) { return p.split('').map(function (b) { return b === '1' ? '0' : '1'; }).join(''); });
  G = R.map(function (p) { return p.split('').reverse().join(''); });
  var PAR = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];
  var SIGMAS = [0.3, 0.6, 0.9];          // blur, in modules

  // template for a 7-module digit, as the expected (dark=+1) value at each module after a blur of sigma modules.
  // Neighbouring modules outside the digit are unknown, so they count as 0 (mid grey).
  function blurTemplate(bits, sigma) {
    var t = new Float32Array(7);
    for (var i = 0; i < 7; i++) {
      var s = 0, ws = 0;
      for (var j = -3; j < 10; j++) {
        var d = j - i, wgt = Math.exp(-d * d / (2 * sigma * sigma + 1e-6)) + (d === 0 ? 1e-3 : 0);
        var v = (j >= 0 && j < 7) ? (bits[j] === '1' ? 1 : -1) : 0;
        s += v * wgt; ws += wgt;
      }
      t[i] = s / ws;
    }
    var m = 0, n = 0; for (i = 0; i < 7; i++) m += t[i]; m /= 7;
    for (i = 0; i < 7; i++) { t[i] -= m; n += t[i] * t[i]; }
    n = Math.sqrt(n) || 1; for (i = 0; i < 7; i++) t[i] /= n;
    return t;
  }
  var TPL = SIGMAS.map(function (s) {
    return { L: L.map(function (b) { return blurTemplate(b, s); }), G: G.map(function (b) { return blurTemplate(b, s); }), R: R.map(function (b) { return blurTemplate(b, s); }) };
  });

  // band of rows [y0, y1) averaged into one line, inverted so dark bars are high
  function band(lum, w, y0, y1) {
    var out = new Float32Array(w), n = y1 - y0;
    for (var y = y0; y < y1; y++) { var o = y * w; for (var x = 0; x < w; x++) out[x] += lum[o + x]; }
    for (x = 0; x < w; x++) out[x] = 255 - out[x] / n;
    return out;
  }
  // normalise to roughly [-1, 1] with a running min/max envelope (handles uneven light and low contrast)
  function normalise(s, win) {
    var n = s.length, out = new Float32Array(n), lo = new Float32Array(n), hi = new Float32Array(n);
    for (var i = 0; i < n; i++) {
      var a = Math.max(0, i - win), b = Math.min(n - 1, i + win), mn = 1e9, mx = -1e9;
      for (var j = a; j <= b; j += 2) { var v = s[j]; if (v < mn) mn = v; if (v > mx) mx = v; }
      lo[i] = mn; hi[i] = mx;
    }
    for (i = 0; i < n; i++) { var r = hi[i] - lo[i]; out[i] = r < 6 ? 0 : (2 * (s[i] - lo[i]) / r - 1); }
    return out;
  }
  // where on the line is the barcode? longest busy stretch (lots of edges) bounded by calm quiet zones
  function extent(s) {
    var n = s.length, g = new Float32Array(n), sm = new Float32Array(n), k = 6;
    for (var i = 1; i < n; i++) g[i] = Math.abs(s[i] - s[i - 1]);
    var acc = 0;
    for (i = 0; i < n; i++) { acc += g[i]; if (i >= 2 * k) acc -= g[i - 2 * k]; sm[Math.max(0, i - k)] = acc; }
    var mx = 0; for (i = 0; i < n; i++) if (sm[i] > mx) mx = sm[i];
    if (mx < 40) return null;
    var th = mx * 0.18, runs = [], st = -1;
    for (i = 0; i <= n; i++) {
      var on = i < n && sm[i] > th;
      if (on && st < 0) st = i;
      if (!on && st >= 0) { runs.push([st, i]); st = -1; }
    }
    // wide bars / wide spaces inside the code have no edges: bridge gaps shorter than a few modules' worth
    var merged = [];
    for (i = 0; i < runs.length; i++) {
      var last = merged[merged.length - 1];
      if (last && runs[i][0] - last[1] < Math.max(18, (last[1] - last[0]) * 0.12)) last[1] = runs[i][1];
      else merged.push(runs[i].slice());
    }
    var best = null;
    for (i = 0; i < merged.length; i++) if (!best || merged[i][1] - merged[i][0] > best[1] - best[0]) best = merged[i];
    if (best) { best[0] += k; best[1] -= k; }                   // undo the smoothing spread at both ends
    if (!best || best[1] - best[0] < 60) return null;     // < ~0.6 px per module: hopeless
    return best;
  }
  // mean of the normalised curve over one module (x0 + i*mw .. +mw), sampled a few times (sub-pixel friendly)
  function moduleVal(s, x0, mw, i) {
    var a = x0 + i * mw, acc = 0, c = 0;
    for (var t = 0.2; t <= 0.81; t += 0.2) {
      var x = a + t * mw, xi = x | 0, f = x - xi;
      if (xi < 0 || xi + 1 >= s.length) return NaN;
      acc += s[xi] * (1 - f) + s[xi + 1] * f; c++;
    }
    return acc / c;
  }
  var GUARD_L = [1, -1, 1], GUARD_M = [-1, 1, -1, 1, -1], GUARD_R = [1, -1, 1];
  function guardScore(v) {
    var sc = 0, i;
    for (i = 0; i < 3; i++) sc += v[i] * GUARD_L[i];
    for (i = 0; i < 5; i++) sc += v[45 + i] * GUARD_M[i];
    for (i = 0; i < 3; i++) sc += v[92 + i] * GUARD_R[i];
    return sc / 11;
  }
  function corr(v, off, t) {
    var m = 0, i; for (i = 0; i < 7; i++) m += v[off + i]; m /= 7;
    var s = 0, n = 0; for (i = 0; i < 7; i++) { var d = v[off + i] - m; s += d * t[i]; n += d * d; }
    return n > 1e-6 ? s / Math.sqrt(n) : 0;
  }
  function checkOk(d) {   // d: 13 digits
    var s = 0; for (var i = 0; i < 12; i++) s += d[i] * (i % 2 ? 3 : 1);
    return (10 - s % 10) % 10 === d[12];
  }
  // decode 95 module values with one blur template set; returns {digits, score} or null (parity/check fixed when cheap)
  function slotOff(k) { return k < 6 ? 3 + k * 7 : 50 + (k - 6) * 7; }
  function isoScorer(v, T) { return function (k, j, p) { return corr(v, slotOff(k), T[p][j]); }; }
  // context scorer: expected curve of the WHOLE code (from a previous guess) blurred by sigma, with slot k swapped
  function idealBits(digits) {
    var b = new Float32Array(95), i, k, par = PAR[digits[0]];
    var put = function (o, str) { for (var q = 0; q < str.length; q++) b[o + q] = str[q] === '1' ? 1 : -1; };
    put(0, '101'); put(45, '01010'); put(92, '101');
    for (k = 0; k < 12; k++) put(slotOff(k), (k < 6 ? (par[k] === 'L' ? L : G) : R)[digits[k + 1]]);
    return b;
  }
  function ctxScorer(v, digits, sigma) {
    var base = idealBits(digits), rad = Math.ceil(sigma * 3) + 1, gw = [];
    for (var d = -rad; d <= rad; d++) gw.push(Math.exp(-d * d / (2 * sigma * sigma)));
    return function (k, j, p) {
      var off = slotOff(k), pat = (p === 'L' ? L : p === 'G' ? G : R)[j], bits = base.slice(off - rad < 0 ? 0 : 0);
      var b2 = base.slice(); for (var q = 0; q < 7; q++) b2[off + q] = pat[q] === '1' ? 1 : -1;
      var e = new Float32Array(7 + 2 * rad), m = 0, mv = 0, i, n = 0, nv = 0, sdot = 0;
      for (i = 0; i < 7; i++) {
        var x = off + i, acc = 0, ws = 0;
        for (var t = -rad; t <= rad; t++) { var y = x + t; if (y < 0 || y > 94) continue; acc += b2[y] * gw[t + rad]; ws += gw[t + rad]; }
        e[i] = acc / ws; m += e[i]; mv += v[x];
      }
      m /= 7; mv /= 7;
      for (i = 0; i < 7; i++) { var a = e[i] - m, c = v[off + i] - mv; sdot += a * c; n += a * a; nv += c * c; }
      return n > 1e-6 && nv > 1e-6 ? sdot / Math.sqrt(n * nv) : 0;
    };
  }
  function decodeModules(v, score) {
    var cands = [], i, k, j;      // per digit: sorted options [{d, par, c}]
    for (k = 0; k < 12; k++) {
      var opts = [];
      for (j = 0; j < 10; j++) {
        if (k < 6) { opts.push({ d: j, p: 'L', c: score(k, j, 'L') }); opts.push({ d: j, p: 'G', c: score(k, j, 'G') }); }
        else opts.push({ d: j, p: 'R', c: score(k, j, 'R') });
      }
      opts.sort(function (a, b) { return b.c - a.c; });
      cands.push(opts);
    }
    // parity pattern chosen by FIT (best total over its slots), and it must clearly beat the runner-up pattern;
    // then the check digit has to pass as is. No trying other digits/patterns until the checksum happens to work.
    var pats = [];
    for (var f = 0; f < 10; f++) {
      var par = PAR[f], pick = [], score = 0, minC = 1;
      for (k = 0; k < 12; k++) {
        var want = k < 6 ? par[k] : 'R', o = null;
        for (i = 0; i < cands[k].length; i++) if (cands[k][i].p === want) { o = cands[k][i]; break; }
        pick.push(o); score += o.c; if (o.c < minC) minC = o.c;
      }
      pats.push({ f: f, pick: pick, score: score, minC: minC });
    }
    pats.sort(function (a, b) { return b.score - a.score; });
    var top = pats[0];
    if (top.score - pats[1].score < 0.25) return null;       // parity ambiguous
    if (top.minC < 0.5) return null;                          // every digit must fit well
    var digits = [top.f].concat(top.pick.map(function (o) { return o.d; }));
    if (!checkOk(digits)) return null;
    var best = { digits: digits, score: top.score, minC: top.minC };
    return best;
  }

  function decodeLine(s) {
    var ext = extent(s);
    if (!ext) return null;
    var W = ext[1] - ext[0], mw0 = W / 95;
    var ns = normalise(s, Math.max(6, Math.round(mw0 * 5)));
    var v = new Float32Array(95), cand = [];
    // coarse fit of start + module width on the guard bars
    for (var mw = mw0 * 0.82; mw <= mw0 * 1.18; mw += mw0 * 0.01) {
      for (var x0 = ext[0] - 3 * mw0; x0 <= ext[0] + 3 * mw0; x0 += Math.max(0.25, mw * 0.2)) {
        var ok = true;
        for (var i = 0; i < 95; i++) { v[i] = moduleVal(ns, x0, mw, i); if (v[i] !== v[i]) { ok = false; break; } }
        if (!ok) continue;
        var gs = guardScore(v);
        if (gs > 0.15) cand.push([gs, x0, mw]);
      }
    }
    if (!cand.length) return null;
    cand.sort(function (a, b) { return b[0] - a[0]; });
    var best = null;
    for (var c = 0; c < Math.min(24, cand.length); c++) {
      for (i = 0; i < 95; i++) v[i] = moduleVal(ns, cand[c][1], cand[c][2], i);
      for (var t = 0; t < TPL.length; t++) {
        var r = decodeModules(v, isoScorer(v, TPL[t]));
        if (!r) continue;
        r.score = r.score / 12 + cand[c][0] * 0.3 - (r.fixed ? 0.04 : 0);
        if (!best || r.score > best.score) best = r;
      }
    }
    return best && best.score > 0.86 ? best : null;
  }

  function transpose(lum, w, h) {
    var out = new Uint8ClampedArray(w * h);
    for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) out[x * h + y] = lum[y * w + x];
    return out;
  }
  // several horizontal bands across the middle of the frame; votes across bands make a stray fit unlikely
  function scan(lum, w, h) {
    var votes = {}, bh = Math.max(6, Math.round(h / 24));
    for (var k = 0; k < 9; k++) {
      var yc = Math.round(h * (0.2 + 0.075 * k));
      var y0 = Math.max(0, yc - bh), y1 = Math.min(h, yc + bh);
      var r = decodeLine(band(lum, w, y0, y1));
      if (!r) continue;
      var key = r.digits.join('');
      var e = votes[key] || (votes[key] = { n: 0, score: 0 });
      e.n++; e.score = Math.max(e.score, r.score);
    }
    var best = null;
    for (var key2 in votes) { var e2 = votes[key2]; if (!best || e2.n > best.n || (e2.n === best.n && e2.score > best.score)) best = { text: key2, n: e2.n, score: e2.score }; }
    if (!best) return null;
    if (best.n < 3) return null;                            // must agree across 3+ separate bands (a stray fit rarely does)          // a single band must be a very clean fit
    return best;
  }
  CB.blurean = {
    decode: function (lum, w, h, opts) {
      opts = opts || {};
      var r = scan(lum, w, h);
      if (!r && opts.rotate !== false) r = scan(transpose(lum, w, h), h, w);
      if (!r) return null;
      var upc = r.text[0] === '0';
      return { text: upc ? r.text.slice(1) : r.text, format: upc ? 'upc_a' : 'ean_13', score: r.score, votes: r.n, blur: true };
    },
  };
})(typeof window !== 'undefined' ? window : globalThis);

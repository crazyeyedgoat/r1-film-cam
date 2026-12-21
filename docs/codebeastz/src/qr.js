/* DATAVORE — src/qr.js (owner: CODE)
 * Tiny offline QR code ENCODER (alphanumeric mode when the text allows it — 0-9 A-Z space $%*+-./: — else byte mode;
 * error correction level M, automatic version 1-40, best mask).
 * Written from the ISO/IEC 18004 algorithm (same structure as Project Nayuki's reference generator). No DOM.
 *
 *   CB.qr.encode(text | Uint8Array) → {size, version, mask, modules: [[bool]] (row-major, true = dark), get(x, y)}
 *   CB.qr.draw(ctx, qr, x, y, cell, {dark:'#000', light:'#fff', quiet:4})   draws it crisp (quiet zone included)
 * Text is encoded as UTF-8. Throws if the data doesn't fit (2331 bytes max at level M).
 */
(function (root) {
  var CB = root.CB = root.CB || {};
  var qr = CB.qr = CB.qr || {};

  // level M tables, index = version
  var ECC_PER_BLOCK = [-1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28];
  var NUM_BLOCKS = [-1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49];
  var ECL_FORMAT_BITS = 0;   // M

  function utf8(s) {
    if (typeof TextEncoder !== 'undefined') return Array.prototype.slice.call(new TextEncoder().encode(s));
    var out = [], e = unescape(encodeURIComponent(s));
    for (var i = 0; i < e.length; i++) out.push(e.charCodeAt(i));
    return out;
  }
  function rawDataModules(ver) {
    var r = (16 * ver + 128) * ver + 64;
    if (ver >= 2) { var na = Math.floor(ver / 7) + 2; r -= (25 * na - 10) * na - 55; if (ver >= 7) r -= 36; }
    return r;
  }
  function dataCodewords(ver) { return Math.floor(rawDataModules(ver) / 8) - ECC_PER_BLOCK[ver] * NUM_BLOCKS[ver]; }

  // GF(256) with 0x11D
  function mul(x, y) {
    var z = 0;
    for (var i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11D); z ^= ((y >>> i) & 1) * x; }
    return z & 0xFF;
  }
  function rsDivisor(degree) {
    var res = []; for (var i = 0; i < degree - 1; i++) res.push(0); res.push(1);
    var root = 1;
    for (var k = 0; k < degree; k++) {
      for (var j = 0; j < res.length; j++) { res[j] = mul(res[j], root); if (j + 1 < res.length) res[j] ^= res[j + 1]; }
      root = mul(root, 0x02);
    }
    return res;
  }
  function rsRemainder(data, div) {
    var res = div.map(function () { return 0; });
    data.forEach(function (b) {
      var f = b ^ res.shift(); res.push(0);
      div.forEach(function (c, i) { res[i] ^= mul(c, f); });
    });
    return res;
  }

  var ALNUM = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:';
  qr.isAlnum = function (t) { return typeof t === 'string' && /^[0-9A-Z $%*+\-.\/:]*$/.test(t); };
  qr.encode = function (input, opts) {
    opts = opts || {};
    var alnum = qr.isAlnum(input);
    var bytes = alnum ? null : (typeof input === 'string' ? utf8(input) : Array.prototype.slice.call(input));
    var count = alnum ? input.length : bytes.length;
    var dataBits = alnum ? Math.floor(count / 2) * 11 + (count % 2) * 6 : count * 8;
    var ver, ccBits;
    for (ver = 1; ver <= 40; ver++) {
      ccBits = alnum ? (ver <= 9 ? 9 : ver <= 26 ? 11 : 13) : (ver <= 9 ? 8 : 16);
      if (4 + ccBits + dataBits <= dataCodewords(ver) * 8) break;
    }
    if (ver > 40) throw new Error('qr: data too long (' + count + ')');
    // ---- bit stream ----
    var bits = [];
    function put(v, n) { for (var i = n - 1; i >= 0; i--) bits.push((v >>> i) & 1); }
    if (alnum) {
      put(2, 4); put(count, ccBits);
      for (var ai2 = 0; ai2 + 1 < count; ai2 += 2) put(ALNUM.indexOf(input[ai2]) * 45 + ALNUM.indexOf(input[ai2 + 1]), 11);
      if (count % 2) put(ALNUM.indexOf(input[count - 1]), 6);
    } else {
      put(4, 4); put(count, ccBits);
      bytes.forEach(function (b) { put(b, 8); });
    }
    var cap = dataCodewords(ver) * 8;
    put(0, Math.min(4, cap - bits.length));
    put(0, (8 - bits.length % 8) % 8);
    for (var pad = 0xEC; bits.length < cap; pad ^= 0xEC ^ 0x11) put(pad, 8);
    var data = [];
    for (var i = 0; i < bits.length; i += 8) { var v = 0; for (var k = 0; k < 8; k++) v = (v << 1) | bits[i + k]; data.push(v); }
    // ---- ECC + interleave ----
    var nb = NUM_BLOCKS[ver], eccLen = ECC_PER_BLOCK[ver], rawCw = Math.floor(rawDataModules(ver) / 8);
    var numShort = nb - rawCw % nb, shortLen = Math.floor(rawCw / nb), div = rsDivisor(eccLen), blocks = [], pos = 0;
    for (var bi = 0; bi < nb; bi++) {
      var dat = data.slice(pos, pos + shortLen - eccLen + (bi < numShort ? 0 : 1));
      pos += dat.length;
      var ecc = rsRemainder(dat, div);
      if (bi < numShort) dat.push(0);
      blocks.push(dat.concat(ecc));
    }
    var cw = [];
    for (var ci = 0; ci < blocks[0].length; ci++) for (var bj = 0; bj < blocks.length; bj++) {
      if (ci !== shortLen - eccLen || bj >= numShort) cw.push(blocks[bj][ci]);
    }
    // ---- matrix ----
    var size = ver * 4 + 17, mod = [], fn = [];
    for (var y = 0; y < size; y++) { mod.push(new Array(size).fill(false)); fn.push(new Array(size).fill(false)); }
    function setF(x, y, dark) { mod[y][x] = dark; fn[y][x] = true; }
    for (var t = 0; t < size; t++) { setF(6, t, t % 2 === 0); setF(t, 6, t % 2 === 0); }
    function finder(cx, cy) {
      for (var dy = -4; dy <= 4; dy++) for (var dx = -4; dx <= 4; dx++) {
        var d = Math.max(Math.abs(dx), Math.abs(dy)), xx = cx + dx, yy = cy + dy;
        if (xx >= 0 && xx < size && yy >= 0 && yy < size) setF(xx, yy, d !== 2 && d !== 4);
      }
    }
    finder(3, 3); finder(size - 4, 3); finder(3, size - 4);
    var al = [];
    if (ver > 1) {
      var na = Math.floor(ver / 7) + 2, step = ver === 32 ? 26 : Math.ceil((ver * 4 + 4) / (na * 2 - 2)) * 2;
      al = [6];
      for (var p = size - 7; al.length < na; p -= step) al.splice(1, 0, p);
    }
    for (var ai = 0; ai < al.length; ai++) for (var aj = 0; aj < al.length; aj++) {
      if ((ai === 0 && aj === 0) || (ai === 0 && aj === al.length - 1) || (ai === al.length - 1 && aj === 0)) continue;
      for (var ady = -2; ady <= 2; ady++) for (var adx = -2; adx <= 2; adx++) setF(al[ai] + adx, al[aj] + ady, Math.max(Math.abs(adx), Math.abs(ady)) !== 1);
    }
    function formatBits(mask) {
      var d = (ECL_FORMAT_BITS << 3) | mask, rem = d;
      for (var r = 0; r < 10; r++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
      var b = ((d << 10) | rem) ^ 0x5412, bit = function (n) { return ((b >>> n) & 1) !== 0; };
      for (var q = 0; q <= 5; q++) setF(8, q, bit(q));
      setF(8, 7, bit(6)); setF(8, 8, bit(7)); setF(7, 8, bit(8));
      for (q = 9; q < 15; q++) setF(14 - q, 8, bit(q));
      for (q = 0; q < 8; q++) setF(size - 1 - q, 8, bit(q));
      for (q = 8; q < 15; q++) setF(8, size - 15 + q, bit(q));
      setF(8, size - 8, true);
    }
    formatBits(0);
    if (ver >= 7) {
      var rv = ver;
      for (var r2 = 0; r2 < 12; r2++) rv = (rv << 1) ^ ((rv >>> 11) * 0x1F25);
      var vb = (ver << 12) | rv;
      for (var vi = 0; vi < 18; vi++) {
        var bitv = ((vb >>> vi) & 1) !== 0, a = size - 11 + vi % 3, bb = Math.floor(vi / 3);
        setF(a, bb, bitv); setF(bb, a, bitv);
      }
    }
    // codewords, zig-zag
    var bitIdx = 0;
    for (var right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (var vert = 0; vert < size; vert++) for (var j = 0; j < 2; j++) {
        var x = right - j, upward = ((right + 1) & 2) === 0, yy2 = upward ? size - 1 - vert : vert;
        if (!fn[yy2][x] && bitIdx < cw.length * 8) { mod[yy2][x] = ((cw[bitIdx >>> 3] >>> (7 - (bitIdx & 7))) & 1) !== 0; bitIdx++; }
      }
    }
    function maskFn(m, x, y) {
      switch (m) {
        case 0: return (x + y) % 2 === 0;
        case 1: return y % 2 === 0;
        case 2: return x % 3 === 0;
        case 3: return (x + y) % 3 === 0;
        case 4: return (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0;
        case 5: return x * y % 2 + x * y % 3 === 0;
        case 6: return (x * y % 2 + x * y % 3) % 2 === 0;
        default: return ((x + y) % 2 + x * y % 3) % 2 === 0;
      }
    }
    function applyMask(m) { for (var y3 = 0; y3 < size; y3++) for (var x3 = 0; x3 < size; x3++) if (!fn[y3][x3] && maskFn(m, x3, y3)) mod[y3][x3] = !mod[y3][x3]; }
    function penalty() {   // N1 runs, N2 boxes, N3 finder-likes, N4 balance
      var pen = 0, dark = 0, line, run, prev, x4, y4;
      for (var dir = 0; dir < 2; dir++) for (var a2 = 0; a2 < size; a2++) {
        run = 0; prev = null; line = [];
        for (var b2 = 0; b2 < size; b2++) {
          var c = dir === 0 ? mod[a2][b2] : mod[b2][a2];
          line.push(c ? 1 : 0);
          if (c === prev) { run++; if (run === 5) pen += 3; else if (run > 5) pen++; } else { run = 1; prev = c; }
        }
        var str = line.join('');
        var re = /(?=(10111010000|00001011101))/g;
        while (re.exec(str)) { pen += 40; re.lastIndex++; }
      }
      for (y4 = 0; y4 < size - 1; y4++) for (x4 = 0; x4 < size - 1; x4++) {
        var cc = mod[y4][x4];
        if (cc === mod[y4][x4 + 1] && cc === mod[y4 + 1][x4] && cc === mod[y4 + 1][x4 + 1]) pen += 3;
      }
      for (y4 = 0; y4 < size; y4++) for (x4 = 0; x4 < size; x4++) if (mod[y4][x4]) dark++;
      var tot = size * size;
      pen += Math.floor(Math.abs(dark * 20 - tot * 10) / tot) * 10;
      return pen;
    }
    // rank masks by the standard penalty (stripe masks 1/2 last: they trip zxing's finder detector), then keep the
    // first one the vendored ZXing actually reads back (our weakest reader) when it is loaded
    var ranked = [];
    for (var m = 0; m < 8; m++) {
      if (opts.mask != null && m !== opts.mask) continue;
      applyMask(m); formatBits(m);
      ranked.push({ m: m, pen: penalty() + (m === 1 || m === 2 ? 100000 : 0) });
      applyMask(m);
    }
    ranked.sort(function (p1, p2) { return p1.pen - p2.pen; });
    var best = ranked[0].m, text = typeof input === 'string' ? input : null;
    if (text != null && opts.verify !== false && qr.canVerify()) {
      for (var ri = 0; ri < ranked.length; ri++) {
        applyMask(ranked[ri].m); formatBits(ranked[ri].m);
        var ok = qr.verify(mod, size, text);
        applyMask(ranked[ri].m);
        if (ok) { best = ranked[ri].m; break; }
      }
    }
    applyMask(best); formatBits(best);
    return { size: size, version: ver, mask: best, mode: alnum ? 'alnum' : 'byte', modules: mod, get: function (x, y) { return x >= 0 && y >= 0 && x < size && y < size && mod[y][x]; } };
  };

  // read a matrix back with the vendored ZXing at two module sizes (used to pick a mask every reader can handle)
  var zxq = null;
  qr.canVerify = function () { return !!(root.ZXing && root.ZXing.MultiFormatReader && root.ZXing.RGBLuminanceSource); };
  qr.verify = function (mod, size, text) {
    var ZX = root.ZXing;
    if (!zxq) { var h = new Map(); h.set(ZX.DecodeHintType.POSSIBLE_FORMATS, [ZX.BarcodeFormat.QR_CODE]); zxq = new ZX.MultiFormatReader(); zxq.setHints(h); }
    for (var cell = 3; cell <= 4; cell++) {
      var n = size + 8, W = n * cell, lum = new Uint8ClampedArray(W * W).fill(240);
      for (var y = 0; y < size; y++) for (var x = 0; x < size; x++) if (mod[y][x])
        for (var a = 0; a < cell; a++) { var o = ((y + 4) * cell + a) * W + (x + 4) * cell; for (var b = 0; b < cell; b++) lum[o + b] = 15; }
      try {
        var r = zxq.decodeWithState(new ZX.BinaryBitmap(new ZX.HybridBinarizer(new ZX.RGBLuminanceSource(lum, W, W))));
        if (!r || r.getText() !== text) return false;
      } catch (e) { return false; } finally { try { zxq.reset(); } catch (e2) { } }
    }
    return true;
  };

  qr.draw = function (ctx, code, x, y, cell, opts) {
    opts = opts || {};
    var q = opts.quiet == null ? 4 : opts.quiet, n = code.size + q * 2;
    ctx.fillStyle = opts.light || '#fff';
    ctx.fillRect(x, y, n * cell, n * cell);
    ctx.fillStyle = opts.dark || '#000';
    for (var yy = 0; yy < code.size; yy++) for (var xx = 0; xx < code.size; xx++)
      if (code.modules[yy][xx]) ctx.fillRect(x + (xx + q) * cell, y + (yy + q) * cell, cell, cell);
    return n * cell;
  };
})(typeof window !== 'undefined' ? window : globalThis);

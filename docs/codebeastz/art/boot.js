/* CODEBEASTZ — phone edition visuals (owner: ART)
 * CB.art.drawBoot / BOOT_LEN / BOOT_CUES, CB.art.drawLoading, CB.art.shellLayout / drawShell, CB.art.drawAppIcon.
 * Load after art/sprites.js (it uses CB.art.getSprite / drawEgg when present, but works without them).
 * Everything is drawn in code; the title text always comes from CB.TITLE so a rename is one line.
 */
(function () {
  'use strict';
  var CB = window.CB = window.CB || {};
  var art = CB.art = CB.art || {};
  function title() { return String(CB.TITLE || 'DATAVORE').toUpperCase(); }

  var G = { black: '#030504', grid: '#07110b', g1: '#7dffa0', g2: '#3fa868', g3: '#1f5a3a', red: '#d11a2a', red2: '#ff4a57', rust: '#e07a2a', bone: '#e8e2d0', teal: '#5aa0b0', yellow: '#ffd23f' };
  function mk(w, h) { var c = document.createElement('canvas'); c.width = Math.max(1, w | 0); c.height = Math.max(1, h | 0); return c; }
  function crisp(x) { x.imageSmoothingEnabled = false; x.webkitImageSmoothingEnabled = false; }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function ease(k) { return 1 - Math.pow(1 - clamp(k, 0, 1), 3); }
  function hash(n) { n = (n * 374761393 + 668265263) | 0; n = (n ^ (n >>> 13)) * 1274126177; return ((n ^ (n >>> 16)) >>> 0) / 4294967296; }
  function strHash(s) { var h = 2166136261; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }

  // ------------------------------------------------------------------------------------------
  // 5x7 pixel font (uppercase, digits, a little punctuation)
  var F = {
    A: [14, 17, 17, 31, 17, 17, 17], B: [30, 17, 17, 30, 17, 17, 30], C: [14, 17, 16, 16, 16, 17, 14], D: [30, 17, 17, 17, 17, 17, 30],
    E: [31, 16, 16, 30, 16, 16, 31], F: [31, 16, 16, 30, 16, 16, 16], G: [14, 17, 16, 23, 17, 17, 15], H: [17, 17, 17, 31, 17, 17, 17],
    I: [14, 4, 4, 4, 4, 4, 14], J: [7, 2, 2, 2, 2, 18, 12], K: [17, 18, 20, 24, 20, 18, 17], L: [16, 16, 16, 16, 16, 16, 31],
    M: [17, 27, 21, 21, 17, 17, 17], N: [17, 17, 25, 21, 19, 17, 17], O: [14, 17, 17, 17, 17, 17, 14], P: [30, 17, 17, 30, 16, 16, 16],
    Q: [14, 17, 17, 17, 21, 18, 13], R: [30, 17, 17, 30, 20, 18, 17], S: [15, 16, 16, 14, 1, 1, 30], T: [31, 4, 4, 4, 4, 4, 4],
    U: [17, 17, 17, 17, 17, 17, 14], V: [17, 17, 17, 17, 17, 10, 4], W: [17, 17, 17, 21, 21, 21, 10], X: [17, 17, 10, 4, 10, 17, 17],
    Y: [17, 17, 10, 4, 4, 4, 4], Z: [31, 1, 2, 4, 8, 16, 31],
    '0': [14, 17, 19, 21, 25, 17, 14], '1': [4, 12, 4, 4, 4, 4, 14], '2': [14, 17, 1, 2, 4, 8, 31], '3': [31, 2, 4, 2, 1, 17, 14],
    '4': [2, 6, 10, 18, 31, 2, 2], '5': [31, 16, 30, 1, 1, 17, 14], '6': [6, 8, 16, 30, 17, 17, 14], '7': [31, 1, 2, 4, 8, 8, 8],
    '8': [14, 17, 17, 14, 17, 17, 14], '9': [14, 17, 17, 15, 1, 2, 12],
    '.': [0, 0, 0, 0, 0, 12, 12], '-': [0, 0, 0, 31, 0, 0, 0], '!': [4, 4, 4, 4, 4, 0, 4], '?': [14, 17, 1, 2, 4, 0, 4],
    ':': [0, 12, 12, 0, 12, 12, 0], '/': [1, 1, 2, 4, 8, 16, 16], '_': [0, 0, 0, 0, 0, 0, 31], ' ': [0, 0, 0, 0, 0, 0, 0],
    '%': [24, 25, 2, 4, 8, 19, 3], '>': [8, 4, 2, 1, 2, 4, 8], '+': [0, 4, 4, 31, 4, 4, 0], '#': [10, 10, 31, 10, 31, 10, 10]
  };
  function glyph(ch) { return F[ch] || F[ch.toUpperCase()] || F['?']; }
  // draw small pixel text at logical scale s (each font pixel = s px)
  function ptext(x, str, px, py, s, col, align) {
    str = String(str).toUpperCase(); s = s || 1;
    var w = str.length * 6 * s - s;
    if (align === 'center') px -= w / 2; else if (align === 'right') px -= w;
    x.fillStyle = col;
    for (var i = 0; i < str.length; i++) {
      var gl = glyph(str[i]);
      for (var r = 0; r < 7; r++) for (var c = 0; c < 5; c++) if (gl[r] & (16 >> c)) x.fillRect(Math.round(px + (i * 6 + c) * s), Math.round(py + r * s), s, s);
    }
    return w;
  }
  art.pixelText = ptext;

  // ------------------------------------------------------------------------------------------
  // THE LOGO: chunky, bold, tall pixel letters with a blood extrusion, banded chrome-green face and three claw cuts.
  var logoCache = {}, glintC = null;
  function logoCanvas(txt, sx, sy) {
    var key = txt + '|' + sx + '|' + sy;
    if (logoCache[key]) return logoCache[key];
    var adv = 7, gw = txt.length * adv - 1, gh = 7, ext = 3, pad = 2;
    // mask of bold glyphs (5x7 OR-shifted right = 6x7)
    var MW = gw, mask = new Uint8Array(MW * gh);
    for (var i = 0; i < txt.length; i++) {
      var gl = glyph(txt[i]);
      for (var r = 0; r < 7; r++) for (var c = 0; c < 6; c++) {
        var on = (c < 5 && (gl[r] & (16 >> c))) || (c > 0 && (gl[r] & (16 >> (c - 1))));
        if (on) mask[r * MW + i * adv + c] = 1;
      }
    }
    var drip = sy * 3, W = MW * sx + ext + pad * 2, H = gh * sy + ext + pad * 2 + drip;
    var face = mk(W, H), fx = face.getContext('2d');
    function fillMask(ctx, ox, oy, col) {
      ctx.fillStyle = col;
      for (var y = 0; y < gh; y++) for (var x = 0; x < MW; x++) if (mask[y * MW + x]) ctx.fillRect(pad + ox + x * sx, pad + oy + y * sy, sx, sy);
    }
    // outline (dilate by 1 in all directions), extrusion, face
    for (var oy = -1; oy <= 1; oy++) for (var ox = -1; ox <= 1; ox++) fillMask(fx, ox, oy, G.black);
    for (var e = ext; e >= 1; e--) { fillMask(fx, e - 1, e + 1, G.black); fillMask(fx, e, e, e === ext ? '#3a0408' : e === 1 ? '#a01020' : '#6a0a14'); }
    // banded face: rows of colour
    var bands = [G.bone, '#d8ffe4', G.g1, G.g1, '#5ad888', G.g2, G.g3];
    var tmp = mk(W, H), tx = tmp.getContext('2d');
    fillMask(tx, 0, 0, '#fff');
    tx.globalCompositeOperation = 'source-atop';
    var faceH = gh * sy;
    for (var b = 0; b < bands.length; b++) { tx.fillStyle = bands[b]; tx.fillRect(0, pad + Math.floor(b * faceH / bands.length), W, Math.ceil(faceH / bands.length) + 1); }
    // highlight top-left pixel of each block row
    tx.fillStyle = 'rgba(255,255,255,0.35)'; tx.fillRect(0, pad, W, Math.max(1, sy >> 1));
    // claw cuts: three diagonal dark slashes through the face
    tx.globalCompositeOperation = 'source-atop';
    tx.strokeStyle = '#0a1a10'; tx.lineWidth = Math.max(1, sx * 0.4);
    for (var k = 0; k < 3; k++) {
      var cx0 = W * (0.83 + k * 0.045);
      tx.beginPath(); tx.moveTo(cx0 + faceH * 0.5, pad - 1); tx.lineTo(cx0 - faceH * 0.5, pad + faceH + 1); tx.stroke();
    }
    fx.drawImage(tmp, 0, 0);
    // drips hanging off the bottom row of the letters (deterministic per title)
    var hsh = strHash(txt);
    for (var dxm = 0; dxm < MW; dxm++) {
      if (!mask[(gh - 1) * MW + dxm]) continue;
      hsh = Math.imul(hsh ^ (hsh >>> 13), 2654435761) >>> 0;
      if (hsh % 4) continue;
      var len = sy + (hsh >>> 8) % (drip - sy + 1), px0 = pad + dxm * sx, py0 = pad + gh * sy;
      fx.fillStyle = G.black; fx.fillRect(px0 - 1, py0, sx + 2, len + 1);
      fx.fillStyle = '#a01020'; fx.fillRect(px0, py0, sx, len);
      fx.fillStyle = G.red2; fx.fillRect(px0, py0 + len - sx, sx, sx);
    }
    logoCache[key] = { c: face, w: W, h: H, faceW: MW * sx, faceH: faceH, pad: pad };
    return logoCache[key];
  }
  // public helper: draw the logo centred at (cx, cy) on a crisp ctx, sized to fit maxW (logical px)
  art.drawLogo = function (ctx, cx, cy, maxW, o) {
    o = o || {};
    var txt = title(), n = txt.length * 7 - 1;
    var sx = Math.max(1, Math.floor((maxW - 6) / n)), sy = o.sy || Math.max(2, Math.round(sx * 1.67));
    var L = logoCanvas(txt, sx, sy);
    ctx.save(); crisp(ctx);
    ctx.drawImage(L.c, Math.round(cx - L.w / 2), Math.round(cy - L.h / 2));
    // glint sweep over the face
    if (o.glint != null && o.glint >= 0 && o.glint <= 1) {
      var gx = Math.round(cx - L.w / 2 + (L.w + L.h) * o.glint - L.h);
      ctx.globalCompositeOperation = 'source-atop';
      ctx.restore(); ctx.save(); crisp(ctx);
      if (!glintC || glintC.width !== L.w || glintC.height !== L.h) glintC = mk(L.w, L.h);
      var t2 = glintC, x2 = t2.getContext('2d'); x2.globalCompositeOperation = 'source-over'; x2.clearRect(0, 0, L.w, L.h);
      x2.drawImage(L.c, 0, 0); x2.globalCompositeOperation = 'source-atop';
      x2.fillStyle = 'rgba(255,255,255,0.75)';
      x2.beginPath(); var lx = gx - Math.round(cx - L.w / 2);
      x2.moveTo(lx, 0); x2.lineTo(lx + 4, 0); x2.lineTo(lx + 4 - L.h, L.h); x2.lineTo(lx - L.h, L.h); x2.fill();
      ctx.drawImage(t2, Math.round(cx - L.w / 2), Math.round(cy - L.h / 2));
    }
    ctx.restore();
    return L;
  };

  // ------------------------------------------------------------------------------------------
  // shared screen backdrop at logical res + full-res overlays (scanlines, vignette), cached per size
  var LW = 180;
  var frame = { key: '', px: null, pctx: null, LH: 0, scan: null, vig: null };
  function setup(w, h) {
    var key = w + 'x' + h;
    if (frame.key === key) return frame;
    frame.key = key;
    frame.LH = Math.max(200, Math.round(LW * h / w));
    frame.px = mk(LW, frame.LH); frame.pctx = frame.px.getContext('2d'); crisp(frame.pctx);
    // scanlines at full res
    frame.scan = mk(w, h); var sx = frame.scan.getContext('2d'); var step = Math.max(2, Math.round(h / frame.LH));
    sx.fillStyle = 'rgba(0,0,0,0.22)'; for (var y = 0; y < h; y += step) sx.fillRect(0, y, w, Math.max(1, step >> 1));
    var g = sx.createRadialGradient(w / 2, h * 0.45, Math.min(w, h) * 0.3, w / 2, h * 0.45, Math.max(w, h) * 0.75);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.6)');
    sx.fillStyle = g; sx.fillRect(0, 0, w, h);
    return frame;
  }
  function bg(x, LH, t, gridA) {
    x.fillStyle = G.black; x.fillRect(0, 0, LW, LH);
    if (gridA) {
      x.globalAlpha = gridA; x.fillStyle = '#0c2216';
      for (var y = (t / 40 | 0) % 10; y < LH; y += 10) x.fillRect(0, y, LW, 1);
      for (var xx = 0; xx < LW; xx += 10) x.fillRect(xx, 0, 1, LH);
      x.globalAlpha = 1;
    }
  }
  function present(ctx, w, h, shake) {
    ctx.save(); crisp(ctx);
    ctx.fillStyle = G.black; ctx.fillRect(0, 0, w, h);
    var sx = shake ? Math.round((hash(shake | 0) - 0.5) * w * 0.03) : 0, sy = shake ? Math.round((hash((shake | 0) + 7) - 0.5) * w * 0.03) : 0;
    ctx.drawImage(frame.px, 0, 0, LW, frame.LH, sx, sy, w, h);
    ctx.drawImage(frame.scan, 0, 0);
    ctx.restore();
  }

  // ------------------------------------------------------------------------------------------
  // BOOT timeline (ms). Each phase [start, end].
  var TL = {
    // owner: "too fast to read and enjoy" -> long ~13.5 s (readable terminal, a lingering logo), short ~5 s
    long: { nod: [0, 3000], bar: [3000, 4600], laser: [4600, 6000], tear: [6000, 8400], egg: [8400, 10400], logo: [10400, 13500], len: 13500 },
    short: { nod: [0, 800], bar: [800, 1400], laser: [1400, 2000], tear: [2000, 2900], egg: [2900, 3600], logo: [3600, 5000], len: 5000 }
  };
  art.BOOT_LEN = { long: TL.long.len, short: TL.short.len };
  function cues(T, short) {
    var c = [], i;
    var nl = short ? 2 : 6;
    for (i = 0; i < nl; i++) c.push({ t: Math.round(T.nod[0] + (T.nod[1] - T.nod[0]) * 0.8 * i / nl), name: 'term' });
    c.push({ t: Math.round(T.nod[1] - (T.nod[1] - T.nod[0]) * 0.25), name: 'spawn' });
    c.push({ t: T.nod[1] - 60, name: 'glitch' });
    c.push({ t: T.bar[0], name: 'barcode' });
    c.push({ t: T.laser[0], name: 'laser' });
    c.push({ t: T.laser[1] - 40, name: 'lock' });
    var td = T.tear[1] - T.tear[0];
    c.push({ t: T.tear[0], name: 'slash1' }, { t: Math.round(T.tear[0] + td * 0.07), name: 'slash2' }, { t: Math.round(T.tear[0] + td * 0.14), name: 'slash3' });
    c.push({ t: Math.round(T.tear[0] + td * 0.2), name: 'rush' });
    var ed = T.egg[1] - T.egg[0];
    if (!short) { c.push({ t: T.egg[0], name: 'eggDrop' }, { t: Math.round(T.egg[0] + ed * 0.3), name: 'eggLand' }); }
    c.push({ t: Math.round(T.egg[0] + ed * 0.4), name: 'crack1' }, { t: Math.round(T.egg[0] + ed * 0.6), name: 'crack2' }, { t: Math.round(T.egg[0] + ed * 0.8), name: 'crack3' });
    c.push({ t: T.logo[0], name: 'hatch' }, { t: T.logo[0] + 60, name: 'logo' });
    var ld = T.logo[1] - T.logo[0];
    for (i = 0; i < 4; i++) c.push({ t: Math.round(T.logo[0] + ld * (0.3 + i * 0.09)), name: 'tag' + (i + 1) });
    c.push({ t: T.len, name: 'end' });
    return c.sort(function (a, b) { return a.t - b.t; });
  }
  // detailed list (every beat), and the keyed table SOUND/haptics read (audio/sfx.js bootCues)
  art.BOOT_CUE_LIST = { long: cues(TL.long, false), short: cues(TL.short, true) };
  function keyed(list) {
    var f = {}; list.forEach(function (c) { if (f[c.name] == null) f[c.name] = c.t; });
    return { goat: 0, goatOk: f.spawn, barcode: f.barcode, laser: f.laser, beep: f.lock, tear: f.slash1, stampede: f.rush,
      egg: f.eggDrop != null ? f.eggDrop : f.crack1, crack: f.crack3, logo: f.logo, tagline: f.tag1, end: f.end };
  }
  art.BOOT_CUES = { long: keyed(art.BOOT_CUE_LIST.long), short: keyed(art.BOOT_CUE_LIST.short) };
  // what each cue means (for SOUND / haptics)
  art.BOOT_CUE_INFO = {
    term: 'a terminal line types in (tick)', spawn: 'goat_os spawning line (soft confirm)', glitch: 'goat_os screen tears away (glitch burst)',
    barcode: 'barcode starts materialising (rising shimmer)', laser: 'red laser starts sweeping', lock: 'barcode decoded (scanner beep)',
    slash1: 'claw slash 1 (rip)', slash2: 'claw slash 2', slash3: 'claw slash 3 (biggest)', rush: 'monster silhouettes stampede past (whoosh/roar)',
    eggDrop: 'egg falls in', eggLand: 'egg lands (thud)', crack1: 'crack', crack2: 'crack', crack3: 'big crack', hatch: 'white flash + shell burst',
    logo: 'logo slams in (impact, screen shake)', tag1: 'scan.', tag2: 'hatch.', tag3: 'fight.', tag4: 'breed.', end: 'boot done (hand to loading)'
  };

  function ph(T, name, t) { var p = T[name]; return (t - p[0]) / (p[1] - p[0]); }

  // barcode bars derived from the title (so it's "this game's" code)
  var barCache = {};
  function bars(n) {
    var key = title() + n; if (barCache[key]) return barCache[key];
    var h = strHash(title()), out = [], x = 0;
    while (out.length < n) { h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0; var w = 1 + (h % 3), gap = 1 + ((h >>> 8) % 2); out.push([x, w]); x += w + gap; }
    barCache[key] = { list: out, width: x };
    return barCache[key];
  }
  function digits() { var h = strHash(title()), s = ''; for (var i = 0; i < 13; i++) { h = Math.imul(h ^ (h >>> 13), 2654435761) >>> 0; s += (h % 10); } return s; }

  // roster silhouettes for the stampede (never SCRAPWIRE/megas/mythic)
  var RUSH_IDS = [2, 11, 14, 20, 32, 35, 38, 44, 53, 56, 59, 62, 65, 68, 74, 80, 86, 89, 98, 101, 105, 109, 113, 117, 121, 126, 132, 135, 142, 144];
  var silCache = {};
  function silhouette(id, col) {
    var key = id + col; if (silCache[key]) return silCache[key];
    if (!art.getSprite) return null;
    var src = art.getSprite(id, 'normal', 0), c = mk(34, 34), x = c.getContext('2d');
    x.drawImage(src, 1, 1); x.globalCompositeOperation = 'source-in'; x.fillStyle = col; x.fillRect(0, 0, 34, 34);
    silCache[key] = c; return c;
  }
  function drawSil(x, id, px, py, s, rim, fill) {
    var a = silhouette(id, rim), b = silhouette(id, fill); if (!a) return;
    var w = 34 * s;
    x.drawImage(a, 0, 0, 34, 34, px - s, py, w, w); x.drawImage(a, 0, 0, 34, 34, px + s, py, w, w);
    x.drawImage(a, 0, 0, 34, 34, px, py - s, w, w); x.drawImage(a, 0, 0, 34, 34, px, py + s, w, w);
    x.drawImage(b, 0, 0, 34, 34, px, py, w, w);
  }

  var NOD_LINES = function () {
    var t = title().toLowerCase();
    return ['goat_os bios 3.6 // signal ok', '> mount /dev/cam0 .......... ok', '> load beast.dat [150] ...... ok', '> handshake barcode.daemon .. ok', '> unseal egg.vault .......... ok', 'goat_os // spawning ' + t + '.exe'];
  };

  // ------------------------------------------------------------------------------------------
  art.drawBoot = function (ctx, t, o) {
    o = o || {};
    var w = o.w || ctx.canvas.width, h = o.h || ctx.canvas.height, short = !!o.short, T = short ? TL.short : TL.long;
    if (t >= T.len) return false;
    var F0 = setup(w, h), x = F0.pctx, LH = F0.LH, cx = LW / 2, cy = Math.round(LH * 0.45);
    var shake = 0, k, i;
    bg(x, LH, t, t > T.nod[1] ? 0.5 : 0);
    var textOps = []; // full-res text drawn after present()

    // ---- 1. goat_os nod
    if (t < T.nod[1]) {
      k = ph(T, 'nod', t);
      // faint glyph rain
      x.fillStyle = '#0b2a17';
      for (i = 0; i < 26; i++) { var gx = (i * 7) % LW, gy = ((t / 6 + hash(i) * 400) % (LH + 40)) - 40; for (var j = 0; j < 6; j++) x.fillRect(gx, gy - j * 6, 2, 3); x.fillStyle = j % 2 ? '#0b2a17' : '#123d22'; }
      var lines = NOD_LINES(), nl = short ? 2 : lines.length, show = Math.min(nl, Math.floor(k / 0.8 * nl) + 1);
      var lineset = short ? [lines[0], lines[5]] : lines;
      for (i = 0; i < show; i++) {
        var L = lineset[i], typed = i === show - 1 ? Math.min(L.length, Math.floor(((k / 0.8 * nl) - i) * L.length * 1.6)) : L.length;
        textOps.push({ s: L.slice(0, typed) + ((i === show - 1 && (t / 120 | 0) % 2) ? '_' : ''), x: 0.06, y: 0.3 + i * 0.045, col: i === lineset.length - 1 ? G.g1 : G.g2, size: 1 });
      }
      // tear-away glitch at the end of the nod
      if (k > 0.86) {
        for (i = 0; i < 6; i++) { var yy = Math.floor(hash(i + (t / 40 | 0)) * LH); x.fillStyle = i % 2 ? G.g1 : G.red; x.globalAlpha = 0.6; x.fillRect(0, yy, LW, 1 + (i % 3)); }
        x.globalAlpha = 1;
      }
    }

    // ---- 2./3./4. barcode, laser, tear
    var B = bars(40), bw = B.width, bscale = Math.max(1, Math.floor((LW - 30) / bw)), bx0 = Math.round(cx - bw * bscale / 2);
    var bh = Math.round(LH * 0.2), by0 = cy - bh / 2;
    if (t >= T.bar[0] && t < T.tear[1]) {
      var kb = clamp(ph(T, 'bar', t), 0, 1), kl = clamp(ph(T, 'laser', t), 0, 1), kt = t >= T.tear[0] ? ph(T, 'tear', t) : -1;
      var laserY = by0 - 6 + (bh + 12) * ease(kl);
      B.list.forEach(function (b, bi) {
        var order = Math.abs(bi - B.list.length / 2) / (B.list.length / 2); // centre first
        var vis = clamp((kb * 1.4 - order * 0.6) * 2.2, 0, 1);
        if (vis <= 0) return;
        var bx = bx0 + b[0] * bscale, ww = b[1] * bscale, col = G.bone;
        if (t >= T.laser[0]) col = (laserY > by0 + bh || t >= T.tear[0]) ? G.g1 : G.bone;
        if (kt < 0) {
          // materialise: random pixel dissolve
          x.fillStyle = col;
          if (vis >= 1) x.fillRect(bx, by0, ww, bh);
          else for (var yy2 = 0; yy2 < bh; yy2 += 2) if (hash(bi * 977 + yy2) < vis) x.fillRect(bx, by0 + yy2, ww, 2);
        } else {
          // tear: each bar splits at a jagged line and the halves fly apart
          var dir = bx < cx ? -1 : 1, e = ease(kt * 1.6), split = Math.round(by0 + bh * (0.35 + 0.3 * hash(bi + 3)));
          var dx = dir * e * (30 + hash(bi) * 70), dy = e * (20 + hash(bi + 9) * 40);
          x.globalAlpha = clamp(1 - kt * 1.3, 0, 1); x.fillStyle = col;
          x.fillRect(bx + dx, by0 - dy, ww, split - by0);
          x.fillRect(bx + dx * 0.7, split + dy * 0.8 + 1, ww, by0 + bh - split);
          x.globalAlpha = 1;
        }
      });
      // digits under the code
      if (kb > 0.6 && kt < 0) textOps.push({ s: digits().replace(/(\d)(\d{6})(\d{6})/, '$1 $2 $3'), x: 0.5, y: (by0 + bh + 10) / LH, col: G.bone, size: 0.85, align: 'center' });
      // laser
      if (t >= T.laser[0] && t < T.tear[0]) {
        x.fillStyle = 'rgba(255,74,87,0.25)'; x.fillRect(bx0 - 14, laserY - 2, bw * bscale + 28, 5);
        x.fillStyle = G.red2; x.fillRect(bx0 - 14, laserY, bw * bscale + 28, 1);
        x.fillStyle = '#ffffff'; x.fillRect(bx0 - 14 + ((t / 3) % (bw * bscale + 28)), laserY, 3, 1);
        // scanner brackets
        x.fillStyle = G.g1;
        [[bx0 - 10, by0 - 8, 1, 1], [bx0 + bw * bscale + 9, by0 - 8, -1, 1], [bx0 - 10, by0 + bh + 7, 1, -1], [bx0 + bw * bscale + 9, by0 + bh + 7, -1, -1]].forEach(function (q) {
          x.fillRect(q[2] > 0 ? q[0] : q[0] - 5, q[1], 6, 1); x.fillRect(q[0], q[3] > 0 ? q[1] : q[1] - 5, 1, 6);
        });
        if (kl > 0.92) textOps.push({ s: 'code locked', x: 0.5, y: (by0 - 16) / LH, col: G.g1, size: 0.9, align: 'center' });
      }
      // claw slashes
      if (kt >= 0) {
        var td = 1;
        for (i = 0; i < 3; i++) {
          var st = i * 0.07, sk = clamp((kt - st) / 0.06, 0, 1), fade = clamp(1 - (kt - st - 0.3) / 0.4, 0, 1);
          if (sk <= 0 || fade <= 0) continue;
          var x0 = cx + 40 + i * 14 - 40, y0 = cy - 60 - i * 6, x1 = cx - 50 + i * 14 - 20, y1 = cy + 60 - i * 6;
          var xe = x0 + (x1 - x0) * sk, ye = y0 + (y1 - y0) * sk, wdt = 3 + i;
          x.globalAlpha = fade;
          x.strokeStyle = G.red; x.lineWidth = wdt + 2; x.beginPath(); x.moveTo(x0, y0); x.lineTo(xe, ye); x.stroke();
          x.strokeStyle = G.red2; x.lineWidth = wdt; x.beginPath(); x.moveTo(x0, y0); x.lineTo(xe, ye); x.stroke();
          x.strokeStyle = '#ffffff'; x.lineWidth = 1; x.beginPath(); x.moveTo(x0, y0); x.lineTo(xe, ye); x.stroke();
          x.globalAlpha = 1;
        }
        if (kt < 0.18) shake = t;
        // stampede of silhouettes, right to left, three depth layers
        var rk = (kt - 0.15) / 0.85;
        if (rk > 0) {
          var n = short ? 10 : 18, seed = strHash(title());
          for (i = 0; i < n; i++) {
            var layer = i % 3, s = [1, 1, 2][layer], spd = [0.8, 1.2, 1.8][layer];
            var start = hash(i + seed) * 0.6, p = (rk - start) / (1 - start * 0.5) * spd;
            if (p < 0 || p > 1.3) continue;
            var id = RUSH_IDS[(i * 7 + seed) % RUSH_IDS.length];
            var px = LW + 10 - p * (LW + 34 * s + 40), py = cy - 17 * s + (hash(i + 31) - 0.5) * LH * 0.55 + Math.sin(p * 18 + i) * 2;
            // speed lines
            x.fillStyle = layer === 2 ? 'rgba(209,26,42,0.5)' : 'rgba(63,168,104,0.35)';
            for (var q = 0; q < 3; q++) x.fillRect(px + 34 * s, py + (8 + q * 9) * s, 10 + 12 * s, 1);
            drawSil(x, id, Math.round(px), Math.round(py), s, layer === 2 ? G.red2 : layer === 1 ? G.g1 : G.g3, layer === 2 ? '#3a0810' : layer === 1 ? '#0c3a1e' : '#06140c');
          }
        }
      }
    }

    // ---- 5. egg
    var es = Math.max(2, Math.round(LH * 0.26 / 32)), EWp = 24 * es, EHp = 32 * es;
    var eggStyle = { tribe: 1, pattern: 3, hue: 0.38 };
    if (t >= T.egg[0] && t < T.logo[0] + 80) {
      var ke = ph(T, 'egg', t), drop = short ? 1 : clamp(ke / 0.3, 0, 1);
      var ey = cy - EHp / 2 - (1 - ease(drop)) * (cy + EHp), bounce = (!short && ke > 0.3 && ke < 0.4) ? Math.round(Math.sin((ke - 0.3) / 0.1 * Math.PI) * -4) : 0;
      var crack = ke >= 0.8 ? 3 : ke >= 0.6 ? 2 : ke >= 0.4 ? 1 : 0;
      var wob = ke > 0.35 ? 0.4 + crack * 0.25 : 0;
      // glow behind
      if (crack) { x.fillStyle = 'rgba(125,255,160,' + (0.08 * crack) + ')'; x.beginPath(); x.arc(cx, cy, EWp * (0.7 + crack * 0.12), 0, 7); x.fill(); }
      // shadow
      x.fillStyle = 'rgba(0,0,0,0.6)'; x.fillRect(cx - EWp / 2 + es * 2, cy + EHp / 2 - es, EWp - es * 4, es * 2);
      if (art.drawEgg) art.drawEgg(x, eggStyle, { x: cx - EWp / 2, y: ey + bounce, scale: es, crack: crack, wobble: wob, holo: crack >= 3, t: t });
      else { x.fillStyle = G.g2; x.beginPath(); x.ellipse(cx, ey + EHp / 2, EWp / 2, EHp / 2, 0, 0, 7); x.fill(); }
      if (crack >= 3 && ke > 0.9) { x.fillStyle = 'rgba(255,255,255,' + ((ke - 0.9) * 10) + ')'; x.fillRect(0, 0, LW, LH); }
    }

    // ---- 6. logo
    if (t >= T.logo[0]) {
      var kg = ph(T, 'logo', t), lt = t - T.logo[0];
      // shell shards + rays from the hatch point
      if (lt < 700) {
        var kk = lt / 700;
        x.save(); x.globalAlpha = 1 - kk; x.fillStyle = 'rgba(125,255,160,0.18)';
        for (i = 0; i < 12; i++) { var a = i * Math.PI / 6 + kk * 0.6; x.beginPath(); x.moveTo(cx, cy); x.lineTo(cx + Math.cos(a) * 300, cy + Math.sin(a) * 300); x.lineTo(cx + Math.cos(a + 0.12) * 300, cy + Math.sin(a + 0.12) * 300); x.fill(); }
        x.restore();
        for (i = 0; i < 14; i++) {
          var a2 = hash(i + 5) * Math.PI * 2, d = ease(kk) * (40 + hash(i) * 70);
          x.fillStyle = i % 2 ? G.bone : '#9aa070';
          x.fillRect(Math.round(cx + Math.cos(a2) * d), Math.round(cy + Math.sin(a2) * d + kk * kk * 60), es + 1, es);
        }
        if (lt < 90) { x.fillStyle = 'rgba(255,255,255,' + (1 - lt / 90) + ')'; x.fillRect(0, 0, LW, LH); }
      }
      // faint barcode echo behind the logo
      x.globalAlpha = 0.18; x.fillStyle = G.g3;
      B.list.forEach(function (b) { x.fillRect(bx0 + b[0] * bscale, cy - 30, b[1] * bscale, 60); });
      x.globalAlpha = 1;
      // slam: scale from big to 1 in 160ms
      var sl = clamp((lt - 60) / 160, 0, 1);
      if (lt >= 60) {
        var tmpL = art.drawLogo, Lc;
        var tw = LW - 2, nn = title().length * 7 - 1, sx0 = Math.max(1, Math.floor((tw - 6) / nn)), sy0 = Math.max(2, Math.round(sx0 * 1.67));
        Lc = logoCanvas(title(), sx0, sy0);
        var zoom = 1 + (1 - ease(sl)) * 2.2, dw = Math.round(Lc.w * zoom), dh = Math.round(Lc.h * zoom);
        x.globalAlpha = clamp(sl * 3, 0, 1);
        x.drawImage(Lc.c, Math.round(cx - dw / 2), Math.round(cy - dh / 2), dw, dh);
        x.globalAlpha = 1;
        // glitch slices for a moment after the slam
        if (lt > 220 && lt < 520) {
          for (i = 0; i < 4; i++) {
            var sh = Math.round(hash(i + (t / 50 | 0)) * Lc.h), off = Math.round((hash(i * 3 + (t / 50 | 0)) - 0.5) * 12);
            x.drawImage(Lc.c, 0, sh, Lc.w, 2, Math.round(cx - Lc.w / 2) + off, Math.round(cy - Lc.h / 2) + sh, Lc.w, 2);
          }
        }
        if (sl >= 1 && lt > 220) {
          var glk = ((lt - 600) % 1600) / 700;
          if (glk >= 0 && glk <= 1) art.drawLogo(x, cx, cy, tw, { glint: glk });
        }
        if (sl > 0.7 && lt < 380) shake = t;
        // underline bar + tribe ticks
        var uw = Math.round(Lc.faceW * ease(clamp((lt - 260) / 300, 0, 1)));
        x.fillStyle = G.red; x.fillRect(Math.round(cx - uw / 2), Math.round(cy + Lc.h / 2 + 3), uw, 2);
        x.fillStyle = G.rust; x.fillRect(Math.round(cx - uw / 2), Math.round(cy + Lc.h / 2 + 6), Math.round(uw / 3), 1);
        x.fillStyle = '#8fd14f'; x.fillRect(Math.round(cx - uw / 6), Math.round(cy + Lc.h / 2 + 6), Math.round(uw / 3), 1);
        x.fillStyle = '#3ff0ff'; x.fillRect(Math.round(cx + uw / 6), Math.round(cy + Lc.h / 2 + 6), Math.round(uw / 3), 1);
        // tagline, word by word
        var words = ['scan.', 'hatch.', 'fight.', 'breed.'], tag = '';
        for (i = 0; i < 4; i++) if (kg >= 0.3 + i * 0.09) tag += (tag ? ' ' : '') + words[i];
        if (tag) textOps.push({ s: tag, x: 0.5, y: (cy + Lc.h / 2 + 16) / LH, col: G.bone, size: 1.15, align: 'center' });
        if (kg > 0.75 && !short) textOps.push({ s: 'goat_os // ' + title().toLowerCase() + '.exe running', x: 0.5, y: 0.93, col: G.g3, size: 0.75, align: 'center' });
      }
      // a few drifting sparks
      for (i = 0; i < 10; i++) { var sp = (t / 1400 + hash(i)) % 1; x.fillStyle = i % 3 ? G.g1 : G.yellow; x.fillRect(Math.round(hash(i + 50) * LW), Math.round(LH - sp * LH), 1, 1); }
    }

    present(ctx, w, h, shake);
    // full-res text layer (terminal + tagline). VT323 if loaded, else monospace.
    var base = Math.max(10, Math.round(w / 23));
    ctx.save();
    ctx.textBaseline = 'top';
    textOps.forEach(function (op) {
      ctx.font = Math.round(base * (op.size || 1)) + "px VT323, 'Share Tech Mono', ui-monospace, monospace";
      ctx.textAlign = op.align || 'left';
      ctx.fillStyle = 'rgba(0,0,0,0.85)'; ctx.fillText(op.s, op.x * w + 2, op.y * h + 2);
      ctx.fillStyle = op.col; ctx.fillText(op.s, op.x * w, op.y * h);
    });
    if (o.hint !== false && t > 900 && t < T.len - 600) {
      ctx.font = Math.round(base * 0.7) + "px VT323, 'Share Tech Mono', ui-monospace, monospace"; ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(63,168,104,' + (0.35 + 0.25 * Math.sin(t / 300)) + ')'; ctx.fillText('tap to skip', w / 2, h * 0.965);
    }
    ctx.restore();
    return true;
  };

  // ------------------------------------------------------------------------------------------
  // LOADING screen (goat-styled): barcode progress bar with a hopping beast, terminal status, tips
  var TIPS = ['tip: every barcode hides something', 'tip: weaken wild beasts before you shackle them', 'tip: dissolve dupes into scrap data',
    'tip: holo beasts shimmer. 1 in 64.', 'tip: rescan a code tomorrow for a new drop', 'tip: magic > power > tech > magic'];
  art.drawLoading = function (ctx, t, progress, w, h) {
    w = w || ctx.canvas.width; h = h || ctx.canvas.height; progress = clamp(progress || 0, 0, 1);
    var F0 = setup(w, h), x = F0.pctx, LH = F0.LH, cx = LW / 2, cy = Math.round(LH * 0.52), i;
    bg(x, LH, t, 0.45);
    art.drawLogo(x, cx, Math.round(LH * 0.24), LW - 40);
    // barcode progress
    var n = 36, bw = 3, gap = 1, tw = n * (bw + gap) - gap, x0 = Math.round(cx - tw / 2), bh = 18;
    var filled = Math.round(progress * n);
    for (i = 0; i < n; i++) {
      var hgt = bh - ((i * 7) % 5 === 0 ? 0 : 3);
      x.fillStyle = i < filled ? (i === filled - 1 && (t / 90 | 0) % 2 ? '#ffffff' : G.g1) : '#0e2a18';
      x.fillRect(x0 + i * (bw + gap), cy, (i * 13) % 3 === 0 ? bw - 1 : bw, hgt);
    }
    x.fillStyle = G.g3; x.fillRect(x0 - 3, cy - 3, tw + 6, 1); x.fillRect(x0 - 3, cy + bh + 2, tw + 6, 1);
    // laser on the leading edge
    x.fillStyle = 'rgba(255,74,87,0.8)'; x.fillRect(x0 + filled * (bw + gap) - 1, cy - 6, 1, bh + 12);
    // a hopping beast riding the progress (HOPBIT if present)
    if (art.drawMonster) {
      var hop = Math.abs(Math.sin(t / 160)) * 6;
      art.drawMonster(x, 122, 'normal', { x: Math.round(x0 + filled * (bw + gap) - 16), y: Math.round(cy - 32 - hop), t: t, flip: true });
    }
    var spin = '|/-\\'[(t / 90 | 0) % 4];
    var pct = Math.round(progress * 100);
    present(ctx, w, h, 0);
    var base = Math.max(10, Math.round(w / 23));
    ctx.save(); ctx.textBaseline = 'top'; ctx.textAlign = 'center';
    ctx.font = base + "px VT323, 'Share Tech Mono', ui-monospace, monospace";
    ctx.fillStyle = G.g1; ctx.fillText(spin + ' loading // warming beasts ' + (pct < 10 ? ' ' : '') + pct + '%', w / 2, (cy + bh + 10) / LH * h);
    ctx.font = Math.round(base * 0.8) + "px VT323, 'Share Tech Mono', ui-monospace, monospace";
    ctx.fillStyle = G.g2; ctx.fillText(TIPS[(t / 2600 | 0) % TIPS.length], w / 2, (cy + bh + 26) / LH * h);
    ctx.restore();
  };

  // ------------------------------------------------------------------------------------------
  // HANDHELD SHELL. Layout in the caller's units (CSS px). Body drawn chunky-pixel (u = pixel size).
  art.shellLayout = function (w, h, dpr) {
    dpr = dpr || window.devicePixelRatio || 1;
    var m = Math.max(10, Math.round(w * 0.04)), bez = Math.max(8, Math.round(w * 0.035)), top = m + Math.round(w * 0.06);
    var ctrlMin = Math.max(210, h * 0.34);
    var availW = w - 2 * (m + bez), availH = h - top - bez * 2 - ctrlMin;
    var sDev = Math.max(1, Math.floor(Math.min(availW / 240, availH / 320) * dpr));
    var scale = sDev / dpr;
    if (240 * scale < availW * 0.8 && availH / 320 > availW / 240 * 0.98) scale = Math.min(availW / 240, availH / 320); // allow fractional if integer wastes >20%
    var sw = Math.round(240 * scale), sh = Math.round(320 * scale);
    var screen = { x: Math.round((w - sw) / 2), y: top + bez, w: sw, h: sh, scale: scale };
    var ct = screen.y + sh + bez + Math.round(m * 0.8), ch = h - ct - m - Math.round(w * 0.06); // control area (keeps clear of the hazard stripe)
    var scan = { x: Math.round(w * 0.22), y: ct, w: Math.round(w * 0.56), h: Math.max(40, Math.round(ch * 0.2)) };
    var rest = ct + scan.h + Math.round(ch * 0.08), rh = ct + ch - rest;
    var r = Math.round(Math.min(rh * 0.27, w * 0.105));
    var dial = { x: Math.round(w * 0.1), y: rest, w: Math.round(Math.min(w * 0.24, r * 2)), h: Math.round(Math.min(rh * 0.92, r * 3.8)) };
    dial.y = Math.round(rest + (rh - dial.h) / 2);
    var midY = rest + rh / 2;
    var a = { x: Math.round(w * 0.82), y: Math.round(midY - r * 0.7), r: r };
    var b = { x: Math.round(w * 0.58), y: Math.round(midY + r * 0.6), r: r };
    var led = { x: screen.x + 2, y: screen.y - bez - Math.round(w * 0.035) };
    return { screen: screen, dial: dial, a: a, b: b, scan: scan, led: led, margin: m, bezel: bez };
  };

  var shellCache = { key: '', base: null };
  function shellBase(w, h, L, u) {
    var key = w + 'x' + h + '|' + u + '|' + title();
    if (shellCache.key === key) return shellCache.base;
    var W = Math.ceil(w / u), H = Math.ceil(h / u), c = mk(W, H), x = c.getContext('2d'); crisp(x);
    function R(v) { return Math.round(v / u); }
    // backdrop beyond the device
    x.fillStyle = G.black; x.fillRect(0, 0, W, H);
    // body
    var bx = R(L.margin * 0.4), by = R(L.margin * 0.4), bw = W - bx * 2, bh = H - by * 2;
    function rrect(x0, y0, ww, hh, rad, col) { x.fillStyle = col; x.fillRect(x0 + rad, y0, ww - rad * 2, hh); x.fillRect(x0, y0 + rad, ww, hh - rad * 2); for (var i = 0; i < rad; i++) { var d = Math.round(rad - Math.sqrt(rad * rad - (rad - i) * (rad - i))); x.fillRect(x0 + d, y0 + i, ww - d * 2, 1); x.fillRect(x0 + d, y0 + hh - 1 - i, ww - d * 2, 1); } }
    rrect(bx, by, bw, bh, 8, '#0a0e0c');
    rrect(bx + 1, by + 1, bw - 2, bh - 2, 7, '#1a221d');
    rrect(bx + 2, by + 2, bw - 4, bh - 3, 6, '#141b17');
    // bevel highlight top/left
    x.fillStyle = '#2a362f'; x.fillRect(bx + 8, by + 2, bw - 16, 1); x.fillRect(bx + 2, by + 8, 1, bh - 16);
    // grime dither
    for (var i = 0; i < W * H * 0.05; i++) { var gx = Math.floor(hash(i) * W), gy = Math.floor(hash(i + 99991) * H); x.fillStyle = hash(i + 7) < 0.5 ? '#0e1411' : '#202a24'; if (gx > bx + 2 && gx < bx + bw - 3 && gy > by + 2 && gy < by + bh - 3) x.fillRect(gx, gy, 1, 1); }
    // hazard stripe along the bottom
    for (var sx = bx + 10; sx < bx + bw - 10; sx += 4) { x.fillStyle = (sx / 4 | 0) % 2 ? '#c8a020' : '#141008'; x.fillRect(sx, by + bh - 7, 4, 3); }
    // screws
    [[bx + 4, by + 4], [bx + bw - 6, by + 4], [bx + 4, by + bh - 6], [bx + bw - 6, by + bh - 6]].forEach(function (p) { x.fillStyle = '#3a443e'; x.fillRect(p[0], p[1], 2, 2); x.fillStyle = '#0a0e0c'; x.fillRect(p[0], p[1] + 1, 2, 0.5 > 0 ? 1 : 0); });
    // screen bezel
    var s = L.screen, sxp = R(s.x), syp = R(s.y), swp = R(s.w), shp = R(s.h), bz = Math.max(3, R(L.bezel));
    rrect(sxp - bz - 1, syp - bz - 1, swp + (bz + 1) * 2, shp + (bz + 1) * 2, 4, '#050706');
    rrect(sxp - bz, syp - bz, swp + bz * 2, shp + bz * 2, 3, '#0c120e');
    x.fillStyle = G.g3; x.fillRect(sxp - 2, syp - 2, swp + 4, 1); x.fillRect(sxp - 2, syp + shp + 1, swp + 4, 1);
    x.fillStyle = '#000'; x.fillRect(sxp, syp, swp, shp);
    // label above the screen: title + "GOAT_OS" tag
    var ly = Math.max(by + 4, syp - bz - 10);
    ptext(x, title(), sxp + swp, ly, 1, G.g2, 'right');
    ptext(x, 'GOAT_OS', R(L.led.x) + 6, ly, 1, '#3a4a40');
    // speaker grille (right of SCAN area, small slots)
    var gxs = R(L.scan.x + L.scan.w) + 5, gys = R(L.scan.y) + 1;
    for (i = 0; i < 4; i++) { x.fillStyle = '#060908'; x.fillRect(gxs + i * 3, gys, 2, 7); }
    // barcode sticker bottom-left
    var stx = R(L.scan.x + L.scan.w) + 5, sty = R(L.scan.y) + 11;
    if (sty + 9 < R(L.a.y) - R(L.a.r) - 2) {
    x.fillStyle = G.bone; x.fillRect(stx, sty, 22, 9); x.fillStyle = '#2a2620';
    for (i = 0; i < 18; i++) if (hash(i * 7) > 0.4) x.fillRect(stx + 2 + i, sty + 1, 1, 6);
    x.fillStyle = 'rgba(80,60,30,0.35)'; x.fillRect(stx + 13, sty + 3, 9, 6);
    }
    // control wells
    var d = L.dial; rrect(R(d.x) - 2, R(d.y) - 2, R(d.w) + 4, R(d.h) + 4, 3, '#050706');
    [L.a, L.b].forEach(function (q) { x.fillStyle = '#050706'; x.beginPath(); x.arc(R(q.x), R(q.y), R(q.r) + 2, 0, 7); x.fill(); });
    var sc = L.scan; rrect(R(sc.x) - 2, R(sc.y) - 2, R(sc.w) + 4, R(sc.h) + 4, 4, '#050706');
    // labels
    ptext(x, 'OK', R(L.a.x), R(L.a.y) + R(L.a.r) + 4, 1, '#4a5a50', 'center');
    ptext(x, 'BACK', R(L.b.x), R(L.b.y) + R(L.b.r) + 4, 1, '#4a5a50', 'center');
    shellCache.key = key; shellCache.base = c;
    return c;
  }
  var shellDyn = null;
  art.drawShell = function (ctx, w, h, st, L) {
    st = st || {};
    L = L || art.shellLayout(w, h);
    var u = Math.max(2, Math.round(w / 130)), W = Math.ceil(w / u), H = Math.ceil(h / u), t = st.t || 0;
    function R(v) { return Math.round(v / u); }
    var base = shellBase(w, h, L, u);
    if (!shellDyn || shellDyn.width !== W || shellDyn.height !== H) shellDyn = mk(W, H);
    var x = shellDyn.getContext('2d'); crisp(x); x.clearRect(0, 0, W, H);
    // --- dial: vertical ridged roller, ridges scroll with st.dial (px)
    var d = L.dial, dx = R(d.x), dy = R(d.y), dw = R(d.w), dh = R(d.h);
    for (var yy = 0; yy < dh; yy++) {
      var k = (yy + 0.5) / dh, curve = Math.sin(k * Math.PI); // cylinder shading
      var shade = Math.round(20 + curve * 40);
      x.fillStyle = 'rgb(' + shade + ',' + (shade + 8) + ',' + (shade + 4) + ')'; x.fillRect(dx, dy + yy, dw, 1);
    }
    var off = ((st.dial || 0) / u) % 4; if (off < 0) off += 4;
    for (yy = off; yy < dh; yy += 4) {
      var kk = yy / dh, cv = Math.sin(kk * Math.PI);
      x.fillStyle = cv > 0.5 ? '#0a0e0c' : '#060807'; x.fillRect(dx + 1, dy + Math.floor(yy), dw - 2, 1);
      if (cv > 0.6) { x.fillStyle = '#5a6a60'; x.fillRect(dx + 1, dy + Math.floor(yy) + 1, dw - 2, 1); }
    }
    x.fillStyle = 'rgba(125,255,160,0.25)'; x.fillRect(dx, dy + Math.round(dh / 2), 1, 1); x.fillRect(dx + dw - 1, dy + Math.round(dh / 2), 1, 1);
    // arrows beside the dial
    x.fillStyle = st.dialActive ? G.g1 : '#2a3a30';
    x.fillRect(dx + dw + 3, dy + 2, 3, 1); x.fillRect(dx + dw + 4, dy + 1, 1, 1);
    x.fillRect(dx + dw + 3, dy + dh - 3, 3, 1); x.fillRect(dx + dw + 4, dy + dh - 2, 1, 1);
    // --- round buttons
    function btn(q, pressed, cols, letter) {
      var cx = R(q.x), cy = R(q.y), r = R(q.r), p = pressed ? 1 : 0;
      x.fillStyle = cols[0]; x.beginPath(); x.arc(cx, cy + 1, r, 0, 7); x.fill(); // side
      x.fillStyle = pressed ? cols[0] : cols[1]; x.beginPath(); x.arc(cx, cy + p, r - (p ? 0 : 0.5), 0, 7); x.fill();
      if (!pressed) { x.fillStyle = cols[2]; x.beginPath(); x.arc(cx - r * 0.3, cy - r * 0.35, r * 0.35, 0, 7); x.fill(); }
      ptext(x, letter, cx - 2, cy - 3 + p, 1, pressed ? cols[2] : 'rgba(0,0,0,0.55)');
    }
    btn(L.a, st.a, ['#5a0a12', '#d11a2a', '#ff6a74'], 'A');
    btn(L.b, st.b, ['#1a201c', '#3a4640', '#6a7a70'], 'B');
    // --- SCAN trigger
    var sc = L.scan, sx = R(sc.x), sy = R(sc.y), sw = R(sc.w), sh = R(sc.h), pr = st.scan ? 1 : 0;
    x.fillStyle = '#5a2a08'; x.fillRect(sx, sy + 1, sw, sh);
    x.fillStyle = pr ? '#a04a10' : G.rust; x.fillRect(sx, sy + pr, sw, sh - 1);
    if (!pr) { x.fillStyle = '#ffb060'; x.fillRect(sx + 2, sy, sw - 4, 1); }
    for (var i = 0; i < sw; i += 6) { x.fillStyle = 'rgba(0,0,0,0.22)'; x.fillRect(sx + i, sy + pr + sh - 3, 3, 2); }
    // barcode glyph + SCAN text
    var tw = 4 * 6 * 1 - 1, gw = 9, tot = gw + 4 + tw, tx = sx + Math.round((sw - tot) / 2), ty = sy + pr + Math.round((sh - 7) / 2);
    x.fillStyle = '#1a0a04'; [0, 2, 3, 5, 7, 8].forEach(function (b) { x.fillRect(tx + b, ty, 1, 7); });
    ptext(x, 'SCAN', tx + gw + 4, ty, 1, '#1a0a04');
    if (pr) { x.fillStyle = G.red2; x.fillRect(sx + 1, sy + pr + Math.round(sh / 2), sw - 2, 1); x.fillStyle = 'rgba(255,74,87,0.35)'; x.fillRect(sx + 1, sy + pr + Math.round(sh / 2) - 1, sw - 2, 3); }
    // --- LED
    var lc = st.led === 'red' ? G.red2 : st.led === 'amber' ? G.yellow : st.led === 'green' ? G.g1 : null;
    var lx = R(L.led.x), ly = R(L.led.y);
    x.fillStyle = '#050706'; x.fillRect(lx - 1, ly - 1, 4, 4);
    x.fillStyle = lc || '#1a221d'; x.fillRect(lx, ly, 2, 2);
    if (lc) { x.globalAlpha = 0.25 + 0.15 * Math.sin(t / 250); x.fillRect(lx - 2, ly - 2, 6, 6); x.globalAlpha = 1; x.fillStyle = '#ffffff'; x.fillRect(lx, ly, 1, 1); }
    // compose
    ctx.save(); crisp(ctx);
    ctx.drawImage(base, 0, 0, W, H, 0, 0, W * u, H * u);
    ctx.drawImage(shellDyn, 0, 0, W, H, 0, 0, W * u, H * u);
    ctx.restore();
    return L;
  };

  // ------------------------------------------------------------------------------------------
  // APP ICON (name-free): a barcode egg slashed by three claw marks, an eye glaring out of the crack.
  // layer: 'full' (square, rounded by OS), 'bg', 'fg' (transparent, content in the adaptive safe zone),
  // opts.safe = fraction of the canvas the motif may use (1 = full bleed motif, ~0.62 adaptive, ~0.78 maskable).
  art.drawAppIcon = function (ctx, size, opts) {
    opts = opts || {};
    var layer = opts.layer || 'full', safe = opts.safe || 0.86, N = 64, u = size / N;
    var c = mk(N, N), x = c.getContext('2d'); crisp(x);
    var i, y;
    if (layer !== 'fg') {
      // background: deep green-black with a glowing core, grid, scanlines
      x.fillStyle = G.black; x.fillRect(0, 0, N, N);
      var g = x.createRadialGradient(32, 30, 2, 32, 32, 40); g.addColorStop(0, '#0f3a22'); g.addColorStop(0.55, '#07160d'); g.addColorStop(1, '#020403');
      x.fillStyle = g; x.fillRect(0, 0, N, N);
      x.fillStyle = 'rgba(125,255,160,0.06)'; for (i = 0; i < N; i += 8) { x.fillRect(i, 0, 1, N); x.fillRect(0, i, N, 1); }
      x.fillStyle = 'rgba(0,0,0,0.25)'; for (y = 0; y < N; y += 2) x.fillRect(0, y, N, 1);
    }
    if (layer !== 'bg') {
      // motif drawn on a 64 grid then scaled into the safe zone
      var m = mk(N, N), q = m.getContext('2d'); crisp(q);
      var ecx = 31, ecy = 33, erx = 17, ery = 23;
      // outer glow
      q.fillStyle = 'rgba(125,255,160,0.18)'; q.beginPath(); q.ellipse(ecx, ecy, erx + 5, ery + 5, 0, 0, 7); q.fill();
      // outline + egg body (pixel ellipse, banded shading)
      function inEgg(px, py, grow) { var k = (py + 0.5 - ecy) / (ery + grow); if (Math.abs(k) > 1) return false; var r = (erx + grow) * Math.sqrt(1 - k * k) * (1 + 0.12 * k); return Math.abs(px + 0.5 - ecx) <= r; }
      for (y = 0; y < N; y++) for (var xx = 0; xx < N; xx++) {
        if (inEgg(xx, y, 0)) {
          var nx = (xx + 0.5 - ecx) / erx, ny = (y + 0.5 - ecy) / ery, l = -0.55 * nx - 0.75 * ny;
          q.fillStyle = l > 0.5 ? '#d8ffe4' : l > 0.15 ? G.g1 : l > -0.3 ? '#4cc47a' : l > -0.6 ? G.g2 : G.g3;
          q.fillRect(xx, y, 1, 1);
        } else if (inEgg(xx, y, 1.2)) { q.fillStyle = G.black; q.fillRect(xx, y, 1, 1); }
      }
      // barcode band
      var bands = [1, 0, 1, 1, 0, 1, 0, 0, 1, 1, 1, 0, 1, 0, 1, 1, 0, 0, 1, 0, 1, 1, 0, 1, 0, 1, 1, 0, 1];
      for (xx = 13; xx < 50; xx++) for (y = 34; y < 45; y++) if (inEgg(xx, y, 0) && bands[(xx - 13) % bands.length]) { q.fillStyle = '#0a1f12'; q.fillRect(xx, y, 1, 1); }
      for (xx = 13; xx < 50; xx++) { if (inEgg(xx, 33, 0)) { q.fillStyle = G.black; q.fillRect(xx, 33, 1, 1); } if (inEgg(xx, 45, 0)) { q.fillStyle = G.black; q.fillRect(xx, 45, 1, 1); } }
      // crack + glaring eye
      q.fillStyle = G.black;
      // jagged crack across the upper egg with an eye glaring out of it
      [[16, 22], [19, 20], [22, 23], [25, 19], [29, 22], [33, 18], [37, 22], [41, 19], [44, 22], [46, 21]].forEach(function (p, i, arr) { if (i) { q.strokeStyle = G.black; q.lineWidth = 1.6; q.beginPath(); q.moveTo(arr[i - 1][0], arr[i - 1][1]); q.lineTo(p[0], p[1]); q.stroke(); } });
      q.fillStyle = G.black; q.beginPath(); q.ellipse(31, 21, 7, 3.6, 0, 0, 7); q.fill();
      q.fillStyle = '#ffd23f'; q.beginPath(); q.ellipse(31, 21, 5.5, 2.4, 0, 0, 7); q.fill();
      q.fillStyle = '#ff6a20'; q.fillRect(28, 20, 7, 2);
      q.fillStyle = G.black; q.fillRect(30, 18, 2, 6); // slit pupil
      q.fillStyle = '#fff6c0'; q.fillRect(27, 20, 1, 1);
      // three claw slashes, top-right to bottom-left, red with white core
      for (i = 0; i < 3; i++) {
        var x0 = 50 + i * 4, y0 = 27 + i * 3, x1 = 34 + i * 4, y1 = 55 + i * 3;
        q.strokeStyle = G.black; q.lineWidth = 3.4; q.beginPath(); q.moveTo(x0, y0); q.lineTo(x1, y1); q.stroke();
        q.strokeStyle = G.red; q.lineWidth = 2.2; q.beginPath(); q.moveTo(x0, y0); q.lineTo(x1, y1); q.stroke();
        q.strokeStyle = '#ff8a94'; q.lineWidth = 0.9; q.beginPath(); q.moveTo(x0, y0); q.lineTo(x1, y1); q.stroke();
      }
      // snap the slash antialiasing back to hard pixels
      var id = q.getImageData(0, 0, N, N), D = id.data;
      for (i = 0; i < D.length; i += 4) D[i + 3] = D[i + 3] > 110 ? 255 : (D[i + 3] > 20 && D[i + 1] > 200 && D[i] < 150 ? 70 : 0);
      q.putImageData(id, 0, 0);
      // drips under the slashes
      q.fillStyle = G.red; [[37, 50, 4], [41, 52, 6], [45, 54, 3]].forEach(function (p) { q.fillRect(p[0], p[1], 1, p[2]); });
      var s = Math.round(N * safe), o = Math.round((N - s) / 2);
      x.drawImage(m, 0, 0, N, N, o, o, s, s);
    }
    ctx.save(); crisp(ctx);
    ctx.clearRect(0, 0, size, size);
    ctx.drawImage(c, 0, 0, N, N, 0, 0, size, size);
    ctx.restore();
  };
})();

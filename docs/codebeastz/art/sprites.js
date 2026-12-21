/* CODEBEASTZ — art module (owner: ART)
 * CB.art: procedural pixel-art monsters, eggs, icons, backdrops and fx for a 240x320 logical canvas.
 * No dependencies, no network. Everything is rendered once into small offscreen canvases and cached.
 *
 * Monster sprites are 32x32 and face LEFT by default (use flip:true for the player's side).
 * drawMonster/drawEgg x,y = top-left of the (SIZE*scale) cell.
 */
(function () {
  'use strict';
  var CB = window.CB = window.CB || {};
  var art = CB.art = CB.art || {};
  var S = art.SIZE = 32;

  // ------------------------------------------------------------------------------------------
  // colour helpers
  function hex2rgb(h) { h = h.replace('#', ''); return [parseInt(h.substr(0, 2), 16), parseInt(h.substr(2, 2), 16), parseInt(h.substr(4, 2), 16)]; }
  function rgb2hex(r, g, b) { return '#' + [r, g, b].map(function (v) { v = Math.max(0, Math.min(255, Math.round(v))); return (v < 16 ? '0' : '') + v.toString(16); }).join(''); }
  function mix(a, b, k) { var A = hex2rgb(a), B = hex2rgb(b); return rgb2hex(A[0] + (B[0] - A[0]) * k, A[1] + (B[1] - A[1]) * k, A[2] + (B[2] - A[2]) * k); }
  // a 3-shade ramp from one mid colour: dark leans cool/purple, light leans warm
  function ramp(c) {
    if (Array.isArray(c)) return c;
    return [mix(mix(c, '#1a1030', 0.45), '#000000', 0.15), c, mix(c, '#fff6d8', 0.42)];
  }
  function hsl(h, s, l) {
    h = ((h % 1) + 1) % 1; var q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
    function f(t) { t = (t + 1) % 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; }
    return rgb2hex(f(h + 1 / 3) * 255, f(h) * 255, f(h - 1 / 3) * 255);
  }
  art.util = { mix: mix, ramp: ramp, hsl: hsl };

  function makeCanvas(w, h) {
    var c = document.createElement('canvas'); c.width = w; c.height = h; return c;
  }
  function crisp(ctx) { ctx.imageSmoothingEnabled = false; ctx.webkitImageSmoothingEnabled = false; ctx.mozImageSmoothingEnabled = false; }

  // ------------------------------------------------------------------------------------------
  // palette
  art.palette = {
    ui: {
      black: '#030504', ink: '#0a0f0c', panel: '#0d1611', panel2: '#14211a',
      green: '#7dffa0', green2: '#3fa868', green3: '#1f5a3a',
      red: '#d11a2a', red2: '#ff4a57', rust: '#e07a2a', bone: '#e8e2d0', teal: '#5aa0b0',
      yellow: '#ffd23f', magenta: '#ff3fb4', cyan: '#3ff0ff', purple: '#8a4fd8', grey: '#6f7c7e',
      magic: '#c86bff', tech: '#3ff0ff', power: '#ff6a3a',
      special: '#ffd23f', holo: '#ff8af0'
    },
    tribe: [
      { name: 'RUST', main: '#e07a2a', dark: '#5a2a10', light: '#ffc06a', accent: '#ffd23f', outline: '#140c08', bg: '#1a0f08' },
      { name: 'ROT', main: '#8fd14f', dark: '#3a2050', light: '#d8ff8a', accent: '#c86bff', outline: '#0e0912', bg: '#0e1408' },
      { name: 'VOID', main: '#3ff0ff', dark: '#120a2a', light: '#d8fbff', accent: '#ff3fb4', outline: '#04030a', bg: '#06040e' }
    ],
    cls: { magic: '#c86bff', tech: '#3ff0ff', power: '#ff6a3a' }
  };

  // ------------------------------------------------------------------------------------------
  // line table (mirrors art/CONCEPTS.md). [names x3, plan, cls, normal palette {A,B,C}, alt palette]
  // A = main body ramp, B = second ramp, C = accent/glow (eyes, sparks, runes)
  var LINES = [
    // ---------------- RUST
    [['BOLTPUP', 'BOLTHOUND', 'IRONMAW'], 'quadruped', 'power', { A: '#6d7a86', B: '#d0662a', C: '#ff3344' }, { A: '#e0b020', B: '#3a3a44', C: '#ff3344' }],
    [['COGMITE', 'COGSHELL', 'JUGGERNITE'], 'insect', 'tech', { A: '#c09a3a', B: '#7c8a96', C: '#5aff8a' }, { A: '#b8c8d4', B: '#4a5a6a', C: '#3ff0ff' }],
    [['SPARKIT', 'AMPGNAW', 'TESLARAT'], 'quadruped', 'tech', { A: '#5a7890', B: '#c8702e', C: '#ffe04a' }, { A: '#3a3440', B: '#8a7a90', C: '#ff4ad0' }],
    [['RIVETCALF', 'RIVETHORN', 'RHINOCLAD'], 'quadruped', 'power', { A: '#c0602a', B: '#707880', C: '#f0f0e0' }, { A: '#5e6e36', B: '#c8bc98', C: '#ff4a57' }],
    [['CHROMCHICK', 'CHROMECROW', 'OMENWING'], 'avian', 'magic', { A: '#a8b4c0', B: '#2a2a38', C: '#ff2a3a' }, { A: '#e0b440', B: '#22305a', C: '#3ff0ff' }],
    [['SAWFRY', 'SAWFIN', 'BUZZMAW'], 'fish', 'power', { A: '#7890a0', B: '#e8c030', C: '#ff3344' }, { A: '#d8d0b8', B: '#c01a2a', C: '#ffd23f' }],
    [['TINKLING', 'TINKNIGHT', 'CHROMURAI'], 'biped', 'tech', { A: '#a0acb8', B: '#c8202a', C: '#4af0ff' }, { A: '#34343e', B: '#e0b030', C: '#ff4a57' }],
    [['SCRAPLING', 'JUNKHULK', 'LANDFILLOSAUR'], 'biped', 'power', { A: '#8a5a34', B: '#4a8a88', C: '#7dffa0' }, { A: '#6a4a7a', B: '#d07a30', C: '#ffd23f' }],
    [['FUSELIGHT', 'FUSEWISP', 'HEXLANTERN'], 'floating', 'magic', { A: '#4a4a58', B: '#c86a1a', C: '#ffe46a' }, { A: '#5a6a5a', B: '#40e070', C: '#e0ffe0' }],
    [['BORELET', 'DRILLMOLE', 'TUNNELTYRANT'], 'quadruped', 'tech', { A: '#c8a640', B: '#9aa6b0', C: '#ff3a3a' }, { A: '#7a5034', B: '#d8e0e8', C: '#5aff8a' }],
    [['COILET', 'COILWYRM', 'TESLAGON'], 'serpent', 'magic', { A: '#d07a3a', B: '#3a4450', C: '#4af0ff' }, { A: '#b8c0cc', B: '#3a2a5a', C: '#c86bff' }],
    // ---------------- ROT
    [['SPORELET', 'SPOREMAW', 'MYCELORD'], 'blob', 'magic', { A: '#8a4aa8', B: '#e0d4b0', C: '#9aff5a' }, { A: '#c8202a', B: '#f0eee0', C: '#ffe04a' }],
    [['GATORGRUB', 'SEWERGATOR', 'CLOACODILE'], 'quadruped', 'power', { A: '#7a9a5a', B: '#d8c060', C: '#ff3a3a' }, { A: '#e8e0d8', B: '#f0a0b0', C: '#ff2a4a' }],
    [['LEECHLING', 'BLOODLEECH', 'HEMOWYRM'], 'serpent', 'tech', { A: '#8a2038', B: '#f08a90', C: '#ffe04a' }, { A: '#2a2830', B: '#8aff5a', C: '#ff3a3a' }],
    [['MAGGIT', 'PLAGUEFLY', 'BEELZEBUZZ'], 'insect', 'magic', { A: '#6a9a3a', B: '#a8a8b8', C: '#ff2a2a' }, { A: '#d8a830', B: '#7a4aa8', C: '#ff2a2a' }],
    [['PUSTADPOLE', 'BLOATOAD', 'PUSTULORD'], 'blob', 'power', { A: '#5aa040', B: '#f0d040', C: '#ff8a20' }, { A: '#7a3a9a', B: '#ff5ac8', C: '#ffe04a' }],
    [['GLOOP', 'SLUDGEMAW', 'MAWLSTROM'], 'blob', 'power', { A: '#6ac040', B: '#3a4a2a', C: '#ffe04a' }, { A: '#3a3440', B: '#e07a2a', C: '#ff4a57' }],
    [['LABCHIMP', 'STITCHAPE', 'FRANKENKONG'], 'biped', 'tech', { A: '#5e4a72', B: '#e8a898', C: '#7dff5a' }, { A: '#e0dcd0', B: '#e05a5a', C: '#3ff0ff' }],
    [['GRISTLET', 'VULTUROT', 'CARRIONOIR'], 'avian', 'magic', { A: '#4a2a5a', B: '#e0d6b8', C: '#7dff5a' }, { A: '#24222a', B: '#d8c8b0', C: '#ff2a3a' }],
    [['WEBMITE', 'ROTSPINNER', 'BROODMOTHER'], 'insect', 'tech', { A: '#3a2a4a', B: '#e0c040', C: '#ff2a3a' }, { A: '#d8d8e0', B: '#3a8aa0', C: '#ff2a3a' }],
    [['MOSSPIGLET', 'BLIGHTBOAR', 'GOREHOG'], 'quadruped', 'power', { A: '#7a5038', B: '#6aa040', C: '#ffe04a' }, { A: '#6a6a72', B: '#c8202a', C: '#ffe04a' }],
    [['OCULITE', 'EYESORE', 'OMNIOCULUS'], 'floating', 'magic', { A: '#e8a8a0', B: '#c02a3a', C: '#5aff6a' }, { A: '#a8a8b0', B: '#5a2a8a', C: '#c86bff' }],
    // ---------------- VOID
    [['GLITCHKIT', 'GLITCHCAT', 'CATASTROFE'], 'quadruped', 'tech', { A: '#26242e', B: '#ecead8', C: '#3ff0ff' }, { A: '#7a7a86', B: '#2a2832', C: '#ff3fb4' }],
    [['STATICLET', 'PHANTASMODEM', 'WRAITHERNET'], 'floating', 'magic', { A: '#d0d4dc', B: '#6a6a80', C: '#ff3fb4' }, { A: '#7dffa0', B: '#1f5a3a', C: '#ffffff' }],
    [['MOTHBIT', 'LUMOTH', 'MOTHMANCER'], 'insect', 'magic', { A: '#4a3070', B: '#3ff0ff', C: '#ffffff' }, { A: '#d8d0b8', B: '#d11a2a', C: '#ffd23f' }],
    [['PINGELLY', 'SIGNELLY', 'BROADCASTOPUS'], 'floating', 'tech', { A: '#4ac8e0', B: '#e04ab8', C: '#ffffff' }, { A: '#5ae070', B: '#e0d040', C: '#ffffff' }],
    [['NULLPUP', 'NULLHOUND', 'VOIDFANG'], 'quadruped', 'power', { A: '#1e1a30', B: '#3a4a8a', C: '#ff3fb4' }, { A: '#d8dce8', B: '#6a7aa0', C: '#3ff0ff' }],
    [['GLYPHLING', 'SIGILITH', 'MONOLITH'], 'floating', 'magic', { A: '#2e2a3a', B: '#3ff0ff', C: '#ffffff' }, { A: '#d0c8b0', B: '#e02a3a', C: '#ffd23f' }],
    [['HEXKID', 'HEXMONK', 'HEXARCH'], 'biped', 'magic', { A: '#26203a', B: '#e03aa8', C: '#3ff0ff' }, { A: '#d8d0bc', B: '#c01a2a', C: '#ffd23f' }],
    [['BYTESNAKE', 'DATAWYRM', 'OUROBOREX'], 'serpent', 'tech', { A: '#1a5a66', B: '#3ff0ff', C: '#ff3fb4' }, { A: '#22222a', B: '#5aff8a', C: '#ffd23f' }],
    [['PINGBAT', 'ECHOBAT', 'NOCTIVOX'], 'avian', 'tech', { A: '#4a2a6a', B: '#e04ab0', C: '#3ff0ff' }, { A: '#6a6a74', B: '#e0c040', C: '#ff3a3a' }],
    [['VOXEL', 'VOXBRUTE', 'POLYGOD'], 'biped', 'power', { A: '#4a4a5a', B: '#3ff0ff', C: '#ffffff' }, { A: '#a03a8a', B: '#ffd23f', C: '#ffffff' }],
    [['GLIMP', 'HEXDEVIL', 'DAEMONROOT'], 'biped', 'power', { A: '#8a1a2a', B: '#ff3fb4', C: '#fff4c0' }, { A: '#3a2a8a', B: '#3ff0ff', C: '#ffffff' }]
  ];
  var SCRAP_NAME = 'SCRAPWIRE';


  // ------------------------------------------------------------------------------------------
  // the indexed pixel grid that monster recipes draw into
  // slots: 0 empty, 1 outline, 2-4 A ramp (dark,mid,light), 5-7 B ramp, 8-9 C (accent, glow),
  //        10 bone/white, 11 near-black detail, 12 blood/mouth red, 13 pupil highlight (white)
  var RAMPS = { A: [2, 3, 4], B: [5, 6, 7], C: [8, 8, 9] };

  function Grid() { this.p = new Uint8Array(S * S); this.ox = 0; this.oy = 0; }
  Grid.prototype.set = function (x, y, v) { x = Math.floor(x); y = Math.floor(y); if (x >= 0 && y >= 0 && x < S && y < S) this.p[y * S + x] = v; };
  Grid.prototype.get = function (x, y) { return (x >= 0 && y >= 0 && x < S && y < S) ? this.p[y * S + x] : 0; };
  // generic shaded fill: inside(px,py) tells membership (pixel centres); norm(px,py) -> [nx,ny] in -1..1
  Grid.prototype._fill = function (x0, y0, x1, y1, inside, norm, c, o) {
    o = o || {};
    var ox = this.ox + (o.dx || 0), oy = this.oy + (o.dy || 0);
    var r = typeof c === 'number' ? [c, c, c] : RAMPS[c];
    var mask = [];
    x0 = Math.floor(x0) - 1; y0 = Math.floor(y0) - 1; x1 = Math.ceil(x1) + 1; y1 = Math.ceil(y1) + 1;
    for (var y = y0; y <= y1; y++) for (var x = x0; x <= x1; x++) {
      if (!inside(x + 0.5, y + 0.5)) continue;
      var n = norm(x + 0.5, y + 0.5), l = -0.6 * n[0] - 0.8 * n[1];
      var d = n[0] * n[0] + n[1] * n[1];
      var v = o.flat ? r[1] : (l > (o.hi == null ? 0.42 : o.hi) ? r[2] : (l < -0.45 || (d > 0.8 && l < 0.05)) ? r[0] : r[1]);
      if (o.dark) v = r[0];
      if (o.light) v = r[2];
      mask.push([x, y, v]);
    }
    var self = this, keys = {};
    mask.forEach(function (m) { keys[m[0] + ',' + m[1]] = 1; });
    mask.forEach(function (m) {
      var v = m[2];
      if (o.line) {
        var edge = !keys[(m[0] - 1) + ',' + m[1]] || !keys[(m[0] + 1) + ',' + m[1]] || !keys[m[0] + ',' + (m[1] - 1)] || !keys[m[0] + ',' + (m[1] + 1)];
        if (edge) {
          // only draw a separating line where we cover something already drawn (keeps silhouettes clean)
          var under = self.get(m[0] + ox, m[1] + oy);
          if (under !== 0 || o.line === 'all') v = 1;
        }
      }
      self.set(m[0] + ox, m[1] + oy, v);
    });
    return this;
  };
  Grid.prototype.ell = function (cx, cy, rx, ry, c, o) {
    return this._fill(cx - rx, cy - ry, cx + rx, cy + ry,
      function (x, y) { var a = (x - cx) / rx, b = (y - cy) / ry; return a * a + b * b <= 1; },
      function (x, y) { return [(x - cx) / rx, (y - cy) / ry]; }, c, o);
  };
  Grid.prototype.rect = function (x, y, w, h, c, o) {
    var cx = x + w / 2, cy = y + h / 2;
    return this._fill(x, y, x + w, y + h,
      function (px, py) { return px >= x && px < x + w && py >= y && py < y + h; },
      function (px, py) {
        // box normal: which edge is near
        var ax = (px - cx) / (w / 2), ay = (py - cy) / (h / 2);
        var ex = w > 2 ? (Math.abs(px - x - 0.5) < 0.6 ? -1 : Math.abs(px - (x + w - 0.5)) < 0.6 ? 1 : ax * 0.4) : ax;
        var ey = h > 2 ? (Math.abs(py - y - 0.5) < 0.6 ? -1 : Math.abs(py - (y + h - 0.5)) < 0.6 ? 1 : ay * 0.4) : ay;
        return [ex * 0.8, ey * 0.8];
      }, c, o);
  };
  Grid.prototype.poly = function (pts, c, o) {
    var minx = 99, miny = 99, maxx = -99, maxy = -99;
    pts.forEach(function (p) { minx = Math.min(minx, p[0]); miny = Math.min(miny, p[1]); maxx = Math.max(maxx, p[0]); maxy = Math.max(maxy, p[1]); });
    var cx = (minx + maxx) / 2, cy = (miny + maxy) / 2, hw = Math.max(1, (maxx - minx) / 2), hh = Math.max(1, (maxy - miny) / 2);
    function inside(x, y) {
      var c2 = false;
      for (var i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        var xi = pts[i][0], yi = pts[i][1], xj = pts[j][0], yj = pts[j][1];
        if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi) + xi)) c2 = !c2;
      }
      return c2;
    }
    return this._fill(minx, miny, maxx, maxy, inside, function (x, y) { return [(x - cx) / hw, (y - cy) / hh]; }, c, o);
  };
  Grid.prototype.tri = function (x1, y1, x2, y2, x3, y3, c, o) { return this.poly([[x1, y1], [x2, y2], [x3, y3]], c, o); };
  Grid.prototype.px = function (x, y, v) { this.set(x + this.ox, y + this.oy, v); return this; };
  Grid.prototype.line = function (x0, y0, x1, y1, v) {
    x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
    var dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1, e = dx + dy;
    for (var i = 0; i < 99; i++) {
      this.px(x0, y0, v);
      if (x0 === x1 && y0 === y1) break;
      var e2 = 2 * e; if (e2 >= dy) { e += dy; x0 += sx; } if (e2 <= dx) { e += dx; y0 += sy; }
    }
    return this;
  };
  // thick line made of small discs (limbs, tails, cables)
  Grid.prototype.limb = function (x0, y0, x1, y1, r, c, o) {
    var dx = x1 - x0, dy = y1 - y0, L2 = dx * dx + dy * dy || 1;
    function near(x, y) { var k = Math.max(0, Math.min(1, ((x - x0) * dx + (y - y0) * dy) / L2)); return [x - (x0 + dx * k), y - (y0 + dy * k)]; }
    return this._fill(Math.min(x0, x1) - r, Math.min(y0, y1) - r, Math.max(x0, x1) + r, Math.max(y0, y1) + r,
      function (x, y) { var n = near(x, y); return n[0] * n[0] + n[1] * n[1] <= r * r + 0.25; },
      function (x, y) { var n = near(x, y); return [n[0] / (r + 0.5), n[1] / (r + 0.5)]; }, c, o);
  };
  // eyes. kinds: dot (1px glow), glow (2x1), big (2x2 white with pupil), angry, slit, ring
  Grid.prototype.eye = function (x, y, kind, dir) {
    dir = dir || -1; // pupil looks left by default
    switch (kind) {
      case 'dot': this.px(x, y, 9); break;
      case 'glow': this.px(x, y, 9); this.px(x + 1, y, 8); break;
      case 'glow2': this.px(x, y, 9); this.px(x + 1, y, 9); this.px(x, y + 1, 8); this.px(x + 1, y + 1, 8); break;
      case 'big':
        this.px(x, y, 10); this.px(x + 1, y, 10); this.px(x, y + 1, 10); this.px(x + 1, y + 1, 10);
        this.px(dir < 0 ? x : x + 1, y + 1, 11); this.px(dir < 0 ? x : x + 1, y, 11); break;
      case 'bigc': // big eye with coloured iris
        this.px(x, y, 10); this.px(x + 1, y, 10); this.px(x, y + 1, 10); this.px(x + 1, y + 1, 10);
        this.px(dir < 0 ? x : x + 1, y, 9); this.px(dir < 0 ? x : x + 1, y + 1, 8); break;
      case 'angry': this.px(x, y, 11); this.px(x + 1, y, 11); this.px(x, y + 1, 9); this.px(x + 1, y + 1, 8); break;
      case 'slit': this.px(x, y, 9); this.px(x, y + 1, 9); break;
    }
    return this;
  };

  // ------------------------------------------------------------------------------------------
  // monster recipes: R[tribe*11+line](g, stage, frame). Pick with P(a,b,c).
  var R = [];
  function pick(s) { return function (a, b, c) { return s === 0 ? a : s === 1 ? b : c; }; }

  // shared bits
  function legs4(g, xs, top, w, c, o) { xs.forEach(function (x, i) { g.rect(x, top, w, 30 - top, c, Object.assign({ dark: i % 2 === 1 }, o || {})); }); }
  function teethRow(g, x0, x1, y, down) { for (var x = x0; x <= x1; x++) g.px(x, y + (((x - x0) % 2) ? (down ? 1 : -1) : 0) * 0, 10), (x - x0) % 2 === 0 && g.px(x, y + (down ? 1 : -1), 10); }
  function spikes(g, x0, x1, y, n, h, c, o) {
    var w = (x1 - x0) / n;
    for (var i = 0; i < n; i++) g.tri(x0 + i * w, y, x0 + i * w + w / 2, y - h, x0 + (i + 1) * w, y, c, o);
  }

  // ====== RUST 0  BOLTPUP / BOLTHOUND / IRONMAW — scrap guard dog
  R[0] = function (g, s, f) {
    var P = pick(s);
    var by = P(22, 20, 18), bx = P(18, 19, 20), brx = P(6, 8, 9), bry = P(4, 5, 6);
    var legTop = by + 1, lw = P(2, 3, 3);
    // tail
    g.limb(bx + brx - 1, by - 1, bx + brx + P(3, 4, 4), by - P(4, 6, 8) + f, P(0.8, 1, 1.2), 'A');
    // back legs
    legs4(g, P([bx + 2, bx - 4], [bx + 3, bx - 5], [bx + 4, bx - 6]).map(function (x) { return x; }), legTop, lw, 'A', { dark: true });
    g.oy = f;
    g.ell(bx, by, brx, bry, 'A');
    // rust patches & stripes
    g.ell(bx + 2, by - 1, P(2, 3, 4), P(1, 2, 2), 'B');
    if (s === 2) spikes(g, bx - 6, bx + 8, by - bry + 1, 4, 3, 'B');
    g.oy = 0;
    // front legs (separated)
    [P(bx - 3, bx - 3, bx - 4), P(bx + 4, bx + 5, bx + 7)].forEach(function (x) { g.rect(x, legTop, lw, 30 - legTop, 'A', { line: true }); });
    // paws
    if (s > 0) [P(0, bx - 3, bx - 4), P(0, bx + 5, bx + 7)].forEach(function (x) { g.rect(x - 1, 28, lw + 1, 2, 'B'); });
    g.oy = f;
    // head
    var hx = P(10, 10, 10), hy = P(18, 15, 12), hr = P(5, 6, 7);
    // ears
    g.tri(hx + 1, hy - hr + 2, hx + P(3, 4, 5), hy - hr - P(3, 4, 5), hx + P(5, 6, 7), hy - hr + 3, 'A');
    if (s > 0) g.tri(hx - 3, hy - hr + 2, hx - 2, hy - hr - P(2, 3, 4), hx + 1, hy - hr + 2, 'A', { dark: true });
    g.ell(hx, hy, hr, hr - 1, 'A', { line: true });
    // collar (padlock)
    g.rect(hx + hr - 3, hy + 1, 3, hr, 'B', { line: true });
    g.rect(hx + hr - 2, hy + hr - 1, 2, 2, 10);
    // snout
    g.rect(hx - hr - P(1, 2, 3), hy, P(4, 5, 7), P(3, 4, 5), 'A', { line: true });
    g.px(hx - hr - P(1, 2, 3), hy, 10); // bolt nose
    g.px(hx - hr - P(1, 2, 3), hy + 1, 11);
    // jaw / teeth
    var my = hy + P(3, 4, 5) - 1;
    for (var x = hx - hr - P(0, 1, 2); x < hx - 1; x += 2) g.px(x, my, 10);
    if (s === 2) { for (x = hx - hr - 2; x < hx; x += 2) g.px(x + 1, my - 1, 10); g.rect(hx - hr - 2, my + 1, 7, 1, 1); }
    g.eye(hx - 1, hy - 2, s === 0 ? 'big' : 'angry');
    if (s > 0) g.px(hx + 2, hy - 3, 10); // rivet
    g.oy = 0;
  };

  // ====== RUST 1  COGMITE / COGSHELL / JUGGERNITE — gear-shell tick → tank beetle
  R[1] = function (g, s, f) {
    var P = pick(s);
    var cx = P(17, 18, 19), cy = P(23, 21, 20), rx = P(6, 9, 11), ry = P(5, 6, 8);
    // legs (3 pairs, side view: 3 visible + 3 dark behind)
    for (var i = 0; i < 3; i++) {
      var lx = cx - rx + 3 + i * (rx * 2 - 4) / 2.2;
      g.line(lx + 1, cy, lx + 3, 29, 2); g.line(lx + 2, cy, lx + 4, 29, 2);
    }
    g.oy = f;
    // gear shell: teeth around top half
    var n = P(6, 8, 10);
    for (i = 0; i <= n; i++) {
      var a = Math.PI + Math.PI * i / n;
      g.rect(Math.round(cx + Math.cos(a) * (rx + 0.5)) - 1, Math.round(cy + Math.sin(a) * (ry + 0.5)) - 1, 2, 2, 'A');
    }
    g.ell(cx, cy, rx, ry, 'A');
    g.ell(cx, cy - 1, rx * 0.45, ry * 0.45, 'B', { line: 'all' });
    g.px(cx - 0.5, cy - 1.5, 11);
    // belly plate
    g.rect(cx - rx + 2, cy + ry - 3, rx * 2 - 4, 2, 'B', { dark: true });
    g.oy = 0;
    // front legs over body
    for (i = 0; i < 3; i++) {
      lx = cx - rx + 2 + i * (rx * 2 - 4) / 2.2;
      g.line(lx, cy + 2, lx - 1, 29, 3); g.line(lx - 1, 29, lx - 2, 29, 3);
    }
    g.oy = f;
    // head
    var hx = cx - rx - P(1, 1, 2), hy = cy + P(1, 1, 1), hr = P(3, 4, 5);
    g.ell(hx, hy, hr, hr - 1, 'B', { line: true });
    g.eye(hx - 2, hy - 1, 'glow');
    if (s > 0) g.line(hx - 1, hy - 2, hx - P(0, 4, 3), hy - P(0, 6, 5), 9);
    // drill horn
    if (s === 2) {
      g.tri(hx - 2, hy - 3, hx + 2, hy - 3, hx - 4, hy - 11, 'B', { line: true });
      g.line(hx - 1, hy - 4, hx + 1, hy - 5, 2); g.line(hx - 2, hy - 7, hx, hy - 7, 2);
      // tank treads look on top
      g.rect(cx - 5, cy - ry - 3, 10, 2, 'B');
      g.px(cx - 4, cy - ry - 4, 8); g.px(cx + 3, cy - ry - 4, 8);
    }
    // mandibles
    g.px(hx - hr - 1, hy + 1, 10); g.px(hx - hr, hy + 2, 10);
    g.oy = 0;
  };

  // ====== RUST 2  SPARKIT / AMPGNAW / TESLARAT — rat with spark-plug tail
  R[2] = function (g, s, f) {
    var P = pick(s);
    var bx = P(18, 18, 17), by = P(24, 22, 20), brx = P(6, 8, 9), bry = P(4, 5, 7);
    // tail with spark plug
    var tx = bx + brx + P(4, 5, 6), ty = by - P(6, 9, 12);
    g.line(bx + brx - 1, by + 1, bx + brx + 2, by + 1, 6); g.line(bx + brx + 2, by + 1, tx, ty + 3, 6);
    g.rect(tx - 1, ty, 3, 4, 10); g.rect(tx - 1, ty + 3, 3, 2, 'B'); g.px(tx, ty - 1, 6);
    g.px(tx, ty - 2 - f, 9); if (s > 0) { g.px(tx - 1 - f, ty - 3, 8); g.px(tx + 1 + f, ty - 3, 8); }
    if (s === 2) { g.line(tx, ty - 3, tx - 2, ty - 6, 9); g.line(tx - 2, ty - 6, tx + 1, ty - 8, 9); }
    g.rect(bx + 2, by + 2, 3, 30 - by - 2, 'A', { dark: true });
    g.oy = f;
    g.ell(bx, by, brx, bry, 'A');
    // copper wire stripes
    for (var i = 0; i < P(2, 3, 4); i++) g.line(bx - 2 + i * 3, by - bry + 1, bx - 1 + i * 3, by + 1, 5);
    if (s === 2) spikes(g, bx - 4, bx + 6, by - bry + 1, 3, 3, 'C');
    g.oy = 0;
    g.rect(bx - 4, by + 2, 3, 30 - by - 2, 'A', { line: true });
    g.rect(bx + 4, by + 2, 3, 30 - by - 2, 'A', { line: true });
    g.oy = f;
    var hx = bx - brx + 1, hy = by - P(1, 2, 3), hr = P(4, 5, 6);
    // big round ear
    g.ell(hx + 2, hy - hr + 1, P(2.5, 3, 3.5), P(2.5, 3, 3.5), 'B', { line: true });
    g.ell(hx + 2, hy - hr + 1, 1.2, 1.2, 12);
    // head: pointy snout
    g.poly([[hx + hr, hy - hr + 1], [hx + hr, hy + hr - 1], [hx - hr - P(3, 4, 5), hy + 1], [hx - hr, hy - 1]], 'A', { line: true });
    g.px(hx - hr - P(3, 4, 5), hy + 1, 12); // nose
    g.eye(hx - 1, hy - 2, s === 0 ? 'big' : 'angry');
    // buck teeth
    g.px(hx - hr - 1, hy + 2, 10); g.px(hx - hr, hy + 2, 10);
    // wire whiskers
    g.line(hx - hr - 1, hy, hx - hr - 4, hy - 2, 9);
    if (s > 0) g.line(hx - hr - 1, hy + 1, hx - hr - 4, hy + 3, 8);
    g.oy = 0;
  };

  // ====== RUST 3  RIVETCALF / RIVETHORN / RHINOCLAD — iron rhino
  R[3] = function (g, s, f) {
    var P = pick(s);
    var bx = P(18, 18, 18), by = P(22, 20, 18), brx = P(7, 9, 12), bry = P(5, 6, 8);
    var lw = P(3, 4, 4);
    legs4(g, [bx + brx - 5, bx - 2], by + 2, lw, 'A', { dark: true });
    g.oy = f;
    // exhaust stacks
    if (s > 0) { g.rect(bx + 2, by - bry - P(0, 4, 6), 3, P(0, 5, 7), 'B', { line: true }); g.px(bx + 3, by - bry - P(0, 5, 7) - f, 11); }
    if (s === 2) { g.rect(bx + 6, by - bry - 4, 3, 5, 'B', { line: true }); g.px(bx + 7, by - bry - 5 + f, 11); }
    g.ell(bx, by, brx, bry, 'A');
    // armour plate seams with rivets
    g.line(bx - 2, by - bry + 1, bx - 3, by + bry - 2, 2);
    if (s > 0) g.line(bx + 4, by - bry + 1, bx + 4, by + bry - 2, 2);
    for (var i = 0; i < P(2, 4, 6); i++) g.px(bx - 5 + i * 3, by - bry + 2, 10);
    g.rect(bx - brx + 2, by + bry - 3, brx * 2 - 4, 2, 'B');
    g.oy = 0;
    [bx - P(5, 6, 9), bx + brx - P(3, 3, 3)].forEach(function (x) { g.rect(x, by + 2, lw, 30 - by - 2, 'A', { line: true }); g.rect(x, 28, lw, 2, 'B'); });
    g.oy = f;
    // head, low and heavy
    var hx = bx - brx - P(0, 1, 1), hy = by + P(1, 1, 1), hr = P(4, 5, 6);
    g.ell(hx, hy, hr + 1, hr, 'A', { line: true });
    g.tri(hx + 1, hy - hr + 1, hx + 3, hy - hr - P(2, 3, 3), hx + 4, hy - hr + 2, 'A'); // ear
    // horn: girder
    var hl = P(3, 6, 9);
    g.tri(hx - hr, hy - 1, hx - hr + 3, hy - 2, hx - hr - 1, hy - 2 - hl, 'B', { line: true });
    if (s === 2) g.tri(hx - 2, hy - hr + 1, hx + 1, hy - hr + 1, hx - 2, hy - hr - 4, 'B', { line: true });
    g.eye(hx, hy - 1, s === 0 ? 'big' : 'glow');
    g.px(hx - hr, hy + 2, 11); // nostril
    g.px(hx + 2, hy + 2, 10);
    g.oy = 0;
  };

  // ====== RUST 4  CHROMCHICK / CHROMECROW / OMENWING — chrome crow drone
  R[4] = function (g, s, f) {
    var P = pick(s);
    var bx = P(17, 17, 17), by = P(21, 19, 17), brx = P(5, 6, 7), bry = P(5, 7, 8);
    // legs
    g.line(bx - 1, by + bry - 1, bx - 2, 29, 5); g.line(bx + 2, by + bry - 1, bx + 2, 29, 5);
    g.line(bx - 4, 29, bx, 29, 5); g.line(bx, 29, bx + 4, 29, 5);
    // back wing / tail feathers
    g.poly([[bx + 3, by], [bx + brx + P(5, 7, 9), by + bry + 1], [bx + 2, by + bry]], 'B');
    if (s === 2) { // extra wing pair (4 wings)
      g.poly([[bx + 2, by - 3], [bx + 14, by - 12 + f * 2], [bx + 11, by - 3], [bx + 6, by + 1]], 'B', { dark: true });
    }
    g.oy = f;
    g.ell(bx, by, brx, bry, 'A');
    // front wing
    var wy = f ? 2 : 0;
    if (s === 0) g.ell(bx + 1, by + 1, 3, 3, 'B', { line: true });
    else g.poly([[bx - 2, by - 2], [bx + P(0, 11, 13), by - P(0, 4, 6) + wy * 2], [bx + P(0, 9, 12), by + 3], [bx + 2, by + 4]], 'B', { line: true });
    // chrome chest plate
    g.ell(bx - 2, by + 1, 2, 3, 'A', { light: true });
    // head
    var hx = bx - P(2, 3, 3), hy = by - bry - P(0, 0, 0) + 1, hr = P(4, 4, 5);
    g.ell(hx, hy, hr, hr, 'A', { line: true });
    // beak
    g.tri(hx - hr + 1, hy - 1, hx - hr + 1, hy + 2, hx - hr - P(3, 5, 6), hy + 1, 'B', { line: true });
    g.px(hx - hr - P(2, 3, 4), hy + 1, 10);
    g.eye(hx - 1, hy - 1, 'glow2');
    // antenna crest
    if (s > 0) { g.line(hx + 1, hy - hr, hx + 3, hy - hr - P(0, 3, 6), 5); g.px(hx + 3, hy - hr - P(0, 4, 7), 9); }
    if (s === 2) { g.line(hx - 1, hy - hr, hx - 2, hy - hr - 4, 5); g.px(hx - 2, hy - hr - 5, 9); }
    g.oy = 0;
  };

  // ====== RUST 5  SAWFRY / SAWFIN / BUZZMAW — floating saw fish
  R[5] = function (g, s, f) {
    var P = pick(s);
    g.oy = f;
    var bx = P(16, 16, 16), by = P(19, 18, 17), brx = P(7, 10, 13), bry = P(4, 5, 7);
    // saw blade dorsal fin (spinning: alternate teeth per frame)
    var sr = P(4, 5, 7), sx = bx + 1, sy = by - bry + 1;
    g.ell(sx, sy, sr, sr, 'B');
    for (var i = 0; i < 12; i++) {
      var a = (i + f * 0.5) * Math.PI / 6;
      g.px(Math.round(sx + Math.cos(a) * (sr + 0.6) - 0.5), Math.round(sy + Math.sin(a) * (sr + 0.6) - 0.5), 6);
    }
    g.ell(sx, sy, 1.2, 1.2, 11);
    // tail fin
    g.poly([[bx + brx - 2, by], [bx + brx + P(4, 5, 5), by - P(4, 6, 8)], [bx + brx + P(2, 3, 4), by], [bx + brx + P(4, 5, 5), by + P(4, 5, 7)]], 'A', { dark: true });
    // body (torpedo)
    g.ell(bx, by, brx, bry, 'A');
    g.ell(bx - 1, by + bry * 0.45, brx * 0.75, bry * 0.4, 10, { flat: true }); // pale belly
    // hazard stripes on the back
    for (i = 0; i < P(2, 3, 4); i++) g.line(bx + 1 + i * 3, by - bry + 2, bx + i * 3, by - 1, 6);
    // pectoral fin
    g.tri(bx - 2, by + 1, bx + 3, by + 1, bx + 1, by + bry + 2, 'A', { line: true });
    // gills
    g.line(bx - brx + 5, by - 1, bx - brx + 5, by + 1, 2);
    if (s > 0) g.line(bx - brx + 7, by - 1, bx - brx + 7, by + 1, 2);
    // eye & mouth
    g.eye(bx - brx + 2, by - 2, s === 0 ? 'big' : 'angry');
    if (s === 0) g.px(bx - brx + 1, by + 1, 11);
    else { g.line(bx - brx + 1, by + 1, bx - brx + 5, by + 2, 11); for (i = 0; i < P(0, 2, 4); i++) g.px(bx - brx + 1 + i, by + 2 - (i % 2), 10); }
    if (s === 2) { g.line(bx - brx + 1, by + 3, bx - brx + 4, by + 3, 10); }
    g.oy = 0;
  };

  // ====== RUST 6  TINKLING / TINKNIGHT / CHROMURAI — wind-up tin knight
  R[6] = function (g, s, f) {
    var P = pick(s);
    var cx = 16, top = P(14, 8, 3);
    var headR = P(4, 4, 5), bodyW = P(8, 10, 12), bodyH = P(7, 9, 11);
    var hy = top + headR, bodyY = hy + headR - 1, legY = bodyY + bodyH - 1;
    // wind-up key on back
    g.rect(cx + bodyW / 2 - 1, bodyY + 2, 3, 2, 10);
    g.rect(cx + bodyW / 2 + 1, bodyY + (f ? 0 : 1), 2, f ? 5 : 3, 10, { line: 'all' });
    // legs
    g.rect(cx - P(3, 4, 5), legY, P(3, 3, 4), 30 - legY, 'A', { dark: true });
    g.rect(cx + 1, legY, P(3, 3, 4), 30 - legY, 'A', { dark: true });
    g.rect(cx - P(4, 5, 6), 28, P(4, 4, 5), 2, 'A');
    g.rect(cx + 1, 28, P(4, 4, 5), 2, 'A');
    g.oy = f;
    // body (barrel)
    g.rect(cx - bodyW / 2, bodyY, bodyW, bodyH, 'A');
    g.rect(cx - bodyW / 2, bodyY + bodyH - 3, bodyW, 2, 'B'); // red belt
    g.px(cx - 1, bodyY + 2, 10); g.px(cx, bodyY + 2, 10); g.px(cx - 1, bodyY + 4, 10);
    if (s === 2) { // shoulder pads
      g.rect(cx - bodyW / 2 - 3, bodyY - 1, 5, 4, 'B', { line: true });
      g.rect(cx + bodyW / 2 - 2, bodyY - 1, 5, 4, 'B', { line: true });
    }
    // arms
    var ax = cx - bodyW / 2 - 1;
    g.rect(ax - 1, bodyY + 1, 3, bodyH - 2, 'A', { line: true });
    // weapon: key-sword / lance / katana
    if (s === 0) { g.line(ax, bodyY + bodyH - 1, ax - 3, bodyY + bodyH - 5, 10); }
    else { g.line(ax, bodyY + bodyH - 2, ax - 3, bodyY - P(0, 6, 10), 10); g.line(ax + 1, bodyY + bodyH - 2, ax - 2, bodyY - P(0, 6, 10), 4); g.rect(ax - 2, bodyY + bodyH - 4, 4, 1, 'B'); }
    // head: helmet with visor
    g.ell(cx, hy, headR + 0.5, headR, 'A', { line: true });
    g.rect(cx - headR, hy - 1, headR * 2 - 1, 2, 11);
    g.px(cx - P(2, 3, 3), hy - 1, 9); g.px(cx - 1, hy - 1, 8);
    if (s === 2) { g.px(cx + 1, hy - 1, 9); g.px(cx - 3, hy, 8); }
    // plume / crest
    if (s === 0) { g.px(cx, hy - headR - 1, 6); g.px(cx + 1, hy - headR - 2 + f, 6); }
    else if (s === 1) { g.poly([[cx - 1, hy - headR], [cx + 5, hy - headR - 5 + f], [cx + 3, hy - headR + 1]], 'B', { line: true }); }
    else { g.tri(cx - 4, hy - headR + 1, cx - 7, hy - headR - 5, cx - 2, hy - headR, 'B', { line: true }); g.tri(cx + 4, hy - headR + 1, cx + 7, hy - headR - 5, cx + 2, hy - headR, 'B', { line: true }); g.px(cx, hy - headR, 9); }
    g.oy = 0;
  };

  // ====== RUST 7  SCRAPLING / JUNKHULK / LANDFILLOSAUR — trash heap golem with TV face
  R[7] = function (g, s, f) {
    var P = pick(s);
    var cx = 16, base = 30;
    var bw = P(12, 18, 24), bh = P(10, 17, 22);
    var top = base - bh;
    // feet
    g.rect(cx - bw / 2 + 1, base - 3, P(4, 5, 6), 3, 'A', { dark: true });
    g.rect(cx + bw / 2 - P(5, 6, 7), base - 3, P(4, 5, 6), 3, 'A', { dark: true });
    g.oy = f;
    // heap body: lumpy polygon
    g.poly([[cx - bw / 2, base - 3], [cx - bw / 2 + 1, top + bh * 0.35], [cx - bw / 4, top + 2], [cx + bw / 5, top], [cx + bw / 2, top + bh * 0.3], [cx + bw / 2, base - 3]], 'A');
    // junk bits stuck in it
    g.rect(cx + bw / 4 - 1, top + bh * 0.55, P(3, 4, 5), P(2, 3, 3), 'B', { line: true });
    g.ell(cx - bw / 3, top + bh * 0.7, P(1.5, 2, 2.5), P(1.5, 2, 2.5), 'B', { line: true });
    if (s > 0) { g.line(cx + bw / 5, top, cx + bw / 5 + 3, top - 4, 10); g.px(cx + bw / 5 + 3, top - 5, 12); } // bent antenna
    if (s === 2) { g.rect(cx - bw / 2 - 1, top + 5, 4, 3, 'B', { line: true }); g.rect(cx + 2, top + bh - 7, 6, 2, 10); spikes(g, cx - 8, cx + 4, top + 3, 3, 3, 'B'); }
    // TV screen face
    var tw = P(8, 10, 12), th = P(6, 7, 8), tx = cx - tw / 2 - 1, ty = top + P(2, 3, 5);
    g.rect(tx - 1, ty - 1, tw + 2, th + 2, 2);
    g.rect(tx, ty, tw, th, 11);
    // screen face: glowing eyes + mouth
    g.px(tx + 2, ty + 2, 9); g.px(tx + 3, ty + 2, 9);
    g.px(tx + tw - 4, ty + 2, 9); g.px(tx + tw - 3, ty + 2, 9);
    g.line(tx + 2, ty + th - 2, tx + tw - 3, ty + th - 2, 8);
    if (f) g.px(tx + tw - 2, ty + 1, 8); // scan flicker
    // arms (big for later stages)
    var ar = P(2, 3, 4);
    g.limb(cx - bw / 2, top + bh * 0.4, cx - bw / 2 - P(2, 3, 4), base - P(4, 6, 6), ar * 0.6, 'A', { line: true });
    g.ell(cx - bw / 2 - P(2, 3, 4), base - P(4, 6, 6), ar, ar, 'B', { line: true });
    g.oy = 0;
  };

  // ====== RUST 8  FUSELIGHT / FUSEWISP / HEXLANTERN — haunted lantern with spirit
  R[8] = function (g, s, f) {
    var P = pick(s);
    g.oy = f;
    var cx = 16, cy = P(19, 17, 16), w = P(11, 13, 16), h = P(12, 15, 18);
    var top = cy - h / 2;
    // hook / chain
    g.line(cx - 0.5, top - P(2, 3, 4), cx - 0.5, top, 2);
    g.ell(cx, top - P(3, 4, 5), 1.5, 1.5, 2, { line: 'all' });
    // cage
    g.rect(cx - w / 2 - 1, top, w + 2, 2, 'A');
    g.rect(cx - w / 2 - 1, top + h - 2, w + 2, 2, 'A');
    g.rect(cx - w / 2, top + 2, w, h - 4, 'B', { light: true });
    // flame spirit with face inside (teardrop)
    var fy = top + h / 2 + 1.5, frx = w / 2 - 2, fry = h / 2 - 3.5;
    g.tri(cx - frx * 0.8, fy - 1, cx + frx * 0.8, fy - 1, cx + (f ? 1 : -1), top + 2.5, 'C');
    g.ell(cx, fy, frx, fry, 'C');
    g.ell(cx, fy + 1, frx * 0.5, fry * 0.5, 9, { flat: true });
    var ey = Math.round(fy - 1);
    g.px(cx - 3, ey, 11); g.px(cx - 2, ey, 11); g.px(cx + 1, ey, 11); g.px(cx + 2, ey, 11);
    g.px(cx - 2, ey + 1, 11); g.px(cx + 1, ey + 1, 11);
    g.line(cx - 2, ey + 3, cx + 1, ey + 3, 11); if (s > 0) { g.px(cx - 1, ey + 4, 11); g.px(cx, ey + 4, 11); }
    // bars (only on the big lantern)
    if (s === 2) { g.line(cx - 5, top + 2, cx - 5, top + h - 3, 1); g.line(cx + 4, top + 2, cx + 4, top + h - 3, 1); }
    g.line(cx - w / 2 - 1, top + 2, cx - w / 2 - 1, top + h - 3, 2);
    g.line(cx + w / 2, top + 2, cx + w / 2, top + h - 3, 2);
    // fuse wires / sparks
    if (s > 0) { g.line(cx - w / 2 - 1, top + h - 2, cx - w / 2 - 4, top + h + 3, 2); g.px(cx - w / 2 - 4, top + h + 4 - f, 9); }
    if (s === 2) {
      g.line(cx + w / 2, top + h - 2, cx + w / 2 + 3, top + h + 3, 2); g.px(cx + w / 2 + 3, top + h + 4 - (1 - f), 9);
      // hex horns on the cap
      g.tri(cx - w / 2 - 1, top + 1, cx - w / 2 + 2, top, cx - w / 2 - 3, top - 5, 'A', { line: true });
      g.tri(cx + w / 2 + 1, top + 1, cx + w / 2 - 2, top, cx + w / 2 + 3, top - 5, 'A', { line: true });
    }
    g.oy = 0;
  };

  // ====== RUST 9  BORELET / DRILLMOLE / TUNNELTYRANT — drill-nosed mole
  R[9] = function (g, s, f) {
    var P = pick(s);
    var bx = P(19, 19, 19), by = P(23, 22, 20), brx = P(7, 9, 11), bry = P(5, 6, 8);
    g.oy = f;
    g.ell(bx, by, brx, bry, 'A');
    // fur tufts / armour plates on back
    if (s > 0) for (var i = 0; i < P(0, 3, 4); i++) g.ell(bx - 2 + i * 3, by - bry + 2, 2, 1.5, 'A', { dark: true });
    if (s === 2) { g.rect(bx - 4, by - bry - 2, 10, 3, 'B', { line: true }); g.px(bx - 2, by - bry - 1, 9); g.px(bx + 2, by - bry - 1, 9); }
    // red lenses (goggles)
    var hx = bx - brx + 3, hy = by - 1;
    g.rect(hx - 1, hy - 3, P(4, 5, 5), 3, 11);
    g.px(hx, hy - 2, 9); g.px(hx + 1, hy - 2, 8);
    if (s > 0) { g.px(hx + 2, hy - 2, 9); }
    // drill nose
    var dl = P(5, 7, 9);
    g.tri(hx - 2, hy - 2, hx - 2, hy + 3, hx - 2 - dl, hy + 0.5, 'B', { line: true });
    for (i = 1; i < dl; i += 2) g.line(hx - 2 - i, hy - 1 + (i / dl) * 2, hx - 2 - i - 1, hy + 2 - (i / dl) * 2, 5 + ((i + f) % 2));
    g.oy = 0;
    // digger claws (front) and back feet
    g.rect(bx + brx - 5, by + bry - 2, 4, 30 - by - bry + 2, 'A', { dark: true });
    g.rect(bx - brx + 3, by + 2, P(3, 4, 5), 30 - by - 2, 'A', { line: true });
    for (i = 0; i < 3; i++) g.px(bx - brx + 2 + i * 1.5, 29, 10);
    g.px(bx - brx + 1, 28, 10);
  };

  // ====== RUST 10  COILET / COILWYRM / TESLAGON — copper coil serpent → dragon
  R[10] = function (g, s, f) {
    var P = pick(s);
    var i;
    if (s < 2) {
      // S-shaped coil body from tail (right, low) to head (left, up)
      var pts = s === 0 ? [[24, 27], [22, 28], [20, 28], [18, 27], [16, 26], [14, 24], [14, 22], [14, 20], [13, 18]] :
        [[27, 28], [24, 28], [20, 28], [16, 27], [13, 25], [13, 22], [16, 20], [19, 17], [18, 14], [15, 12], [12, 11]];
      var r = P(2.6, 2.8, 0);
      for (i = 0; i < pts.length; i++) {
        var p = pts[i], k = i / (pts.length - 1);
        var rr = r * (0.55 + 0.45 * k);
        g.ell(p[0], p[1] + (i > pts.length - 4 ? f : 0), rr, rr, (i % 2) ? 'A' : 'B');
      }
      var h = pts[pts.length - 1], hx = h[0] - 1, hy = h[1] + f;
      g.ell(hx, hy, P(3.5, 4.5), P(3, 3.5), 'A', { line: true });
      g.tri(hx - 2, hy - 1, hx - 2, hy + 2, hx - P(6, 8), hy + 1, 'A', { line: true });
      g.eye(hx - 1, hy - 2, 'glow');
      g.line(hx + 1, hy - 3, hx + 3, hy - P(5, 7), 9); // antenna spark
      g.px(hx + 3, hy - P(6, 8) - f, 9);
      if (s === 1) { g.line(hx - 1, hy - 3, hx - 1, hy - 6, 9); }
      // sparks along coil
      g.px(pts[2][0], pts[2][1] - 3 - f, 9);
    } else {
      // dragon: coil body, arc wings, horned head
      g.limb(28, 28, 22, 26, 1.5, 'A'); // tail
      g.oy = f;
      // arc wings (lightning ribs)
      var wy = f ? 2 : 0;
      g.poly([[18, 14], [29, 3 + wy], [30, 12 + wy], [26, 17], [21, 19]], 'B', { dark: true });
      g.line(18, 14, 29, 3 + wy, 9); g.line(20, 16, 30, 11 + wy, 8);
      for (i = 0; i < 4; i++) g.ell(14 + i * 3, 24 - i * 2, 4.2 - i * 0.3, 4.2 - i * 0.3, (i % 2) ? 'A' : 'B');
      g.ell(17, 22, 6, 6, 'A');
      for (i = 0; i < 3; i++) g.line(13 + i * 3, 18 + i, 15 + i * 3, 27, 5); // coil rings
      g.oy = 0;
      g.rect(12, 26, 3, 4, 'A', { line: true }); g.rect(19, 26, 3, 4, 'A', { line: true });
      g.oy = f;
      g.limb(14, 17, 10, 11, 2, 'A');
      g.ell(8, 10, 4.5, 3.5, 'A', { line: true });
      g.tri(6, 9, 6, 13, 0, 12, 'A', { line: true });
      g.line(1, 12, 5, 12, 11);
      g.eye(6, 8, 'glow');
      g.tri(9, 7, 11, 7, 13, 1, 'B', { line: true }); g.tri(6, 7, 8, 7, 7, 2, 'B', { line: true });
      g.px(13, 0, 9);
      g.line(2, 14 + f, 0, 17, 9);
      g.oy = 0;
    }
  };

  // ====== ROT 0  SPORELET / SPOREMAW / MYCELORD — toadstool creature
  R[11] = function (g, s, f) {
    var P = pick(s);
    var cx = 16;
    if (s === 0) {
      g.rect(12, 21, 8, 9, 'B'); // stalk-body
      g.rect(12, 28, 3, 2, 'B', { dark: true }); g.rect(17, 28, 3, 2, 'B', { dark: true });
      g.eye(13, 24, 'big'); g.eye(17, 24, 'big');
      g.line(14, 27, 17, 27, 11);
      g.oy = f;
      g.ell(cx, 19, 9, 6, 'A'); g.rect(7, 19, 18, 2, 'A', { dark: true });
      g.ell(12, 16, 1.5, 1.2, 'C'); g.ell(19, 17, 1.2, 1, 'C'); g.px(16, 14, 9);
    } else {
      var capY = P(0, 12, 8), capRx = P(0, 11, 14), capRy = P(0, 6, 8);
      var bodyTop = capY + 3, bw = P(0, 10, 12);
      g.rect(cx - bw / 2 + 1, 26, 3, 4, 'B', { dark: true }); g.rect(cx + bw / 2 - 4, 26, 3, 4, 'B', { dark: true });
      g.oy = f;
      g.ell(cx, bodyTop + (27 - bodyTop) / 2 + 1, bw / 2, (27 - bodyTop) / 2, 'B');
      // gills under cap
      g.rect(cx - capRx + 2, capY + 1, capRx * 2 - 4, 2, 'A', { dark: true });
      // arms
      g.limb(cx - bw / 2, bodyTop + 5, cx - bw / 2 - 3, bodyTop + P(0, 11, 13), 1.2, 'B', { line: true });
      g.limb(cx + bw / 2 - 1, bodyTop + 5, cx + bw / 2 + 2, bodyTop + P(0, 11, 13), 1.2, 'B', { line: true });
      // face
      g.eye(cx - 4, bodyTop + 3, 'bigc'); g.eye(cx + 2, bodyTop + 3, 'bigc', 1);
      g.rect(cx - 4, bodyTop + 7, 8, P(0, 2, 3), 11);
      for (var x = cx - 4; x < cx + 4; x += 2) g.px(x, bodyTop + 7, 10);
      if (s === 2) for (x = cx - 3; x < cx + 4; x += 2) g.px(x, bodyTop + 9, 10);
      g.ell(cx, capY, capRx, capRy, 'A');
      g.rect(cx - capRx, capY, capRx * 2, 1, 'A', { dark: true });
      g.ell(cx - 6, capY - 2, 2, 1.5, 'C'); g.ell(cx + 4, capY - 3, 1.5, 1.2, 'C'); g.ell(cx + 8, capY, 1.5, 1, 'C'); g.px(cx - 1, capY - 5, 9);
      if (s === 2) { // spore crown
        for (var i = 0; i < 3; i++) { g.line(cx - 4 + i * 4, capY - capRy + 1, cx - 4 + i * 4, capY - capRy - 3, 8); g.ell(cx - 4 + i * 4, capY - capRy - 4, 1.2, 1.2, 9); }
        g.px(cx - 9, capY - 7 - f, 8); g.px(cx + 10, capY - 6 - (1 - f), 8);
      }
    }
    g.oy = 0;
  };

  // ====== ROT 1  GATORGRUB / SEWERGATOR / CLOACODILE — sewer gator
  R[12] = function (g, s, f) {
    var P = pick(s);
    var by = P(25, 24, 23), bx = P(19, 19, 19), brx = P(7, 9, 11), bry = P(3, 4, 5);
    // tail
    g.poly([[bx + brx - 3, by - 2], [31, by + P(2, 1, 0)], [bx + brx - 3, by + 2]], 'A');
    g.rect(bx + 2, by, 3, 30 - by, 'A', { dark: true });
    g.oy = f;
    g.ell(bx, by, brx, bry, 'A');
    g.rect(bx - brx + 2, by + 1, brx * 2 - 4, bry - 1, 'B'); // belly
    // back ridges / pipes
    for (var i = 0; i < P(3, 4, 5); i++) g.tri(bx - 4 + i * 3, by - bry + 1, bx - 3 + i * 3, by - bry - P(1, 2, 2), bx - 2 + i * 3, by - bry + 1, 'A', { dark: true });
    if (s === 2) { g.rect(bx - 2, by - bry - 4, 2, 4, 'B', { line: true }); g.rect(bx + 4, by - bry - 3, 2, 3, 'B', { line: true }); g.px(bx - 2, by - bry - 5 - f, 9); }
    g.oy = 0;
    g.rect(bx - brx + 3, by + 1, 3, 30 - by - 1, 'A', { line: true });
    g.rect(bx + brx - 6, by + 1, 3, 30 - by - 1, 'A', { line: true });
    g.oy = f;
    // long jaw head
    var hx = bx - brx + 1, hy = by - 1;
    var jl = P(7, 9, 11);
    g.poly([[hx + 3, hy - 3], [hx - jl, hy - 1], [hx - jl, hy + 1], [hx + 3, hy + 1]], 'A', { line: true }); // upper jaw
    g.poly([[hx + 2, hy + 1], [hx - jl + 1, hy + 2], [hx - jl + 2, hy + 3], [hx + 2, hy + 3]], 'B', { line: true }); // lower jaw
    g.line(hx - jl + 1, hy + 1, hx + 1, hy + 1, 11);
    for (var x = hx - jl + 1; x < hx; x += 2) g.px(x, hy + 1, 10);
    g.ell(hx + 1, hy - 3, 2, 1.5, 'A', { line: true }); // eye bump
    g.px(hx + 1, hy - 4, 9);
    if (s > 0) g.px(hx - jl, hy - 1, 11);
    if (s === 2) { g.line(hx - 5, hy + 3, hx - 2, hy + 3, 2); g.line(hx - 4, hy + 2, hx - 4, hy + 3, 2); } // broken grate
    g.oy = 0;
  };

  // ====== ROT 2  LEECHLING / BLOODLEECH / HEMOWYRM — leech
  R[13] = function (g, s, f) {
    var P = pick(s);
    var i;
    if (s < 2) {
      var n = P(5, 8), x0 = P(22, 26);
      for (i = 0; i < n; i++) {
        var k = i / (n - 1), x = x0 - i * P(2, 2.2), y = 27 - Math.sin(k * Math.PI) * P(4, 7) * (f ? 1.1 : 0.9);
        g.ell(x, y, P(2.5, 3.2) + k, P(2.5, 3.2) + k, 'A');
        if (i % 2) g.line(x, y - 2, x, y + 2, 2);
      }
      var hx = x0 - (n - 1) * P(2, 2.2) - 1, hy = 27 - (f ? 0 : 0);
      g.ell(hx, hy - 1, P(3, 4), P(3, 4), 'A', { line: true });
      g.ell(hx - 1, hy, P(1.8, 2.4), P(1.8, 2.4), 'B');
      g.ell(hx - 1, hy, 1, 1, 12);
      g.px(hx - 3, hy - 1, 10); g.px(hx - 1, hy + 2, 10); g.px(hx + 1, hy - 1, 10);
      g.px(hx, hy - P(4, 5), 9); g.px(hx + 2, hy - P(4, 5), 9);
      // stripes
      g.ell(x0 - 3, 25 - P(0, 3), 1, 1, 'B');
    } else {
      // coiled blood-worm rearing up with IV tubes
      for (i = 0; i < 3; i++) g.ell(16, 26 - i * 0, 11 - i * 3, 4 - i * 0.5, i % 2 ? 'B' : 'A');
      g.ell(16, 25, 10, 4, 'A');
      g.line(8, 25, 24, 25, 2);
      g.oy = f;
      var pts = [[21, 23], [22, 18], [20, 13], [16, 9], [12, 8]];
      pts.forEach(function (p, j) { g.ell(p[0], p[1], 4 - j * 0.2, 4 - j * 0.2, 'A'); g.line(p[0] - 3, p[1], p[0] + 3, p[1], 2); });
      g.ell(10, 8, 5, 5, 'A', { line: true });
      g.ell(8, 9, 3.5, 3.5, 'B'); g.ell(8, 9, 2, 2, 12);
      for (i = 0; i < 6; i++) { var a = i * Math.PI / 3; g.px(Math.round(8 + Math.cos(a) * 2.6 - 0.5), Math.round(9 + Math.sin(a) * 2.6 - 0.5), 10); }
      g.px(11, 4, 9); g.px(13, 5, 9);
      // IV tubes
      g.line(22, 14, 28, 10, 7); g.line(28, 10, 29, 20, 7); g.rect(27, 4, 4, 6, 12, { line: 'all' }); g.px(28, 5, 7);
      g.oy = 0;
    }
  };

  // ====== ROT 3  MAGGIT / PLAGUEFLY / BEELZEBUZZ — grub → fly
  R[14] = function (g, s, f) {
    var P = pick(s);
    var i;
    if (s === 0) {
      for (i = 0; i < 5; i++) g.ell(22 - i * 2.6, 26 - (i === 2 ? f : 0), 2.8 + (i > 0 && i < 4 ? 0.6 : 0), 3, 'A');
      for (i = 0; i < 4; i++) g.line(21 - i * 2.6, 24, 21 - i * 2.6, 28, 2);
      g.ell(10, 25, 3.5, 3.5, 'A', { line: true });
      g.eye(8, 24, 'glow'); g.px(7, 27, 11); g.px(8, 27, 10);
      g.px(24, 22, 8);
    } else {
      g.oy = f;
      var cx = 17, cy = P(0, 19, 17);
      // wings: grey translucent-ish, flap
      var wy = f ? 3 : 0;
      g.poly([[cx, cy - 2], [cx + P(0, 10, 14), cy - P(0, 10, 14) + wy], [cx + P(0, 13, 15), cy - P(0, 4, 5) + wy], [cx + 4, cy + 1]], 'B', { light: true });
      g.line(cx + 1, cy - 2, cx + P(0, 10, 14), cy - P(0, 9, 13) + wy, 5);
      // abdomen
      g.ell(cx + P(0, 5, 6), cy + 2, P(0, 6, 8), P(0, 4, 5), 'A');
      for (i = 0; i < 3; i++) g.line(cx + 2 + i * 3, cy - 1, cx + 2 + i * 3, cy + 5, 2);
      // thorax
      g.ell(cx - 2, cy, P(0, 5, 6), P(0, 5, 6), 'A', { line: true });
      g.px(cx - 3, cy - 3, 11); g.px(cx, cy - 4, 11); g.px(cx + 1, cy - 2, 11); // hairs
      // legs
      g.line(cx - 4, cy + 4, cx - 7, 29, 2); g.line(cx - 1, cy + 4, cx - 1, 29, 2); g.line(cx + 2, cy + 4, cx + 5, 29, 2);
      // head with giant red compound eyes
      var hx = cx - P(0, 7, 8), hy = cy - P(0, 1, 2);
      g.ell(hx, hy, P(0, 4, 5), P(0, 4, 5), 'A', { line: true });
      g.ell(hx - 1, hy - 1, P(0, 2.6, 3.4), P(0, 2.8, 3.6), 'C');
      g.px(hx - 2, hy - 2, 13); g.px(hx, hy, 8);
      // proboscis
      g.line(hx - 2, hy + 3, hx - 3, hy + 6, 11); g.px(hx - 4, hy + 6, 11);
      if (s === 2) { // crown
        g.rect(hx - 3, hy - 7, 6, 2, 'B', { dark: true }); // shadow
        g.tri(hx - 3, hy - 5, hx - 3, hy - 9, hx - 1, hy - 5, 10); g.tri(hx - 1, hy - 5, hx, hy - 10, hx + 1, hy - 5, 10); g.tri(hx + 1, hy - 5, hx + 3, hy - 9, hx + 3, hy - 5, 10);
        g.rect(hx - 3, hy - 5, 7, 1, 10); g.px(hx, hy - 7, 12);
        // second wing behind
        g.poly([[cx + 2, cy - 3], [cx + 6, cy - 15 + wy], [cx + 9, cy - 13 + wy], [cx + 6, cy - 2]], 'B', { dark: true });
      }
      g.oy = 0;
    }
  };

  // ====== ROT 4  PUSTADPOLE / BLOATOAD / PUSTULORD — pustule toad
  R[15] = function (g, s, f) {
    var P = pick(s);
    var i;
    if (s === 0) {
      g.oy = f;
      g.poly([[18, 22], [28, 18 + f * 2], [27, 22], [28, 26 - f * 2], [18, 25]], 'A', { dark: true }); // tail
      g.ell(13, 23, 6, 5, 'A');
      g.ell(15, 21, 1.5, 1.5, 'B'); g.ell(11, 26, 1.2, 1.2, 'B');
      g.eye(9, 20, 'bigc'); g.eye(13, 19, 'bigc');
      g.line(8, 24, 11, 25, 11);
      g.oy = 0;
    } else {
      var cx = 16, cy = P(0, 22, 20), rx = P(0, 10, 14), ry = P(0, 7, 10);
      // back legs
      g.ell(cx + rx - 3, 27, P(0, 4, 5), 3, 'A', { dark: true });
      g.ell(cx - rx + 3, 27, P(0, 4, 5), 3, 'A', { dark: true });
      g.oy = f;
      g.ell(cx, cy - f, rx + f * 0.5, ry, 'A');
      g.ell(cx, cy + ry * 0.45, rx * 0.7, ry * 0.45, 'B', { light: true }); // throat sac / belly
      // eyes on top
      g.ell(cx - rx * 0.5, cy - ry + 1, P(0, 3, 3.5), P(0, 3, 3.5), 'A', { line: true });
      g.ell(cx + rx * 0.5, cy - ry + 1, P(0, 3, 3.5), P(0, 3, 3.5), 'A', { line: true });
      g.eye(cx - rx * 0.5 - 1, cy - ry, 'bigc'); g.eye(cx + rx * 0.5 - 1, cy - ry, 'bigc', 1);
      // wide mouth
      g.line(cx - rx + 2, cy + 1, cx + rx - 3, cy + 1, 11);
      g.px(cx - rx + 2, cy, 11); g.px(cx + rx - 3, cy, 11);
      // pustules
      var pp = s === 1 ? [[-6, -1], [5, -2], [7, 3], [-8, 4]] : [[-9, -2], [-4, -3], [6, -3], [10, 1], [-11, 3], [9, 6], [-7, 7], [2, -6]];
      pp.forEach(function (q, j) { g.ell(cx + q[0], cy + q[1], 1.3 + (j % 2) * 0.5, 1.3 + (j % 2) * 0.5, 'B'); g.px(cx + q[0] - 1, cy + q[1] - 1, (j + f) % 3 === 0 ? 9 : 7); });
      if (s === 2) { // drool + warty crown
        g.line(cx + 4, cy + 2, cx + 4, cy + 4 + f, 6);
        g.rect(cx - 3, cy - ry - 2, 6, 2, 'B', { dark: true });
      }
      g.oy = 0;
      // front hands
      g.ell(cx - rx * 0.4, 28, 2.5, 2, 'A', { line: true }); g.ell(cx + rx * 0.4, 28, 2.5, 2, 'A', { line: true });
    }
  };

  // ====== ROT 5  GLOOP / SLUDGEMAW / MAWLSTROM — sludge with eyes
  R[16] = function (g, s, f) {
    var P = pick(s);
    var cx = 16, base = 29, w = P(12, 18, 26), h = P(10, 16, 24);
    var top = base - h + f;
    // puddle
    g.ell(cx, base - 1, w / 2 + 2, 2.5, 'A', { dark: true });
    // dome with drips
    g.poly([[cx - w / 2, base - 1], [cx - w / 2 + 1, top + h * 0.45], [cx - w / 4, top + 1], [cx + w / 6, top], [cx + w / 2 - 1, top + h * 0.4], [cx + w / 2, base - 1]], 'A');
    g.ell(cx - w / 8, top + h * 0.5, w / 2 - 1, h / 2 - 1, 'A');
    // dark sludge swirl
    g.ell(cx + w / 6, top + h * 0.65, w / 6, h / 8, 'B');
    // drips (animated)
    g.rect(cx - w / 2 + 2, top + h * 0.5, 2, h * 0.3 + f * 2, 'A', { light: true });
    g.rect(cx + w / 4, top + 3, 1, 3 + f, 'A', { light: true });
    // eyes: count grows
    var eyes = s === 0 ? [[-2, 0.35]] : s === 1 ? [[-4, 0.3], [2, 0.25], [5, 0.5]] : [[-8, 0.35], [-3, 0.22], [3, 0.3], [8, 0.45], [-1, 0.5], [6, 0.18]];
    eyes.forEach(function (e, j) {
      var ex = cx + e[0], ey = Math.round(top + h * e[1]), er = (j === 0 || s === 0) ? 2 : 1.5;
      g.ell(ex, ey, er, er, 10, { flat: true });
      g.px(ex - 1 + (j % 2), ey - 1 + (j % 3 === 1 ? 1 : 0), 11);
      if (er > 1.5) g.px(ex - 1 + (j % 2), ey, 11);
    });
    // mouths
    if (s > 0) {
      var my = top + h * 0.68;
      g.rect(cx - P(0, 5, 8), my, P(0, 8, 11), P(0, 3, 4), 11);
      g.rect(cx - P(0, 4, 7), my + P(0, 2, 3), P(0, 6, 9), 1, 12);
      for (var x = cx - P(0, 5, 8); x < cx + P(0, 2, 2); x += 2) g.px(x, my, 10);
      if (s === 2) { g.rect(cx + 5, my + 3, 5, 2, 11); g.px(cx + 6, my + 3, 10); g.px(cx + 8, my + 3, 10); g.px(cx - 6, my + 2, 12); }
    } else g.px(cx - 3, top + h * 0.65, 11);
  };

  // ====== ROT 6  LABCHIMP / STITCHAPE / FRANKENKONG — stitched lab ape
  R[17] = function (g, s, f) {
    var P = pick(s);
    var cx = 16;
    var hr = P(5, 5, 5), bw = P(8, 13, 18), bh = P(6, 10, 13);
    var hy = P(16, 9, 6), by = hy + hr - 1, ly = by + bh - 1;
    // legs
    g.rect(cx - bw / 2 + 1, ly, P(3, 4, 5), 30 - ly, 'A', { dark: true });
    g.rect(cx + bw / 2 - P(4, 5, 6), ly, P(3, 4, 5), 30 - ly, 'A', { dark: true });
    // IV bag on a pole (s0 carries, s1/2 on back)
    g.oy = f;
    g.line(cx + bw / 2 + 2, by - 4, cx + bw / 2 + 2, by + bh, 10);
    g.rect(cx + bw / 2 + 1, by - 6, 3, 4, 'C', { line: 'all' });
    g.line(cx + bw / 2 + 2, by - 2, cx + bw / 2 - 1, by + 2, 9);
    // body
    g.ell(cx, by + bh / 2, bw / 2, bh / 2 + 1, 'A');
    g.ell(cx, by + bh / 2 + 1, bw / 2 - 2, bh / 2 - 1, 'B'); // chest
    // stitches
    g.line(cx - 1, by + 2, cx - 1, by + bh - 1, 11);
    for (var y = by + 2; y < by + bh - 1; y += 2) { g.px(cx - 2, y, 11); g.px(cx, y, 11); }
    if (s === 2) { g.rect(cx - bw / 2 - 1, by + 2, 2, 2, 10); g.rect(cx + bw / 2 - 1, by + 2, 2, 2, 10); } // neck bolts
    // long arms to the ground (knuckle walk)
    var ar = P(1.5, 2, 2.6);
    g.limb(cx - bw / 2 + 1, by + 2, cx - bw / 2 - P(2, 3, 3), 27, ar, 'A', { line: true });
    g.ell(cx - bw / 2 - P(2, 3, 3), 28, ar + 1, ar, 'B', { line: true });
    // head
    g.ell(cx - 1, hy, hr + 0.5, hr, 'A', { line: true });
    g.ell(cx - 1, hy + 1.5, hr - 1.5, hr - 2, 'B'); // face
    g.eye(cx - 4, hy - 1, 'big'); g.eye(cx, hy - 1, 'big');
    g.line(cx - 4, hy - 2, cx + 1, hy - 2, 2); // brow
    g.line(cx - 3, hy + 3, cx, hy + 3, 11);
    g.ell(cx - 1 - hr, hy, 1.5, 2, 'B', { line: true }); g.ell(cx - 1 + hr, hy, 1.5, 2, 'B', { line: true }); // ears
    // stitch across head
    g.line(cx - 3, hy - hr + 1, cx + 2, hy - hr + 2, 11);
    if (s > 0) g.px(cx + 3, hy - 3, 9);
    g.oy = 0;
  };

  // ====== ROT 7  GRISTLET / VULTUROT / CARRIONOIR — rot vulture
  R[18] = function (g, s, f) {
    var P = pick(s);
    var bx = P(17, 18, 18), by = P(22, 20, 19), brx = P(5, 7, 8), bry = P(5, 7, 8);
    g.line(bx - 1, by + bry - 1, bx - 2, 29, 10); g.line(bx + 2, by + bry - 1, bx + 3, 29, 10);
    g.line(bx - 4, 29, bx - 1, 29, 10); g.line(bx + 2, 29, bx + 5, 29, 10);
    g.oy = f;
    // hunched wings (cloak)
    var wy = f;
    if (s > 0) {
      g.poly([[bx - 4, by - bry + 2], [bx + brx + P(0, 6, 9), by - bry + P(0, 0, -4)], [bx + brx + 3, by + bry + 1 + wy], [bx - 1, by + bry]], 'A', { dark: true });
    }
    g.ell(bx, by, brx, bry, 'A');
    // exposed ribs
    if (s > 0) for (var i = 0; i < 3; i++) g.line(bx - 3, by - 1 + i * 2, bx + 1, by - 1 + i * 2, 10);
    // ruff of feathers at neck
    g.ell(bx - 2, by - bry + 2, P(3, 4, 5), 2, 'A', { light: true });
    // bald neck + head
    var hx = bx - P(3, 5, 6), hy = by - bry - P(1, 2, 3);
    g.line(bx - 2, by - bry + 2, hx + 1, hy + 1, 7);
    g.line(bx - 1, by - bry + 2, hx + 2, hy + 1, 7);
    var skull = s === 2;
    g.ell(hx, hy, P(3, 3.5, 4.5), P(3, 3, 4), 'B', { line: true });
    // hooked beak
    g.poly([[hx - 2, hy - 1], [hx - P(5, 6, 8), hy], [hx - P(5, 6, 8), hy + 2], [hx - 1, hy + 2]], skull ? 10 : 11, { line: true });
    g.px(hx - P(5, 6, 8), hy + 2, 11);
    if (skull) { g.rect(hx - 1, hy - 2, 2, 2, 11); g.px(hx, hy - 1, 9); g.px(hx + 2, hy - 2, 11); g.line(hx - 1, hy + 2, hx + 2, hy + 2, 11); }
    else g.eye(hx - 1, hy - 1, 'glow');
    if (s === 2) { // ghostly green trailing smoke from eyes + feather crest
      g.px(hx + 3, hy - 4, 8); g.px(hx + 4, hy - 5 - f, 9);
      spikes(g, bx - 2, bx + 8, by - bry + 2, 3, 4, 'A');
    }
    g.oy = 0;
  };

  // ====== ROT 8  WEBMITE / ROTSPINNER / BROODMOTHER — spider (front 3/4 view)
  R[19] = function (g, s, f) {
    var P = pick(s);
    var cx = 16, cy = P(23, 21, 19);
    var ar = P(4.5, 6, 8), tr = P(3, 3.5, 4.5);
    var k = P(0.7, 0.9, 1.1);
    // legs: 4 per side, arched up then down to the ground
    for (var i = 0; i < 4; i++) {
      [-1, 1].forEach(function (side) {
        var kx = cx + side * (5 + i * 2.2) * k, ky = cy - P(5, 7, 9) + i * 1.6 + (i % 2 ? f : 0);
        var fx = cx + side * (6 + i * 3.2) * k, fy = 29;
        var slot = (i % 2) ? 2 : 3;
        g.line(cx + side * 2, cy + 1, kx, ky, slot); g.line(kx, ky, fx, fy, slot);
      });
    }
    g.oy = f;
    // abdomen behind (higher)
    var ay = cy - ar * 0.6;
    g.ell(cx, ay, ar, ar * 0.85, 'A');
    // hourglass marking
    g.tri(cx - 2, ay - 2, cx + 2, ay - 2, cx, ay, 6); g.tri(cx - 2, ay + 2, cx + 2, ay + 2, cx, ay, 6);
    if (s > 0) { g.px(cx - ar + 2, ay, 6); g.px(cx + ar - 3, ay, 6); }
    if (s === 2) { // glowing babies on the back
      [[-6, -4], [-2, -7], [3, -6], [6, -3]].forEach(function (q, j) { g.ell(cx + q[0], ay + q[1], 1.6, 1.4, 'A', { line: 'all' }); g.px(cx + q[0] - 1, ay + q[1] - 1, (j + f) % 2 ? 9 : 8); });
    }
    // head in front
    g.ell(cx, cy + 1, tr + 1, tr, 'A', { line: true });
    // eye cluster (8 eyes)
    g.px(cx - 2, cy, 9); g.px(cx + 1, cy, 9);
    g.px(cx - 1, cy - 1, 8); g.px(cx, cy - 1, 8);
    if (s > 0) { g.px(cx - 3, cy - 1, 8); g.px(cx + 2, cy - 1, 8); }
    // fangs
    g.px(cx - 2, cy + tr + 1, 10); g.px(cx + 1, cy + tr + 1, 10);
    if (s === 2) { g.px(cx - 2, cy + tr + 2, 12); g.px(cx + 1, cy + tr + 2, 10); }
    g.oy = 0;
    if (s === 0) g.line(cx, ay - ar - 1, cx, 0, 10); // silk thread
  };

  // ====== ROT 9  MOSSPIGLET / BLIGHTBOAR / GOREHOG — fungal warthog
  R[20] = function (g, s, f) {
    var P = pick(s);
    var bx = P(18, 18, 18), by = P(23, 21, 19), brx = P(7, 9, 11), bry = P(4, 6, 7);
    var lw = P(2, 3, 4);
    legs4(g, [bx + brx - 4, bx - 2], by + 2, lw, 'A', { dark: true });
    g.line(bx + brx - 1, by - 1, bx + brx + 2, by - 3 + f, 2); // tail
    g.oy = f;
    g.ell(bx, by, brx, bry, 'A');
    // moss ridge with fungus caps
    g.ell(bx + 1, by - bry + 1, brx - 1, 2, 'B');
    for (var i = 0; i < P(1, 2, 4); i++) {
      var mx = bx - 3 + i * 3.5, my = by - bry - 1;
      g.rect(mx, my, 1, 2, 10); g.ell(mx + 0.5, my - 1, 1.8, 1.2, 'C');
    }
    g.oy = 0;
    [bx - P(4, 5, 7), bx + brx - P(2, 3, 3)].forEach(function (x) { g.rect(x, by + 2, lw, 30 - by - 2, 'A', { line: true }); g.px(x, 29, 11); });
    g.oy = f;
    var hx = bx - brx + 1, hy = by + 1, hr = P(4, 5, 6);
    g.ell(hx, hy, hr, hr - 0.5, 'A', { line: true });
    g.tri(hx + 1, hy - hr + 1, hx + 4, hy - hr - 2, hx + 4, hy - hr + 2, 'A', { dark: true }); // ear
    // snout
    g.rect(hx - hr - 2, hy, 4, P(3, 3, 4), 'A', { light: true, line: true });
    g.px(hx - hr - 2, hy + 1, 11); g.px(hx - hr, hy + 1, 11);
    // tusks
    var tl = P(2, 4, 6);
    g.line(hx - hr + 1, hy + 2, hx - hr - 1, hy + 2 - tl, 10);
    if (s > 0) g.line(hx - hr + 2, hy + 2, hx - hr + 1, hy + 1 - tl, 10);
    g.eye(hx - 1, hy - 2, s === 0 ? 'big' : 'angry');
    // warts
    g.px(hx + 2, hy + 2, 6);
    g.oy = 0;
  };

  // ====== ROT 10  OCULITE / EYESORE / OMNIOCULUS — floating eyeball
  R[21] = function (g, s, f) {
    var P = pick(s);
    g.oy = f;
    var cx = 16, cy = P(17, 15, 14), r = P(5, 7, 9);
    // nerve tentacles
    var nt = P(3, 4, 6);
    for (var i = 0; i < nt; i++) {
      var x0 = cx - r * 0.7 + i * (r * 1.4) / (nt - 1), sway = ((i + f) % 2 ? 1 : -1);
      g.line(x0, cy + r - 1, x0 + sway, cy + r + 4, 6);
      g.line(x0 + sway, cy + r + 4, x0 - sway, cy + r + P(7, 9, 11), 5);
    }
    // mini eyes cluster (s2)
    if (s === 2) {
      [[-11, -6], [11, -5], [-10, 6], [11, 6], [0, -12]].forEach(function (q, j) {
        g.ell(cx + q[0], cy + q[1], 2.5, 2.5, 'A', { line: true }); g.px(cx + q[0] - (j % 2 ? 0 : 1), cy + q[1] - 0.5, 9); g.px(cx + q[0] - (j % 2 ? 0 : 1), cy + q[1] + 0.5, 11);
      });
    }
    g.ell(cx, cy, r, r, 'A');
    // veins
    g.line(cx + r - 1, cy - 2, cx + 2, cy - 1, 6); g.line(cx - r + 1, cy + 2, cx - 3, cy + 3, 6);
    if (s > 0) { g.line(cx + 1, cy + r - 1, cx + 1, cy + 3, 6); g.line(cx - 2, cy - r + 1, cx - 2, cy - 4, 5); }
    // iris + pupil (looks around)
    var ir = P(2.5, 3.5, 4.5), ix = cx - P(1, 1, 2) + (f ? 1 : 0);
    g.ell(ix, cy, ir, ir, 'C');
    g.ell(ix, cy, ir * 0.45, ir * 0.55, 11);
    g.px(ix - ir * 0.5, cy - ir * 0.5, 13);
    // eyelid lash ridge
    g.line(cx - r + 1, cy - r + 2, cx + r - 2, cy - r + 2, 2);
    g.oy = 0;
  };

  // ====== VOID 0  GLITCHKIT / GLITCHCAT / CATASTROFE — tuxedo glitch cat
  R[22] = function (g, s, f) {
    var P = pick(s);
    var bx = P(19, 19, 19), by = P(24, 22, 20), brx = P(6, 8, 9), bry = P(4, 5, 6);
    // ghost copy (s2) offset magenta/cyan
    if (s === 2) {
      g.ell(bx + 4 - f, by - 3, brx, bry, 8, { flat: true });
      g.ell(bx - brx + 4 - f, by - 9, 4.5, 4, 8, { flat: true });
    }
    // nub tail
    g.ell(bx + brx, by - 2, 1.5, 1.5, 'A');
    g.rect(bx + 2, by + 2, 3, 30 - by - 2, 'A', { dark: true });
    g.oy = f;
    g.ell(bx, by, brx, bry, 'A');
    g.ell(bx - brx + 3, by + 1, P(3, 4, 4), bry - 1, 'B'); // white chest
    // glitch pixels: displaced rows
    g.rect(bx + 1, by - 1, P(3, 4, 5), 1, 8);
    if (s > 0) { g.rect(bx - 2, by + 2, 3, 1, 9); g.px(bx + brx + 1, by - 1 + f, 8); }
    g.oy = 0;
    g.rect(bx - brx + 2, by + 2, 3, 30 - by - 2, 'B', { line: true }); // white socks
    g.rect(bx + 4, by + 2, 3, 30 - by - 2, 'A', { line: true }); g.rect(bx + 4, 28, 3, 2, 'B');
    g.oy = f;
    var hx = bx - brx + 1, hy = by - bry - P(0, 0, 1), hr = P(4.5, 5, 5.5);
    // ears
    g.tri(hx - hr + 1, hy - 1, hx - hr + 1, hy - hr - P(3, 4, 4), hx - 1, hy - hr + 1, 'A');
    g.tri(hx + 1, hy - hr + 1, hx + hr - 1, hy - hr - P(3, 4, 4), hx + hr - 1, hy - 1, 'A');
    g.px(hx - hr + 2, hy - hr - 1, 12); g.px(hx + hr - 2, hy - hr - 1, 12);
    g.ell(hx, hy, hr, hr - 0.5, 'A', { line: true });
    // white muzzle (tuxedo)
    g.ell(hx, hy + 2, hr - 2, 2, 'B');
    g.tri(hx - 1, hy - 1, hx + 1, hy - 1, hx, hy + 2, 'B', { light: true });
    g.eye(hx - 3, hy - 1, 'glow'); g.eye(hx + 1, hy - 1, 'glow');
    g.px(hx, hy + 1, 12);
    // whiskers
    g.line(hx - hr - 2, hy + 1, hx - 2, hy + 2, 10);
    // glitch tear across face for s1+
    if (s > 0) { g.rect(hx - hr - 1, hy - 1 + f, 3, 1, 9); }
    if (s === 2) { g.rect(hx + 2, hy - hr - 1, 4, 1, 8); g.rect(hx - hr - 3, hy + 3, 3, 1, 8); }
    g.oy = 0;
  };

  // ====== VOID 1  STATICLET / PHANTASMODEM / WRAITHERNET — static sheet ghost
  R[23] = function (g, s, f) {
    var P = pick(s);
    g.oy = f;
    var cx = 16, top = P(12, 6, 3), w = P(12, 16, 20), bot = P(27, 28, 28);
    // body: dome + wavy hem
    var pts = [[cx - w / 2, bot - 2]];
    var n = P(3, 4, 5);
    for (var i = 0; i <= n; i++) pts.push([cx - w / 2 + i * w / n, bot - ((i + f) % 2 ? 3 : 0)]);
    pts.push([cx + w / 2, bot - 2]); pts.push([cx + w / 2, top + w / 2]);
    for (i = 0; i <= 8; i++) { var a = i * Math.PI / 8; pts.push([cx + Math.cos(a) * w / 2, top + w / 2 - Math.sin(a) * w / 2]); }
    pts.push([cx - w / 2, top + w / 2]);
    g.poly(pts, 'A');
    // static noise (deterministic pattern changes per frame)
    for (var y = top + 2; y < bot - 1; y++) for (var x = cx - w / 2 + 1; x < cx + w / 2; x++) {
      var hsh = ((x * 73 + y * 151 + f * 37) * 2654435761) >>> 28;
      if (hsh < 2 && art._gridGet(g, x, y) >= 2 && art._gridGet(g, x, y) <= 4) g.px(x, y, hsh ? 5 : 6);
    }
    // arms
    g.limb(cx - w / 2 + 1, top + w / 2 + 2, cx - w / 2 - 3, top + w / 2 + 5 - f * 2, 1.4, 'A', { line: true });
    if (s > 0) g.limb(cx + w / 2 - 1, top + w / 2 + 2, cx + w / 2 + 3, top + w / 2 + 6 + f, 1.4, 'A', { line: true });
    // face: hollow eyes + mouth
    var ey = top + w / 2 - 1;
    g.rect(cx - P(4, 5, 6), ey - 1, P(2, 3, 3), P(3, 3, 4), 11); g.px(cx - P(3, 4, 5), ey, 9);
    g.rect(cx + P(1, 2, 3), ey - 1, P(2, 3, 3), P(3, 3, 4), 11); g.px(cx + P(2, 3, 4), ey, 9);
    g.ell(cx, ey + P(4, 5, 6), P(1.5, 2, 2.5), P(1.5, 2, 3), 11);
    // antenna (dial-up)
    g.line(cx + 1, top, cx + P(3, 4, 5), top - P(3, 4, 3), 10); g.px(cx + P(3, 4, 5), top - P(4, 5, 4), 9);
    if (s > 0) { g.line(cx - 2, top, cx - P(0, 4, 5), top - P(0, 4, 3), 10); g.px(cx - P(0, 4, 5), top - P(0, 5, 4), 9); }
    if (s === 2) { // signal rings
      g.px(cx - 9, top + 2 - f, 8); g.px(cx + 10, top + 3 - f, 8);
      g.line(cx - 10, top + 6, cx - 10, top + 9, 8); g.line(cx + 11, top + 6, cx + 11, top + 9, 8);
    }
    g.oy = 0;
  };

  // ====== VOID 2  MOTHBIT / LUMOTH / MOTHMANCER — pixel moth
  R[24] = function (g, s, f) {
    var P = pick(s);
    g.oy = f;
    var cx = 16, cy = P(19, 17, 16);
    var ww = P(7, 11, 14), wh = P(6, 9, 12);
    var flap = f ? -1 : 1;
    // wings (front view): upper and lower pairs, each with an eye spot
    [-1, 1].forEach(function (side) {
      var x0 = cx + side * 1.5;
      g.poly([[x0, cy - 1], [cx + side * ww, cy - wh + flap], [cx + side * (ww + 1), cy - 1], [x0, cy + 1]], 'A');
      g.poly([[x0, cy], [cx + side * (ww - 2), cy + 2], [cx + side * (ww - 3), cy + wh * 0.7 - flap], [x0, cy + 3]], 'A', { dark: true });
      // eye spots
      var ex = cx + side * ww * 0.6, ey = cy - wh * 0.45 + flap * 0.5;
      g.ell(ex, ey, P(1.2, 1.8, 2.5), P(1.2, 1.8, 2.5), 'B');
      if (s > 0) g.px(ex - 0.5, ey - 0.5, 9);
      if (s === 2) { g.ell(cx + side * ww * 0.5, cy + wh * 0.35, 1.3, 1.3, 'B'); g.line(cx + side * (ww - 1), cy - wh + 3 + flap, cx + side * (ww - 4), cy - wh + 6, 6); }
    });
    // body
    g.ell(cx, cy + 1, 1.8, P(4, 5, 6), 'A', { light: true, line: true });
    for (var i = 0; i < P(1, 2, 3); i++) g.line(cx - 1, cy + 2 + i * 2, cx, cy + 2 + i * 2, 2);
    g.ell(cx, cy - P(3, 4, 5), P(2, 2.5, 3), P(2, 2.5, 3), 'A', { light: true, line: true });
    g.px(cx - 2, cy - P(3, 4, 5), 9); g.px(cx + 1, cy - P(3, 4, 5), 9);
    // feathery antennae
    var ay = cy - P(5, 6, 8);
    g.line(cx - 1, ay, cx - P(3, 4, 6), ay - P(3, 4, 5), 7); g.line(cx, ay, cx + P(2, 3, 5), ay - P(3, 4, 5), 7);
    if (s === 2) { g.px(cx - 7, ay - 5, 9); g.px(cx + 6, ay - 5, 9); g.px(cx - 4, cy - 14 - f, 9); g.px(cx + 9, cy + 9 + f, 9); }
    g.oy = 0;
  };

  // ====== VOID 3  PINGELLY / SIGNELLY / BROADCASTOPUS — wifi jellyfish
  R[25] = function (g, s, f) {
    var P = pick(s);
    g.oy = f;
    var cx = 16, cy = P(15, 11, 9), rx = P(6, 8, 11), ry = P(5, 6, 7);
    // cable tentacles
    var nt = P(3, 4, 5);
    for (var i = 0; i < nt; i++) {
      var x0 = cx - rx + 2 + i * (rx * 2 - 4) / (nt - 1), len = P(8, 12, 16) - (i % 2) * 2;
      for (var y = 0; y < len; y++) g.px(x0 + Math.round(Math.sin((y + i * 2 + f * 2) * 0.6)), cy + 1 + y, (i % 2) ? 6 : 5);
      g.px(x0 + Math.round(Math.sin((len + i * 2 + f * 2) * 0.6)), cy + 1 + len, i % 2 ? 7 : 9); // plug tip
    }
    // bell
    g.ell(cx, cy, rx, ry, 'A');
    g.rect(cx - rx, cy + 1, rx * 2, ry, 0);
        g.ell(cx, cy, rx, ry, 'A', { dy: 0 });
    // cut the bottom flat with a frilly hem
    for (var x = cx - rx; x < cx + rx; x++) g.px(x, cy + 1 + (x % 2), 0);
    for (x = cx - rx + 1; x < cx + rx - 1; x++) g.px(x, cy + 1, ((x + f) % 2) ? 5 : 6);
    // signal bars on the bell
    for (i = 0; i < P(2, 3, 4); i++) g.rect(cx - 3 + i * 2, cy - 1 - i, 1, i + 2, (i < P(1, 2, 3) + f - 1) ? 9 : 6);
    // eyes
    g.px(cx - P(3, 4, 5), cy - 2, 11); g.px(cx + P(2, 3, 4) + 1, cy - 2, 11);
    if (s > 0) { g.px(cx - 4, cy - ry + 1, 7); g.px(cx - 3, cy - ry + 1, 7); }
    if (s === 2) { // broadcast arcs
      g.line(cx - 2, cy - ry - 3, cx + 2, cy - ry - 3, 9);
      g.line(cx - 4, cy - ry - 5 - f, cx + 4, cy - ry - 5 - f, 8);
    }
    g.oy = 0;
  };

  // ====== VOID 4  NULLPUP / NULLHOUND / VOIDFANG — faceless shadow wolf
  R[26] = function (g, s, f) {
    var P = pick(s);
    var bx = P(18, 18, 18), by = P(23, 21, 19), brx = P(6, 8, 10), bry = P(4, 5, 6);
    var lw = P(2, 3, 3);
    // tail: ragged smoke
    g.poly([[bx + brx - 2, by - 2], [bx + brx + P(4, 5, 7), by - P(4, 6, 9) + f], [bx + brx + 2, by - 1], [bx + brx + P(3, 4, 5), by + 1], [bx + brx - 2, by + 2]], 'A');
    legs4(g, [bx + brx - 4, bx - 2], by + 1, lw, 'A', { dark: true });
    g.oy = f;
    g.ell(bx, by, brx, bry, 'A');
    // cracked-space mane (s2): cyan-magenta fissures
    if (s > 0) spikes(g, bx - brx + 1, bx + 2, by - bry + 2, P(0, 3, 4), P(0, 3, 5), 'A');
    if (s === 2) { g.line(bx - 6, by - bry - 2, bx - 3, by - 1, 9); g.line(bx - 3, by - 1, bx - 1, by - bry, 8); g.line(bx + 2, by - 2, bx + 5, by + 2, 8); }
    g.ell(bx - 1, by + 1, brx * 0.6, 1.2, 'B');
    g.oy = 0;
    [bx - P(4, 5, 7), bx + brx - P(3, 3, 4)].forEach(function (x) { g.rect(x, by + 1, lw, 30 - by - 1, 'A', { line: true }); });
    g.oy = f;
    var hx = bx - brx + 1, hy = by - P(2, 3, 4), hr = P(4, 5, 6);
    g.tri(hx + 1, hy - hr + 2, hx + 2, hy - hr - P(3, 4, 6), hx + 4, hy - hr + 3, 'A');
    g.tri(hx - 2, hy - hr + 2, hx - 2, hy - hr - P(2, 3, 5), hx + 1, hy - hr + 2, 'A', { dark: true });
    g.ell(hx, hy, hr, hr - 1, 'A', { line: true });
    g.poly([[hx - 1, hy - 1], [hx - hr - P(3, 4, 5), hy + 1], [hx - hr - P(3, 4, 5), hy + 3], [hx, hy + 3]], 'A', { line: true });
    // no face: just one eye + magenta grin
    g.px(hx, hy - 2, 9); if (s > 0) g.px(hx + 1, hy - 2, 8);
    g.line(hx - hr - P(2, 3, 4), hy + 2, hx + 1, hy + 2, 9);
    for (var x = hx - hr - P(2, 3, 4); x < hx + 1; x += 2) g.px(x, hy + 3, 10);
    g.oy = 0;
  };

  // ====== VOID 5  GLYPHLING / SIGILITH / MONOLITH — rune stone with one eye
  R[27] = function (g, s, f) {
    var P = pick(s);
    g.oy = f;
    var cx = 16, i;
    if (s === 0) {
      g.poly([[16, 12], [23, 18], [20, 27], [12, 27], [9, 18]], 'A');
      g.rect(14, 18, 4, 2, 10); g.px(15, 18, 9); g.px(15, 19, 8); g.line(13, 17, 18, 17, 11);
      g.tri(4, 14 + f, 6, 13 + f, 6, 16 + f, 'A', { line: 'all' }); g.tri(26, 21 - f, 28, 22 - f, 26, 24 - f, 'A', { line: 'all' });
      g.line(12, 24, 14, 22, 6); g.line(18, 22, 20, 24, 6); g.px(16, 15, 6);
    } else if (s === 1) {
      // diamond stone with orbiting shards
      g.poly([[16, 4], [25, 15], [16, 28], [7, 15]], 'A');
      g.line(16, 4, 16, 28, 2);
      g.ell(16, 14, 3.5, 2.5, 10); g.ell(15.5, 14, 1.5, 1.5, 'C'); g.px(15, 13, 13);
      g.line(11, 19, 14, 22, 6); g.line(21, 19, 18, 22, 6); g.line(16, 7, 16, 9, 6); g.px(16, 24, 7);
      g.tri(2, 10 + f, 5, 8 + f, 4, 13 + f, 'A', { line: 'all' }); g.tri(27, 19 - f, 30, 21 - f, 27, 23 - f, 'A', { line: 'all' });
    } else {
      // black obelisk with glyph columns + floating ring
      g.poly([[12, 4], [16, 1], [20, 4], [21, 29], [11, 29]], 'A');
      g.line(16, 2, 16, 29, 2);
      g.ell(16, 10, 3.5, 2.5, 10); g.ell(15.5, 10, 1.5, 1.5, 'C'); g.px(15, 9, 13);
      for (i = 0; i < 5; i++) { g.rect(13, 15 + i * 3, 2, 1, (i + f) % 2 ? 6 : 7); g.rect(18, 15 + i * 3, 2, 1, (i + f) % 2 ? 7 : 6); }
      g.oy = 0;
      g.ell(16, 20 - f, 13, 3, 6, { flat: true }); g.ell(16, 20 - f, 11, 2, 0, { flat: true });
      g.oy = f;
      g.poly([[12, 4], [16, 1], [20, 4], [21, 18], [11, 18]], 'A');
      g.line(16, 2, 16, 18, 2);
      g.ell(16, 10, 3.5, 2.5, 10); g.ell(15.5, 10, 1.5, 1.5, 'C'); g.px(15, 9, 13);
      for (i = 0; i < 2; i++) { g.rect(13, 15 + i * 3, 2, 1, 7); g.rect(18, 15 + i * 3, 2, 1, 6); }
      g.px(3, 6 + f, 9); g.px(28, 8 - f, 9);
    }
    g.oy = 0;
  };

  // ====== VOID 6  HEXKID / HEXMONK / HEXARCH — hooded code-cultist
  R[28] = function (g, s, f) {
    var P = pick(s);
    var cx = 16, i;
    var hy = P(16, 10, 7), hr = P(5, 5.5, 6), rw = P(12, 16, 20);
    var lift = s === 2 ? -2 : 0;
    g.oy = (s === 2 ? f : 0) + lift;
    if (s === 2) { // halo of glyphs
      for (i = 0; i < 8; i++) { var a = i * Math.PI / 4 + f * 0.4; g.px(Math.round(cx + Math.cos(a) * 11 - 0.5), Math.round(hy + Math.sin(a) * 8 - 0.5), i % 2 ? 9 : 8); }
    }
    // robe (trapezoid)
    g.poly([[cx - P(3, 4, 5), hy + 2], [cx + P(3, 4, 5), hy + 2], [cx + rw / 2, 30 + (s === 2 ? -3 : 0)], [cx - rw / 2, 30 + (s === 2 ? -3 : 0)]], 'A');
    // trim down the middle and hem
    g.line(cx - 0.5, hy + 4, cx - 0.5, 29 + (s === 2 ? -3 : 0), 6);
    g.line(cx - rw / 2 + 1, 29 + (s === 2 ? -3 : 0), cx + rw / 2 - 1, 29 + (s === 2 ? -3 : 0), 6);
    if (s > 0) { // sleeves with glowing hands
      g.poly([[cx - 4, hy + 5], [cx - rw / 2 - 1, hy + 11], [cx - rw / 2 + 2, hy + 13], [cx - 2, hy + 9]], 'A', { line: true });
      g.px(cx - rw / 2, hy + 12 + (f ? -1 : 0), 9);
      g.poly([[cx + 4, hy + 5], [cx + rw / 2 + 1, hy + 11], [cx + rw / 2 - 2, hy + 13], [cx + 2, hy + 9]], 'A', { line: true });
      g.px(cx + rw / 2 - 1, hy + 12 + (f ? 0 : -1), 9);
    }
    // hood
    g.oy = (s < 2 ? f : f + lift);
    g.poly([[cx, hy - hr - P(2, 3, 4)], [cx + hr + 1, hy + 1], [cx + hr, hy + 4], [cx - hr, hy + 4], [cx - hr - 1, hy + 1]], 'A', { line: true });
    // mask: glowing face plate
    g.rect(cx - 3, hy - 1, 6, 4, 11);
    g.px(cx - 2, hy, 9); g.px(cx + 1, hy, 9);
    if (s > 0) g.px(cx - 0.5, hy + 2, 8);
    if (s === 2) { g.px(cx - 0.5, hy - 1, 9); g.px(cx - 3, hy + 3, 8); g.px(cx + 2, hy + 3, 8); }
    // hood trim
    g.px(cx - 0.5, hy - hr - P(1, 2, 3), 6);
    g.oy = 0;
    if (s === 2) { // void drip below the floating robe
      g.px(cx - 4, 28 + f, 6); g.px(cx + 3, 29 - f, 6); g.px(cx, 27, 5);
    }
  };

  // ====== VOID 7  BYTESNAKE / DATAWYRM / OUROBOREX — data-block snake
  R[29] = function (g, s, f) {
    var P = pick(s);
    var i, seg;
    if (s < 2) {
      // blocky segments in a zig-zag, head raised on the left
      var segs = s === 0 ? [[22, 26], [19, 27], [16, 26], [13, 24], [11, 21]] :
        [[27, 27], [24, 28], [21, 27], [18, 26], [16, 23], [17, 20], [15, 17], [12, 15]];
      var sz = P(3, 4);
      for (i = 0; i < segs.length; i++) {
        seg = segs[i];
        var w = Math.round(sz * (0.6 + 0.4 * i / segs.length));
        g.rect(seg[0] - w / 2, seg[1] - w / 2 + ((i + f) % 2 && i < segs.length - 1 ? 0 : 0), w + 1, w + 1, i % 2 ? 'A' : 'B');
      }
      var h = segs[segs.length - 1], hx = h[0] - 1, hy = h[1] + f;
      g.rect(hx - P(4, 5), hy - P(3, 4), P(7, 9), P(5, 6), 'A', { line: true });
      g.rect(hx - P(4, 5), hy - P(3, 4), P(7, 9), 1, 'B');
      g.px(hx - P(3, 3), hy - 1, 9); g.px(hx - P(2, 2), hy - 1, 8);
      // forked tongue
      g.line(hx - P(5, 6), hy + 1, hx - P(7, 9), hy + 1, 9); g.px(hx - P(8, 10), hy, 9); g.px(hx - P(8, 10), hy + 2, 9);
      if (s === 1) { g.rect(hx - 1, hy - 6, 2, 2, 'B'); g.rect(hx + 2, hy - 6, 2, 2, 'B'); }
    } else {
      // ouroboros: ring of blocks eating its tail
      for (i = 0; i < 16; i++) {
        var a = Math.PI * 0.95 + i * (Math.PI * 1.85 / 16) + f * 0.06;
        var x = 16 + Math.cos(a) * 10, y = 17 + Math.sin(a) * 10;
        g.rect(Math.round(x) - 2, Math.round(y) - 2, 4, 4, i % 2 ? 'A' : 'B');
      }
      g.ell(16, 17, 6, 6, 0); // keep hole
      // head at the left eating tail tip
      g.rect(2, 10, 9, 8, 'A', { line: true });
      g.rect(2, 10, 9, 2, 'B');
      g.px(4, 13, 9); g.px(5, 13, 8);
      g.rect(3, 16, 4, 2, 11); g.px(3, 16, 10); g.px(5, 17, 10);
      // horns
      g.tri(8, 10, 10, 10, 12, 4, 'B', { line: true }); g.tri(4, 10, 6, 10, 5, 5, 'B', { line: true });
      g.px(12 - f, 3, 9);
    }
  };

  // ====== VOID 8  PINGBAT / ECHOBAT / NOCTIVOX — speaker-eared bat
  R[30] = function (g, s, f) {
    var P = pick(s);
    g.oy = f;
    var cx = 16, cy = P(19, 17, 16), br = P(4, 5, 6);
    var ww = P(9, 13, 15), flap = f ? 3 : -1;
    // wings (front view), scalloped
    [-1, 1].forEach(function (side) {
      var pts = [[cx + side * 2, cy - 2], [cx + side * ww, cy - P(5, 7, 9) + flap], [cx + side * (ww + 1), cy + 2 + flap]];
      var sc = P(2, 3, 3);
      for (var i = 1; i <= sc; i++) pts.push([cx + side * (ww - i * (ww - 2) / sc), cy + (i % 2 ? 2 : 5) + flap * (1 - i / sc)]);
      g.poly(pts, 'A', { dark: true });
      g.line(cx + side * 2, cy - 2, cx + side * ww, cy - P(5, 7, 9) + flap, 3);
    });
    g.ell(cx, cy, br, br + 1, 'A');
    g.ell(cx, cy + 2, br - 2, br - 2, 'A', { light: true });
    // speaker ears
    [-1, 1].forEach(function (side) {
      var ex = cx + side * P(3, 4, 5), ey = cy - br - P(2, 3, 3);
      g.ell(ex, ey, P(2, 2.5, 3), P(2, 2.5, 3), 'B', { line: 'all' });
      g.ell(ex, ey, 1, 1, 11); if (s > 0) g.px(ex - 0.5, ey - 0.5, 7);
    });
    // eyes & fangs
    g.px(cx - 2, cy - 1, 9); g.px(cx + 1, cy - 1, 9);
    g.px(cx - 1, cy + 2, 10); g.px(cx, cy + 2, 10);
    // sonar ping arcs
    if (s > 0) { g.line(cx - 2, cy - br - 6 - f, cx + 1, cy - br - 6 - f, 8); }
    if (s === 2) { g.line(cx - 4, cy - br - 8 - f, cx + 3, cy - br - 8 - f, 9); g.rect(cx - 2, cy + br, 3, 2, 'B'); }
    // feet
    g.px(cx - 2, cy + br + 1, 10); g.px(cx + 1, cy + br + 1, 10);
    g.oy = 0;
  };

  // ====== VOID 9  VOXEL / VOXBRUTE / POLYGOD — blocky cube brute
  R[31] = function (g, s, f) {
    var P = pick(s);
    function cube(x, y, w, h, c) {
      g.rect(x, y, w, h, c || 'A');
      g.line(x, y, x + w - 1, y, 6); g.line(x, y, x, y + h - 1, 5);
    }
    var cx = 16;
    if (s === 0) {
      g.oy = f;
      cube(10, 17, 12, 12);
      g.rect(12, 21, 3, 3, 10); g.rect(17, 21, 3, 3, 10); g.px(13, 22, 11); g.px(18, 22, 11);
      g.line(13, 26, 18, 26, 11);
      cube(14, 12, 4, 4, 'B');
      g.oy = 0;
    } else {
      var big = s === 2;
      // legs
      cube(cx - P(0, 6, 8), P(0, 24, 23), P(0, 4, 5), P(0, 6, 7));
      cube(cx + P(0, 2, 3), P(0, 24, 23), P(0, 4, 5), P(0, 6, 7));
      g.oy = f;
      // torso
      cube(cx - P(0, 7, 9), P(0, 13, 11), P(0, 14, 18), P(0, 11, 12));
      // core
      g.rect(cx - 2, P(0, 17, 15), 4, 3, 9); g.px(cx - 1, P(0, 18, 16), 13);
      // head
      cube(cx - P(0, 4, 4), P(0, 6, 3), P(0, 8, 8), P(0, 7, 7));
      g.rect(cx - 3, P(0, 9, 6), 2, 2, 10); g.rect(cx + 1, P(0, 9, 6), 2, 2, 10);
      g.px(cx - 3, P(0, 10, 7), 11); g.px(cx + 1, P(0, 10, 7), 11);
      // fists: floating cubes (detached for s2)
      var gap = big ? 2 : 0;
      cube(cx - P(0, 11, 14) - gap, P(0, 15, 13) + f, P(0, 4, 5), P(0, 7, 8));
      cube(cx + P(0, 7, 9) + gap, P(0, 15, 13) - f, P(0, 4, 5), P(0, 7, 8));
      if (big) { // orbiting mini cubes
        cube(3, 4 + f, 3, 3, 'B'); cube(26, 6 - f, 3, 3, 'B'); cube(27, 26 + f, 2, 2, 'B');
      }
      g.oy = 0;
    }
  };

  // ====== VOID 10  GLIMP / HEXDEVIL / DAEMONROOT — imp → root daemon
  R[32] = function (g, s, f) {
    var P = pick(s);
    var cx = 16;
    var hy = P(17, 10, 7), hr = P(5, 5, 6), bw = P(7, 10, 14), bh = P(6, 10, 12);
    var by = hy + hr - 1, ly = by + bh - 1;
    // pitchfork tail
    g.line(cx + bw / 2 - 1, by + bh - 2, cx + bw / 2 + P(4, 6, 8), by + bh - P(6, 8, 10) + f, 6);
    var tx = cx + bw / 2 + P(4, 6, 8), ty = by + bh - P(6, 8, 10) + f;
    g.tri(tx - 2, ty, tx + 2, ty, tx, ty - 3, 'B');
    // legs (goat-ish)
    g.rect(cx - bw / 2 + 1, ly, P(2, 3, 4), 30 - ly, 'A', { dark: true });
    g.rect(cx + bw / 2 - P(3, 4, 5), ly, P(2, 3, 4), 30 - ly, 'A', { dark: true });
    g.rect(cx - bw / 2 + 1, 28, P(2, 3, 4), 2, 11); g.rect(cx + bw / 2 - P(3, 4, 5), 28, P(2, 3, 4), 2, 11);
    if (s === 2) { // roots
      g.line(cx - 6, 29, cx - 10, 30, 2); g.line(cx + 6, 29, cx + 11, 30, 2); g.line(cx - 3, 29, cx - 5, 31, 2);
    }
    g.oy = f;
    // wings (s1+)
    if (s > 0) {
      [-1, 1].forEach(function (side) {
        g.poly([[cx + side * 3, by + 2], [cx + side * P(0, 12, 15), by - P(0, 6, 9) + f], [cx + side * P(0, 13, 15), by + 4], [cx + side * P(0, 8, 10), by + 2], [cx + side * 4, by + 6]], 'A', { dark: true });
      });
    }
    g.ell(cx, by + bh / 2, bw / 2, bh / 2 + 0.5, 'A');
    g.ell(cx, by + bh / 2 + 1, bw / 2 - 2, bh / 2 - 1.5, 'B', { dark: true }); // belly
    if (s === 2) { for (var i = 0; i < 3; i++) g.line(cx - 4, by + 3 + i * 2, cx + 3, by + 3 + i * 2, 2); } // abs
    // arms
    g.limb(cx - bw / 2 + 1, by + 2, cx - bw / 2 - 2, by + bh - 2, P(1, 1.3, 1.8), 'A', { line: true });
    g.px(cx - bw / 2 - 3, by + bh - 1, 10); g.px(cx - bw / 2 - 1, by + bh - 1, 10);
    // head
    g.ell(cx, hy, hr, hr - 0.5, 'A', { line: true });
    // horns
    var hl = P(3, 5, 7);
    g.poly([[cx - hr + 1, hy - 2], [cx - hr - 2, hy - hr - hl + 2], [cx - hr + 3, hy - hr + 1]], 'B', { line: true });
    g.poly([[cx + hr - 1, hy - 2], [cx + hr + 2, hy - hr - hl + 2], [cx + hr - 3, hy - hr + 1]], 'B', { line: true });
    if (s === 2) { g.poly([[cx - 1, hy - hr + 1], [cx, hy - hr - 4], [cx + 1, hy - hr + 1]], 'B', { line: true }); }
    // face
    g.px(cx - 3, hy - 1, 9); g.px(cx - 2, hy - 1, 9); g.px(cx + 1, hy - 1, 9); g.px(cx + 2, hy - 1, 9);
    g.px(cx - 3, hy - 2, 11); g.px(cx + 2, hy - 2, 11);
    g.line(cx - 3, hy + 2, cx + 2, hy + 2, 11);
    g.px(cx - 3, hy + 1, 11); g.px(cx + 2, hy + 1, 11);
    g.px(cx - 2, hy + 3, 10); g.px(cx + 1, hy + 3, 10);
    // ears
    g.tri(cx - hr, hy, cx - hr - 3, hy - 2, cx - hr, hy + 2, 'A');
    g.tri(cx + hr - 1, hy, cx + hr + 2, hy - 2, cx + hr - 1, hy + 2, 'A');
    g.oy = 0;
  };

  art._gridGet = function (g, x, y) { return g.get(x + g.ox, y + g.oy); };

  // ====== #99 SCRAPWIRE — faithful 32x32 downscale of art/ref/scrapwire.png
  // own fixed palette; chars map to colours below. Floating head with goatee spike.
  var SCRAP = [
    '..........aa..........bb........',
    '.........aa............bc.......',
    '.........a.............cc.......',
    '.........aa...........bc........',
    '..........aa.........cc.........',
    '...f.......ag...dee..c.....f....',
    '...f......iiiiiiiiiiiiii...f....',
    '..........ijjkkjiiiiiiii........',
    '...iiiiiiijjjjkkmijnnnnniiiiii..',
    '..jjjiiiiijjiiiiionpqqqnniiijjj.',
    '...iisssssjrrrrrriorrrrrnissssi.',
    '..........uvvvvvuiwwwwwwww......',
    '..........uvvzzvuioxxxxxxyq.....',
    '..........uvvzzvuijxxAAxxyq.....',
    '..........uvvvvvuioxxxxxxy......',
    '..........uuuuuuuijyyyyyyy......',
    '..........ijkiiiiiiiBnnBnn......',
    '..........iimiiiiiiiBnECnn......',
    '..........iiDmmiiiiiBEnqpi......',
    '...........iiiiFFFFFFFnni.......',
    '...........iiFGGFFFFGGFi........',
    '...........iiFFFFFFFFFFi........',
    '...........iiFFFGGGGFFFi........',
    '............iFFFFFFFFFi.........',
    '.............HHHIIIIHHH.........',
    '.............hyyJKKJyyh.........',
    '.............ihhhhhhhhi.........',
    '...............FFFFFF...........',
    '................iiii............',
    '................iiii............',
    '.................ii.............',
    '.................i..............'
  ];
  var SCRAP_COL = {
    a: '#b9b39a', b: '#dbe6e8', c: '#8e9a9c', d: '#111111', e: '#d11a2a', f: '#d9ffe4', g: '#7c7660', h: '#4a5456',
    i: '#2b322e', j: '#46514a', k: '#4c6654', l: '#51785c', m: '#344a3b', n: '#161b1d', o: '#5d6a62', p: '#e3edef',
    q: '#9aa6a8', r: '#0d100e', s: '#1a1f1c', t: '#151a17', u: '#3f654a', v: '#7cfe9f', w: '#aeb9bb', x: '#fe3344',
    y: '#6f7c7e', z: '#20432a', A: '#420f12', B: '#b3121f', C: '#ff3344', D: '#3c6046', E: '#7a0c15', F: '#38423c',
    G: '#0a0c0b', H: '#c4cfd1', I: '#c9c1c5', J: '#7b7579', K: '#a06269'
  };
  // special: all-chrome face (organic greens -> steel), green eye stays
  var SCRAP_ALT = { i: '#5a646a', j: '#7c888e', k: '#8a969c', m: '#6a767c', F: '#646e74', a: '#c8d2d6', g: '#8a9498', u: '#3a464c', D: '#7c888e', s: '#3a4246' };


  // ==========================================================================================
  // ROSTER 150 — ids 100-149 (see CONCEPTS.md). Recipes for the new species.
  function pick2(s) { return function (a, b) { return s ? b : a; }; }
  var R2 = [], RS = [];

  // ---- 100/101 SCUTTLEBOLT / CRABSCRAPPER — hubcap crab (front view)
  R2[0] = function (g, s, f) {
    var P = pick2(s), cx = 16, by = P(23, 21), rx = P(6, 9), ry = P(3.5, 5);
    for (var i = 0; i < 3; i++) [-1, 1].forEach(function (sd) {
      var kx = cx + sd * (rx + 1 + i * 1.5), ky = by - 1 + i;
      g.line(cx + sd * (rx - 3 - i), by + 1, kx, ky, i % 2 ? 2 : 3); g.line(kx, ky, kx + sd * 2, 29, i % 2 ? 2 : 3);
    });
    g.oy = f;
    // arms + claws (left claw is the big vice for stage 2)
    var lcx = cx - rx - P(2, 3), lcy = by - P(6, 9), lr = P(2.6, 4.6);
    var rcx = cx + rx + P(2, 2), rcy = by - P(6, 6) + f, rr = P(2.6, 3);
    g.limb(cx - rx + 2, by - 1, lcx + 1, lcy + 1, 1, 'A');
    g.limb(cx + rx - 2, by - 1, rcx - 1, rcy + 1, 1, 'A');
    [[lcx, lcy, lr, -1], [rcx, rcy, rr, 1]].forEach(function (c) {
      g.ell(c[0], c[1], c[2], c[2], 'B', { line: true });
      g.tri(c[0], c[1], c[0] - c[2] - 1, c[1] - c[2] * 0.6 - (f ? 1 : 0), c[0] + c[2] + 1, c[1] - c[2] * 0.6 - (f ? 1 : 0), 0); // pincer gap
      g.px(c[0] - 1, c[1] - 1, 7);
    });
    if (s) { g.rect(lcx - 2, lcy + 2, 5, 2, 5); g.px(lcx, lcy + 3, 10); } // vice screw
    g.ell(cx, by, rx, ry, 'A');
    if (!s) { // hubcap shell
      g.ell(cx, by - 0.5, rx * 0.6, ry * 0.7, 'A', { light: true, line: 'all' });
      g.px(cx - 0.5, by - 0.5, 11); g.px(cx - 3, by - 1, 10); g.px(cx + 2, by - 1, 10);
    } else { // car-door shell
      g.rect(cx - rx + 1, by - ry - 2, rx * 2 - 2, 6, 'B');
      g.rect(cx - rx + 3, by - ry - 1, rx - 1, 3, 11); g.px(cx - rx + 4, by - ry - 1, 9);
      g.rect(cx + 2, by - ry + 1, 3, 1, 10);
      g.line(cx - rx + 2, by - ry + 4, cx + rx - 3, by - ry + 4, 5);
    }
    // eye stalks
    g.line(cx - 2, by - ry - P(0, 2), cx - 3, by - ry - P(3, 5), 2); g.line(cx + 1, by - ry - P(0, 2), cx + 2, by - ry - P(3, 5), 2);
    g.px(cx - 3, by - ry - P(4, 6), 9); g.px(cx + 2, by - ry - P(4, 6), 9);
    g.line(cx - 2, by + ry - 1, cx + 1, by + ry - 1, 11);
    if (f) g.px(cx + 3, by + ry - 3, 10); // bubble
    g.oy = 0;
  };

  // ---- 102/103 RUSTLUG / SHELLTANK — oil-drum snail (side, faces left)
  R2[1] = function (g, s, f) {
    var P = pick2(s), x0 = P(7, 3);
    // slug foot
    g.ell(16 + P(0, 1), 27, P(9, 13), P(2.5, 3), 'B');
    g.ell(16 + P(0, 1), 28, P(8, 12), 1.2, 'B', { dark: true });
    // head + eye stalks
    g.limb(x0 + 4, 26, x0 + 1, P(22, 20) + f, P(2, 2.6), 'B');
    g.line(x0, P(21, 19) + f, x0 - 2, P(16, 13) + f, 6); g.line(x0 + 2, P(21, 19) + f, x0 + 2, P(16, 13) + f, 6);
    g.px(x0 - 2, P(15, 12) + f, 9); g.px(x0 + 2, P(15, 12) + f, 9); g.px(x0 - 2, P(16, 13) + f, 11); g.px(x0 + 2, P(16, 13) + f, 11);
    g.line(x0 - 1, P(23, 21) + f, x0, P(23, 21) + f, 11);
    if (!s) { // upright oil drum
      g.rect(14, 13, 10, 13, 'A');
      g.rect(14, 16, 10, 1, 2); g.rect(14, 22, 10, 1, 2);
      g.rect(17, 18, 4, 3, 9); g.px(18, 19, 11);
      g.rect(15, 12, 8, 1, 'A', { light: true });
      g.px(23, 26 + f, 11); // oil drip
    } else { // tank shell
      g.rect(10, 13, 18, 11, 'A');
      g.rect(10, 16, 18, 1, 2); g.rect(10, 21, 18, 1, 2);
      g.rect(14, 8, 9, 6, 'A', { line: true }); // turret
      g.limb(14, 10, 6 - f, 8, 1.1, 'A', { line: true }); // cannon
      g.rect(5 - f, 7, 2, 3, 11);
      g.rect(18, 17, 5, 3, 9); g.px(19, 18, 11); g.px(21, 18, 11);
      for (var x = 11; x < 27; x += 3) g.px(x, 23, 10); // rivets
      g.px(26, 26 + f, 11); g.px(24, 28, 11);
      if (f) { g.px(3, 6, 10); g.px(2, 7, 10); } // muzzle smoke
    }
  };

  // ---- 104/105 HEXSTING / CURSEPION — glyph scorpion (side, faces left)
  R2[2] = function (g, s, f) {
    var P = pick2(s), by = P(25, 23), cx = P(17, 17);
    // legs
    for (var i = 0; i < 4; i++) { var lx = cx - 3 + i * P(2, 3); g.line(lx, by, lx - 1 + (i % 2), 29, i % 2 ? 2 : 3); g.line(lx - 1 + (i % 2), 29, lx - 2 + (i % 2) * 2, 29, 2); }
    g.oy = f;
    // tail arc up and over
    var n = P(6, 8), pts = [];
    for (i = 0; i <= n; i++) { var a = Math.PI * (1 - i / n * 1.15); pts.push([cx + P(6, 8) + Math.cos(a) * -P(4, 6), by - 1 - Math.sin(a) * P(9, 14)]); }
    pts.forEach(function (p, j) { var r = P(2, 2.8) * (1 - j / (n + 3)); g.ell(p[0], p[1], r + 0.4, r + 0.4, j % 2 ? 'A' : 'B'); });
    var tip = pts[n];
    g.tri(tip[0] - 1, tip[1] - 1, tip[0] + 2, tip[1], tip[0] - 2, tip[1] + 4, 'B', { line: true });
    g.px(tip[0] - 1, tip[1] + 3, 9); g.px(tip[0], tip[1], 8);
    // body segments
    g.ell(cx, by, P(6, 8), P(3, 4), 'A');
    for (i = 0; i < 3; i++) g.line(cx - 3 + i * 3, by - P(3, 4) + 1, cx - 3 + i * 3, by + 1, 2);
    if (s) { g.rect(cx - 4, by - 5, 3, 2, 'B', { line: 'all' }); g.rect(cx + 1, by - 5, 3, 2, 'B', { line: 'all' }); g.px(cx - 3, by - 5, 9); g.px(cx + 2, by - 5, 9); }
    // head + claws
    var hx = cx - P(6, 8);
    g.ell(hx, by, P(3, 4), P(2.5, 3), 'A', { line: true });
    g.px(hx - 1, by - 1, 9); g.px(hx + 1, by - 1, 9);
    g.limb(hx - 1, by + 1, hx - P(4, 6), by - P(2, 3), 1, 'A');
    g.ell(hx - P(5, 7), by - P(3, 4), P(2, 3), P(1.6, 2.2), 'B', { line: true });
    g.px(hx - P(7, 10), by - P(3, 4), 0); g.px(hx - P(7, 10) + 1, by - P(3, 4), 0);
    g.oy = 0;
  };

  // ---- 106/107 ROOMBUG / ROOMBEAST — possessed robot vacuum
  R2[3] = function (g, s, f) {
    var P = pick2(s), cx = 16, by = P(24, 22), rx = P(9, 12), ry = P(4, 5);
    if (s) { // saw wheels
      [-1, 1].forEach(function (sd) {
        var wx = cx + sd * (rx - 3), wy = by + ry + 1;
        g.ell(wx, wy, 3, 3, 'B'); g.px(wx - 0.5, wy - 0.5, 11);
        for (var i = 0; i < 8; i++) { var a = i * Math.PI / 4 + f * 0.4; g.px(Math.round(wx + Math.cos(a) * 3.6 - 0.5), Math.round(wy + Math.sin(a) * 3.6 - 0.5), 6); }
      });
    }
    // side brushes spinning
    var ba = f ? 0.6 : 0;
    g.line(cx - rx + 1, by + 2, cx - rx - 3, by + 2 + Math.round(Math.sin(ba) * 3), 11);
    g.oy = f && !s ? 0 : 0;
    g.ell(cx, by + 2, rx, ry, 'B'); // dark skirt
    g.ell(cx, by, rx, ry, 'A');
    g.ell(cx, by - 0.5, rx * 0.5, ry * 0.45, 'A', { light: true, line: 'all' });
    if (!s) {
      g.eye(cx - 3, by + 1, 'big'); g.eye(cx + 1, by + 1, 'big');
      g.px(cx + 5, by - 2, 9); // power LED
      g.px(cx - rx - 2, by + 4 - f, 10); // dust bunny
    } else {
      g.rect(cx - 5, by + 1, 10, 2, 11); g.rect(cx - 4, by + 1, 3, 1, 9); g.rect(cx + 1, by + 1, 3, 1, 9); // mean visor
      for (var i = 0; i < 5; i++) g.tri(cx - rx + 3 + i * 4.5, by - ry + 2, cx - rx + 4.5 + i * 4.5, by - ry - 2 - (i % 2) * 2, cx - rx + 6 + i * 4.5, by - ry + 2, 'B');
      g.px(cx + 6, by - 2, 9); g.px(cx - 7, by - 2, 8);
      g.line(cx - 5, by + 4, cx + 4, by + 4, 10); // teeth bumper
    }
  };

  // ---- 108/109 SNOTLING / BOOGRE
  R2[4] = function (g, s, f) {
    var P = pick2(s);
    if (!s) {
      g.oy = f;
      g.ell(16, 23, 7, 6, 'A');
      g.tri(12, 20, 20, 20, 17, 11, 'A');
      g.rect(9, 28, 14, 1, 'A', { light: true });
      g.line(11, 21, 13, 22, 11); g.line(17, 22, 19, 21, 11); // sleepy eyes
      g.px(12, 22, 9); g.px(18, 22, 9);
      g.ell(15.5, 24, 1.6, 1.3, 'B'); // red nose
      g.rect(15, 25, 1, 2 + f * 2, 'A', { light: true }); // drip
      g.line(14, 27, 17, 27, 11);
      g.oy = 0;
    } else {
      // legs
      g.rect(10, 25, 4, 5, 'A', { dark: true }); g.rect(18, 25, 4, 5, 'A', { dark: true });
      g.oy = f;
      g.ell(16, 19, 10, 9, 'A'); // big body
      g.ell(16, 22, 6, 5, 'B', { light: true }); // belly
      g.px(16, 22, 5);
      // arms dragging
      g.limb(7, 14, 4, 26, 2, 'A', { line: true }); g.limb(25, 14, 27, 26, 2, 'A', { line: true });
      g.ell(4, 27, 2.5, 2, 'A', { light: true, line: true }); g.ell(27, 27, 2.5, 2, 'A', { light: true, line: true });
      // head sunk in shoulders
      g.ell(16, 9, 6, 5, 'A', { line: true });
      g.tri(11, 6, 12, 1, 14, 5, 'B'); g.tri(18, 5, 20, 1, 21, 6, 'B'); // horns
      g.px(13, 8, 9); g.px(18, 8, 9); g.line(12, 7, 14, 8, 11); g.line(17, 8, 19, 7, 11);
      g.ell(15.5, 11, 2.2, 1.6, 'B'); // nose
      g.rect(15, 12, 1, 3 + f * 2, 'A', { light: true }); g.px(16, 12, 4);
      g.line(13, 13, 14, 13, 11); g.px(13, 14, 10); g.px(18, 14, 10); g.line(17, 13, 19, 13, 11);
      g.oy = 0;
    }
  };

  // ---- 110/111 MANTOID / SCYTHEMANTIS (side, faces left)
  R2[5] = function (g, s, f) {
    var P = pick2(s), by = P(23, 21);
    // legs
    g.line(16, by + 1, 14, 29, 2); g.line(19, by + 1, 21, 29, 2); g.line(22, by, 26, 29, 2);
    g.oy = f;
    if (s) g.poly([[17, by - 4], [30, by - 6 + f], [28, by + 1]], 'B', { light: true }); // folded wing
    g.ell(P(22, 23), by + 1, P(6, 8), P(2.5, 3), 'A'); // abdomen
    for (var i = 0; i < 3; i++) g.line(P(20, 21) + i * 3, by - 1, P(20, 21) + i * 3, by + 3, 2);
    g.limb(16, by, P(13, 12), P(16, 11), P(1.6, 2), 'A'); // thorax
    var hx = P(11, 10), hy = P(14, 9);
    if (!s) { g.tri(hx - 4, hy, hx + 3, hy - 2, hx + 1, hy + 3, 'A', { line: true }); g.px(hx - 1, hy - 1, 9); g.px(hx + 1, hy - 1, 9); }
    else { g.ell(hx, hy, 3.5, 3, 10, { line: true }); g.tri(hx - 4, hy, hx, hy + 2, hx - 1, hy + 4, 10); g.rect(hx - 2, hy - 1, 2, 2, 11); g.rect(hx + 1, hy - 1, 2, 2, 11); g.px(hx - 1, hy, 9); g.px(hx + 2, hy, 9); }
    g.line(hx, hy - 2, hx + 3, hy - P(6, 7), 2); g.line(hx - 1, hy - 2, hx - 4, hy - P(6, 7), 2); // antennae
    // scythe arms (raised, folded)
    var sx = P(13, 12), sy = P(18, 14);
    g.limb(sx, sy, sx - P(4, 5), sy - P(2, 3) - f, 1, 'A', { line: true });
    g.poly([[sx - P(4, 5), sy - P(3, 4) - f], [sx - P(8, 11), sy - P(4, 6) - f], [sx - P(9, 12), sy + P(1, 2) - f], [sx - P(6, 8), sy - P(1, 2) - f]], 'B', { line: true });
    if (s) { g.limb(sx + 2, sy + 1, sx - 2, sy + 1, 1, 'A', { line: true }); g.poly([[sx - 2, sy], [sx - 7, sy + 1], [sx - 7, sy + 6], [sx - 4, sy + 2]], 'B', { line: true }); }
    g.oy = 0;
  };

  // ---- 112/113 GULPOD / HYDRATRAP — carnivorous plant
  R2[6] = function (g, s, f) {
    var P = pick2(s), i;
    // leaves at the base
    g.poly([[16, 28], [P(6, 3), P(24, 22)], [P(9, 6), 29]], 'A', { dark: true });
    g.poly([[16, 28], [P(26, 29), P(24, 22)], [P(23, 26), 29]], 'A', { dark: true });
    g.rect(8, 28, 16, 2, 'A');
    if (!s) {
      g.oy = f;
      g.ell(16, 20, 5, 8, 'A'); // pitcher tube
      for (i = 0; i < 3; i++) g.line(13 + i * 3, 15, 13 + i * 3, 26, 2);
      g.ell(16, 13, 4.5, 2.5, 'B'); g.ell(16, 13, 3, 1.4, 11); // red mouth rim
      g.px(14, 12, 10); g.px(16, 12, 10); g.px(18, 12, 10); // teeth
      g.poly([[12, 12], [17, 6 - f], [21, 9 - f], [20, 12]], 'A', { line: true }); // lid
      g.eye(16, 8 - f, 'bigc');
      g.px(17, 26, 6); g.px(14, 23, 6);
      g.oy = 0;
    } else {
      // three stems + heads
      var heads = [[8, 10, -1], [16, 5, 0], [24, 11, 1]];
      heads.forEach(function (h, j) {
        g.limb(16, 27, h[0], h[1] + 4, 1, 'A', { dark: true });
      });
      heads.forEach(function (h, j) {
        var hx = h[0], hy = h[1] + ((j + f) % 2 ? 1 : 0), open = (j + f) % 2 ? 2 : 1;
        g.ell(hx, hy - open, 4, 2.4, 'A', { line: true });
        g.ell(hx, hy + open, 4, 2.4, 'A', { line: true });
        g.rect(hx - 3, hy - open + 1, 7, open * 2 - 1, 'B', { dark: true });
        for (var x = hx - 3; x <= hx + 3; x += 2) { g.px(x, hy - open + 1, 10); g.px(x + 1, hy + open - 1, 10); }
        g.px(hx - 1, hy - open - 2, 9);
      });
    }
  };

  // ---- 114/115 GILLBERT / AXOLOTLORD (side, faces left)
  R2[7] = function (g, s, f) {
    var P = pick2(s), by = P(24, 22);
    // tail fin
    g.poly([[P(20, 22), by - 1], [31, by - P(3, 5) + f], [31, by + 1 + f], [P(20, 22), by + 2]], 'A', { light: true });
    g.rect(P(17, 18), by + 2, 2, 30 - by - 2, 'A', { dark: true });
    g.oy = f;
    g.ell(P(17, 18), by, P(7, 9), P(3, 4), 'A');
    // spots
    g.px(P(18, 19), by - 2, 5); g.px(P(21, 23), by - 1, 5); if (s) g.px(17, by + 1, 5);
    g.oy = 0;
    g.rect(P(12, 11), by + 2, 2, 30 - by - 2, 'A', { line: true }); g.rect(P(20, 22), by + 2, 2, 30 - by - 2, 'A', { line: true });
    g.oy = f;
    var hx = P(9, 8), hy = by - P(2, 3), hr = P(4.5, 6);
    // gill frills behind head
    var nf = P(3, 6);
    for (var i = 0; i < nf; i++) {
      var a = -Math.PI * 0.75 + i * (Math.PI * 0.9 / (nf - 1)), L = hr + 2 + (i % 2);
      var x1 = hx + 2 + Math.cos(a) * L, y1 = hy + Math.sin(a) * L * 0.9 - (f && i % 2 ? 1 : 0);
      g.limb(hx + 2, hy, x1, y1, 0.8, 'B'); g.px(x1, y1, 7); g.px(x1 - 1, y1 + 1, 6);
    }
    g.ell(hx, hy, hr, hr - 1, 'A', { line: true });
    g.px(hx - 2, hy - 1, 11); g.px(hx + 1, hy - 1, 11); if (s) { g.px(hx - 2, hy - 2, 11); g.px(hx + 1, hy - 2, 11); }
    g.line(hx - hr + 1, hy + 1, hx + 1, hy + 2, 11); // grin
    g.px(hx - hr + 1, hy, 11);
    if (s) { g.px(hx - 0.5, hy - hr + 1, 9); g.px(hx - 0.5, hy - hr + 2, 8); } // third eye
    g.oy = 0;
  };

  // ---- 116/117 CURSORLING / CLICKREEP — living mouse pointer → crawling glove hand
  R2[8] = function (g, s, f) {
    if (!s) {
      g.oy = f;
      g.poly([[10, 5], [10, 25], [15, 20.5], [19, 28], [22.5, 26.5], [18.5, 19], [25, 19]], 'A');
      g.line(11, 7, 11, 22, 4);
      g.px(12, 13, 11); g.px(15, 14, 11); g.px(12, 12, 9); // eyes
      g.line(12, 17, 14, 17, 11);
      g.oy = 0;
      if (f) { g.ell(23, 27, 4, 1.5, 8, { flat: true }); g.ell(23, 27, 2.6, 0.6, 0); } // click ripple
    } else {
      // fingers as legs
      var tips = [[5, 29], [10, 29], [22, 29], [27, 29]];
      g.oy = f;
      g.ell(16, 16, 9, 7, 'A'); // palm (back of glove)
      g.oy = 0;
      tips.forEach(function (t, i) { var k = (i + f) % 2; g.limb(9 + i * 4.5, 18 + f, t[0], t[1] - 1 - k, 2, 'A', { line: true }); g.px(t[0], t[1] - 2 - k, 10); });
      g.oy = f;
      g.limb(24, 13, 29, 8, 2, 'A', { line: true }); // thumb
      // eye in the palm
      g.ell(16, 15, 4, 3, 10, { flat: true }); g.ell(15.5, 15, 2, 2, 'C'); g.px(15, 15, 11); g.px(14, 14, 13);
      g.line(12, 12, 20, 12, 2);
      // cuff
      g.rect(5, 9, 6, 8, 'B', { line: true }); g.px(7, 11, 9); g.px(7, 14, 9);
      // three seams
      g.line(11, 20, 21, 20, 2);
      g.oy = 0;
    }
  };

  // ---- 118/119 MASKLET / NOHFACE — floating theatre mask
  R2[9] = function (g, s, f) {
    var P = pick2(s);
    g.oy = f;
    var cx = 16, cy = P(15, 12), rx = P(7, 9), ry = P(8, 10);
    if (s) { // shadow tendrils + second crying mask behind
      for (var i = 0; i < 4; i++) { var x0 = cx - 6 + i * 4; g.limb(x0, cy + 6, x0 + ((i + f) % 2 ? 2 : -2), 29, 1.2 - i * 0.05, 'B'); }
      g.ell(cx + 7, cy - 3, 6, 7, 'A', { dark: true });
      g.rect(cx + 4, cy - 5, 2, 2, 11); g.rect(cx + 9, cy - 5, 2, 2, 11);
      g.line(cx + 5, cy + 1, cx + 9, cy + 1, 11); g.px(cx + 4, cy + 2, 11); g.px(cx + 10, cy + 2, 11); // frown
    }
    g.ell(cx, cy, rx, ry, 'A', { line: true });
    g.tri(cx - 3, cy + ry - 2, cx + 3, cy + ry - 2, cx, cy + ry + 2, 'A');
    // eye holes (angled)
    g.poly([[cx - 6, cy - 3], [cx - 2, cy - 2], [cx - 2, cy], [cx - 6, cy - 1]], 11);
    g.poly([[cx + 6, cy - 3], [cx + 2, cy - 2], [cx + 2, cy], [cx + 6, cy - 1]], 11);
    g.px(cx - 4, cy - 2, 9); g.px(cx + 3, cy - 2, 9);
    // grin
    g.poly([[cx - 5, cy + 3], [cx + 5, cy + 3], [cx + 3, cy + 6], [cx - 3, cy + 6]], 11);
    g.line(cx - 4, cy + 3, cx + 4, cy + 3, 10);
    // crack + tear
    g.line(cx + 1, cy - ry + 1, cx - 1, cy - 4, 2); g.line(cx - 1, cy - 4, cx + 1, cy - 2, 2);
    g.px(cx - 4, cy + 1 + f, 8); if (s) g.px(cx - 4, cy + 2 + f * 2, 9);
    // static flecks
    g.px(cx - rx - 2, cy - 2 + f, 6); g.px(cx + rx + 1, cy + 3 - f, 6);
    g.oy = 0;
  };

  // ---- 120/121 INKLING / KRAKENCODE — void octopus
  R2[10] = function (g, s, f) {
    var P = pick2(s), cx = 16, cy = P(15, 11), rx = P(6, 9), ry = P(6, 8);
    var n = P(4, 8);
    for (var i = 0; i < n; i++) {
      var x0 = cx - rx + 2 + i * (rx * 2 - 4) / (n - 1), dir = x0 < cx ? -1 : 1, w = (i + f) % 2 ? 1 : -1;
      var mx = x0 + dir * 2 + w, my = cy + ry + P(3, 5), ex = x0 + dir * P(4, 6), ey = P(28, 28) - (i % 2) * 2;
      g.limb(x0, cy + ry - 2, mx, my, P(1.4, 1.6), 'A', { dark: i % 2 === 1 });
      g.limb(mx, my, ex, ey, P(1, 1.2), 'A', { dark: i % 2 === 1 });
      g.px(mx, my + 1, 6); g.px(ex - dir, ey - 1, 6);
      if (s && i % 2 === 0) g.rect(ex - 1, ey, 2, 2, 10); // plug tips
      if (s && i % 2 === 1) g.px(ex, ey + 1, 7);
    }
    g.oy = f;
    g.ell(cx, cy, rx, ry, 'A');
    g.ell(cx - 2, cy - ry * 0.45, rx * 0.35, ry * 0.25, 'A', { light: true });
    var ey2 = cy + P(2, 3);
    g.ell(cx - P(3, 4), ey2, P(1.8, 2.5), P(1.8, 2.5), 10, { flat: true }); g.ell(cx + P(3, 4), ey2, P(1.8, 2.5), P(1.8, 2.5), 10, { flat: true });
    g.rect(cx - P(4, 5), ey2 - 0.5, 2, P(1, 2), 11); g.rect(cx + P(2, 3), ey2 - 0.5, 2, P(1, 2), 11);
    if (s) { g.line(cx - 7, ey2 - 3, cx - 3, ey2 - 2, 11); g.line(cx + 7, ey2 - 3, cx + 3, ey2 - 2, 11); }
    g.px(cx + rx - 2, cy - 2, 6); g.px(cx - rx + 2, cy + 1, 6);
    g.oy = 0;
    if (f) { g.px(4, 26, 11); g.px(27, 24, 11); } // ink pixels
  };

  // ---- 122/123 HOPBIT / HARECORE — r1-orange glitch rabbit (side, faces left)
  R2[11] = function (g, s, f) {
    var P = pick2(s), by = P(24, 22), bx = P(18, 19);
    if (f) { // jump-cut ghost
      g.ell(bx + 4, by - 2, P(5, 7), P(4, 5), 8, { flat: true });
    }
    g.ell(bx + P(4, 6), by + 3, P(4, 5), 2.5, 'A', { dark: true }); // big hind foot
    g.ell(bx + P(5, 7), by - 1, P(2, 2.5), P(2, 2.5), 10); // cotton tail
    g.ell(bx, by, P(6, 8), P(4.5, 5.5), 'A');
    if (s) { g.rect(bx - 3, by - 5, 8, 3, 'B', { line: true }); g.rect(bx + 3, by + 1, 5, 3, 'B', { line: true }); g.px(bx, by - 4, 9); }
    g.rect(bx - P(4, 6), by + 3, 3, 30 - by - 3, 'A', { line: true });
    g.rect(bx + P(3, 4), 28, P(6, 7), 2, 'A');
    var hx = bx - P(6, 8), hy = by - P(4, 5);
    // ears
    g.limb(hx + 1, hy - 2, hx + P(3, 4), hy - P(10, 12), P(1.3, 1.6), 'A', { line: true });
    g.line(hx + 2, hy - 4, hx + P(3, 4), hy - P(9, 11), 4);
    if (!s) g.limb(hx - 1, hy - 2, hx - 2, hy - 9, 1.2, 'A', { dark: true });
    else { // scroll-wheel ear
      g.ell(hx - 3, hy - 7, 2.6, 3.6, 'B', { line: true });
      for (var y = hy - 10; y <= hy - 4; y += 2) g.line(hx - 4, y + f, hx - 2, y + f, 7);
    }
    g.ell(hx, hy, P(4, 5), P(3.5, 4), 'A', { line: true });
    g.px(hx - 1, hy - 1, 9); g.px(hx, hy - 1, 8); if (s) g.rect(hx - 3, hy - 2, 5, 1, 11);
    g.px(hx - P(4, 5), hy + 1, 12);
    g.px(hx - P(3, 4), hy + 2, 10);
  };

  // ======================= SINGLES =======================
  // 124 TOASTRON
  RS[0] = function (g, f) {
    // toast popping
    g.rect(10, 9 - f * 3, 5, 9, 'B', { line: 'all' }); g.rect(17, 10 - f * 2, 5, 8, 'B', { line: 'all' });
    g.rect(11, 9 - f * 3, 3, 1, 'B', { light: true }); g.px(12, 11 - f * 3, 5); g.px(19, 13 - f * 2, 5);
    g.rect(7, 15, 18, 12, 'A');
    g.rect(7, 15, 18, 1, 'A', { light: true });
    g.rect(9, 15, 7, 1, 8); g.rect(16, 15, 7, 1, 8); // glowing slots
    g.rect(7, 23, 18, 1, 2);
    // face
    g.line(10, 18, 12, 19, 11); g.line(16, 19, 18, 18, 11);
    g.px(11, 20, 9); g.px(17, 20, 9);
    g.rect(12, 21, 4, 1, 11); g.px(13, 21, 9);
    g.rect(25, 17, 2, 5, 'A', { line: true }); g.rect(26, 19 - f, 3, 2, 12); // lever
    g.rect(8, 27, 3, 2, 11); g.rect(21, 27, 3, 2, 11); // feet
    if (f) { g.px(6, 13, 8); g.px(26, 12, 8); }
  };
  // 125 COINGOBBLER — piggy bank (side, faces left)
  RS[1] = function (g, f) {
    legs4(g, [20, 14], 24, 3, 'A', { dark: true });
    g.line(25, 19, 28, 17 - f, 2); g.px(28, 16 - f, 2); // curly tail
    g.oy = f;
    g.ell(17, 20, 9, 6, 'A');
    g.ell(20, 22, 3, 2, 'B'); g.px(13, 23, 6); // rust patches
    g.rect(16, 13, 5, 1, 11); g.rect(17, 11 + f, 3, 2, 9); g.px(18, 11 + f, 13); // coin slot + coin
    g.oy = 0;
    g.rect(11, 24, 3, 6, 'A', { line: true }); g.rect(18, 24, 3, 6, 'A', { line: true });
    g.oy = f;
    g.rect(4, 18, 5, 4, 'A', { line: true, light: true }); g.px(5, 19, 11); g.px(7, 19, 11); // snout
    g.tri(11, 14, 12, 10, 15, 14, 'A'); // ear
    g.eye(9, 16, 'angry');
    g.line(6, 23, 9, 23, 11); g.px(7, 24, 9); // spat coin
    g.oy = 0;
  };
  // 126 SKULLDOZER (side, faces left)
  RS[2] = function (g, f) {
    // treads
    g.rect(8, 23, 22, 7, 'B'); for (var x = 10; x < 29; x += 5) g.ell(x + 0.5, 26.5, 2, 2, 'A', { dark: true, line: 'all' });
    for (x = 8 + f; x < 30; x += 2) g.px(x, 23, 7);
    // cab + body
    g.rect(13, 12, 16, 11, 'A');
    g.rect(18, 4, 10, 9, 'A', { line: true }); g.rect(20, 6, 6, 5, 11); g.px(22, 8, 9); g.px(24, 8, 9);
    g.rect(13, 17, 16, 2, 'B');
    // exhaust + smoke
    g.rect(15, 6, 2, 6, 'B', { line: true }); g.px(15 + f, 4, 6); g.px(16 - f, 2, 5);
    // blade with teeth
    g.poly([[1, 9], [7, 8], [8, 29], [1, 29], [3, 19]], 'A', { dark: true });
    for (var y = 11; y < 29; y += 3) g.px(1, y, 10);
    g.limb(7, 20, 13, 18, 1, 'B');
    // skull grille
    g.ell(10.5, 16, 3.5, 3.5, 10); g.rect(9, 18, 4, 3, 10);
    g.px(9, 15, 11); g.px(12, 15, 11); g.px(9, 16, 9); g.px(12, 16, 9);
    g.px(10, 20, 11); g.px(11, 19, 11);
  };
  // 127 TICKTOCK — cuckoo clock gremlin
  RS[3] = function (g, f) {
    // pendulum tail
    var sw = f ? 3 : -3;
    g.line(16, 24, 16 + sw, 29, 6); g.ell(16 + sw, 29, 1.6, 1.6, 'B');
    g.rect(11, 25, 2, 4, 'A', { dark: true }); g.rect(19, 25, 2, 4, 'A', { dark: true });
    g.oy = f;
    g.rect(8, 10, 16, 16, 'A');
    g.tri(5, 11, 16, 2, 27, 11, 'A', { dark: true }); // roof
    g.line(6, 11, 26, 11, 2);
    // door + cuckoo tongue
    g.rect(14, 6, 4, 4, 11);
    if (f) { g.rect(10, 7, 5, 2, 12); g.px(10, 7, 9); }
    // eyes under roof
    g.px(11, 13, 9); g.px(20, 13, 9); g.line(10, 12, 12, 13, 11); g.line(19, 13, 21, 12, 11);
    // clock face
    g.ell(16, 19, 5, 5, 10, { flat: true }); g.ell(16, 19, 5, 5, 'B', { line: 'all' }); g.ell(16, 19, 4, 4, 10, { flat: true });
    g.line(16, 19, 16, 16, 11); g.line(16, 19, f ? 13 : 19, 19, 11);
    g.px(16, 15, 6); g.px(12, 19, 6); g.px(20, 19, 6); g.px(16, 23, 6);
    // arms
    g.limb(8, 17, 4, 21, 1, 'A', { line: true }); g.limb(24, 17, 28, 20, 1, 'A', { line: true });
    g.oy = 0;
  };
  // 128 ANCHORHEAD — empty diver suit
  RS[4] = function (g, f) {
    g.rect(9, 26, 6, 4, 11); g.rect(17, 26, 6, 4, 11); // boots
    g.rect(10, 21, 4, 5, 'A', { dark: true }); g.rect(18, 21, 4, 5, 'A', { dark: true });
    // anchor + chain
    g.line(25, 13, 26, 27, 2); g.line(23, 27, 29, 27, 2); g.px(22, 26, 2); g.px(30, 26, 2); g.line(24, 16, 28, 16, 2);
    g.oy = f;
    g.rect(8, 13, 16, 9, 'A', { dark: true }); // suit
    g.rect(8, 19, 16, 2, 'B', { dark: true });
    g.limb(8, 14, 5, 22, 2, 'A', { dark: true, line: true }); g.ell(5, 23, 2, 2, 'A', { line: true });
    g.limb(23, 14, 25, 13, 2, 'A', { dark: true, line: true });
    // helmet
    g.ell(16, 8, 7, 6.5, 'A', { line: true });
    g.ell(15, 8, 3.5, 3.5, 'B', { line: 'all' });
    g.px(14, 7, 9); g.px(16, 7, 9); g.px(15, 9, 8);
    g.px(10, 6, 10); g.px(21, 6, 10); g.px(10, 11, 10); g.px(21, 11, 10); // bolts
    g.rect(13, 14, 6, 1, 10);
    g.oy = 0;
    if (f) g.px(17, 0, 7); // bubble
  };
  // 129 BOINGBOT — spring with a tin head
  RS[5] = function (g, f) {
    g.ell(16, 28.5, 6, 1.5, 'A', { dark: true });
    var top = f ? 15 : 19, n = 5;
    for (var i = 0; i < n; i++) { var y = 28 - i * (28 - top) / n; g.ell(16 + (i % 2 ? 1 : -1), y, 5, 1.4, 'A', { line: 'all' }); }
    var hy = top - 6;
    g.rect(9, hy, 14, 9, 'B'); g.rect(9, hy, 14, 1, 'B', { light: true });
    g.ell(12.5, hy + 4, 2.4, 2.4, 10, { flat: true }); g.ell(19.5, hy + 4, 2.4, 2.4, 10, { flat: true });
    g.px(f ? 12 : 13, hy + (f ? 3 : 5), 11); g.px(f ? 20 : 19, hy + (f ? 5 : 3), 11); // googly
    g.line(13, hy + 7, 19, hy + 7, 11);
    g.line(16, hy, 17, hy - 3, 2); g.ell(17.5, hy - 4, 1.5, 1.5, 'C');
  };
  // 130 SENTRYX — tripod turret
  RS[6] = function (g, f) {
    g.line(16, 18, 7, 29, 2); g.line(16, 18, 25, 29, 2); g.line(17, 18, 17, 29, 3);
    g.oy = 0;
    // radar dish
    g.line(19, 8, 21, 4, 2);
    g.ell(f ? 20 : 22, 3, f ? 1.5 : 3.5, 2.5, 'A', { light: true });
    g.ell(17, 13, 9, 6, 'A');
    for (var i = 0; i < 4; i++) g.line(19 + i * 2, 8, 17 + i * 2, 18, 6); // hazard stripes
    g.limb(9, 13, 2, 13, 1.4, 'A', { line: true }); // barrel
    g.rect(1, 12, 2, 3, 11);
    g.ell(12, 13, 3.5, 3.5, 11); g.ell(12, 13, 2, 2, 'C'); g.px(11, 12, 13);
    if (f) { g.line(0, 13, 0, 13, 9); g.px(0, 14, 8); }
    g.rect(13, 18, 8, 2, 'B');
  };
  // 131 TRASHPANDA — raccoon with a bin-lid shield (faces left)
  RS[7] = function (g, f) {
    // ringed tail
    for (var i = 0; i < 4; i++) g.ell(25 + i * 1.3, 19 - i * 2 - f * (i > 1 ? 1 : 0), 2.4, 2, i % 2 ? 'B' : 'A');
    legs4(g, [21, 16], 24, 3, 'A', { dark: true });
    g.oy = f;
    g.ell(19, 21, 7, 5, 'A');
    g.oy = 0;
    g.rect(14, 25, 3, 5, 'A', { line: true }); g.rect(22, 25, 3, 5, 'A', { line: true });
    g.oy = f;
    g.tri(9, 11, 9, 7, 12, 10, 'A'); g.tri(14, 10, 16, 6, 17, 11, 'A');
    g.ell(12, 14, 5, 4.5, 'A', { line: true });
    g.rect(7, 13, 10, 2, 'B'); g.px(9, 13, 9); g.px(13, 13, 9); // bandit mask
    g.tri(7, 15, 11, 15, 4, 17, 'A', { light: true }); g.px(4, 17, 11);
    g.oy = 0;
    // bin lid
    g.ell(8, 22, 4, 6, 'A', { light: true, line: 'all' }); g.ell(8, 22, 2, 3.5, 'A', { line: 'all' });
    g.rect(7, 21, 2, 2, 'A', { dark: true });
    g.px(6, 26 + f, 9); g.px(10, 18, 8);
  };
  // 132 CORPSEBLOOM — fanged corpse flower (front)
  RS[8] = function (g, f) {
    g.poly([[16, 29], [5, 25], [9, 29]], 'B', { dark: true }); g.poly([[16, 29], [27, 25], [23, 29]], 'B', { dark: true });
    var cx = 16, cy = 16;
    for (var i = 0; i < 5; i++) {
      var a = -Math.PI / 2 + i * Math.PI * 2 / 5 + (f ? 0.06 : 0);
      g.ell(cx + Math.cos(a) * 8, cy + Math.sin(a) * 7.5, 5, 4.5, 'A');
      g.px(cx + Math.cos(a) * 9, cy + Math.sin(a) * 8.5, 10); g.px(cx + Math.cos(a) * 7 + 1, cy + Math.sin(a) * 6.5, 10);
    }
    g.ell(cx, cy, 6, 5.5, 'B');
    g.ell(cx, cy, 4, 3.5 + f * 0.5, 11);
    for (i = 0; i < 8; i++) { var b = i * Math.PI / 4; g.px(Math.round(cx + Math.cos(b) * 3.4 - 0.5), Math.round(cy + Math.sin(b) * 3 - 0.5), 10); }
    g.px(cx - 0.5, cy - 0.5, 9);
    // flies
    [[3, 4], [28, 7], [26, 2]].forEach(function (p, j) { g.px(p[0] + ((j + f) % 2), p[1] + ((j + f) % 2 ? 0 : 1), 11); });
  };
  // 133 WORMSOUP — can of worms
  RS[9] = function (g, f) {
    var w = [[11, 15, 8, 6], [16, 15, 17, 4], [20, 15, 24, 8]];
    w.forEach(function (q, j) {
      var sway = (j + f) % 2 ? 1 : -1;
      g.limb(q[0], q[1] + 2, q[0] + sway, (q[1] + q[3]) / 2, 1.4, 'B');
      g.limb(q[0] + sway, (q[1] + q[3]) / 2, q[2], q[3], 1.4, 'B');
      g.px(q[2] - 1, q[3] - 1, 11); g.px(q[2] + 1, q[3] - 1, 11);
      if (j === 1) g.px(q[2], q[3] + 1, 12);
    });
    g.ell(16, 16, 7, 2, 11); // open top
    g.rect(9, 16, 14, 13, 'A');
    g.rect(9, 20, 14, 5, 'C', { flat: true }); g.px(12, 22, 11); g.px(15, 22, 11); g.px(19, 21, 11); g.px(19, 23, 11);
    g.ell(16, 16, 7, 1.5, 'A', { light: true, line: 'all' }); g.ell(16, 16, 5, 0.8, 11);
    g.poly([[22, 15], [28, 9], [29, 11], [23, 16]], 'A', { light: true }); // lid hinged open
    g.px(10, 26, 2); g.px(11, 27, 2); // dent
  };
  // 134 CENTIPUKE
  RS[10] = function (g, f) {
    var n = 9, pts = [];
    for (var i = 0; i < n; i++) pts.push([27 - i * 2.4, 25 - Math.sin(i * 0.8 + f * 0.5) * 2 - (i > n - 3 ? (i - n + 3) * 3 : 0)]);
    pts.forEach(function (p, j) { if (j < n - 1) { g.line(p[0], p[1], p[0] - 1, 29, 2); g.line(p[0] + 1, p[1], p[0] + 2, 29, 2); } });
    pts.forEach(function (p, j) { g.ell(p[0], p[1], 2.4, 2.4, j % 2 ? 'B' : 'A'); });
    pts.forEach(function (p, j) { if (j % 3 === 1 && j < n - 2) g.px(p[0], 29 - (j + f) % 2, 9); });
    var h = pts[n - 1];
    g.ell(h[0] - 1, h[1], 3.4, 3, 'A', { line: true });
    g.px(h[0] - 3, h[1] - 1, 12); g.px(h[0] - 1, h[1] - 1, 12);
    g.line(h[0] - 4, h[1] + 2, h[0] - 6, h[1] + 3, 10); g.line(h[0] - 2, h[1] + 3, h[0] - 3, h[1] + 5, 10);
    g.line(h[0], h[1] - 3, h[0] + 1, h[1] - 7, 2); g.line(h[0] - 2, h[1] - 3, h[0] - 4, h[1] - 7, 2);
    g.px(h[0] - 4, h[1] + 4 + f, 9);
  };
  // 135 PLAGUEDOC (faces left)
  RS[11] = function (g, f) {
    // coat
    g.poly([[12, 12], [21, 12], [25, 30], [8, 30]], 'A');
    g.line(16, 14, 16, 29, 2);
    // cane syringe (right hand)
    g.line(25, 13, 25, 29, 10); g.rect(24, 15, 3, 5, 'C', { line: 'all' }); g.px(25, 12, 6);
    g.limb(20, 14, 24, 18, 1.3, 'A', { line: true });
    g.oy = f;
    // lantern (left hand)
    g.limb(12, 14, 7, 18, 1.3, 'A', { line: true });
    g.line(6, 18, 6, 20, 6); g.rect(4, 20, 4, 5, 'C'); g.px(5, 21, 13); g.rect(4, 20, 4, 1, 6);
    // head: hat + beak mask
    g.ell(16, 9, 4, 4, 10, { line: true });
    g.poly([[13, 9], [3, 13], [4, 14], [14, 12]], 10, { line: true });
    g.ell(14, 8, 1.6, 1.6, 'C'); g.ell(18, 8, 1.4, 1.4, 'C');
    g.rect(9, 4, 15, 2, 'B'); g.rect(12, 0, 9, 5, 'B', { line: true }); g.rect(12, 3, 9, 1, 'A', { light: true });
    g.oy = 0;
    if (f) g.px(3, 18, 8);
  };
  // 136 BILEBELLY — floating pufferfish
  RS[12] = function (g, f) {
    g.oy = f;
    var cx = 15, cy = 15, r = 8 + f * 0.6;
    g.poly([[cx + r - 1, cy], [29, cy - 4], [29, cy + 4]], 'A', { dark: true });
    for (var i = 0; i < 14; i++) { var a = i * Math.PI / 7; g.tri(cx + Math.cos(a - 0.15) * r, cy + Math.sin(a - 0.15) * r, cx + Math.cos(a + 0.15) * r, cy + Math.sin(a + 0.15) * r, cx + Math.cos(a) * (r + 3), cy + Math.sin(a) * (r + 3), 'B'); }
    g.ell(cx, cy, r, r, 'A');
    g.ell(cx, cy + 4, r * 0.7, r * 0.35, 'A', { light: true });
    g.ell(cx - 3, cy - 2, 2.2, 2.2, 10, { flat: true }); g.ell(cx - 3, cy - 2, 1.2, 1.2, 'C'); g.px(cx - 4, cy - 3, 11);
    g.ell(cx - 7, cy + 2, 1.6, 1.6, 11); g.px(cx - 7, cy + 2, 12);
    g.tri(cx + 1, cy + 1, cx + 6, cy + 3, cx + 2, cy + 5, 'A', { line: true }); // fin
    g.oy = 0;
    if (f) g.px(4, 24, 9);
  };
  // 137 HIVEHEAD
  RS[13] = function (g, f) {
    g.rect(11, 27, 3, 3, 'A', { dark: true }); g.rect(18, 27, 3, 3, 'A', { dark: true });
    var rows = [[16, 7, 4], [16, 11, 6.5], [16, 16, 8], [16, 21, 8.5], [16, 25, 7]];
    rows.forEach(function (r) { g.ell(r[0], r[1], r[2], 2.6, 'A'); });
    rows.forEach(function (r) { g.line(r[0] - r[2] + 2, r[1] + 2, r[0] + r[2] - 2, r[1] + 2, 2); });
    g.line(16, 3, 16, 5, 2);
    g.px(12, 15, 9); g.px(13, 15, 9); g.px(19, 15, 9); g.px(20, 15, 9); g.line(11, 14, 13, 14, 11); g.line(19, 14, 21, 14, 11);
    g.ell(16, 20, 2.5, 2, 11);
    g.rect(21, 18, 1, 3 + f * 2, 'A', { light: true }); g.rect(10, 22, 1, 2 + (1 - f) * 2, 'A', { light: true });
    // bees
    for (var i = 0; i < 4; i++) { var a = i * Math.PI / 2 + f * 0.8, bx = 16 + Math.cos(a) * 13, by = 15 + Math.sin(a) * 11; g.px(bx, by, 9); g.px(bx + 1, by, 11); g.px(bx, by - 1, 10); }
  };
  // 138 ERR404 — dead pixel
  RS[14] = function (g, f) {
    g.oy = f;
    g.rect(9, 11, 14, 14, 'A');
    g.rect(11, 15, 2, 2, 10); g.rect(19, 15, 2, 2, 10); g.px(11, 16, 11); g.px(19, 16, 11);
    g.line(14, 19, 17, 19, 10); g.px(13, 20, 10); g.px(18, 20, 10); // frown
    var D = { '4': ['1.1', '111', '..1'], '0': ['111', '1.1', '111'] };
    ['4', '0', '4'].forEach(function (d, j) { D[d].forEach(function (row, y) { for (var x = 0; x < 3; x++) if (row[x] === '1') g.px(11 + j * 4 + x, 21 + y, 12); }); });
    g.px(16, 10, 8);
    g.oy = 0;
    g.rect(11, 25, 2, 4, 'A', { dark: true }); g.rect(19, 25, 2, 4, 'A', { dark: true });
    // stray dead pixels
    g.px(5, 8 + f, 3); g.px(26, 14 - f, 3); g.px(24, 6, 2);
  };
  // 139 POPUPSY — biting pop-up window
  RS[15] = function (g, f) {
    g.rect(11, 26, 2, 4, 'A', { dark: true }); g.rect(19, 26, 2, 4, 'A', { dark: true });
    g.oy = f;
    g.rect(5, 8, 22, 18, 'A');
    g.rect(5, 8, 22, 4, 'B');
    g.rect(7, 9, 9, 1, 7);
    // X button = mouth
    g.rect(21, 7 - f, 5, 5 + f * 2, 12); g.line(22, 8 - f, 24, 10 + f, 10); g.line(24, 8 - f, 22, 10 + f, 10);
    g.px(21, 12 + f, 10); g.px(25, 12 + f, 10);
    // the "ad": googly eyes and fake text
    g.ell(11, 17, 2.6, 2.6, 10, { flat: true }); g.ell(19, 17, 2.6, 2.6, 10, { flat: true });
    g.px(11, 17 + f, 11); g.px(19, 18 - f, 11);
    g.line(8, 22, 23, 22, 2); g.line(8, 24, 17, 24, 2);
    g.rect(19, 23, 5, 2, 9);
    g.oy = 0;
  };
  // 140 TVHEAD
  RS[16] = function (g, f) {
    g.rect(13, 22, 2, 8, 'A', { dark: true }); g.rect(17, 22, 2, 8, 'A', { dark: true });
    g.rect(12, 28, 3, 2, 11); g.rect(17, 28, 3, 2, 11);
    g.oy = f;
    g.rect(11, 13, 10, 10, 'A');
    g.tri(14, 13, 18, 13, 16, 16, 10); g.line(16, 15, 16, 20, 12); // collar + tie
    g.limb(11, 14, 8, 22, 1.2, 'A', { line: true }); g.limb(21, 14, 23, 21, 1.2, 'A', { line: true });
    g.px(8, 23, 10); g.px(23, 22, 10);
    // CRT head
    g.rect(8, 3, 16, 11, 'B');
    g.rect(10, 5, 10, 7, 11);
    g.ell(15, 8.5, 2.6, 2, 'C'); g.px(14, 8, 11); g.px(15, 8, 11); g.px(13, 7, 13);
    if (f) g.line(10, 6 + 3, 19, 6 + 3, 8); // scan line
    g.px(22, 6, 9); g.px(22, 9, 6);
    g.line(13, 3, 10, 0, 2); g.line(18, 3, 21, 0, 2);
    g.oy = 0;
  };
  // 141 CHRONOWL — clock-eyed owl (front)
  RS[17] = function (g, f) {
    g.rect(6, 28, 20, 2, 'B', { dark: true }); // perch
    g.oy = f;
    g.poly([[5, 14], [9, 11], [10, 26], [6, 24]], 'A', { dark: true }); g.poly([[27, 14], [23, 11], [22, 26], [26, 24]], 'A', { dark: true });
    g.ell(16, 18, 8, 10, 'A');
    g.tri(8, 9, 9, 3, 12, 8, 'A'); g.tri(24, 9, 23, 3, 20, 8, 'A'); // ear tufts
    for (var y = 21; y < 27; y += 2) for (var x = 13; x < 20; x += 3) g.px(x + (y % 4 ? 1 : 0), y, 4);
    [[12, 12], [20, 12]].forEach(function (e, j) {
      g.ell(e[0], e[1], 3.5, 3.5, 'B'); g.ell(e[0], e[1], 2.5, 2.5, 10, { flat: true });
      var a = (f ? 1 : 0) + j * 2;
      g.line(e[0], e[1], e[0], e[1] - 2, 11); g.line(e[0], e[1], e[0] + [2, 0, -2, 0][a % 4], e[1] + [0, 2, 0, -2][a % 4], 11);
      g.px(e[0] - 0.5, e[1] - 0.5, 12);
    });
    g.tri(15, 15, 17, 15, 16, 18, 'B');
    g.oy = 0;
    g.px(13, 29, 6); g.px(18, 29, 6);
  };
  // 142 MIRRORMIMIC
  RS[18] = function (g, f) {
    g.line(10, 25, 8, 30, 2); g.line(22, 25, 24, 30, 2); // clawed stand
    g.px(7, 29, 10); g.px(25, 29, 10);
    g.ell(16, 15, 10, 12, 'A');
    g.tri(12, 4, 16, 0, 20, 4, 'A', { line: true }); g.px(16, 2, 9);
    g.ell(16, 15, 7.5, 9.5, 'B');
    g.ell(13, 10, 2, 3, 'B', { light: true });
    // reflection monster
    g.ell(17, 17, 4.5, 6, 8, { flat: true });
    g.px(15, 14, 13); g.px(18, 14, 13); g.line(15, 18, 18, 18, 13);
    // arm reaching out of the glass
    g.limb(14, 19, 3 - f, 22 - f, 1.4, 8, { flat: true }); g.limb(14, 19, 3 - f, 22 - f, 0.5, 9, { flat: true });
    g.px(1 - f, 21 - f, 9); g.px(2 - f, 24 - f, 9); g.px(1 - f, 23 - f, 9);
  };
  // 143 ANTENNANT (side, faces left)
  RS[19] = function (g, f) {
    var by = 22;
    for (var i = 0; i < 3; i++) { var lx = 13 + i * 3; g.line(lx, by, lx - 3 + i, by + 3, 2); g.line(lx - 3 + i, by + 3, lx - 4 + i * 2, 29, 2); }
    g.oy = f;
    g.ell(24, by - 1, 5, 4, 'A');
    g.px(23, by - 3, 4);
    g.ell(16, by, 3, 2.5, 'A');
    g.ell(9, by - 2, 4, 3.5, 'A', { line: true });
    g.px(8, by - 3, 9); g.px(7, by - 3, 8);
    g.line(6, by + 1, 3, by + 2, 10); g.line(7, by + 2, 5, by + 4, 10); // mandibles
    // radio-mast antennae
    g.line(10, by - 5, 12, by - 13, 2); g.line(8, by - 5, 6, by - 12, 2);
    g.line(11, by - 9, 13, by - 9, 2); g.line(6, by - 9, 8, by - 9, 2);
    g.px(12, by - 14, f ? 9 : 8); g.px(6, by - 13, f ? 8 : 9);
    if (f) { g.line(14, by - 16, 15, by - 15, 9); g.line(3, by - 15, 4, by - 16, 9); }
    g.oy = 0;
  };
  // 144 STARVORE — black hole with teeth
  RS[20] = function (g, f) {
    g.oy = f;
    var cx = 16, cy = 15;
    g.ell(cx, cy + 1, 15, 4, 'B', { dark: true }); // back half of the ring
    g.ell(cx, cy, 9, 9, 'A');
    g.ell(cx, cy, 9, 9, 'C', { line: 'all' });
    g.ell(cx, cy, 8, 8, 'A');
    g.ell(cx, cy + 1, 4.5, 4.5, 11);
    for (var i = 0; i < 12; i++) { var a = i * Math.PI / 6; g.px(Math.round(cx + Math.cos(a) * 5 - 0.5), Math.round(cy + 1 + Math.sin(a) * 5 - 0.5), 10); }
    g.px(cx - 4, cy - 5, 9); g.px(cx + 3, cy - 5, 9); g.px(cx - 4, cy - 6, 13); g.px(cx + 3, cy - 6, 13);
    // front half of the ring
    for (var x = 1; x < 31; x++) { var yy = cy + 1 + Math.round(Math.sqrt(Math.max(0, 1 - Math.pow((x + 0.5 - cx) / 15, 2))) * 4); g.px(x, yy, ((x + f * 3) % 6 < 3) ? 7 : 6); g.px(x, yy - 1, 6); }
    g.oy = 0;
  };
  // 145 NULLKING — mythic
  var R_NULLKING = function (g, f) {
    g.oy = f;
    // glyph halo
    for (var i = 0; i < 12; i++) { var a = i * Math.PI / 6 + f * 0.26; g.px(Math.round(16 + Math.cos(a) * 9 - 0.5), Math.round(8 + Math.sin(a) * 7 - 0.5), i % 2 ? 9 : 8); }
    // cape of static
    g.poly([[10, 12], [22, 12], [29, 29], [3, 29]], 'A');
    for (var y = 14; y < 29; y++) for (var x = 4; x < 29; x++) { var h = ((x * 73 + y * 151 + f * 37) * 2654435761) >>> 28; if (h < 2 && art._gridGet(g, x, y) >= 2 && art._gridGet(g, x, y) <= 4) g.px(x, y, h ? 5 : 6); }
    g.line(16, 14, 16, 28, 2);
    // shoulders + arms
    g.ell(16, 13, 7, 3, 'A', { light: true });
    g.limb(10, 14, 6, 20, 1.5, 'A', { line: true });
    g.line(5, 8, 5, 26, 10); // cursor sceptre
    g.poly([[4, 2], [4, 9], [6, 7.5], [8, 10], [9, 9.5], [7.5, 7], [10, 7]], 10, { line: 'all' });
    // head: barcode face
    g.rect(12, 4, 8, 9, 10);
    for (x = 12; x < 20; x++) if ([1, 0, 1, 1, 0, 1, 0, 1][x - 12]) g.line(x, 5, x, 11, 11);
    g.px(14, 8, 9); g.px(17, 8, 9);
    // crown
    g.rect(11, 2, 10, 2, 'C', { flat: true });
    g.tri(11, 2, 12, -2, 13, 2, 'C'); g.tri(15, 2, 16, -3, 17, 2, 'C'); g.tri(19, 2, 20, -2, 21, 2, 'C');
    g.px(16, 2, 12);
    g.oy = 0;
  };

  // ======================= MEGAS =======================
  var R_MEGA = {
    146: function (g, f) { // MEGA IRONMAW: base IRONMAW rebuilt in war armour
      R[0](g, 2, f);
      g.oy = f;
      var hx = 10, hy = 12;
      g.rect(hx - 4, hy - 3, 6, 2, 9); g.px(hx - 4, hy - 3, 13); // molten visor
      for (var x = hx - 10; x < hx; x++) { g.px(x, hy + 4, (x % 2) ? 10 : 11); g.px(x, hy + 5, (x + f) % 2 ? 6 : 5); } // chainsaw jaw
      spikes(g, hx + 3, hx + 9, hy + 2, 3, 3, 10); // spiked collar
      g.rect(24, 4, 3, 9, 'B', { line: true }); g.rect(28, 6, 2, 7, 'B', { line: true }); // exhaust stacks
      g.px(25, 3 - f, 9); g.px(25, 2, 12); g.px(28, 5 - (1 - f), 9); g.px(29, 4, 12);
      g.rect(15, 15, 10, 2, 'B'); for (x = 15; x < 25; x += 3) g.px(x, 15, 13);
      g.oy = 0;
    },
    147: function (g, f) { // MEGA FRANKENKONG: tesla coils + serum veins
      R[17](g, 2, f);
      g.oy = f;
      [[5, 9], [26, 9]].forEach(function (c) { g.rect(c[0] - 1, c[1], 3, 5, 10, { line: 'all' }); g.px(c[0], c[1] + 2, 11); g.ell(c[0] + 0.5, c[1] - 1, 1.6, 1.6, 'C'); });
      for (var x = 6; x < 26; x++) g.px(x, 4 + ((x + f) % 4 < 2 ? 0 : 1) + (x % 3 === 0 ? 1 : 0), x % 2 ? 9 : 8); // arc between coils
      g.line(10, 15, 13, 21, 9); g.line(22, 15, 19, 21, 9); g.line(7, 18, 5, 24, 8);
      g.ell(5, 28, 3, 2, 10, { line: true });
      g.oy = 0;
    },
    148: function (g, f) { // MEGA CATASTROFE — Kuro: regal sitting tuxedo cat with the nub tail
      // body: sitting haunch (black)
      g.ell(19, 22, 8, 7.5, 'A');
      g.ell(26, 26, 1.8, 1.8, 'A', { line: true }); // the nub tail
      g.ell(23, 28.5, 3, 1.4, 'B', { flat: true, line: true }); // back paw (white)
      // white tuxedo bib
      g.poly([[10, 15], [17, 15], [17.5, 24], [13.5, 28], [9.5, 24]], 'B', { flat: true });
      // front legs + white paws
      g.rect(10, 22, 3, 7, 'B', { flat: true, line: true }); g.rect(14, 22, 3, 7, 'B', { flat: true, line: true });
      g.rect(9, 28, 4, 2, 'B', { flat: true }); g.rect(14, 28, 4, 2, 'B', { flat: true });
      g.line(12, 29, 12, 29, 5); g.line(16, 29, 16, 29, 5);
      g.oy = f;
      // head
      g.tri(6.5, 11, 8, 2, 12.5, 7, 'A'); g.tri(13.5, 7, 18, 2, 19.5, 11, 'A'); // ears
      g.px(9, 6, 12); g.px(8, 7, 12); g.px(16, 6, 12); g.px(17, 7, 12); // inner ears
      g.ell(13, 11, 6.5, 5.5, 'A', { line: true });
      g.ell(13, 14.5, 3.6, 2.2, 'B', { flat: true }); // white muzzle
      g.tri(12, 8, 14, 8, 13, 13, 'B', { flat: true }); // white blaze
      // glowing eyes with slit pupils
      g.rect(9, 10, 3, 2, 9); g.px(10, 10, 11); g.px(10, 11, 11); g.px(9, 11, 8);
      g.rect(15, 10, 3, 2, 9); g.px(16, 10, 11); g.px(16, 11, 11); g.px(17, 11, 8);
      g.px(13, 14, 12); g.px(12, 15, 11); g.px(14, 15, 11);
      g.line(4, 13, 8, 14, 10); g.line(4, 16, 8, 15, 10); g.line(18, 14, 22, 13, 10); g.line(18, 15, 22, 16, 10);
      // floating crown
      g.rect(9, 1, 8, 1, 13); g.px(9, 0, 13); g.px(13, 0, 13); g.px(16, 0, 13); g.px(12, 0, 9);
      g.oy = 0;
      // glitch slices (cyan / magenta jump-cuts at the edges)
      g.rect(26, 18 + f * 3, 4, 1, 9); g.rect(1, 21 - f * 2, 3, 1, 12); g.rect(20, 3 + f, 3, 1, 12); g.px(3, 8 + f, 9);
    }
  };
  // 149 MEGA SCRAPWIRE: the SCRAP pixel map with edits (third eye, longer drips, extra sparks)
  var MEGA_SCRAP_EDITS = [[15, 7, 'v'], [16, 7, 'v'], [15, 8, 'z'], [16, 8, 'z'], [21, 19, 'B'], [21, 20, 'B'], [21, 21, 'E'], [20, 22, 'B'],
    [2, 4, 'f'], [28, 4, 'f'], [1, 7, 'f'], [30, 7, 'f'], [8, 0, 'a'], [8, 1, 'a'], [25, 0, 'b'], [25, 1, 'c'], [11, 6, 'C'], [20, 6, 'C']];

  // ==========================================================================================
  // SPECIES TABLE — keyed by id (0-149). Everything that draws reads from here; no id arithmetic.
  var SP = art.SPECIES_ART = [];
  (function () {
    var id, t, l, s;
    for (t = 0; t < 3; t++) for (l = 0; l < 11; l++) for (s = 0; s < 3; s++) {
      id = t * 33 + l * 3 + s;
      var L = LINES[t * 11 + l];
      SP[id] = { id: id, name: L[0][s], tribe: t, line: l, stage: s, stages: 3, plan: L[1], cls: L[2], pal: L[3], alt: L[4],
        draw: (function (li, st) { return function (g, f) { R[li](g, st, f); }; })(t * 11 + l, s) };
    }
    SP[99] = { id: 99, name: 'SCRAPWIRE', tribe: -1, line: -1, stage: 0, stages: 1, plan: 'floating', cls: 'magic', pix: true };
    var N2 = [
      [['SCUTTLEBOLT', 'CRABSCRAPPER'], 0, 'crab', 'power', { A: '#a8b0b8', B: '#d0662a', C: '#ff3344' }, { A: '#e0b020', B: '#2a2a34', C: '#ff3344' }],
      [['RUSTLUG', 'SHELLTANK'], 0, 'snail', 'tech', { A: '#3a6aa8', B: '#8a9a70', C: '#ffe04a' }, { A: '#c02a2a', B: '#d8d0b8', C: '#7dffa0' }],
      [['HEXSTING', 'CURSEPION'], 0, 'scorpion', 'magic', { A: '#c8783a', B: '#2e3038', C: '#ff3fb4' }, { A: '#b8c0cc', B: '#2a3a2a', C: '#5aff6a' }],
      [['ROOMBUG', 'ROOMBEAST'], 0, 'disc', 'tech', { A: '#d8d4c8', B: '#4a4a52', C: '#ff2a2a' }, { A: '#2a2a30', B: '#d0a030', C: '#ff2a2a' }],
      [['SNOTLING', 'BOOGRE'], 1, 'blob', 'power', { A: '#8ac840', B: '#f0909a', C: '#ffe04a' }, { A: '#7a9ab0', B: '#f0a050', C: '#ffffff' }],
      [['MANTOID', 'SCYTHEMANTIS'], 1, 'mantis', 'tech', { A: '#8aa860', B: '#e0d8b8', C: '#ff2a2a' }, { A: '#2a2830', B: '#b08ad8', C: '#ff2a2a' }],
      [['GULPOD', 'HYDRATRAP'], 1, 'plant', 'magic', { A: '#4a9a3a', B: '#c02a3a', C: '#ffe04a' }, { A: '#6a3a8a', B: '#e0c040', C: '#7dffa0' }],
      [['GILLBERT', 'AXOLOTLORD'], 1, 'axolotl', 'tech', { A: '#f090b0', B: '#8a3aa8', C: '#ffffff' }, { A: '#f0ece0', B: '#d02a3a', C: '#ff4a57' }],
      [['CURSORLING', 'CLICKREEP'], 2, 'hand', 'tech', { A: '#f0f0f0', B: '#3a3a48', C: '#3ff0ff' }, { A: '#5a5a66', B: '#ff3fb4', C: '#ff3fb4' }],
      [['MASKLET', 'NOHFACE'], 2, 'mask', 'magic', { A: '#e8e2d0', B: '#1a1428', C: '#ff3fb4' }, { A: '#e0b440', B: '#3a0a10', C: '#ff2a3a' }],
      [['INKLING', 'KRAKENCODE'], 2, 'octopus', 'power', { A: '#5a2a8a', B: '#3ff0ff', C: '#ffffff' }, { A: '#2c2a34', B: '#5aff8a', C: '#ffffff' }],
      [['HOPBIT', 'HARECORE'], 2, 'rabbit', 'tech', { A: '#ff6a1a', B: '#4a4a54', C: '#3ff0ff' }, { A: '#e8e8f0', B: '#c02a8a', C: '#ff3fb4' }]
    ];
    N2.forEach(function (d, k) {
      for (var st = 0; st < 2; st++) {
        id = 100 + k * 2 + st;
        SP[id] = { id: id, name: d[0][st], tribe: d[1], line: 11 + (k % 4), stage: st, stages: 2, plan: d[2], cls: d[3], pal: d[4], alt: d[5],
          draw: (function (kk, ss) { return function (g, f) { R2[kk](g, ss, f); }; })(k, st) };
      }
    });
    var NS = [
      ['TOASTRON', 0, 'object', 'magic', { A: '#b8c0c8', B: '#8a4a20', C: '#ff8a20' }, { A: '#d03a3a', B: '#e0c890', C: '#ffd23f' }],
      ['COINGOBBLER', 0, 'quadruped', 'power', { A: '#d88a78', B: '#b05a2a', C: '#ffd23f' }, { A: '#b8c0c8', B: '#5a6a70', C: '#7dffa0' }],
      ['SKULLDOZER', 0, 'vehicle', 'power', { A: '#e0b020', B: '#2a2a30', C: '#ff2a2a' }, { A: '#6e7e40', B: '#3a3a2a', C: '#ffd23f' }],
      ['TICKTOCK', 0, 'object', 'magic', { A: '#8a5a30', B: '#d0a040', C: '#7dffa0' }, { A: '#3a3640', B: '#b8c0cc', C: '#ff4a57' }],
      ['ANCHORHEAD', 0, 'biped', 'power', { A: '#c8963a', B: '#3a8a90', C: '#7dffa0' }, { A: '#a0502a', B: '#5a2a2a', C: '#ff3a3a' }],
      ['BOINGBOT', 0, 'spring', 'magic', { A: '#a0aab4', B: '#d03030', C: '#ffd23f' }, { A: '#d8b040', B: '#3a5ab0', C: '#3ff0ff' }],
      ['SENTRYX', 0, 'turret', 'tech', { A: '#5a6470', B: '#e0b020', C: '#ff2a2a' }, { A: '#e0e4e8', B: '#3a8aa0', C: '#3ff0ff' }],
      ['TRASHPANDA', 1, 'quadruped', 'power', { A: '#8a8a94', B: '#1e1c24', C: '#8aff4a' }, { A: '#8a6040', B: '#2a1a10', C: '#ff8a20' }],
      ['CORPSEBLOOM', 1, 'plant', 'magic', { A: '#b02030', B: '#a8b040', C: '#ffe04a' }, { A: '#3a2a40', B: '#7a4aa8', C: '#ff3fb4' }],
      ['WORMSOUP', 1, 'object', 'magic', { A: '#a8b0b8', B: '#f08aa0', C: '#5aa040' }, { A: '#d8b040', B: '#6a9ae0', C: '#c02a3a' }],
      ['CENTIPUKE', 1, 'centipede', 'power', { A: '#c8b040', B: '#4a3020', C: '#9aff4a' }, { A: '#7a4aa8', B: '#1a3040', C: '#3ff0ff' }],
      ['PLAGUEDOC', 1, 'biped', 'tech', { A: '#2a2832', B: '#5a3a2a', C: '#7dff5a' }, { A: '#7a1a20', B: '#c8a040', C: '#ffd23f' }],
      ['BILEBELLY', 1, 'fish', 'power', { A: '#b0c840', B: '#6a4a20', C: '#ff8a20' }, { A: '#f0a0b8', B: '#7a3a9a', C: '#3ff0ff' }],
      ['HIVEHEAD', 1, 'hive', 'magic', { A: '#d8a030', B: '#5a3a10', C: '#ffe04a' }, { A: '#8a8a90', B: '#3a3a40', C: '#8aff4a' }],
      ['ERR404', 2, 'pixel', 'power', { A: '#2a2a32', B: '#ffffff', C: '#ff2a2a' }, { A: '#2a40c0', B: '#ffffff', C: '#ffffff' }],
      ['POPUPSY', 2, 'window', 'magic', { A: '#c8c8d0', B: '#2a50c0', C: '#ffd23f' }, { A: '#c8e0c8', B: '#2a8a40', C: '#ff3fb4' }],
      ['TVHEAD', 2, 'biped', 'tech', { A: '#2a2832', B: '#8a8a94', C: '#3ff0ff' }, { A: '#e8e6e0', B: '#5a5a64', C: '#ff3a3a' }],
      ['CHRONOWL', 2, 'avian', 'magic', { A: '#2a3a7a', B: '#c8a040', C: '#ffffff' }, { A: '#d8d0b8', B: '#8a2a2a', C: '#ff3a3a' }],
      ['MIRRORMIMIC', 2, 'mirror', 'magic', { A: '#d8b040', B: '#3ac8d8', C: '#ff3fb4' }, { A: '#b8c0cc', B: '#2a6a4a', C: '#5aff6a' }],
      ['ANTENNANT', 2, 'insect', 'power', { A: '#4a2a6a', B: '#3ff0ff', C: '#3ff0ff' }, { A: '#a02a2a', B: '#ffd23f', C: '#ffd23f' }],
      ['STARVORE', 2, 'void', 'power', { A: '#2a2036', B: '#ff6a3a', C: '#ff3fb4' }, { A: '#2a2036', B: '#3ff0ff', C: '#ffffff' }]
    ];
    NS.forEach(function (d, k) {
      id = 124 + k;
      SP[id] = { id: id, name: d[0], tribe: d[1], line: null, stage: 0, stages: 1, plan: d[2], cls: d[3], pal: d[4], alt: d[5],
        draw: (function (kk) { return function (g, f) { RS[kk](g, f); }; })(k) };
    });
    SP[145] = { id: 145, name: 'NULLKING', tribe: 2, line: null, stage: 0, stages: 1, plan: 'floating', cls: 'power', mythic: true,
      pal: { A: '#221c30', B: '#6a6a8a', C: '#ffd23f' }, alt: { A: '#e0dcd0', B: '#8a8aa0', C: '#ff2a3a' }, draw: R_NULLKING, aura: ['#ff3fb4', '#3ff0ff'] };
    var MEGA = [
      [146, 'MEGA IRONMAW', 2, { A: '#3a3e48', B: '#ff5a1a', C: '#fff0a0' }, { A: '#d8a820', B: '#2a2a34', C: '#ff3344' }, ['#ff5a1a', '#ffd23f']],
      [147, 'MEGA FRANKENKONG', 53, { A: '#5e4a72', B: '#e8a898', C: '#7dff3a' }, { A: '#e0dcd0', B: '#e05a5a', C: '#3ff0ff' }, ['#7dff3a', '#3ff0ff']],
      [148, 'MEGA CATASTROFE', 68, { A: '#1c1a22', B: '#f0eee4', C: '#3ff0ff', over: { 12: '#ff3fb4', 13: '#ffd23f' } },
        { A: '#1c1a22', B: '#f0eee4', C: '#ffd23f', over: { 12: '#ff3a3a', 13: '#ffd23f' } }, ['#3ff0ff', '#ff3fb4']],
      [149, 'MEGA SCRAPWIRE', 99, null, null, ['#7dffa0', '#ff3344']]
    ];
    MEGA.forEach(function (d) {
      var b = SP[d[2]];
      SP[d[0]] = { id: d[0], name: d[1], tribe: b.tribe, line: b.line, stage: b.stage + 1, stages: b.stages + 1, plan: b.plan, cls: b.cls,
        mega: true, base: d[2], pal: d[3], alt: d[4], aura: d[5], draw: R_MEGA[d[0]], pix: d[0] === 149 };
    });
  })();
  art.COUNT = SP.length;

  art.lineInfo = function (id) {
    var sp = SP[id | 0] || SP[0];
    return { id: sp.id, tribe: sp.tribe, line: sp.line, stage: sp.stage, stages: sp.stages, name: sp.name, plan: sp.plan, cls: sp.cls,
      mega: !!sp.mega, base: sp.base == null ? null : sp.base, mythic: !!sp.mythic };
  };

  // ------------------------------------------------------------------------------------------
  // rendering + caching
  var cache = {};
  var TRIBE_OUT = ['#140c08', '#0e0912', '#04030a'];

  function paletteFor(id, variant) {
    var sp = SP[id], tribe = sp.tribe;
    var base = variant === 'special' ? sp.alt : sp.pal;
    var A = ramp(base.A), B = ramp(base.B), C = base.C;
    if (variant === 'holo') {
      // pearl/iridescent base; the shimmer is added at draw time
      A = ['#3a3a6a', '#9aa4c8', '#eef2ff']; B = ['#6a3a8a', '#c890e8', '#fff0ff'];
    }
    var pal = [null, TRIBE_OUT[tribe] || '#050605', A[0], A[1], A[2], B[0], B[1], B[2], mix(C, '#000000', 0.25), C, '#ece6d4', '#100c14', '#c8182a', '#ffffff'];
    if (base.over) for (var k in base.over) pal[k] = base.over[k];
    return pal;
  }

  function renderGrid(id, frame) {
    var g = new Grid();
    try { SP[id].draw(g, frame); } catch (e) { if (window.console) console.warn('CB.art recipe error', id, e); }
    g.ox = 0; g.oy = 0;
    // auto outline: empty pixels touching any filled pixel (8-neighbour) become outline
    var p = g.p, out = new Uint8Array(p);
    for (var y = 0; y < S; y++) for (var x = 0; x < S; x++) {
      if (p[y * S + x]) continue;
      for (var dy = -1; dy <= 1; dy++) for (var dx = -1; dx <= 1; dx++) {
        if ((dx || dy) && Math.abs(dx) + Math.abs(dy) < 2 && g.get(x + dx, y + dy) > 1) { out[y * S + x] = 1; dy = 2; break; }
      }
    }
    return out;
  }

  function spriteCanvas(id, variant, frame, hurt) {
    var key = id + '|' + variant + '|' + frame + '|' + (hurt ? 1 : 0);
    if (cache[key]) return cache[key];
    var c = makeCanvas(S, S), x = c.getContext('2d');
    var img = x.createImageData(S, S), d = img.data, i, v, col;
    if (SP[id].pix) {
      var edits = id === 149 ? MEGA_SCRAP_EDITS : null;
      for (var yy = 0; yy < S; yy++) for (var xx = 0; xx < S; xx++) {
        var ch = SCRAP[(yy + (frame ? 1 : 0)) % S] && SCRAP[yy - (frame ? 1 : 0)] ? SCRAP[yy - (frame ? 1 : 0)][xx] : '.';
        if (edits) for (var ei = 0; ei < edits.length; ei++) if (edits[ei][0] === xx && edits[ei][1] === yy - (frame ? 1 : 0)) ch = edits[ei][2];
        if (!ch || ch === '.') continue;
        col = (variant === 'special' && SCRAP_ALT[ch]) || SCRAP_COL[ch];
        if (variant === 'holo' && /[ijkmFsDu]/.test(ch)) col = mix(col, '#c8c0ff', 0.45);
        if (hurt) col = '#ffffff';
        var rgb = hex2rgb(col); i = (yy * S + xx) * 4;
        d[i] = rgb[0]; d[i + 1] = rgb[1]; d[i + 2] = rgb[2]; d[i + 3] = 255;
      }
      // outline around the head
      outlineImage(d, '#050605');
    } else {
      var grid = renderGrid(id, frame), pal = paletteFor(id, variant);
      var rgbs = pal.map(function (h) { return h ? hex2rgb(h) : null; });
      for (i = 0; i < S * S; i++) {
        v = grid[i]; if (!v) continue;
        var q = rgbs[v] || rgbs[3];
        if (hurt) q = v === 1 ? [90, 10, 16] : [255, 255, 255];
        d[i * 4] = q[0]; d[i * 4 + 1] = q[1]; d[i * 4 + 2] = q[2]; d[i * 4 + 3] = 255;
      }
    }
    x.putImageData(img, 0, 0);
    cache[key] = c;
    return c;
  }
  function outlineImage(d, hex) {
    var rgb = hex2rgb(hex), copy = new Uint8ClampedArray(d);
    for (var y = 0; y < S; y++) for (var x = 0; x < S; x++) {
      var i = (y * S + x) * 4; if (copy[i + 3]) continue;
      var n = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(function (o) { var X = x + o[0], Y = y + o[1]; return X >= 0 && Y >= 0 && X < S && Y < S && copy[(Y * S + X) * 4 + 3]; });
      if (n) { d[i] = rgb[0]; d[i + 1] = rgb[1]; d[i + 2] = rgb[2]; d[i + 3] = 255; }
    }
  }

  var scratch = null;
  function getScratch(w, h) {
    if (!scratch) scratch = makeCanvas(w, h);
    if (scratch.width < w || scratch.height < h) { scratch.width = Math.max(scratch.width, w); scratch.height = Math.max(scratch.height, h); }
    return scratch;
  }

  // holo shimmer: rainbow band sweeping diagonally, applied only on the sprite's pixels
  function holoOverlay(src, t, w, h) {
    var sc = getScratch(w, h), x = sc.getContext('2d');
    x.save();
    x.clearRect(0, 0, sc.width, sc.height);
    crisp(x);
    x.globalCompositeOperation = 'source-over';
    x.drawImage(src, 0, 0);
    x.globalCompositeOperation = 'source-atop';
    var ph = (t || 0) / 1400;
    // stepped rainbow (pixel bands, not a smooth gradient: reads as foil at 32px)
    for (var k = -h; k < w + h; k += 2) {
      var hue = (k / 40 + ph) % 1;
      x.fillStyle = hsl(hue, 1, 0.62);
      x.globalAlpha = 0.3;
      x.beginPath(); x.moveTo(k, 0); x.lineTo(k + 2, 0); x.lineTo(k + 2 - h, h); x.lineTo(k - h, h); x.closePath(); x.fill();
    }
    // bright glint band
    var gx = ((t || 0) / 18) % (w + h * 2) - h;
    x.globalAlpha = 0.55; x.fillStyle = '#ffffff';
    x.beginPath(); x.moveTo(gx, 0); x.lineTo(gx + 3, 0); x.lineTo(gx + 3 - h, h); x.lineTo(gx - h, h); x.closePath(); x.fill();
    x.restore();
    return sc;
  }

  // public: drawMonster
  art.drawMonster = function (ctx, speciesId, variant, o) {
    o = o || {};
    variant = variant === 'special' || variant === 'holo' ? variant : 'normal';
    speciesId = Math.max(0, Math.min(SP.length - 1, speciesId | 0));
    var spd = SP[speciesId];
    var scale = o.scale || 1, t = o.t != null ? o.t : (window.performance ? performance.now() : Date.now());
    var frame = o.frame != null ? (o.frame & 1) : (Math.floor(t / 500) & 1);
    var src = spriteCanvas(speciesId, variant, frame, !!o.hurt);
    if (variant === 'holo' && !o.hurt) src = holoOverlay(src, t, S, S);
    ctx.save();
    crisp(ctx);
    if (o.fade != null) ctx.globalAlpha *= Math.max(0, Math.min(1, o.fade));
    var x = Math.round(o.x || 0), y = Math.round(o.y || 0), w = S * scale;
    if (spd.aura && !o.hurt) { // megas + mythic: pulsing aura that spills outside the cell
      var au = auraCanvas(speciesId, variant, frame, Math.floor(t / 180) % 4), AP = AURA_PAD * scale;
      if (o.flip) { ctx.save(); ctx.translate(x + w + AP, y - AP); ctx.scale(-1, 1); ctx.drawImage(au, 0, 0, au.width, au.height, 0, 0, au.width * scale, au.height * scale); ctx.restore(); }
      else ctx.drawImage(au, 0, 0, au.width, au.height, x - AP, y - AP, au.width * scale, au.height * scale);
    }
    if (o.flip) { ctx.translate(x + w, y); ctx.scale(-1, 1); ctx.drawImage(src, 0, 0, S, S, 0, 0, w, w); }
    else ctx.drawImage(src, 0, 0, S, S, x, y, w, w);
    ctx.restore();
    // holo / special sparkles
    if ((variant === 'holo' || variant === 'special') && !o.hurt && o.sparkle !== false) {
      var n = variant === 'holo' ? 3 : 1;
      for (var i = 0; i < n; i++) {
        var ph = ((t / 700) + i * 0.37 + speciesId * 0.13) % 1;
        if (ph > 0.5) continue;
        var sx = (Math.sin((Math.floor(t / 700) + i) * 12.9898 + speciesId) * 43758.5453) % 1, sy = (Math.sin((Math.floor(t / 700) + i) * 78.233 + speciesId) * 12345.678) % 1;
        sx = Math.abs(sx); sy = Math.abs(sy);
        drawSpark(ctx, x + (4 + sx * 24) * scale, y + (4 + sy * 24) * scale, scale, ph < 0.25 ? 2 : 1, variant === 'holo' ? '#ffffff' : '#ffd23f', o.flip);
      }
    }
  };
  function drawSpark(ctx, x, y, scale, r, col) {
    ctx.fillStyle = col;
    var p = Math.max(1, Math.round(scale));
    x = Math.round(x); y = Math.round(y);
    ctx.fillRect(x, y, p, p);
    for (var k = 1; k <= r; k++) {
      ctx.fillRect(x - k * p, y, p, p); ctx.fillRect(x + k * p, y, p, p);
      ctx.fillRect(x, y - k * p, p, p); ctx.fillRect(x, y + k * p, p, p);
    }
  }
  var AURA_PAD = 5, auraCache = {};
  art.AURA_PAD = AURA_PAD;
  function auraCanvas(id, variant, frame, phase) {
    var key = id + '|' + variant + '|' + frame + '|' + phase;
    if (auraCache[key]) return auraCache[key];
    var src = spriteCanvas(id, variant, frame, false), W = S + AURA_PAD * 2;
    var sd = src.getContext('2d').getImageData(0, 0, S, S).data;
    var c = makeCanvas(W, W), x = c.getContext('2d'), img = x.createImageData(W, W), d = img.data;
    var cols = SP[id].aura.map(hex2rgb), R0 = 1.3 + (phase % 2) * 0.7 + (phase === 2 ? 0.5 : 0);
    for (var yy = 0; yy < W; yy++) for (var xx = 0; xx < W; xx++) {
      var sx = xx - AURA_PAD, sy = yy - AURA_PAD;
      if (sx >= 0 && sy >= 0 && sx < S && sy < S && sd[(sy * S + sx) * 4 + 3]) continue;
      var best = 99;
      for (var dy = -4; dy <= 4; dy++) for (var dx = -4; dx <= 4; dx++) {
        var X = sx + dx, Y = sy + dy;
        if (X < 0 || Y < 0 || X >= S || Y >= S || !sd[(Y * S + X) * 4 + 3]) continue;
        var dd = Math.sqrt(dx * dx + dy * dy); if (dd < best) best = dd;
      }
      if (best > R0 + 1.4) continue;
      var outer = best > R0, k = (yy * W + xx) * 4, col = outer ? cols[1] : cols[0];
      if (outer && ((xx + yy + phase) % 2)) continue; // dithered outer glow
      d[k] = col[0]; d[k + 1] = col[1]; d[k + 2] = col[2]; d[k + 3] = outer ? 90 : (best < 1.5 ? 200 : 130);
    }
    // a few rising sparks
    for (var i = 0; i < 5; i++) {
      var px0 = 3 + Math.floor(hash2(i, phase, id) * (W - 6)), py0 = W - 2 - Math.floor(((phase * 9 + i * 13) % W));
      var kk = (py0 * W + px0) * 4; if (py0 >= 0) { d[kk] = cols[1][0]; d[kk + 1] = cols[1][1]; d[kk + 2] = cols[1][2]; d[kk + 3] = 255; }
    }
    x.putImageData(img, 0, 0);
    auraCache[key] = c; return c;
  }

  // returns the cached 32x32 canvas (for GUI thumbnails / dex). Not holo-shimmered.
  art.getSprite = function (speciesId, variant, frame) { return spriteCanvas(Math.max(0, Math.min(SP.length - 1, speciesId | 0)), variant || 'normal', frame & 1, false); };
  art.clearCache = function () { cache = {}; auraCache = {}; };

  // ==========================================================================================
  // EGGS  — 24x32 box. eggStyle = {tribe 0..2, pattern 0..7, hue 0..1}
  var EW = 24, EH = 32;
  art.EGG_SIZE = [EW, EH];
  var EGG_SHELL = [['#3e464e', '#8a96a2', '#d4dce2'], ['#6a6038', '#c8bc84', '#f0ecc8'], ['#140e26', '#3a2e5e', '#7a6aa8']];
  var eggCache = {};
  function eggRadius(y) { // half-width of the egg at row y (pixel centre)
    var cy = 18, ry = 14.5, k = (y - cy) / ry;
    if (Math.abs(k) > 1) return -1;
    return 10.5 * Math.sqrt(1 - k * k) * (1 + 0.1 * k);
  }
  function hash2(x, y, s) { var h = (x * 374761393 + y * 668265263 + s * 2147483647) | 0; h = (h ^ (h >>> 13)) * 1274126177; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
  function eggCanvas(st, crack) {
    var tribe = Math.max(0, Math.min(2, st.tribe | 0)), pat = (st.pattern | 0) & 7, hue = st.hue == null ? 0.3 : +st.hue;
    var key = tribe + '|' + pat + '|' + Math.round(hue * 32) + '|' + crack;
    if (eggCache[key]) return eggCache[key];
    var shell = EGG_SHELL[tribe];
    var pc = hsl(hue, tribe === 2 ? 0.95 : 0.75, tribe === 2 ? 0.58 : 0.5), pcl = hsl(hue, 1, 0.72);
    var pal = { 1: TRIBE_OUT[tribe], 2: shell[0], 3: shell[1], 4: shell[2], 5: mix(pc, '#000000', 0.35), 6: pc, 7: pcl, 8: '#0a0806', 9: '#fff2a8' };
    var p = new Uint8Array(EW * EH), cx = 12, y, x;
    function inEgg(x, y) { var r = eggRadius(y + 0.5); return r > 0 && Math.abs(x + 0.5 - cx) <= r; }
    for (y = 0; y < EH; y++) for (x = 0; x < EW; x++) {
      if (!inEgg(x, y)) continue;
      var r = eggRadius(y + 0.5), nx = (x + 0.5 - cx) / r, ny = (y + 0.5 - 18) / 14.5;
      var l = -0.55 * nx - 0.7 * ny;
      var v = l > 0.45 ? 4 : (l < -0.35 || nx * nx + ny * ny > 0.85 && l < 0) ? 2 : 3;
      // pattern mask
      var u = x - cx, w = y, on = false, s2 = 0;
      switch (pat) {
        case 0: // spots
          [[-4, 10, 2.2], [3, 7, 1.6], [4, 16, 2.6], [-5, 20, 1.6], [0, 24, 2.2], [-1, 14, 1.2], [6, 23, 1.3]].forEach(function (q) { if ((u - q[0]) * (u - q[0]) + (w - q[1]) * (w - q[1]) <= q[2] * q[2]) on = true; });
          break;
        case 1: on = (w % 6) < 2 && w > 6; break; // bands
        case 2: on = Math.abs(w - 18 - (((u + 30) % 6) < 3 ? ((u + 30) % 3) : 3 - ((u + 30) % 3)) * 1.3) < 1.6; break; // zigzag
        case 3: on = w > 13 && w < 23 && [1, 0, 1, 1, 0, 1, 0, 0, 1, 1, 1, 0, 1, 0, 1, 1, 0, 0, 1, 0, 1, 1][(x + 22) % 22] === 1; if (w === 23 || w === 13) on = false; break; // barcode
        case 4: on = (w === 12 && u > -6 && u < 2) || (u === 2 && w >= 12 && w <= 20) || (w === 20 && u >= 2 && u < 7) || (u === -4 && w >= 16 && w <= 25) || (w === 25 && u >= -4 && u <= 1); s2 = ((u === -6 && w === 12) || (u === 7 && w === 20) || (u === 1 && w === 25) || (u === -4 && w === 16)) ? 7 : 0; break; // circuit
        case 5: // veins
          on = (Math.abs(u - Math.round(Math.sin(w * 0.5) * 2) + 2) < 0.6 && w > 8) || (Math.abs(w - 16 - u * 0.6) < 0.6 && u > -2 && u < 7) || (Math.abs(w - 22 + u * 0.7) < 0.6 && u < -1 && u > -8);
          break;
        case 6: on = ((Math.abs((u + 40) % 6 - 3) + Math.abs(w % 6 - 3)) <= 1.5) && w > 5; break; // diamonds
        case 7: // big eye / ring
          var dd = Math.hypot(u + 0.5, w - 17.5);
          on = (dd > 3.2 && dd < 5) || dd < 1.6; s2 = dd < 1.6 ? 8 : 0; break;
      }
      if (on) v = s2 || (v === 4 ? 7 : v === 2 ? 5 : 6);
      p[y * EW + x] = v;
    }
    // cracks
    var cracks = [
      [],
      [[11, 4], [12, 6], [10, 8], [12, 10]],
      [[11, 4], [12, 6], [10, 8], [12, 10], [9, 12], [11, 14], [8, 15], [6, 14], [14, 11], [16, 13], [15, 15]],
      [[11, 4], [12, 6], [10, 8], [12, 10], [9, 12], [11, 14], [8, 15], [6, 14], [4, 16], [14, 11], [16, 13], [15, 15], [18, 16], [19, 18], [12, 15], [13, 18], [11, 20]]
    ];
    var cl = cracks[Math.max(0, Math.min(3, crack | 0))];
    function plot(x, y, v) { if (x >= 0 && y >= 0 && x < EW && y < EH && p[y * EW + x]) p[y * EW + x] = v; }
    for (var i = 1; i < cl.length; i++) {
      var a = cl[i - 1], b = cl[i];
      if (i === 8 && crack >= 2) a = cl[3]; // branch
      if (i === 11 && crack >= 2) a = cl[3];
      if (crack >= 3 && i === 15) a = cl[11];
      var n = Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]));
      for (var k = 0; k <= n; k++) {
        var px = Math.round(a[0] + (b[0] - a[0]) * k / n), py = Math.round(a[1] + (b[1] - a[1]) * k / n);
        plot(px, py, 8);
        if (crack >= 3) plot(px + 1, py, 9); // light leaking
      }
    }
    if (crack >= 3) { for (x = 9; x < 15; x++) for (y = 3; y < 6; y++) if (p[y * EW + x] && (y < 4 || x % 3)) p[y * EW + x] = y === 5 ? 9 : 0; }
    // outline
    var out = new Uint8Array(p);
    for (y = 0; y < EH; y++) for (x = 0; x < EW; x++) {
      if (p[y * EW + x]) continue;
      if ((x > 0 && p[y * EW + x - 1]) || (x < EW - 1 && p[y * EW + x + 1]) || (y > 0 && p[(y - 1) * EW + x]) || (y < EH - 1 && p[(y + 1) * EW + x])) out[y * EW + x] = 1;
    }
    var c = makeCanvas(EW, EH), cx2 = c.getContext('2d'), img = cx2.createImageData(EW, EH);
    for (i = 0; i < EW * EH; i++) { var vv = out[i]; if (!vv) continue; var rgb = hex2rgb(pal[vv]); img.data[i * 4] = rgb[0]; img.data[i * 4 + 1] = rgb[1]; img.data[i * 4 + 2] = rgb[2]; img.data[i * 4 + 3] = 255; }
    cx2.putImageData(img, 0, 0);
    eggCache[key] = c;
    return c;
  }
  art.drawEgg = function (ctx, st, o) {
    o = o || {}; st = st || {};
    var scale = o.scale || 1, t = o.t != null ? o.t : (window.performance ? performance.now() : Date.now());
    var src = eggCanvas(st, o.crack || 0);
    if (o.holo) src = holoOverlay(src, t, EW, EH);
    var x = Math.round(o.x || 0), y = Math.round(o.y || 0), wob = o.wobble || 0;
    ctx.save(); crisp(ctx);
    if (o.fade != null) ctx.globalAlpha *= o.fade;
    var sh = Math.sin(t / 70) * wob * 3;
    if (!wob) ctx.drawImage(src, 0, 0, EW, EH, x, y, EW * scale, EH * scale);
    else for (var r = 0; r < EH; r += 2) { // row shear, pivot at the base: stays pixel-crisp
      var off = Math.round(sh * (1 - r / EH)) * scale;
      ctx.drawImage(src, 0, r, EW, 2, x + off, y + r * scale, EW * scale, 2 * scale);
    }
    ctx.restore();
    if (o.holo) for (var i = 0; i < 3; i++) {
      var ph = (t / 500 + i * 0.33) % 1; if (ph > 0.5) continue;
      var k = Math.floor(t / 500) + i * 7;
      drawSpark(ctx, x + (4 + hash2(k, 1, 3) * 16) * scale, y + (6 + hash2(k, 2, 5) * 22) * scale, scale, ph < 0.2 ? 2 : 1, '#ffffff');
    }
  };

  // ==========================================================================================
  // ICONS — 16x16, auto dark outline. Char map below; 'h' = holo rainbow.
  var IC = {
    '.': null, k: '#0a0f0c', g: '#7dffa0', G: '#3fa868', d: '#1f5a3a', r: '#d11a2a', R: '#ff4a57', o: '#e07a2a', O: '#ffb060',
    b: '#e8e2d0', B: '#a8a290', t: '#5aa0b0', y: '#ffd23f', Y: '#b8900a', m: '#ff3fb4', c: '#3ff0ff', C: '#1a8a9a', p: '#c86bff', P: '#6a2aa8',
    w: '#ffffff', s: '#9aa6b0', S: '#4a5458', n: '#7a5038', l: '#8fd14f', L: '#3a6a20', x: '#20262a'
  };
  var ICONS = {
    scan: [
      '................', '.ggg........ggg.', '.g............g.', '.g..b.bb.b.b..g.', '....b.bb.b.b....', '....b.bb.b.b....', '....b.bb.b.b....',
      '.RRRRRRRRRRRRRR.', '....b.bb.b.b....', '....b.bb.b.b....', '....b.bb.b.b....', '.g..b.bb.b.b..g.', '.g............g.', '.ggg........ggg.', '................', '................'],
    team: [
      '................', '......GGGG......', '.....GgggGG.....', '.....GgkgkG.....', '.....GggggG.....', '..GGG.GGGG.GGG..', '.GgggG....GgggG.',
      '.GkgkG....GkgkG.', '.GgggGGGGGGgggG.', '..GGGgggggGGGG..', '.GgggggggggggGG.', '.GggggggggggggG.', '.GGGGGGGGGGGGGG.', '................', '................', '................'],
    battle: [
      '................', '.s............s.', '.ss..........ss.', '..ss........ss..', '...ss......ss...', '....ss....ss....', '.....ss..ss.....',
      '......ssss......', '......ssss......', '.....ss..ss.....', '..o.ss....ss.o..', '...oo......oo...', '..oyo......oyo..', '.oo..........oo.', '.o............o.', '................'],
    train: [
      '................', '................', '................', '.SS..........SS.', '.SsS........SsS.', 'SSsS........SsSS', 'SssSssssssssSssS',
      'SssSssssssssSssS', 'SSsS........SsSS', '.SsS........SsS.', '.SS..........SS.', '................', '................', '................', '................', '................'],
    breed: [
      '................', '..RR.RR.........', '.RRRRRRR........', '.RwRRRRR........', '.RRRRRRR.mm.mm..', '..RRRRR.mmmmmmm.', '...RRR..mwmmmmm.',
      '....R...mmmmmmm.', '.........mmmmm..', '..........mmm...', '...........m....', '....y.y.........', '...yyyyy........', '....y.y.........', '................', '................'],
    dex: [
      '................', '..SSSSSSSSSSS...', '..SxxxxxxxxxS...', '..SxgggggggxS...', '..SxgGgGgGgxS...', '..SxgggggggxS...', '..SxgGGGGggxS...',
      '..SxgggggggxS...', '..SxxxxxxxxxS...', '..SSSSSSSSSSS...', '..SrSSSSoSyS....', '..SSSSSSSSSSS...', '..S.S.S.S.S.S...', '..SSSSSSSSSSS...', '................', '................'],
    bag: [
      '................', '......nnnn......', '.....n....n.....', '....nnnnnnnn....', '...nOOOOOOOOn...', '..nOooooooooOn..', '..nOonnnnnnoOn..',
      '..nOoyyoooooOn..', '..nOonnnnnnoOn..', '..nOooooooooOn..', '..nOooooooooOn..', '..nOooooooooOn..', '..nnnnnnnnnnnn..', '................', '................', '................'],
    options: [
      '................', '......ss........', '...s..ss..s.....', '..sss.ss.sss....', '...ssssssss.....', '...sssSSsss.....', 'sssssS..Sssssss.',
      'sssssS..Ssssss..', '...sssSSsss.....', '...ssssssss.....', '..sss.ss.sss....', '...s..ss..s.....', '......ss........', '................', '................', '................'],
    heart: [
      '................', '................', '..RRR....RRR....', '.RRRRR..RRRRR...', '.RwwRRRRRRRRR...', '.RwRRRRRRRRRr...', '.RRRRRRRRRRRr...',
      '..RRRRRRRRRr....', '...RRRRRRRr.....', '....RRRRRr......', '.....RRRr.......', '......Rr........', '................', '................', '................', '................'],
    food: [
      '................', '..........bb....', '.........bbbb...', '..........bb....', '.........b......', '....nnnnb.......', '...nOOOOnn......',
      '..nOooooOn......', '..nooooooon.....', '..nooooooon.....', '..noooooonn.....', '...nnoonn.......', '....nnn.........', '................', '................', '................'],
    potion: [
      '................', '......bbbb......', '......nnnn......', '.......bb.......', '.......bb.......', '......bggb......', '.....bgggGb.....',
      '....bgwggGGb....', '....bgggggGb....', '....bGgggGGb....', '....bGGGGGGb....', '.....bbbbbb.....', '................', '................', '................', '................'],
    chip: [
      '................', '...s.s.s.s.s....', '..xxxxxxxxxxx...', '.sxCCCCCCCCCxs..', '..xCcccccccCx...', '.sxCcgggggcCxs..', '..xCcgGGGgcCx...',
      '.sxCcgggggcCxs..', '..xCcccccccCx...', '.sxCCCCCCCCCxs..', '..xxxxxxxxxxx...', '...s.s.s.s.s....', '................', '................', '................', '................'],
    shackle: [
      '................', '.....ssssss.....', '....ss....ss....', '....s......s....', '....s......s....', '...SSSSSSSSSS...', '...SssssssssS...',
      '...SssRRRssS....', '...SssRxRssS....', '...SsssRsssS....', '...SsssRsssS....', '...SssssssssS...', '...SSSSSSSSSS...', '................', '................', '................'],
    scrap: [
      '................', '.....SSSS.......', '....SsssSS......', '...SssSSssS.....', '...SsS..SsS.....', '...SsS..SsS.....', '...SssSSssS.g...',
      '....SsssSS.ggg..', '.....SSSS...g...', '..g......G......', '.ggg....GgG.....', '..g......G......', '................', '................', '................', '................'],
    heal: [
      '................', '.....gggg.......', '.....gwgg.......', '.....gggg.......', '..gggggggggg....', '..gwggggggGg....', '..ggggggggGG....',
      '..ggggggggGG....', '..GGGggggGGG....', '.....gggG.......', '.....ggGG.......', '.....GGGG.......', '................', '................', '................', '................'],
    glitch: [
      '................', '..mmmmmm........', '..m....mcccc....', '..m.ccccc..c....', '..m.c..m...c....', '.mmmmmmm...c....', '....c......c....',
      '..wwwwccccccc...', '...ww...........', '.....mmmmm......', '...cc...m.......', '....cccccccc....', '.......m........', '................', '................', '................'],
    star: [
      '................', '.......y........', '.......y........', '......yyy.......', '......yyy.......', '.yyyyyywyyyyy...', '..yyyyyyyyyyY...',
      '...yyyyyyyyY....', '....yyyyyyY.....', '...yyyyYyyyY....', '...yyY...yyY....', '..yY.......yY...', '................', '................', '................', '................'],
    holo: [
      '................', '.......h........', '......hhh.......', '.....hhwhh......', '....hhhhhhh.....', '...hhhhhhhhh....', '..hhhhhhhhhhh...',
      '...hhhhhhhhh....', '....hhhhhhh.....', '.....hhhhh......', '......hhh.......', '.......h........', '................', '................', '................', '................'],
    magic: [
      '................', '.......p........', '......ppp.......', '..p...pPp...p...', '...pppPwPppp....', '....pPwwwPp.....', '..ppPwwPwwPpp...',
      '....pPwwwPp.....', '...pppPwPppp....', '..p...pPp...p...', '......ppp.......', '.......p........', '................', '................', '................', '................'],
    tech: [
      '................', '........cc......', '.......cc.......', '......cc........', '.....cc.........', '....cccccc......', '.......cc.......',
      '......cc........', '.....cc.........', '....cc..........', '...cc...........', '................', '................', '................', '................', '................'],
    power: [
      '................', '................', '....oooooo......', '...oOoOoOoo.....', '...oOoOoOoOo....', '...oooooooOo....', '...oooooooooo...',
      '...ooOOOOoooo...', '....oooooooo....', '.....oooooo.....', '.....oooooo.....', '................', '................', '................', '................', '................'],
    rust: [
      '................', '......oooo......', '...oo.oOOo.oo...', '...oOooOOooOo...', '....oOOOOOOo....', '.ooooOOkkOOoooo.', '.oOOOOkkkkOOOOo.',
      '.oOOOOkkkkOOOOo.', '.ooooOOkkOOoooo.', '....oOOOOOOo....', '...oOooOOooOo...', '...oo.oOOo.oo...', '......oooo......', '................', '................', '................'],
    rot: [
      '................', '.....llllll.....', '....llllllll....', '...llllllllll...', '...lkkllllkkl...', '...lkkllllkkl...', '...llllkklllL...',
      '....llllllllL...', '.....lblblbL....', '.....lblblb.....', '......L..L......', '......L.........', '................', '................', '................', '................'],
    void: [
      '................', '................', '.....mmmmmm.....', '...mm......mm...', '..m...cccc...m..', '.m...cwwwwc...m.', '.m..cwwkkwwc..m.',
      '.m...cwwwwc...m.', '..m...cccc...m..', '...mm......mm...', '.....mmmmmm.....', '................', '................', '................', '................', '................'],
    lvlup: [
      '................', '.......g........', '......ggg.......', '.....gggGg......', '....gggggGg.....', '...ggggggggG....', '......gggG......',
      '......gggG......', '......gggG......', '......gggG......', '......GGGG......', '................', '................', '................', '................', '................']
  };
  var iconCache = {};
  function iconCanvas(name) {
    if (iconCache[name]) return iconCache[name];
    var rows = ICONS[name] || ICONS.glitch;
    var c = makeCanvas(16, 16), x = c.getContext('2d'), img = x.createImageData(16, 16), d = img.data;
    var filled = new Uint8Array(256);
    for (var y = 0; y < 16; y++) for (var i = 0; i < 16; i++) {
      var ch = (rows[y] || '')[i] || '.', col = ch === 'h' ? hsl((i + y) / 14, 1, 0.65) : IC[ch];
      if (!col) continue;
      var rgb = hex2rgb(col), j = (y * 16 + i) * 4; d[j] = rgb[0]; d[j + 1] = rgb[1]; d[j + 2] = rgb[2]; d[j + 3] = 255; filled[y * 16 + i] = 1;
    }
    for (y = 0; y < 16; y++) for (i = 0; i < 16; i++) {
      if (filled[y * 16 + i]) continue;
      var n = (i > 0 && filled[y * 16 + i - 1]) || (i < 15 && filled[y * 16 + i + 1]) || (y > 0 && filled[(y - 1) * 16 + i]) || (y < 15 && filled[(y + 1) * 16 + i]);
      if (n) { j = (y * 16 + i) * 4; d[j] = 3; d[j + 1] = 5; d[j + 2] = 4; d[j + 3] = 255; }
    }
    x.putImageData(img, 0, 0);
    iconCache[name] = c; return c;
  }
  // ---- LINK icons (§9), painted procedurally into the same char grid
  (function () {
    function canvasRows(fn) {
      var g = []; for (var y = 0; y < 16; y++) g.push('................'.split(''));
      var P = {
        px: function (x, y, ch) { x = Math.round(x); y = Math.round(y); if (x >= 0 && y >= 0 && x < 16 && y < 16) g[y][x] = ch; },
        rect: function (x, y, w, h, ch) { for (var j = y; j < y + h; j++) for (var i = x; i < x + w; i++) P.px(i, j, ch); },
        ring: function (cx, cy, rx, ry, ch, fill) {
          for (var j = 0; j < 16; j++) for (var i = 0; i < 16; i++) {
            var a = (i + 0.5 - cx) / rx, b = (j + 0.5 - cy) / ry, d = a * a + b * b;
            var a2 = (i + 0.5 - cx) / (rx - 1.1), b2 = (j + 0.5 - cy) / (ry - 1.1), d2 = a2 * a2 + b2 * b2;
            if (d <= 1 && (fill || d2 > 1)) P.px(i, j, fill && d2 <= 1 ? fill : ch);
          }
        },
        line: function (x0, y0, x1, y1, ch) { var n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)); for (var k = 0; k <= n; k++) P.px(x0 + (x1 - x0) * k / n, y0 + (y1 - y0) * k / n, ch); }
      };
      fn(P);
      return g.map(function (r) { return r.join(''); });
    }
    ICONS.link = canvasRows(function (P) { // two interlocked chain links
      P.ring(5.5, 8.5, 4.6, 3.2, 'G'); P.ring(10.5, 7.5, 4.6, 3.2, 'g');
      P.px(7, 6, 'G'); P.px(7, 5, 'G'); P.px(8, 11, 'g'); P.px(8, 10, 'g'); // over/under crossings
      P.px(3, 7, 'w'); P.px(9, 5, 'w');
    });
    ICONS.ghost = canvasRows(function (P) { // sheet ghost (async ghost battles)
      P.ring(8, 6.5, 5.5, 5, 'b', 'b'); P.rect(3, 7, 11, 5, 'b');
      P.px(3, 12, 'b'); P.px(5, 12, 'b'); P.px(6, 13, 'b'); P.px(8, 12, 'b'); P.px(10, 12, 'b'); P.px(11, 13, 'b'); P.px(13, 12, 'b');
      P.rect(10, 7, 3, 5, 'B'); P.rect(5, 5, 2, 3, 'k'); P.rect(9, 5, 2, 3, 'k'); P.px(5, 5, 'c'); P.px(9, 5, 'c');
      P.rect(7, 9, 2, 2, 'k');
    });
    ICONS.gift = canvasRows(function (P) { // gift box with bow
      P.rect(2, 7, 12, 7, 'r'); P.rect(2, 7, 12, 1, 'R'); P.rect(1, 5, 14, 3, 'R'); P.rect(1, 7, 14, 1, 'r');
      P.rect(7, 5, 2, 9, 'y'); P.rect(7, 13, 2, 1, 'Y');
      P.px(5, 2, 'y'); P.px(6, 3, 'y'); P.px(4, 3, 'y'); P.px(5, 4, 'y'); P.px(6, 4, 'y'); P.px(7, 4, 'y');
      P.px(10, 2, 'y'); P.px(9, 3, 'y'); P.px(11, 3, 'y'); P.px(10, 4, 'y'); P.px(9, 4, 'y'); P.px(8, 4, 'y');
      P.px(3, 9, 'R');
    });
    ICONS.trade = canvasRows(function (P) { // two arrows swapping
      P.rect(2, 4, 10, 2, 'c'); P.px(11, 2, 'c'); P.rect(11, 3, 2, 4, 'c'); P.px(13, 4, 'c'); P.px(13, 5, 'c'); P.px(11, 7, 'c'); P.px(12, 3, 'c'); P.px(12, 6, 'c');
      P.rect(4, 10, 10, 2, 'm'); P.px(4, 8, 'm'); P.rect(3, 9, 2, 4, 'm'); P.px(2, 10, 'm'); P.px(2, 11, 'm'); P.px(4, 13, 'm'); P.px(3, 9, 'm'); P.px(3, 12, 'm');
    });
    ICONS.qr = canvasRows(function (P) { // mini QR code
      P.rect(1, 1, 14, 14, 'b');
      [[2, 2], [10, 2], [2, 10]].forEach(function (f) { P.rect(f[0], f[1], 4, 4, 'k'); P.rect(f[0] + 1, f[1] + 1, 2, 2, 'b'); });
      [[7, 2], [8, 4], [7, 6], [9, 7], [11, 7], [13, 8], [7, 9], [8, 11], [10, 10], [12, 11], [11, 13], [13, 13], [7, 13], [9, 12], [2, 7], [4, 8], [5, 7]].forEach(function (p) { P.px(p[0], p[1], 'k'); });
    });
    ICONS.signal = canvasRows(function (P) { // signal bars + waves
      P.rect(2, 11, 2, 3, 'G'); P.rect(5, 8, 2, 6, 'g'); P.rect(8, 5, 2, 9, 'g'); P.rect(11, 2, 2, 12, 'w');
      P.px(14, 2, 'c'); P.px(14, 4, 'c'); P.px(14, 6, 'c');
    });
  })();
  art.ICON_NAMES = Object.keys(ICONS);
  art.drawIcon = function (ctx, name, x, y, scale) {
    scale = scale || 1;
    ctx.save(); crisp(ctx);
    ctx.drawImage(iconCanvas(name), 0, 0, 16, 16, Math.round(x), Math.round(y), 16 * scale, 16 * scale);
    ctx.restore();
  };

  // ==========================================================================================
  // BACKDROPS — 240x320. Static base cached; small animated layer drawn each call.
  var BW = 240, BH = 320, bgCache = {};
  var U = art.palette.ui;
  function rng(seed) { var s = seed >>> 0 || 1; return function () { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) % 100000) / 100000; }; }
  function vgrad(x, y0, y1, c0, c1, steps) { // banded vertical gradient (pixel-art style)
    steps = steps || 8; var h = (y1 - y0) / steps;
    for (var i = 0; i < steps; i++) { x.fillStyle = mix(c0, c1, i / (steps - 1)); x.fillRect(0, Math.floor(y0 + i * h), BW, Math.ceil(h) + 1); }
  }
  function dither(x, x0, y0, w, h, col, dens, r) {
    x.fillStyle = col;
    for (var yy = y0; yy < y0 + h; yy++) for (var xx = x0; xx < x0 + w; xx++) if (r() < dens) x.fillRect(xx, yy, 1, 1);
  }
  function scan(x, a) { x.fillStyle = 'rgba(0,0,0,' + (a || 0.18) + ')'; for (var y = 0; y < BH; y += 2) x.fillRect(0, y, BW, 1); }
  function vignette(x) {
    for (var i = 0; i < 6; i++) { x.fillStyle = 'rgba(0,0,0,' + (0.12) + ')'; x.fillRect(0, 0, 6 - i + i * 0, BH); }
    var g = x.createRadialGradient(BW / 2, BH / 2, BH * 0.3, BW / 2, BH / 2, BH * 0.75);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.55)');
    x.fillStyle = g; x.fillRect(0, 0, BW, BH);
  }
  function skyline(x, r, base, col, minH, maxH, winCol, winDens) {
    var xx = 0;
    while (xx < BW) {
      var w = 10 + Math.floor(r() * 22), h = minH + Math.floor(r() * (maxH - minH));
      x.fillStyle = col; x.fillRect(xx, base - h, w, h);
      if (r() < 0.3) x.fillRect(xx + Math.floor(w / 2), base - h - 6 - Math.floor(r() * 10), 1, 8 + Math.floor(r() * 8));
      if (winCol) for (var wy = base - h + 3; wy < base - 2; wy += 3) for (var wx = xx + 2; wx < xx + w - 1; wx += 3) if (r() < winDens) { x.fillStyle = winCol; x.fillRect(wx, wy, 1, 1); }
      xx += w + Math.floor(r() * 3);
    }
  }
  function floorGrid(x, y0, col, col2) {
    x.fillStyle = col2; x.fillRect(0, y0, BW, BH - y0);
    x.fillStyle = col;
    for (var i = 0; i < 12; i++) { var yy = y0 + Math.floor(Math.pow(i / 11, 1.8) * (BH - y0)); x.fillRect(0, yy, BW, 1); }
    for (var k = -12; k <= 12; k++) {
      for (var yy2 = y0; yy2 < BH; yy2++) { var f = (yy2 - y0) / (BH - y0); x.fillRect(Math.round(BW / 2 + k * (6 + f * 30)), yy2, 1, 1); }
    }
  }
  var BG = {
    home: function (x, r) {
      vgrad(x, 0, 200, '#06100a', '#0d1a12', 6);
      // window with rainy city & neon
      x.fillStyle = '#020403'; x.fillRect(132, 28, 92, 92);
      vgrad2(x, 134, 30, 88, 88, '#0a1630', '#2a1030');
      skyline(x, r, 118, '#05070c', 20, 60, '#ffd23f', 0.12);
      x.fillStyle = '#0d1611'; x.fillRect(130, 26, 96, 3); x.fillRect(130, 119, 96, 4); x.fillRect(130, 26, 3, 96); x.fillRect(176, 26, 3, 96); x.fillRect(223, 26, 3, 96);
      // neon sign
      x.fillStyle = U.red2; x.fillRect(146, 46, 22, 2); x.fillRect(146, 46, 2, 10); x.fillRect(146, 54, 22, 2);
      x.fillStyle = U.green; x.fillRect(188, 60, 2, 14); x.fillRect(188, 72, 12, 2);
      // wall bricks
      x.fillStyle = '#0a140e';
      for (var by = 0; by < 200; by += 8) for (var bx = (by / 8) % 2 ? -8 : 0; bx < 130; bx += 16) x.fillRect(bx, by, 15, 1), x.fillRect(bx, by, 1, 7);
      dither(x, 0, 0, 130, 200, '#0f1d15', 0.05, r);
      // shelf with CRT
      x.fillStyle = '#1a120c'; x.fillRect(12, 92, 70, 4);
      x.fillStyle = '#222a26'; x.fillRect(22, 66, 30, 26); x.fillStyle = '#06120a'; x.fillRect(25, 69, 24, 18);
      x.fillStyle = U.green3; for (var i = 0; i < 4; i++) x.fillRect(27, 71 + i * 4, 8 + (i * 5) % 14, 1);
      x.fillStyle = '#2a1a10'; x.fillRect(58, 80, 8, 12); x.fillStyle = U.rust; x.fillRect(59, 78, 6, 2);
      // floor
      floorGrid(x, 200, '#14301e', '#07100a');
      // cables
      x.fillStyle = '#0a0a0a'; for (i = 0; i < 40; i++) x.fillRect(80 + i, 200 + Math.round(Math.sin(i / 6) * 2), 1, 2);
      scan(x, 0.15); vignette(x);
    },
    battle_rust: function (x, r) {
      vgrad(x, 0, 170, '#1a0a06', '#6a2a10', 10);
      // smog sun
      x.fillStyle = '#c8501a'; circle(x, 176, 70, 22); x.fillStyle = '#e07a2a'; circle(x, 176, 70, 16);
      for (var y = 56; y < 90; y += 4) { x.fillStyle = '#3a160a'; x.fillRect(150, y, 52, 1); }
      skyline(x, r, 150, '#20100a', 30, 90, '#e07a2a', 0.05);
      // junk piles
      junk(x, r, 170, '#2a1a12', '#4a2a16');
      // chain link fence
      x.fillStyle = 'rgba(160,160,170,0.18)';
      for (var i = -200; i < BW; i += 8) for (var k = 0; k < 60; k++) { x.fillRect(i + k, 110 + k, 1, 1); x.fillRect(i + 60 - k, 110 + k, 1, 1); }
      x.fillStyle = '#3a2a22'; x.fillRect(0, 108, BW, 2);
      // ground: oily dirt
      vgrad(x, 170, BH, '#2a160c', '#100804', 6);
      dither(x, 0, 170, BW, 150, '#3a2010', 0.025, r);
      dither(x, 0, 170, BW, 150, '#0a0604', 0.02, r);
      x.fillStyle = '#0c0a10'; ell(x, 60, 280, 40, 6); x.fillStyle = '#1a1830'; x.fillRect(40, 279, 20, 1);
      scan(x, 0.12); vignette(x);
    },
    battle_rot: function (x, r) {
      vgrad(x, 0, BH, '#060a04', '#0e1608', 8);
      // tunnel arch rings
      for (var i = 0; i < 5; i++) {
        var w = 230 - i * 40, h = 200 - i * 34, cx = 120, cy = 150;
        x.strokeStyle = i % 2 ? '#1a2410' : '#141c0c'; x.lineWidth = 10 - i;
        x.beginPath(); x.ellipse(cx, cy, w / 2, h / 2, 0, Math.PI, 0); x.stroke();
      }
      x.fillStyle = '#020302'; x.beginPath(); x.ellipse(120, 150, 50, 30, 0, Math.PI, 0); x.fill();
      // bricks
      x.fillStyle = '#1e2a14';
      for (var by = 0; by < 150; by += 6) for (var bx = (by / 6) % 2 ? -6 : 0; bx < BW; bx += 12) if (r() < 0.5) x.fillRect(bx, by, 11, 1);
      // pipes
      x.fillStyle = '#2a3a1a'; x.fillRect(0, 40, BW, 8); x.fillStyle = '#3e5426'; x.fillRect(0, 41, BW, 2);
      x.fillStyle = '#1a2410'; for (i = 10; i < BW; i += 46) x.fillRect(i, 38, 4, 12);
      x.fillStyle = '#2a3a1a'; x.fillRect(200, 48, 8, 110); x.fillStyle = '#3e5426'; x.fillRect(201, 48, 2, 110);
      // slime water
      vgrad(x, 160, BH, '#1a3a10', '#0a1606', 6);
      x.fillStyle = '#3e7a1e'; for (i = 0; i < 30; i++) x.fillRect(Math.floor(r() * BW), 160 + Math.floor(r() * 160), 6 + Math.floor(r() * 18), 1);
      x.fillStyle = '#1a2410'; x.fillRect(0, 158, BW, 3);
      // mushrooms on walls
      for (i = 0; i < 6; i++) { var mx = Math.floor(r() * BW), my = 60 + Math.floor(r() * 90); x.fillStyle = '#6a3a8a'; x.fillRect(mx, my, 4, 2); x.fillStyle = '#c8c090'; x.fillRect(mx + 1, my + 2, 1, 2); }
      scan(x, 0.12); vignette(x);
    },
    battle_void: function (x, r) {
      x.fillStyle = '#04030a'; x.fillRect(0, 0, BW, BH);
      // stars / static
      for (var i = 0; i < 120; i++) { x.fillStyle = r() < 0.5 ? '#2a2a4a' : '#4a3a6a'; x.fillRect(Math.floor(r() * BW), Math.floor(r() * 170), 1, 1); }
      // huge eye/portal on horizon
      x.fillStyle = '#120a2a'; circle(x, 120, 150, 70);
      x.strokeStyle = '#2a1a5a'; x.lineWidth = 1;
      for (i = 0; i < 4; i++) { x.beginPath(); x.arc(120, 150, 30 + i * 12, 0, Math.PI * 2); x.stroke(); }
      x.fillStyle = '#3a1a4a'; x.beginPath(); x.ellipse(120, 150, 40, 12, 0, 0, Math.PI * 2); x.fill();
      x.fillStyle = '#ff3fb4'; x.fillRect(110, 147, 20, 6); x.fillStyle = '#04030a'; x.fillRect(118, 146, 4, 8);
      // perspective grid floor
      x.fillStyle = '#04030a'; x.fillRect(0, 160, BW, BH - 160);
      x.fillStyle = '#1a6a7a';
      for (i = 0; i < 14; i++) { var yy = 160 + Math.floor(Math.pow(i / 13, 2) * 160); x.fillRect(0, yy, BW, 1); }
      for (var k = -20; k <= 20; k++) for (var y2 = 160; y2 < BH; y2++) { var f = (y2 - 160) / 160; x.fillRect(Math.round(120 + k * (3 + f * 26)), y2, 1, 1); }
      x.fillStyle = U.cyan; x.fillRect(0, 160, BW, 1);
      // floating glyph blocks
      for (i = 0; i < 10; i++) { x.fillStyle = r() < 0.5 ? '#2a1a4a' : '#0a3a44'; x.fillRect(Math.floor(r() * BW), Math.floor(20 + r() * 120), 3 + Math.floor(r() * 8), 2 + Math.floor(r() * 4)); }
      scan(x, 0.15); vignette(x);
    },
    arena: function (x, r) {
      vgrad(x, 0, 140, '#060404', '#1a0808', 6);
      // crowd silhouettes
      for (var row = 0; row < 4; row++) for (var i = 0; i < 30; i++) {
        var cx = i * 8 + (row % 2) * 4 + Math.floor(r() * 3), cy = 60 + row * 16;
        x.fillStyle = mix('#0a0606', '#2a1414', row / 4); x.fillRect(cx, cy, 6, 12); x.fillRect(cx + 1, cy - 4, 4, 4);
        if (r() < 0.08) { x.fillStyle = r() < 0.5 ? U.red2 : U.green; x.fillRect(cx + 2, cy - 3, 1, 1); }
      }
      // floodlights
      [30, 210].forEach(function (lx) {
        x.fillStyle = '#3a3a3a'; x.fillRect(lx - 1, 0, 2, 40);
        x.fillStyle = '#e8e2d0'; x.fillRect(lx - 8, 4, 16, 6);
        var g = x.createLinearGradient(0, 10, 0, 220); g.addColorStop(0, 'rgba(232,226,208,0.18)'); g.addColorStop(1, 'rgba(232,226,208,0)');
        x.fillStyle = g; x.beginPath(); x.moveTo(lx - 8, 10); x.lineTo(lx + 8, 10); x.lineTo(120 + (lx - 120) * 0.2 + 50, 220); x.lineTo(120 + (lx - 120) * 0.2 - 50, 220); x.fill();
      });
      // red banners
      [[50, 'CB'], [190, 'XX']].forEach(function (b) { x.fillStyle = '#6a0a12'; x.fillRect(b[0] - 10, 20, 20, 34); x.fillStyle = U.red; x.fillRect(b[0] - 10, 20, 20, 2); x.fillStyle = '#e8e2d0'; x.fillRect(b[0] - 3, 30, 6, 6); x.fillStyle = '#6a0a12'; x.fillRect(b[0] - 1, 32, 2, 2); });
      // cage
      x.fillStyle = '#1a1414'; x.fillRect(0, 134, BW, 4);
      // floor: octagon mat
      vgrad(x, 138, BH, '#1a1010', '#0a0606', 5);
      x.strokeStyle = '#4a1418'; x.lineWidth = 2; x.beginPath(); x.ellipse(120, 230, 112, 70, 0, 0, Math.PI * 2); x.stroke();
      x.strokeStyle = '#2a0c10'; x.beginPath(); x.ellipse(120, 230, 60, 36, 0, 0, Math.PI * 2); x.stroke();
      x.fillStyle = 'rgba(160,140,140,0.12)';
      for (var i2 = -300; i2 < BW; i2 += 10) for (var k = 0; k < 130; k++) { x.fillRect(i2 + k, 4 + k, 1, 1); x.fillRect(i2 + 130 - k, 4 + k, 1, 1); }
      scan(x, 0.12); vignette(x);
    },
    scan: function (x, r) {
      x.fillStyle = '#030504'; x.fillRect(0, 0, BW, BH);
      x.fillStyle = '#0a1a10';
      for (var y = 0; y < BH; y += 10) x.fillRect(0, y, BW, 1);
      for (var xx = 0; xx < BW; xx += 10) x.fillRect(xx, 0, 1, BH);
      // falling code columns (static base)
      for (var i = 0; i < 40; i++) { var cx = Math.floor(r() * 48) * 5, cy = Math.floor(r() * 64) * 5, len = 3 + Math.floor(r() * 10); for (var k = 0; k < len; k++) { x.fillStyle = k === len - 1 ? '#3fa868' : '#12301c'; x.fillRect(cx, cy + k * 5, 3, 3); } }
      // viewfinder frame
      x.fillStyle = U.green;
      [[30, 70], [210, 70], [30, 230], [210, 230]].forEach(function (p, j) {
        var dx = j % 2 ? -1 : 1, dy = j > 1 ? -1 : 1;
        x.fillRect(p[0] - (dx < 0 ? 16 : 0), p[1] - (dy < 0 ? 2 : 0), 16, 2); x.fillRect(p[0] - (dx < 0 ? 2 : 0), p[1] - (dy < 0 ? 16 : 0), 2, 16);
      });
      x.fillStyle = '#1f5a3a'; x.fillRect(30, 68, 180, 1); x.fillRect(30, 231, 180, 1);
      scan(x, 0.2); vignette(x);
    },
    hatch: function (x, r) {
      vgrad(x, 0, BH, '#0a0604', '#1a0e06', 8);
      // incubator tube
      x.fillStyle = '#1a1a1e'; x.fillRect(70, 40, 100, 14); x.fillRect(70, 240, 100, 20);
      x.fillStyle = '#2a2a30'; x.fillRect(72, 42, 96, 4); x.fillRect(72, 242, 96, 4);
      var g = x.createRadialGradient(120, 170, 10, 120, 150, 90); g.addColorStop(0, 'rgba(255,150,60,0.35)'); g.addColorStop(1, 'rgba(255,90,20,0.04)');
      x.fillStyle = '#120a06'; x.fillRect(78, 54, 84, 186); x.fillStyle = g; x.fillRect(78, 54, 84, 186);
      x.fillStyle = 'rgba(255,240,220,0.15)'; x.fillRect(84, 58, 4, 178); x.fillRect(150, 58, 2, 178);
      // heat coils
      x.fillStyle = '#e07a2a'; for (var i = 0; i < 6; i++) x.fillRect(80, 224 + (i % 2) * 4, 80, 1);
      x.fillStyle = '#ffb060'; for (i = 0; i < 20; i++) x.fillRect(82 + i * 4, 226, 2, 1);
      // cables & side panels
      x.fillStyle = '#121014'; x.fillRect(10, 80, 40, 120); x.fillRect(190, 80, 40, 120);
      for (i = 0; i < 8; i++) { x.fillStyle = r() < 0.5 ? U.green3 : '#3a1a0a'; x.fillRect(16, 88 + i * 13, 28, 8); x.fillStyle = r() < 0.4 ? U.red2 : U.green; x.fillRect(18, 90 + i * 13, 2, 2); }
      for (i = 0; i < 8; i++) { x.fillStyle = '#1a1210'; x.fillRect(196, 88 + i * 13, 28, 8); x.fillStyle = U.rust; x.fillRect(198 + Math.floor(r() * 20), 91 + i * 13, 4, 2); }
      x.fillStyle = '#0a0808'; for (i = 0; i < 70; i++) { x.fillRect(50 + i * 0.3, 200 + Math.round(Math.sin(i / 8) * 10) + i, 2, 1); }
      floorGrid(x, 260, '#2a160a', '#0a0604');
      scan(x, 0.12); vignette(x);
    },
    breed: function (x, r) {
      vgrad(x, 0, BH, '#08040c', '#140818', 8);
      // two pods
      [52, 188].forEach(function (px, j) {
        x.fillStyle = '#1a1420'; x.fillRect(px - 30, 60, 60, 10); x.fillRect(px - 30, 200, 60, 14);
        var g = x.createLinearGradient(0, 70, 0, 200); g.addColorStop(0, j ? 'rgba(255,63,180,0.12)' : 'rgba(63,240,255,0.12)'); g.addColorStop(1, j ? 'rgba(255,63,180,0.3)' : 'rgba(63,240,255,0.3)');
        x.fillStyle = '#0a0610'; x.fillRect(px - 26, 70, 52, 130); x.fillStyle = g; x.fillRect(px - 26, 70, 52, 130);
        x.fillStyle = 'rgba(255,255,255,0.12)'; x.fillRect(px - 22, 74, 3, 122);
        for (var i = 0; i < 8; i++) { x.fillStyle = j ? '#ff8ad8' : '#8af8ff'; x.fillRect(px - 20 + Math.floor(r() * 40), 80 + Math.floor(r() * 110), 1, 1); }
      });
      // DNA helix in the middle
      for (var y = 60; y < 210; y++) {
        var a = y / 9, x1 = 120 + Math.sin(a) * 10, x2 = 120 - Math.sin(a) * 10;
        x.fillStyle = U.cyan; x.fillRect(Math.round(x1), y, 2, 1);
        x.fillStyle = U.magenta; x.fillRect(Math.round(x2), y, 2, 1);
        if (y % 6 === 0) { x.fillStyle = '#4a3a5a'; x.fillRect(Math.round(Math.min(x1, x2)) + 2, y, Math.max(0, Math.round(Math.abs(x1 - x2)) - 2), 1); }
      }
      // pipes to bottom egg dock
      x.fillStyle = '#2a2030'; x.fillRect(52, 214, 4, 40); x.fillRect(184, 214, 4, 40); x.fillRect(52, 252, 136, 4);
      x.fillStyle = '#1a1420'; x.fillRect(100, 256, 40, 10);
      floorGrid(x, 266, '#2a1438', '#08040c');
      scan(x, 0.12); vignette(x);
    },
    link: function (x, r) { // two devices joined by a data cable, signal glyphs, goat_os grime
      vgrad(x, 0, BH, '#030807', '#0a1612', 8);
      // background code glyph columns
      for (var i = 0; i < 30; i++) { var cx = Math.floor(r() * 48) * 5, cy = Math.floor(r() * 50) * 5, len = 2 + Math.floor(r() * 7); for (var k = 0; k < len; k++) { x.fillStyle = k === len - 1 ? '#1f5a3a' : '#0c2416'; x.fillRect(cx, cy + k * 5, 3, 3); } }
      dither(x, 0, 0, BW, BH, '#101c16', 0.03, r);
      // left: phone/handheld scanner
      x.fillStyle = '#05080a'; x.fillRect(16, 96, 64, 112);
      x.fillStyle = '#1a221d'; x.fillRect(18, 98, 60, 108); x.fillStyle = '#2a362f'; x.fillRect(18, 98, 60, 1);
      x.fillStyle = '#031008'; x.fillRect(24, 106, 48, 56); x.fillStyle = '#1f5a3a'; x.fillRect(24, 106, 48, 1);
      x.fillStyle = '#e07a2a'; x.fillRect(30, 170, 36, 8); x.fillStyle = '#d11a2a'; x.fillRect(58, 184, 10, 10); x.fillStyle = '#3a4640'; x.fillRect(42, 188, 10, 10);
      x.fillStyle = '#3a4a40'; for (i = 0; i < 6; i++) x.fillRect(26, 184 + i * 3, 10, 1);
      // right: the pocket device (orange square handheld)
      x.fillStyle = '#05080a'; x.fillRect(158, 110, 68, 74);
      x.fillStyle = '#c85a1a'; x.fillRect(160, 112, 64, 70); x.fillStyle = '#ff8a3a'; x.fillRect(160, 112, 64, 2); x.fillStyle = '#7a3008'; x.fillRect(160, 180, 64, 2);
      x.fillStyle = '#031008'; x.fillRect(166, 120, 40, 52); x.fillStyle = '#1f5a3a'; x.fillRect(166, 120, 40, 1);
      x.fillStyle = '#3a1a08'; x.fillRect(212, 124, 8, 40); x.fillStyle = '#ffb060'; for (i = 0; i < 6; i++) x.fillRect(212, 126 + i * 7, 8, 1);
      // cable: sagging curve between the two devices
      for (var t2 = 0; t2 <= 1; t2 += 0.004) {
        var px = 48 + (192 - 48) * t2, py = 208 + Math.sin(t2 * Math.PI) * 52 - t2 * 26;
        x.fillStyle = '#05080a'; x.fillRect(Math.round(px) - 1, Math.round(py) - 1, 4, 4);
        x.fillStyle = '#2a3a32'; x.fillRect(Math.round(px), Math.round(py), 2, 2);
      }
      x.fillStyle = '#5a6a60'; x.fillRect(44, 206, 8, 6); x.fillRect(188, 180, 8, 6); // plugs
      // signal glyph arcs above
      x.strokeStyle = '#1f5a3a'; x.lineWidth = 1;
      for (i = 0; i < 3; i++) { x.beginPath(); x.arc(120, 96, 10 + i * 9, Math.PI * 1.15, Math.PI * 1.85); x.stroke(); }
      x.fillStyle = '#3fa868'; x.fillRect(119, 94, 3, 3);
      floorGrid(x, 268, '#10301e', '#040a07');
      scan(x, 0.14); vignette(x);
    },
    lab: function (x, r) {
      vgrad(x, 0, BH, '#04080a', '#0a1418', 8);
      // wall panels
      for (var i = 0; i < 6; i++) { x.fillStyle = '#0c181c'; x.fillRect(i * 40 + 2, 20, 36, 150); x.fillStyle = '#122228'; x.fillRect(i * 40 + 2, 20, 36, 2); }
      // monitors with graphs
      [[20, 40], [150, 40]].forEach(function (m) {
        x.fillStyle = '#1a262a'; x.fillRect(m[0], m[1], 70, 46); x.fillStyle = '#031008'; x.fillRect(m[0] + 3, m[1] + 3, 64, 40);
        x.fillStyle = U.green3; for (var k = 0; k < 6; k++) x.fillRect(m[0] + 3, m[1] + 6 + k * 7, 64, 1);
        x.fillStyle = U.green; var yy = m[1] + 30; for (var k2 = 0; k2 < 62; k2++) { yy += Math.round((r() - 0.55) * 3); yy = Math.max(m[1] + 6, Math.min(m[1] + 40, yy)); x.fillRect(m[0] + 4 + k2, yy, 1, 1); }
      });
      // warning stripes
      for (i = 0; i < BW; i += 8) { x.fillStyle = '#c8a020'; x.fillRect(i, 170, 4, 6); x.fillStyle = '#141008'; x.fillRect(i + 4, 170, 4, 6); }
      // treadmill/platform
      floorGrid(x, 176, '#103038', '#040a0c');
      x.fillStyle = '#1a2a30'; x.fillRect(60, 250, 120, 10); x.fillStyle = '#2a4048'; x.fillRect(60, 250, 120, 2);
      x.fillStyle = '#0a1418'; for (i = 64; i < 176; i += 6) x.fillRect(i, 253, 3, 5);
      scan(x, 0.12); vignette(x);
    }
  };
  function vgrad2(x, x0, y0, w, h, c0, c1) { for (var i = 0; i < 8; i++) { x.fillStyle = mix(c0, c1, i / 7); x.fillRect(x0, y0 + Math.floor(i * h / 8), w, Math.ceil(h / 8)); } }
  function circle(x, cx, cy, r) { x.beginPath(); x.arc(cx, cy, r, 0, Math.PI * 2); x.fill(); }
  function ell(x, cx, cy, rx, ry) { x.beginPath(); x.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2); x.fill(); }
  function junk(x, r, base, c1, c2) {
    for (var i = 0; i < 9; i++) {
      var cx = Math.floor(r() * BW), w = 30 + Math.floor(r() * 50), h = 14 + Math.floor(r() * 30);
      x.fillStyle = i % 2 ? c1 : c2;
      x.beginPath(); x.moveTo(cx - w / 2, base); x.lineTo(cx - w / 4, base - h * 0.7); x.lineTo(cx, base - h); x.lineTo(cx + w / 3, base - h * 0.6); x.lineTo(cx + w / 2, base); x.fill();
      if (r() < 0.6) { x.fillStyle = '#5a3a20'; x.fillRect(cx - 4, base - h + 4, 8, 4); }
      if (r() < 0.4) { x.fillStyle = '#6a6a70'; x.fillRect(cx + 2, base - h - 6, 1, 8); }
    }
  }
  function bgCanvas(kind) {
    if (bgCache[kind]) return bgCache[kind];
    var c = makeCanvas(BW, BH), x = c.getContext('2d'); crisp(x);
    var seed = 0; for (var i = 0; i < kind.length; i++) seed = seed * 31 + kind.charCodeAt(i);
    (BG[kind] || BG.home)(x, rng(seed + 7));
    bgCache[kind] = c; return c;
  }
  art.BACKDROPS = Object.keys(BG);
  art.drawBackdrop = function (ctx, kind, t) {
    t = t || 0;
    ctx.save(); crisp(ctx);
    ctx.drawImage(bgCanvas(kind), 0, 0);
    // animated layer (cheap: a handful of rects)
    var i, k;
    switch (kind) {
      case 'home': // rain in the window + neon flicker + CRT cursor
        ctx.fillStyle = 'rgba(120,160,200,0.5)';
        for (i = 0; i < 14; i++) { var rx = 134 + ((i * 37) % 88), ry = 30 + ((t / 6 + i * 29) % 84); ctx.fillRect(rx, ry, 1, 3); }
        if ((t / 120 | 0) % 23 === 0) { ctx.fillStyle = 'rgba(0,0,0,0.7)'; ctx.fillRect(146, 46, 22, 10); }
        if ((t / 400 | 0) % 2) { ctx.fillStyle = U.green; ctx.fillRect(27 + 14, 83, 3, 2); }
        break;
      case 'battle_rust': // drifting embers
        for (i = 0; i < 8; i++) { ctx.fillStyle = i % 2 ? U.rust : '#ffb060'; ctx.fillRect((i * 53 + t / 40) % BW, 200 - ((t / 25 + i * 41) % 200), 1, 1); }
        break;
      case 'battle_rot': // drips from the pipe + surface ripples
        for (i = 0; i < 4; i++) { var dx = 20 + i * 57, dy = 48 + ((t / 8 + i * 40) % 112); ctx.fillStyle = '#7ac83a'; ctx.fillRect(dx, dy, 1, 2); }
        ctx.fillStyle = 'rgba(120,200,60,0.4)'; for (i = 0; i < 4; i++) ctx.fillRect(20 + i * 57 - ((t / 50) % 6), 162, 2 + ((t / 50) % 6) * 2, 1);
        break;
      case 'battle_void': // portal pulse + glitch bars
        if ((t / 90 | 0) % 17 === 0) { ctx.fillStyle = 'rgba(255,63,180,0.35)'; ctx.fillRect(0, (t / 7) % 160, BW, 2); }
        ctx.fillStyle = ((t / 600 | 0) % 2) ? U.magenta : '#c02a8a'; ctx.fillRect(118, 146, 4, 8);
        break;
      case 'arena': // camera flashes in the crowd
        for (i = 0; i < 3; i++) { k = (t / 160 | 0) + i * 13; if (hash2(k, i, 9) < 0.35) { ctx.fillStyle = '#ffffff'; ctx.fillRect(Math.floor(hash2(k, 1, i) * BW), 56 + Math.floor(hash2(k, 2, i) * 60), 2, 2); } }
        break;
      case 'scan': // moving scan line
        var sy = 72 + ((t / 8) % 156);
        ctx.fillStyle = 'rgba(255,74,87,0.85)'; ctx.fillRect(32, sy, 176, 1);
        ctx.fillStyle = 'rgba(255,74,87,0.25)'; ctx.fillRect(32, sy - 2, 176, 1); ctx.fillRect(32, sy + 2, 176, 1);
        break;
      case 'hatch': // rising heat bubbles
        for (i = 0; i < 6; i++) { ctx.fillStyle = 'rgba(255,190,120,0.5)'; ctx.fillRect(86 + i * 13, 222 - ((t / 20 + i * 31) % 160), 1 + (i % 2), 1 + (i % 2)); }
        break;
      case 'breed': // bubbles in pods
        for (i = 0; i < 8; i++) { ctx.fillStyle = i % 2 ? '#8af8ff' : '#ff8ad8'; ctx.fillRect((i % 2 ? 188 : 52) - 18 + (i * 11) % 36, 196 - ((t / 18 + i * 37) % 124), 2, 2); }
        break;
      case 'link': // data packets running both ways along the cable + screen flicker + signal pulse
        for (i = 0; i < 6; i++) {
          var dirn = i % 2 ? -1 : 1, p = ((t / 1400 + i / 6) % 1); if (dirn < 0) p = 1 - p;
          var qx = 48 + 144 * p, qy = 208 + Math.sin(p * Math.PI) * 52 - p * 26;
          ctx.fillStyle = dirn > 0 ? U.cyan : U.magenta; ctx.fillRect(Math.round(qx), Math.round(qy) - 1, 3, 3);
        }
        ctx.fillStyle = 'rgba(125,255,160,0.18)'; ctx.fillRect(24, 106 + ((t / 30) % 56), 48, 1); ctx.fillRect(166, 120 + ((t / 34) % 52), 40, 1);
        var ring = (t / 700) % 1; ctx.strokeStyle = 'rgba(125,255,160,' + (0.6 * (1 - ring)) + ')'; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.arc(120, 96, 6 + ring * 34, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke();
        break;
      case 'lab': // monitor sweep
        ctx.fillStyle = 'rgba(125,255,160,0.25)'; var mx = (t / 20) % 64; ctx.fillRect(23 + mx, 43, 1, 40); ctx.fillRect(153 + mx, 43, 1, 40);
        break;
    }
    ctx.restore();
  };
  // pixel platform for battle stands. x,y = centre.
  art.drawPlatform = function (ctx, x, y, tribe, w) {
    w = w || 56; var h = Math.round(w / 4.5);
    var cols = [['#3a2414', '#6a3a1a', '#e07a2a'], ['#14220c', '#2e4a18', '#8fd14f'], ['#0a0a1e', '#1a1a3a', '#3ff0ff']][tribe == null ? 0 : tribe] || ['#1a1a1a', '#2a2a2a', '#7dffa0'];
    ctx.save(); crisp(ctx);
    ctx.fillStyle = 'rgba(0,0,0,0.5)'; ell(ctx, x, y + 3, w / 2 + 2, h / 2 + 1);
    ctx.fillStyle = cols[0]; ell(ctx, x, y + 1, w / 2, h / 2);
    ctx.fillStyle = cols[1]; ell(ctx, x, y, w / 2 - 1, h / 2 - 1);
    ctx.fillStyle = cols[2]; ctx.globalAlpha = 0.6;
    for (var i = -w / 2 + 6; i < w / 2 - 6; i += 4) ctx.fillRect(Math.round(x + i), Math.round(y - h / 2 + 2), 2, 1);
    ctx.restore();
  };

  // ==========================================================================================
  // FX — art.fx(ctx, name, {x, y, t, scale, color}) ; t = ms since the effect started.
  // Returns true while still playing, false when finished (art.FX_DUR[name] ms).
  art.FX_DUR = { hit: 260, crit: 420, magic: 520, tech: 480, power: 420, heal: 700, capture: 900, dissolve: 900, sparkle: 600, levelup: 900, hatch_burst: 800, trade: 1400, connect: 900 };
  function px(ctx, x, y, s, c) { ctx.fillStyle = c; ctx.fillRect(Math.round(x), Math.round(y), s, s); }
  var FX = {
    hit: function (c, x, y, k, s) {
      var r = 4 + k * 10;
      for (var i = 0; i < 8; i++) { var a = i * Math.PI / 4; px(c, x + Math.cos(a) * r, y + Math.sin(a) * r, s * 2, k < 0.5 ? '#ffffff' : '#ffd23f'); }
      if (k < 0.3) { px(c, x - 3 * s, y - 3 * s, s * 6, '#ffffff'); }
    },
    crit: function (c, x, y, k, s) {
      c.globalAlpha = 1 - k;
      for (var i = 0; i < 12; i++) { var a = i * Math.PI / 6 + 0.2, r0 = 4 + k * 8, r1 = r0 + 6 + (i % 2) * 8; c.strokeStyle = i % 2 ? '#ff4a57' : '#ffffff'; c.lineWidth = s * 2; c.beginPath(); c.moveTo(x + Math.cos(a) * r0, y + Math.sin(a) * r0); c.lineTo(x + Math.cos(a) * r1, y + Math.sin(a) * r1); c.stroke(); }
      if (k < 0.25) { c.fillStyle = '#ffffff'; c.fillRect(x - 8, y - 8, 16, 16); }
    },
    magic: function (c, x, y, k, s) { // spiral of purple runes closing in
      for (var i = 0; i < 10; i++) { var a = i * 0.63 + k * 6, r = (1 - k) * 22 + 2; px(c, x + Math.cos(a) * r, y + Math.sin(a) * r * 0.8, s * 2, i % 2 ? '#c86bff' : '#ffffff'); }
      if (k > 0.7) { c.globalAlpha = (1 - k) * 3; px(c, x - 4, y - 4, 8, '#c86bff'); }
    },
    tech: function (c, x, y, k, s) { // zigzag lightning bolts + scan squares
      c.strokeStyle = '#3ff0ff'; c.lineWidth = s * 2; c.globalAlpha = 1 - k * 0.6;
      for (var b = 0; b < 2; b++) {
        c.beginPath(); var yy = y - 18, xx = x + (b ? 6 : -6); c.moveTo(xx, yy);
        for (var i = 0; i < 5; i++) { yy += 7; xx += ((i + b + Math.floor(k * 10)) % 2 ? 5 : -5); c.lineTo(xx, yy); }
        c.stroke();
      }
      c.strokeStyle = '#ffffff'; c.lineWidth = 1; var q = 4 + k * 16; c.strokeRect(x - q, y - q, q * 2, q * 2);
    },
    power: function (c, x, y, k, s) { // shockwave ring + debris
      c.strokeStyle = '#ff6a3a'; c.lineWidth = s * 3 * (1 - k) + 1; c.globalAlpha = 1 - k;
      c.beginPath(); c.ellipse(x, y, 4 + k * 24, (4 + k * 24) * 0.6, 0, 0, Math.PI * 2); c.stroke();
      for (var i = 0; i < 6; i++) { var a = -Math.PI * (0.1 + i * 0.16); px(c, x + Math.cos(a) * k * 26, y + Math.sin(a) * k * 26 + k * k * 30, s * 2, i % 2 ? '#e07a2a' : '#ffd23f'); }
    },
    heal: function (c, x, y, k, s) { // rising green plus signs
      for (var i = 0; i < 6; i++) {
        var px0 = x - 14 + ((i * 11) % 28), py0 = y + 8 - ((k * 40 + i * 7) % 30); c.globalAlpha = 1 - k;
        c.fillStyle = i % 2 ? '#7dffa0' : '#ffffff'; c.fillRect(px0 - s, py0 - 3 * s, 2 * s, 6 * s); c.fillRect(px0 - 3 * s, py0 - s, 6 * s, 2 * s);
      }
    },
    capture: function (c, x, y, k, s) { // shackle chains closing to a point then a flash
      var r = (1 - Math.min(1, k * 1.4)) * 28;
      for (var i = 0; i < 16; i++) { var a = i * Math.PI / 8 + k * 3; px(c, x + Math.cos(a) * r, y + Math.sin(a) * r, s * 2, i % 2 ? '#9aa6b0' : '#e8e2d0'); }
      if (k > 0.7) { c.globalAlpha = (1 - k) / 0.3; c.fillStyle = '#7dffa0'; c.fillRect(x - 10, y - 1, 20, 2); c.fillRect(x - 1, y - 10, 2, 20); }
    },
    dissolve: function (c, x, y, k, s) { // pixels drifting up into green code
      for (var i = 0; i < 24; i++) {
        var ox = (hash2(i, 1, 4) - 0.5) * 28, oy = (hash2(i, 2, 4) - 0.5) * 28 - k * (20 + hash2(i, 3, 4) * 30);
        c.globalAlpha = Math.max(0, 1 - k * (0.8 + hash2(i, 5, 4)));
        px(c, x + ox, y + oy, s * 2, i % 3 ? '#3fa868' : '#7dffa0');
      }
    },
    sparkle: function (c, x, y, k, s) {
      for (var i = 0; i < 4; i++) { var kk = (k + i * 0.25) % 1; drawSpark(c, x + (hash2(i, 7, 1) - 0.5) * 24, y + (hash2(i, 8, 1) - 0.5) * 24, s, kk < 0.5 ? 2 : 1, i % 2 ? '#ffffff' : '#ffd23f'); }
    },
    levelup: function (c, x, y, k, s) { // green arrows rising + ring
      c.globalAlpha = 1 - k;
      for (var i = 0; i < 3; i++) {
        var ax = x - 12 + i * 12, ay = y + 10 - k * 30 - (i % 2) * 6;
        c.fillStyle = '#7dffa0'; c.fillRect(ax - s, ay, 2 * s, 6 * s); c.fillRect(ax - 3 * s, ay + 2 * s, 6 * s, s); c.fillRect(ax - 2 * s, ay + s, 4 * s, s);
      }
      c.strokeStyle = '#7dffa0'; c.lineWidth = 1; c.beginPath(); c.ellipse(x, y + 14, 8 + k * 18, 3 + k * 5, 0, 0, Math.PI * 2); c.stroke();
    },
    trade: function (c, x, y, k, s, o) { // two beasts' data streams crossing: cyan from the left, magenta from the right
      var dx = (o && o.dx) || 64 * s, x1 = x - dx, x2 = x + dx;
      for (var i = 0; i < 18; i++) {
        var p = (k * 1.6 - i * 0.04); if (p < 0 || p > 1) continue;
        var arc = Math.sin(p * Math.PI) * 14 * s;
        px(c, x1 + (x2 - x1) * p, y - arc + (i % 3) * s, s * 2, i % 4 ? '#3ff0ff' : '#ffffff');
        px(c, x2 + (x1 - x2) * p, y + arc - (i % 3) * s, s * 2, i % 4 ? '#ff3fb4' : '#ffffff');
      }
      if (k > 0.45 && k < 0.65) { c.globalAlpha = 1 - Math.abs(k - 0.55) * 10; drawSpark(c, x, y, s * 2, 3, '#ffffff'); c.globalAlpha = 1; }
      if (k > 0.85) { c.globalAlpha = (1 - k) / 0.15; c.fillStyle = '#7dffa0'; c.fillRect(x1 - 6 * s, y - s, 12 * s, 2 * s); c.fillRect(x2 - 6 * s, y - s, 12 * s, 2 * s); }
    },
    connect: function (c, x, y, k, s) { // handshake: rings out + a lock-in bar pair snapping together
      for (var i = 0; i < 3; i++) {
        var kk = k * 1.4 - i * 0.18; if (kk < 0 || kk > 1) continue;
        c.globalAlpha = 1 - kk; c.strokeStyle = i % 2 ? '#3ff0ff' : '#7dffa0'; c.lineWidth = s;
        c.beginPath(); c.arc(x, y, 4 * s + kk * 34 * s, 0, Math.PI * 2); c.stroke();
      }
      c.globalAlpha = 1;
      var gap = Math.max(0, 1 - k * 1.8) * 22 * s;
      c.fillStyle = '#7dffa0'; c.fillRect(Math.round(x - gap - 10 * s), Math.round(y - 2 * s), 10 * s, 4 * s);
      c.fillStyle = '#3ff0ff'; c.fillRect(Math.round(x + gap), Math.round(y - 2 * s), 10 * s, 4 * s);
      if (gap === 0 && k < 0.8) drawSpark(c, x, y, s, 2, '#ffffff');
    },
    hatch_burst: function (c, x, y, k, s) { // shell shards + white flash
      if (k < 0.2) { c.globalAlpha = 1 - k * 5; c.fillStyle = '#ffffff'; c.fillRect(x - 40, y - 40, 80, 80); c.globalAlpha = 1; }
      for (var i = 0; i < 12; i++) {
        var a = i * Math.PI / 6 + 0.3, d = k * (30 + (i % 3) * 8);
        px(c, x + Math.cos(a) * d, y + Math.sin(a) * d + k * k * 30, s * 3, i % 2 ? '#e8e2d0' : '#b8b090');
      }
      for (i = 0; i < 6; i++) { var a2 = i * 1.05; drawSpark(c, x + Math.cos(a2) * k * 40, y + Math.sin(a2) * k * 40, s, 1, '#ffd23f'); }
    }
  };
  art.FX_NAMES = Object.keys(FX);
  art.fx = function (ctx, name, o) {
    o = o || {};
    var dur = art.FX_DUR[name] || 500, t = o.t || 0;
    if (t >= dur || !FX[name]) return false;
    ctx.save(); crisp(ctx);
    FX[name](ctx, o.x || 0, o.y || 0, t / dur, o.scale || 1, o);
    ctx.restore();
    return true;
  };


  // ==========================================================================================
  // QR codes for LINK (§9). Draws a module matrix crisply and SCANNABLY: pure near-black modules on a light quiet zone
  // (4 modules), integer pixels per module, goat_os frame outside the quiet zone (holo = rainbow frame; modules untouched).
  // matrix: array of rows (truthy = dark) | {size, data|modules} flat | BitMatrix-like {getWidth(), get(x,y)}.
  function qrAccess(m) {
    if (!m) return null;
    if (typeof m.getWidth === 'function') return { n: m.getWidth(), get: function (x, y) { return !!m.get(x, y); } };
    if (Array.isArray(m) && (Array.isArray(m[0]) || typeof m[0] === 'string')) return { n: m.length, get: function (x, y) { var r = m[y]; return typeof r === 'string' ? r[x] === '1' || r[x] === '#' : !!r[x]; } };
    if (m.size && (m.data || m.modules)) { var d = m.data || m.modules; return { n: m.size, get: Array.isArray(d[0]) ? function (x, y) { return !!d[y][x]; } : function (x, y) { return !!d[y * m.size + x]; } }; }
    if (m.length) { var n = Math.round(Math.sqrt(m.length)); return { n: n, get: function (x, y) { return !!m[y * n + x]; } }; }
    return null;
  }
  art.drawQR = function (ctx, matrix, x, y, size, o) {
    o = o || {};
    var A = qrAccess(matrix); if (!A || !A.n) return null;
    var n = A.n, QZ = o.quiet || 4, FR = 1, cells = n + QZ * 2 + FR * 2;
    var m = Math.max(1, Math.floor(size / cells)), tot = m * cells;
    var x0 = Math.round(x + (size - tot) / 2), y0 = Math.round(y + (size - tot) / 2);
    var t = o.t != null ? o.t : (window.performance ? performance.now() : Date.now());
    ctx.save(); crisp(ctx);
    // frame (outside the quiet zone): dark with green corner brackets, or an animated rainbow for holo
    ctx.fillStyle = '#0a0f0c'; ctx.fillRect(x0, y0, tot, tot);
    if (o.holo) {
      var seg = Math.max(1, Math.round(tot / 24));
      for (var i = 0; i < tot; i += seg) {
        var hue = (i / tot + t / 2400) % 1;
        var sl = Math.min(seg, tot - i);
        ctx.fillStyle = hsl(hue, 1, 0.6); ctx.fillRect(x0 + i, y0, sl, m); ctx.fillRect(x0 + i, y0 + tot - m, sl, m);
        ctx.fillStyle = hsl(hue + 0.5, 1, 0.6); ctx.fillRect(x0, y0 + i, m, sl); ctx.fillRect(x0 + tot - m, y0 + i, m, sl);
      }
    } else {
      var bl = Math.max(m * 3, 3);
      ctx.fillStyle = '#7dffa0';
      [[0, 0], [1, 0], [0, 1], [1, 1]].forEach(function (c) {
        var cx = x0 + c[0] * (tot - bl), cy = y0 + c[1] * (tot - m);
        ctx.fillRect(cx, cy, bl, m);
        ctx.fillRect(x0 + c[0] * (tot - m), y0 + c[1] * (tot - bl), m, bl);
      });
    }
    // light quiet zone + module area
    var lx = x0 + m * FR, ly = y0 + m * FR, lw = m * (n + QZ * 2);
    ctx.fillStyle = '#f6f2e8'; ctx.fillRect(lx, ly, lw, lw);
    // modules: pure near-black squares
    var mx = lx + QZ * m, my = ly + QZ * m;
    ctx.fillStyle = '#030504';
    for (var yy = 0; yy < n; yy++) {
      var run = -1;
      for (var xx = 0; xx <= n; xx++) {
        var on = xx < n && A.get(xx, yy);
        if (on && run < 0) run = xx;
        if (!on && run >= 0) { ctx.fillRect(mx + run * m, my + yy * m, (xx - run) * m, m); run = -1; }
      }
    }
    // finder eyes: a dark green core (still ~0.03 luminance vs the bone background) for a little goat_os flavour
    // finder eyes: a 1px green glint in the corner of each core, kept tiny so the core stays solid dark
    if (m >= 3) { ctx.fillStyle = '#1f5a3a'; [[0, 0], [n - 7, 0], [0, n - 7]].forEach(function (f) { ctx.fillRect(mx + (f[0] + 2) * m, my + (f[1] + 2) * m, 1, 1); }); }
    ctx.restore();
    return { x: x0, y: y0, w: tot, h: tot, module: m, n: n };
  };
})();

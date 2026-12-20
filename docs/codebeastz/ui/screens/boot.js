/* CODEBEASTZ — ui/screens/boot.js (owner: GUI)
 * title · intro · options · confirm (modal) · msg (modal)
 */
(function () {
  'use strict';
  var U = CB.ui, C = U.C, T = U.text;

  // ---------- matrix rain (shared) ----------
  var rain = null;
  U.drawRain = function (g, t, alpha, color) {
    if (!rain) { rain = []; for (var i = 0; i < 30; i++) rain.push({ x: i * 8 + 2, y: Math.random() * 320, v: 30 + Math.random() * 70, l: 6 + (Math.random() * 12 | 0), s: Math.random() * 1000 | 0 }); }
    g.save(); g.font = '10px ' + U.FONT; g.textBaseline = 'top'; g.textAlign = 'left';
    var dt = 1 / 30;
    for (var i = 0; i < rain.length; i++) {
      var r = rain[i]; r.y += r.v * dt; if (r.y - r.l * 9 > 320) { r.y = -10; r.v = 30 + Math.random() * 70; }
      for (var k = 0; k < r.l; k++) {
        var yy = Math.round(r.y - k * 9); if (yy < -10 || yy > 320) continue;
        var ch = String.fromCharCode(0x30 + ((r.s + k * 7 + ((t / 180) | 0)) % 43));
        g.globalAlpha = alpha * (k === 0 ? 1 : (1 - k / r.l) * 0.6);
        g.fillStyle = k === 0 ? '#d8ffe4' : (color || C.g2);
        g.fillText(ch, r.x, yy);
      }
    }
    g.restore();
  };

  // ---------- logo ----------
  U.drawLogo = function (g, x, y, t, size) {
    var s = U.title().toUpperCase();
    size = Math.min(size || 40, Math.floor(560 / Math.max(1, s.length)));     // fits 224 px whatever the name
    g.save();
    g.font = size + 'px ' + U.FONT; g.textAlign = 'center'; g.textBaseline = 'top';
    var gl = (Math.sin(t / 700) > 0.86) || ((t / 90 | 0) % 37 === 0);
    // chromatic split
    g.fillStyle = 'rgba(209,26,42,0.85)'; g.fillText(s, x - 1 - (gl ? 3 : 0), y);
    g.fillStyle = 'rgba(95,244,255,0.55)'; g.fillText(s, x + 1 + (gl ? 2 : 0), y + (gl ? 1 : 0));
    g.fillStyle = C.g; g.fillText(s, x, y);
    // glitch slices
    if (gl) {
      for (var i = 0; i < 3; i++) {
        var sy = y + ((t / 30 + i * 13) % size), off = ((i * 7 + (t / 40 | 0)) % 9) - 4;
        g.drawImage(g.canvas, 0, Math.round(sy * U.RES), g.canvas.width, 3 * U.RES, off * U.RES / U.RES, sy, 240, 3);
      }
    }
    // drip from the Z
    g.fillStyle = C.red;
    var dl = (t / 50) % 30;
    var tw = g.measureText(s).width;
    g.fillRect(Math.round(x + tw / 2 - size * 0.12), Math.round(y + size * 0.72), 2, Math.round(dl));
    if (dl > 24) g.fillRect(Math.round(x + tw / 2 - size * 0.12) - 1, Math.round(y + size * 0.72 + dl), 4, 3);
    g.restore();
  };

  // ---------- title ----------
  var title = U.screen('title', {
    music: 'title',
    enter: function () {
      this.hasSave = U.G.hasSave();
      this.items = this.hasSave ? ['continue', 'new game', 'options'] : ['new game', 'options'];
      this.sel = 0; this.started = false;
    },
    draw: function (g, t) {
      g.fillStyle = C.bg; g.fillRect(0, 0, 240, 320);
      U.drawRain(g, t, 0.55);
      g.fillStyle = 'rgba(3,5,4,0.55)'; g.fillRect(0, 60, 240, 90);
      U.drawLogo(g, 120, 72, t, 42);
      T(g, U.isPhone && U.isPhone() ? (CB.TAGLINE || 'scan. hatch. fight. breed.') : 'a barcode beast thing for the G1', 120, 116, { size: 13, align: 'center', color: C.g2 });
      T(g, 'v0.1 // goat_os', 120, 130, { size: 11, align: 'center', color: C.g3 });
      // monster parade
      var ids = U.G.paradeIds();
      var k = ((t / 2600) | 0), sp = ids[(k * 37 + 11) % ids.length];
      var px = 120 - 32 + Math.sin(t / 900) * 6;
      g.globalAlpha = Math.min(1, (t % 2600) / 300, (2600 - t % 2600) / 300);
      U.gfx.monster(g, sp, k % 9 === 4 ? 'holo' : k % 5 === 2 ? 'special' : 'normal', { x: Math.round(px), y: 156, scale: 2, frame: (t / 400 | 0) % 2 });
      g.globalAlpha = 1;
      if (!this.started) {
        if ((t / 500 | 0) % 2) T(g, 'press to jack in', 120, 250, { size: 16, align: 'center', color: C.g });
      } else {
        U.list(g, this.items, this.sel, 60, 236, 120, 3, { rh: 17, size: 16 });
      }
      U.hints(g, [['wheel', 'move'], ['press', 'ok']]);
    },
    input: function (k, a) {
      var self = this;
      if (!this.started) { if (k === 'press' || k === 'tap') { this.started = true; U.snd.sfx('select'); } return; }
      if (k === 'tap') { var i = U.listHit(a, 60, 236, 120, 17, 0, this.items.length, 3); if (i < 0) return; this.sel = i; k = 'press'; }
      U.menuInput(this, k, a, this.items.length, function (i) {
        var it = self.items[i];
        if (it === 'continue') { U.G.load(); U.go(U.G.state().team.length ? 'home' : 'intro'); }
        else if (it === 'new game') {
          if (self.hasSave) U.push('confirm', { q: 'wipe your save and start over?', yes: 'wipe it', no: 'keep it', onYes: function () { U.G.newGame(); U.go('intro'); } });
          else { U.G.newGame(); U.go('intro'); }
        } else if (it === 'options') U.go('options', { back: 'title' });
      }, function () { self.started = false; });
    }
  });

  // ---------- intro: tiny story crawl, then the first scan ----------
  var LINES = ['> boot goat_os ... ok', '> the codes are leaking.', '> things live inside barcodes.', '> they want out.', '', '> scan your first barcode', '> to hatch a beast.'];
  U.screen('intro', {
    music: 'title',
    enter: function () { this.t = 0; this.done = false; },
    draw: function (g, t) {
      g.fillStyle = C.bg; g.fillRect(0, 0, 240, 320);
      U.drawRain(g, t, 0.18);
      var chars = Math.floor(t / 28), y = 70;
      for (var i = 0; i < LINES.length; i++) {
        var l = LINES[i]; var show = l.slice(0, Math.max(0, chars)); chars -= l.length + 6;
        T(g, show, 16, y + i * 18, { size: 16, color: i >= 5 ? C.g : C.g2 });
        if (chars < 0 && show.length < l.length + 1) { if ((t / 250 | 0) % 2) U.rect(g, 16 + U.measure(show, 16) + 1, y + i * 18 + 2, 6, 12, C.g); break; }
      }
      this.done = chars >= 0;
      if (this.done && (t / 500 | 0) % 2) T(g, 'press to scan', 120, 250, { size: 16, align: 'center', color: C.g });
      U.hints(g, [['press', this.done ? 'scan' : 'skip']]);
    },
    update: function () { if (!this.done && (this.t / 28 | 0) % 6 === 0) { } },
    input: function (k) {
      if (k === 'press' || k === 'tap') { U.snd.sfx('select'); U.go('scan', { mode: 'first' }); }
      else if (k === 'holdStart') { U.snd.sfx('back'); U.go('title'); }
    }
  });

  // ---------- options ----------
  U.screen('options', {
    music: 'home',
    enter: function (a) { this.back = a.back || 'home'; this.sel = 0; },
    items: function () {
      var lv = U.snd.level();
      return [
        { label: 'sound', right: '< ' + lv + ' >', rightColor: lv === 'off' ? C.red2 : C.g },
        { label: 'scanlines', right: U.scanlines === false ? 'off' : 'on' },
        { label: 'reset save', color: C.red2 },
        { label: 'back' }
      ];
    },
    draw: function (g, t) {
      U.gfx.backdrop(g, 'lab', t);
      g.fillStyle = 'rgba(3,5,4,0.6)'; g.fillRect(0, 0, 240, 320);
      T(g, 'options', 12, 10, { size: 22, color: C.g });
      U.rect(g, 12, 32, 216, 1, C.g3);
      var it = this.items();
      U.panel(g, 12, 48, 216, 4 * 22 + 10, {});
      U.list(g, it, this.sel, 16, 54, 206, 4, { rh: 22, size: 16 });
      var st = U.G.state(), p = st && st.player;
      var lines = [];
      if (p) {
        lines.push('tamer: ' + (p.name || 'you'));
        lines.push('scrap: ' + (p.scrap || 0));
        var d = U.G.dexCounts(); lines.push('dex: ' + d.seen + ' seen / ' + d.caught + ' caught');
        lines.push('beasts: ' + st.team.length + ' team / ' + (st.box ? st.box.length : 0) + ' box');
      }
      for (var i = 0; i < lines.length; i++) T(g, lines[i], 18, 168 + i * 15, { size: 14, color: C.g2 });
      if (!(U.isPhone && U.isPhone())) T(g, 'double/triple press exits to goat_os', 120, 282, { size: 12, align: 'center', color: C.g3 });
      U.hints(g, [['wheel', 'move'], ['press', 'change'], ['hold', 'back']]);
    },
    input: function (k, a) {
      var self = this;
      if (k === 'tap') { var i = U.listHit(a, 16, 54, 206, 22, 0, 4, 4); if (i < 0) return; this.sel = i; k = 'press'; }
      U.menuInput(this, k, a, 4, function (i) {
        if (i === 0) { var L = ['on', 'quiet', 'off'], n = L[(L.indexOf(U.snd.level()) + 1) % 3]; U.snd.level(n); U.G.setOpt('sound', n); U.snd.sfx('select'); }
        else if (i === 1) { U.scanlines = U.scanlines === false ? true : false; U.G.setOpt('scanlines', U.scanlines); }
        else if (i === 2) U.push('confirm', { q: 'reset save? every beast is deleted. no undo.', yes: 'delete all', no: 'cancel', danger: true, onYes: function () { U.G.reset(); U.go('title'); } });
        else U.go(self.back);
      }, function () { U.go(self.back); });
    }
  });

  // ---------- confirm (modal) ----------
  U.screen('confirm', {
    modal: true,
    enter: function (a) { this.a = a; this.sel = 0; U.snd.sfx(a.danger ? 'error' : 'select'); },
    draw: function (g, t) {
      g.fillStyle = 'rgba(0,0,0,0.7)'; g.fillRect(0, 0, 240, 320);
      var a = this.a, lines = U.wrap(a.q, 180, 16), h = lines.length * 15 + 62, y = 160 - h / 2;
      U.panel(g, 20, y, 200, h, { border: a.danger ? C.red : C.g2, title: a.title || (a.danger ? 'warning' : 'confirm'), titleColor: C.bg });
      for (var i = 0; i < lines.length; i++) T(g, lines[i], 120, y + 12 + i * 15, { size: 16, align: 'center', color: C.bone });
      U.list(g, [{ label: a.no || 'no' }, { label: a.yes || 'yes', color: a.danger ? C.red2 : C.g }], this.sel, 40, y + h - 42, 160, 2, { rh: 18, size: 16 });
    },
    input: function (k, p) {
      var a = this.a, self = this;
      if (k === 'tap') { var h = U.wrap(a.q, 180, 16).length * 15 + 62, i = U.listHit(p, 40, 160 - h / 2 + h - 42, 160, 18, 0, 2, 2); if (i < 0) return; this.sel = i; k = 'press'; }
      U.menuInput(this, k, p, 2, function (i) { U.pop(i === 1); if (i === 1 && a.onYes) a.onYes(); else if (i === 0 && a.onNo) a.onNo(); },
        function () { U.pop(false); if (a.onNo) a.onNo(); });
    }
  });

  // ---------- msg (modal): a box of text, press to close ----------
  U.screen('msg', {
    modal: true,
    enter: function (a) { this.a = a; },
    draw: function (g) {
      g.fillStyle = 'rgba(0,0,0,0.6)'; g.fillRect(0, 0, 240, 320);
      var a = this.a, lines = U.wrap(a.text, 184, 16), h = lines.length * 15 + 34, y = 160 - h / 2;
      U.panel(g, 20, y, 200, h, { border: a.color || C.g2, title: a.title });
      for (var i = 0; i < lines.length; i++) T(g, lines[i], 120, y + 10 + i * 15, { size: 16, align: 'center', color: a.color || C.bone });
      if ((U.now / 400 | 0) % 2) T(g, 'v', 120, y + h - 16, { size: 14, align: 'center', color: C.g });
    },
    input: function (k) {
      if (k === 'press' || k === 'tap' || k === 'holdStart') { U.snd.sfx('select'); var a = this.a; U.pop(); if (a.then) a.then(); }
    }
  });
})();

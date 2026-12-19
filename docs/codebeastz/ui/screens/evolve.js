/* CODEBEASTZ — ui/screens/evolve.js (owner: GUI)
 * evolve cutscene (hold to stop it, like the old games) · dex (grid + detail)
 */
(function () {
  'use strict';
  var U = CB.ui, C = U.C, T = U.text, G = function () { return U.G; };

  // ---------- evolve ----------
  // args: {mon, next, done?:true, from?, to?}   done = already evolved by the engine (key item), just show it
  U.screen('evolve', {
    music: 'evolve',
    enter: function (a) {
      this.a = a; this.m = a.mon; this.pt = 0; this.phase = 'morph';
      if (a.done) { this.from = a.from; this.to = a.to; }
      else { var e = G().evolveInfo(this.m); this.from = this.m.sp; this.to = e ? e.to : this.m.sp; }
      this.variant = this.m.variant;
      this.oldName = G().sp(this.from).name;
      U.snd.sfx('evolve');
    },
    update: function (dt) {
      this.pt += dt;
      if (this.phase === 'morph' && this.pt > 3600) this.complete();
    },
    complete: function () {
      var a = this.a;
      if (!a.done) {
        var r = CB.game && CB.game.evolve ? CB.game.evolve(this.m) : { ok: false, why: 'engine offline' };
        if (!r.ok) { this.phase = 'fail'; this.why = r.why; U.snd.sfx('error'); return; }
        this.events = r.events || [];
      }
      G().save();
      this.phase = 'done'; this.pt = 0;
      U.flash('#ffffff', 500); U.shake(4, 300);
      U.snd.sfx('levelUp'); var m = this.m; U.after(400, function () { U.snd.cry(m.sp, m.variant); });
      var learned = (this.events || []).filter(function (e) { return e.t === 'learn'; });
      if (learned.length) U.after(1400, function () { U.toast('learned ' + learned.map(function (e) { return G().move(e.move).name.toLowerCase(); }).join(', '), 2000, C.yellow); });
    },
    draw: function (g, t) {
      U.gfx.backdrop(g, 'lab', t);
      g.fillStyle = 'rgba(3,5,4,0.5)'; g.fillRect(0, 0, 240, 320);
      var x = 72, y = 60, s = 3;
      // rays
      var rot = t / 1200, n = 14;
      g.save(); g.translate(120, 108);
      for (var i = 0; i < n; i++) {
        var a0 = rot + i / n * Math.PI * 2;
        g.fillStyle = i % 2 ? 'rgba(125,255,160,0.06)' : 'rgba(95,244,255,0.05)';
        g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(a0) * 200, Math.sin(a0) * 200); g.lineTo(Math.cos(a0 + 0.2) * 200, Math.sin(a0 + 0.2) * 200); g.fill();
      }
      g.restore();
      if (this.phase === 'morph' || this.phase === 'fail') {
        var p = this.pt / 3600, period = U.lerp(700, 70, p * p);
        var showNew = this.phase === 'morph' && Math.floor(this.pt / period) % 2 === 1;
        var sp = showNew ? this.to : this.from;
        if (this.phase === 'fail') U.gfx.monster(g, this.from, this.variant, { x: x, y: y, scale: s, flip: true, t: t });
        else U.gfx.silhouette(g, sp, this.variant, { x: x, y: y, scale: s, t: t }, p > 0.15 ? '#e8f7ff' : null);
        if (this.phase === 'morph' && p < 0.15) U.gfx.monster(g, this.from, this.variant, { x: x, y: y, scale: s, flip: true, t: t, fade: 1 - p / 0.15 });
        for (var k = 0; k < 10; k++) { var ang = t / 300 + k, r = 60 - (this.pt / 20 + k * 13) % 60; U.rect(g, Math.round(120 + Math.cos(ang) * r), Math.round(108 + Math.sin(ang) * r), 2, 2, k % 2 ? C.cyan : C.g); }
      } else {
        var pop = U.ease.back(Math.min(1, this.pt / 400));
        g.save(); g.translate(120, 156); g.scale(pop, pop);
        U.gfx.monster(g, this.to, this.variant, { x: -48, y: -96, scale: s, frame: (t / 450 | 0) % 2, flip: true, t: t });
        g.restore();
        if (this.pt < 900) U.gfx.fx(g, 'levelup', { x: 120, y: 110, t: this.pt, p: this.pt / 900 });
      }
      U.panel(g, 8, 214, 224, 70, { title: 'evolution', border: C.cyan, titleColor: C.bg });
      if (this.phase === 'morph') { T(g, 'what? ' + this.oldName.toLowerCase() + ' is evolving!', 16, 226, { size: 15, color: C.bone }); T(g, 'hold to stop it', 16, 246, { size: 14, color: C.g3 }); }
      else if (this.phase === 'fail') { T(g, this.why === 'stopped' ? 'evolution stopped.' : 'it can\'t evolve: ' + this.why, 16, 226, { size: 15, color: C.rust2 }); if ((t / 500 | 0) % 2) T(g, 'press to continue', 16, 262, { size: 14, color: C.g }); }
      else { T(g, this.oldName.toLowerCase() + ' became', 16, 224, { size: 15, color: C.bone }); T(g, G().sp(this.to).name + '!', 16, 240, { size: 20, color: C.cyan, glow: C.cyan }); if (this.pt > 800 && (t / 500 | 0) % 2) T(g, 'press to continue', 16, 264, { size: 14, color: C.g }); }
      U.hints(g, this.phase === 'morph' ? [['hold', 'stop']] : [['press', 'next']]);
    },
    input: function (k) {
      if (this.phase === 'morph') { if (k === 'holdStart' && !this.a.done) { this.phase = 'fail'; this.why = 'stopped'; U.snd.sfx('back'); } return; }
      if ((k === 'press' || k === 'tap') && (this.phase === 'fail' || this.pt > 800)) {
        U.snd.sfx('select');
        var nx = this.a.next || { screen: 'home' };
        U.go(nx.screen, nx.args || {});
      }
    }
  });

  // ---------- dex ----------
  var VN = ['normal', 'special', 'holo'];
  U.screen('dex', {
    music: 'home',
    enter: function (a) { this.sel = a.sel || 0; this.top = 0; this.detail = false; this.vsel = 0; },
    draw: function (g, t) {
      U.gfx.backdrop(g, 'lab', t);
      var cnt = G().dexCounts();
      T(g, 'dex', 12, 8, { size: 22, color: C.g });
      T(g, 'seen ' + cnt.seen + '  caught ' + cnt.caught + ' /100', 228, 12, { size: 14, align: 'right', color: C.g2 });
      U.rect(g, 12, 30, 216, 1, C.g3);
      if (this.detail) return this.drawDetail(g, t);
      var cols = 5, cw = 44, ch = 50, rows = 4, x0 = 10, y0 = 36;
      var row = Math.floor(this.sel / cols);
      if (row < this.top) this.top = row; if (row >= this.top + rows) this.top = row - rows + 1;
      for (var r = 0; r < rows; r++) for (var c = 0; c < cols; c++) {
        var id = (this.top + r) * cols + c; if (id >= 100) continue;
        var x = x0 + c * cw, y = y0 + r * ch, on = id === this.sel, e = G().dexEntry(id);
        var seen = e.seen[0] || e.seen[1] || e.seen[2], caught = e.caught[0] || e.caught[1] || e.caught[2];
        U.rect(g, x, y, cw - 4, ch - 4, on ? 'rgba(125,255,160,0.15)' : 'rgba(3,6,4,0.75)');
        U.frame(g, x, y, cw - 4, ch - 4, on ? C.g : caught ? C.g3 : C.g4);
        var v = e.caught[2] ? 'holo' : e.caught[1] ? 'special' : 'normal';
        if (caught) U.gfx.monster(g, id, v, { x: x + 4, y: y + 1, scale: 1, frame: on ? (t / 400 | 0) % 2 : 0, t: t });
        else if (seen) U.gfx.silhouette(g, id, 'normal', { x: x + 4, y: y + 1, scale: 1 }, C.g3);
        else T(g, '?', x + 20, y + 8, { size: 20, align: 'center', color: C.g4 });
        T(g, U.pad(id + 1, 3), x + 20, y + 33, { size: 11, align: 'center', color: on ? C.g : C.g3 });
        for (var k = 0; k < 3; k++) if (e.caught[k]) U.rect(g, x + 3 + k * 4, y + 3, 3, 3, [C.g, C.yellow, C.cyan][k]);
      }
      U.rect(g, 232, y0, 2, rows * ch - 4, C.g4); U.rect(g, 232, y0 + Math.round(this.top / 20 * (rows * ch)), 2, Math.round(rows / 20 * rows * ch), C.g2);
      var e2 = G().dexEntry(this.sel), sp = G().sp(this.sel), seen2 = e2.seen[0] || e2.seen[1] || e2.seen[2];
      U.panel(g, 8, 240, 224, 50, {});
      T(g, '#' + U.pad(this.sel + 1, 3) + ' ' + (seen2 ? sp.name : '??????'), 16, 245, { size: 16, color: seen2 ? C.g : C.g3 });
      if (seen2) T(g, G().tribeName(sp.tribe) + ' · ' + sp.cls + ' · ' + G().rarityName(sp.rarity), 16, 262, { size: 14, color: C.g2 });
      else T(g, this.sel === 99 ? 'something is hiding in goat_os' : 'not seen yet', 16, 262, { size: 14, color: C.g3 });
      U.hints(g, [['wheel', 'move'], ['press', 'open'], ['hold', 'back']]);
    },
    drawDetail: function (g, t) {
      var id = this.sel, e = G().dexEntry(id), sp = G().sp(id);
      var seen = e.seen[0] || e.seen[1] || e.seen[2];
      var v = VN[this.vsel];
      U.panel(g, 8, 38, 224, 112, { border: v === 'holo' ? C.cyan : v === 'special' ? C.yellow : C.g3 });
      if (e.seen[this.vsel] || e.caught[this.vsel]) U.gfx.monster(g, id, v, { x: 14, y: 44, scale: 3, frame: (t / 450 | 0) % 2, flip: true, t: t });
      else if (seen) U.gfx.silhouette(g, id, 'normal', { x: 14, y: 44, scale: 3 }, C.g4);
      else T(g, '?', 62, 70, { size: 48, align: 'center', color: C.g4 });
      if (v === 'holo' && e.caught[2]) U.gfx.fx(g, 'sparkle', { x: 60 + Math.sin(t / 300) * 30, y: 90, t: t % 600, p: (t % 600) / 600 });
      T(g, '#' + U.pad(id + 1, 3), 226, 42, { size: 14, align: 'right', color: C.g3 });
      T(g, seen ? sp.name : '??????', 114, 56, { size: 18, color: C.g });
      if (seen) {
        U.gfx.icon(g, sp.cls, 114, 76, 1); T(g, sp.cls, 132, 77, { size: 14, color: C[sp.cls] });
        T(g, G().tribeName(sp.tribe), 226, 77, { size: 14, align: 'right', color: C.tribe[sp.tribe] });
        var stars = ''; for (var i = 0; i < 5; i++) stars += i < sp.rarity ? '*' : '.';
        T(g, stars + ' ' + G().rarityName(sp.rarity), 114, 94, { size: 14, color: C.yellow });
        T(g, 'stage ' + ((sp.stage || 0) + 1) + (sp.evolve ? ' · evolves lv' + sp.evolve.at : ''), 114, 110, { size: 13, color: C.g2 });
      }
      // variant ticks
      for (var k = 0; k < 3; k++) {
        var x = 16 + k * 72, on = k === this.vsel;
        U.panel(g, x, 158, 66, 36, { border: on ? [C.g, C.yellow, C.cyan][k] : C.g4, notch: 3 });
        U.rect(g, x + 6, 166, 10, 10, '#000'); U.frame(g, x + 6, 166, 10, 10, [C.g, C.yellow, C.cyan][k]);
        if (e.caught[k]) U.rect(g, x + 8, 168, 6, 6, [C.g, C.yellow, C.cyan][k]);
        else if (e.seen[k]) U.rect(g, x + 10, 170, 2, 2, C.g3);
        T(g, VN[k], x + 20, 164, { size: 14, color: on ? C.bone : C.g2 });
        T(g, e.caught[k] ? 'caught' : e.seen[k] ? 'seen' : '-', x + 20, 178, { size: 12, color: C.g3 });
      }
      U.panel(g, 8, 200, 224, 90, {});
      if (seen && e.caught[0] + e.caught[1] + e.caught[2] > 0) U.textBox(g, sp.blurb || '', 16, 206, 208, { size: 14, color: C.bone, max: 5, lh: 14 });
      else if (seen) T(g, 'catch one to read its data', 16, 206, { size: 14, color: C.g3 });
      else T(g, 'no data.', 16, 206, { size: 14, color: C.g3 });
      U.hints(g, [['wheel', 'variant/next'], ['press', 'next'], ['hold', 'back']]);
    },
    input: function (k, a) {
      if (this.detail) {
        if (k === 'wheel') { this.vsel += a; if (this.vsel > 2) { this.vsel = 0; this.sel = (this.sel + 1) % 100; } else if (this.vsel < 0) { this.vsel = 2; this.sel = (this.sel + 99) % 100; } U.snd.sfx('tick'); if (this.vsel === 2 && G().dexEntry(this.sel).caught[2]) U.snd.sfx('holoShine'); }
        else if (k === 'press' || k === 'tap') { this.sel = (this.sel + 1) % 100; this.vsel = 0; U.snd.sfx('tick'); }
        else if (k === 'holdStart') { this.detail = false; U.snd.sfx('back'); }
        return;
      }
      if (k === 'tap') {
        if (a.y >= 36 && a.y < 36 + 200 && a.x < 230) { var i = (this.top + Math.floor((a.y - 36) / 50)) * 5 + Math.floor((a.x - 10) / 44); if (i === this.sel) k = 'press'; else { this.sel = U.clamp(i, 0, 99); U.snd.sfx('tick'); return; } } else return;
      }
      if (k === 'wheel') { this.sel = (this.sel + a + 100) % 100; U.snd.sfx('tick'); }
      else if (k === 'press') { this.detail = true; this.vsel = 0; U.snd.sfx('select'); var e = G().dexEntry(this.sel); if (e.caught[0] + e.caught[1] + e.caught[2]) { var v = e.caught[0] ? 'normal' : e.caught[1] ? 'special' : 'holo'; U.snd.cry(this.sel, v); } }
      else if (k === 'holdStart') { U.snd.sfx('back'); U.go('home'); }
    }
  });
})();

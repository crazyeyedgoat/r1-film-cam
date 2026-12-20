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
  var VN = ['normal', 'special', 'holo'], VC = function () { return [C.g, C.yellow, C.cyan]; };
  function any(a) { return !!(a[0] || a[1] || a[2]); }
  // megas stay '???' until you own one
  function hidden(id) { return CB.dex && CB.dex.isHidden ? !!CB.dex.isHidden(id) : (G().isMega(id) && !any(G().dexEntry(id).caught)); }
  U.screen('dex', {
    music: 'home',
    enter: function (a) { this.sel = a.sel || 0; this.top = 0; this.detail = false; this.vsel = 0; },
    n: function () { return G().dexSize(); },
    draw: function (g, t) {
      U.gfx.backdrop(g, 'lab', t);
      var cnt = G().dexCounts(), N = this.n();
      T(g, 'dex', 12, 8, { size: 22, color: C.g });
      T(g, 'seen ' + cnt.seen + '  caught ' + cnt.caught + ' /' + N, 228, 12, { size: 14, align: 'right', color: C.g2 });
      U.rect(g, 12, 30, 216, 1, C.g3);
      if (this.detail) return this.drawDetail(g, t);
      var cols = 5, cw = 44, ch = 50, rows = 4, x0 = 10, y0 = 36, totalRows = Math.ceil(N / cols);
      var row = Math.floor(this.sel / cols);
      if (row < this.top) this.top = row; if (row >= this.top + rows) this.top = row - rows + 1;
      for (var r = 0; r < rows; r++) for (var c = 0; c < cols; c++) {
        var id = (this.top + r) * cols + c; if (id >= N) continue;
        var x = x0 + c * cw, y = y0 + r * ch, on = id === this.sel, e = G().dexEntry(id);
        var seen = any(e.seen), caught = any(e.caught), hid = hidden(id);
        U.rect(g, x, y, cw - 4, ch - 4, on ? 'rgba(125,255,160,0.15)' : hid ? 'rgba(30,4,6,0.8)' : 'rgba(3,6,4,0.75)');
        U.frame(g, x, y, cw - 4, ch - 4, on ? C.g : hid ? '#3a0a10' : caught ? C.g3 : C.g4);
        var v = e.caught[2] ? 'holo' : e.caught[1] ? 'special' : 'normal';
        if (hid) T(g, '?', x + 20, y + 6, { size: 22, align: 'center', color: (t / 600 | 0) % 2 ? C.red : '#5a0d16' });
        else if (caught) U.gfx.monster(g, id, v, { x: x + 4, y: y + 1, scale: 1, frame: on ? (t / 400 | 0) % 2 : 0, t: t });
        else if (seen) U.gfx.silhouette(g, id, 'normal', { x: x + 4, y: y + 1, scale: 1 }, C.g3);
        else T(g, '?', x + 20, y + 8, { size: 20, align: 'center', color: C.g4 });
        T(g, hid ? '???' : U.pad(id + 1, 3), x + 20, y + 33, { size: 11, align: 'center', color: on ? C.g : hid ? '#6a1a22' : C.g3 });
        if (!hid) for (var k = 0; k < 3; k++) if (e.caught[k]) U.rect(g, x + 3 + k * 4, y + 3, 3, 3, VC()[k]);
      }
      var th = rows * ch - 4, kh = Math.max(6, Math.round(rows / totalRows * th));
      U.rect(g, 232, y0, 2, th, C.g4); U.rect(g, 232, y0 + Math.round(this.top / Math.max(1, totalRows - rows) * (th - kh)), 2, kh, C.g2);
      var e2 = G().dexEntry(this.sel), sp = G().sp(this.sel), seen2 = any(e2.seen), hid2 = hidden(this.sel);
      U.panel(g, 8, 240, 224, 50, { border: hid2 ? C.red : C.g3 });
      if (hid2) { T(g, '#??? ??????', 16, 245, { size: 16, color: C.red }); T(g, 'something sleeps inside a final form', 16, 262, { size: 14, color: '#8a2a33' }); }
      else {
        T(g, '#' + U.pad(this.sel + 1, 3) + ' ' + (seen2 ? sp.name : '??????'), 16, 245, { size: 16, color: seen2 ? C.g : C.g3 });
        if (seen2) T(g, G().tribeName(sp.tribe) + ' · ' + sp.cls + ' · ' + G().rarityName(sp.rarity), 16, 262, { size: 14, color: C.g2 });
        else T(g, sp.secret ? 'something is hiding in goat_os' : 'not seen yet', 16, 262, { size: 14, color: C.g3 });
      }
      U.hints(g, [['wheel', 'move'], ['press', 'open'], ['hold', 'back']]);
    },
    // evolution chain strip: base → ... → final (→ mega once owned)
    drawChain: function (g, id, x, y, w, t) {
      var ch = G().chain(id), list = ch.stages.slice();
      if (ch.mega != null && !hidden(ch.mega)) list.push(ch.mega);
      if (list.length < 2) {
        T(g, G().isSingle(id) ? 'never evolves. complete as it is.' : 'no known evolutions', x + w / 2, y + 12, { size: 13, align: 'center', color: C.g3 });
        return;
      }
      var cell = 34, gap = Math.min(22, (w - list.length * cell) / Math.max(1, list.length - 1)), tw = list.length * cell + (list.length - 1) * gap, x0 = Math.round(x + (w - tw) / 2);
      for (var i = 0; i < list.length; i++) {
        var sid = list[i], cx = x0 + i * (cell + gap), e = G().dexEntry(sid), isM = G().isMega(sid), on = sid === id;
        U.frame(g, cx, y, cell, cell, on ? C.g : isM ? C.red : C.g4);
        if (any(e.caught)) U.gfx.monster(g, sid, 'normal', { x: cx + 1, y: y + 1, scale: 1, t: t });
        else if (any(e.seen)) U.gfx.silhouette(g, sid, 'normal', { x: cx + 1, y: y + 1, scale: 1 }, C.g3);
        else T(g, '?', cx + cell / 2, y + 8, { size: 18, align: 'center', color: C.g4 });
        if (i < list.length - 1) {
          var nx = G().sp(sid).evolve, lbl = isM ? '' : (G().isMega(list[i + 1]) ? 'mega' : nx && nx.at ? 'lv' + nx.at : nx && nx.item ? 'item' : '');
          T(g, '>', cx + cell + gap / 2, y + 9, { size: 16, align: 'center', color: G().isMega(list[i + 1]) ? C.red2 : C.g2 });
          if (lbl) T(g, lbl, cx + cell + gap / 2, y + 23, { size: 10, align: 'center', color: C.g3, shadow: false });
        }
      }
    },
    drawDetail: function (g, t) {
      var id = this.sel, e = G().dexEntry(id), sp = G().sp(id);
      var seen = any(e.seen), hid = hidden(id), v = VN[this.vsel];
      if (hid) {
        U.panel(g, 8, 38, 224, 252, { border: C.red });
        for (var i = 0; i < 10; i++) { g.fillStyle = 'rgba(209,26,42,' + (0.05 + 0.05 * Math.sin(t / 200 + i)).toFixed(3) + ')'; g.fillRect(12, 44 + ((i * 29 + t / 8) % 236) | 0, 216, 2); }
        T(g, '???', 120, 110, { size: 48, align: 'center', color: C.red, glow: C.red });
        T(g, 'classified', 120, 164, { size: 16, align: 'center', color: '#8a2a33' });
        T(g, 'a final form can go further.', 120, 196, { size: 14, align: 'center', color: C.g3 });
        T(g, 'the shard decides who.', 120, 212, { size: 14, align: 'center', color: C.g3 });
        U.hints(g, [['wheel', 'next'], ['hold', 'back']]);
        return;
      }
      var isM = G().isMega(id);
      U.panel(g, 8, 38, 224, 112, { border: isM ? C.red : v === 'holo' ? C.cyan : v === 'special' ? C.yellow : C.g3 });
      // megas + the mythic draw an aura up to AURA_PAD px × scale outside their box: give them room (scale 2, inset)
      var aura = isM || sp.mythic, AP = (CB.art && CB.art.AURA_PAD) || 5, ds = aura ? 2 : 3;
      var dx = aura ? 14 + AP * ds : 14, dy = aura ? 44 + AP * ds : 44;
      if (e.seen[this.vsel] || e.caught[this.vsel]) U.gfx.monster(g, id, v, { x: dx, y: dy, scale: ds, frame: (t / 450 | 0) % 2, flip: true, t: t });
      else if (seen) U.gfx.silhouette(g, id, 'normal', { x: dx, y: dy, scale: ds }, C.g4);
      else T(g, '?', 62, 70, { size: 48, align: 'center', color: C.g4 });
      if (v === 'holo' && e.caught[2]) U.gfx.fx(g, 'sparkle', { x: 60 + Math.sin(t / 300) * 30, y: 90, t: t % 600, p: (t % 600) / 600 });
      T(g, '#' + U.pad(id + 1, 3), 226, 42, { size: 14, align: 'right', color: isM ? C.red2 : C.g3 });
      T(g, seen ? sp.name : '??????', 114, 56, { size: 18, color: isM ? C.red2 : C.g });
      if (seen) {
        U.gfx.icon(g, sp.cls, 114, 76, 1); T(g, sp.cls, 132, 77, { size: 14, color: C[sp.cls] });
        T(g, G().tribeName(sp.tribe), 226, 77, { size: 14, align: 'right', color: C.tribe[sp.tribe] || C.g2 });
        var stars = ''; for (var k = 0; k < 5; k++) stars += k < sp.rarity ? '*' : '.';
        T(g, stars + ' ' + G().rarityName(sp.rarity), 114, 94, { size: 14, color: C.yellow });
        var line = isM ? 'MEGA form' : G().isSingle(id) ? 'single · never evolves' : 'stage ' + ((sp.stage || 0) + 1) + '/' + (sp.stages || G().chain(id).stages.length) + (sp.evolve ? (sp.evolve.at ? ' · lv' + sp.evolve.at : ' · item') : ' · final');
        T(g, line, 114, 110, { size: 13, color: isM ? C.red2 : C.g2 });
      }
      for (var q = 0; q < 3; q++) {
        var x = 16 + q * 72, on = q === this.vsel, col = VC()[q];
        U.panel(g, x, 156, 66, 34, { border: on ? col : C.g4, notch: 3 });
        U.rect(g, x + 6, 163, 10, 10, '#000'); U.frame(g, x + 6, 163, 10, 10, col);
        if (e.caught[q]) U.rect(g, x + 8, 165, 6, 6, col); else if (e.seen[q]) U.rect(g, x + 10, 167, 2, 2, C.g3);
        T(g, VN[q], x + 20, 160, { size: 14, color: on ? C.bone : C.g2 });
        T(g, e.caught[q] ? 'caught' : e.seen[q] ? 'seen' : '-', x + 20, 174, { size: 12, color: C.g3 });
      }
      U.panel(g, 8, 196, 224, 94, {});
      if (seen && any(e.caught)) U.textBox(g, sp.blurb || '', 16, 201, 208, { size: 14, color: C.bone, max: 3, lh: 13 });
      else T(g, seen ? 'catch one to read its data' : 'no data.', 16, 201, { size: 14, color: C.g3 });
      U.rect(g, 14, 243, 212, 1, C.g4);
      if (seen) this.drawChain(g, id, 14, 249, 212, t);
      U.hints(g, [['wheel', 'variant/next'], ['press', 'next'], ['hold', 'back']]);
    },
    input: function (k, a) {
      var N = this.n();
      if (this.detail) {
        if (k === 'wheel') {
          if (hidden(this.sel)) { this.sel = (this.sel + a + N) % N; this.vsel = 0; U.snd.sfx('tick'); return; }
          this.vsel += a; if (this.vsel > 2) { this.vsel = 0; this.sel = (this.sel + 1) % N; } else if (this.vsel < 0) { this.vsel = 2; this.sel = (this.sel + N - 1) % N; }
          U.snd.sfx('tick'); if (this.vsel === 2 && G().dexEntry(this.sel).caught[2]) U.snd.sfx('holoShine');
        }
        else if (k === 'press' || k === 'tap') { this.sel = (this.sel + 1) % N; this.vsel = 0; U.snd.sfx('tick'); }
        else if (k === 'holdStart') { this.detail = false; U.snd.sfx('back'); }
        return;
      }
      if (k === 'tap') {
        if (a.y >= 36 && a.y < 36 + 200 && a.x < 230) { var i = (this.top + Math.floor((a.y - 36) / 50)) * 5 + Math.floor((a.x - 10) / 44); if (i === this.sel) k = 'press'; else { this.sel = U.clamp(i, 0, N - 1); U.snd.sfx('tick'); return; } } else return;
      }
      if (k === 'wheel') { this.sel = (this.sel + a + N) % N; U.snd.sfx('tick'); }
      else if (k === 'press') {
        this.detail = true; this.vsel = 0; var e = G().dexEntry(this.sel);
        if (hidden(this.sel)) { U.snd.sfx('error'); return; }
        U.snd.sfx('select');
        if (any(e.caught)) { var v = e.caught[0] ? 'normal' : e.caught[1] ? 'special' : 'holo'; U.snd.cry(this.sel, v); }
      }
      else if (k === 'holdStart') { U.snd.sfx('back'); U.go('home'); }
    }
  });
})();

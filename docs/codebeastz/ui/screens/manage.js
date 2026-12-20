/* CODEBEASTZ — ui/screens/manage.js (owner: GUI)
 * keep (keep / dissolve) · team · mon (detail + actions) · moves · box · bag (eggs + items) · pick (modal monster picker)
 */
(function () {
  'use strict';
  var U = CB.ui, C = U.C, T = U.text, G = function () { return U.G; };
  function vcol(v) { return v === 'holo' ? C.cyan : v === 'special' ? C.yellow : C.g; }
  U.vcol = vcol;

  // one monster row: sprite, name, lv, hp bar
  U.monRow = function (g, m, x, y, w, on, o) {
    o = o || {};
    var sp = G().sp(m.sp), dis = o.disabled;
    if (on) { U.rect(g, x, y, w, 34, 'rgba(125,255,160,0.13)'); U.rect(g, x, y, 2, 34, C.g); }
    g.globalAlpha = dis ? 0.45 : 1;
    U.gfx.monster(g, m.sp, m.variant, { x: x + 4, y: y + 1, scale: 1, frame: on ? (U.now / 400 | 0) % 2 : 0, flip: true });
    T(g, G().mname(m), x + 40, y + 2, { size: 15, color: dis ? C.dim : vcol(m.variant) });
    T(g, 'lv' + m.lvl, x + w - 6, y + 2, { size: 15, align: 'right', color: C.bone });
    U.gfx.icon(g, sp.cls, x + 38, y + 17, 1);
    var f = m.hp / m.stats.hp;
    if (o.note) {   // picker rows: the reason replaces the hp readout
      U.bar(g, x + 58, y + 22, 40, 5, f, m.hp <= 0 ? C.red : U.hpColor(f));
      T(g, o.note.length > 22 ? o.note.slice(0, 21) + '.' : o.note, x + w - 6, y + 18, { size: 13, align: 'right', color: o.noteColor || C.g3 });
    } else {
      U.bar(g, x + 58, y + 22, w - 120, 5, f, m.hp <= 0 ? C.red : U.hpColor(f));
      T(g, m.hp <= 0 ? 'down' : m.hp + '/' + m.stats.hp, x + w - 6, y + 18, { size: 13, align: 'right', color: m.hp <= 0 ? C.red2 : C.g2 });
    }
    g.globalAlpha = 1;
  };

  // monster card (used by keep + mon detail): sprite, name, class/tribe, stats, ability
  U.monCard = function (g, m, y, t) {
    var sp = G().sp(m.sp);
    U.panel(g, 8, y, 224, 128, { border: vcol(m.variant) === C.g ? C.g3 : vcol(m.variant) });
    U.gfx.monster(g, m.sp, m.variant, { x: 12, y: y + 8, scale: 2, frame: (t / 450 | 0) % 2, flip: true, t: t });
    if (m.variant === 'holo') U.gfx.fx(g, 'sparkle', { x: 44 + Math.sin(t / 300) * 20, y: y + 40, t: t % 600, p: (t % 600) / 600 });
    var x = 82;
    T(g, G().mname(m), x, y + 4, { size: 17, color: vcol(m.variant) });
    T(g, 'lv' + m.lvl, 226, y + 4, { size: 17, align: 'right', color: C.bone });
    var sub = (m.nick ? sp.name.toLowerCase() + ' · ' : '') + G().tribeName(sp.tribe) + (m.variant !== 'normal' ? ' · ' + m.variant : '');
    T(g, sub, x, y + 20, { size: 13, color: C.g2 });
    U.gfx.icon(g, sp.cls, x, y + 34, 1); T(g, sp.cls, x + 18, y + 35, { size: 14, color: C[sp.cls] || C.g });
    var stars = ''; for (var i = 0; i < 5; i++) stars += i < sp.rarity ? '*' : '.';
    T(g, stars, 226, y + 35, { size: 14, align: 'right', color: C.yellow });
    var S = ['hp', 'atk', 'def', 'spd'], maxv = Math.max(80, m.stats.hp, m.stats.atk, m.stats.def, m.stats.spd);
    for (var k = 0; k < 4; k++) {
      var sy = y + 54 + k * 11, v = k === 0 ? m.stats.hp : m.stats[S[k]];
      T(g, S[k], x, sy - 2, { size: 12, color: C.g3 });
      U.bar(g, x + 24, sy + 1, 92, 5, v / maxv, [C.red2, C.rust, C.teal, C.yellow][k]);
      T(g, String(v), 226, sy - 2, { size: 12, align: 'right', color: C.bone });
    }
    var xp = G().xpNext(m);
    T(g, 'xp', 12, y + 76, { size: 12, color: C.g3 }); U.bar(g, 26, y + 80, 48, 3, xp.frac, C.g);
    T(g, 'hp ' + m.hp + '/' + m.stats.hp, 12, y + 86, { size: 12, color: m.hp <= 0 ? C.red2 : C.g2 });
    var ab = G().ability(m.ability);
    if (ab) {
      T(g, ab.name.toLowerCase(), 12, y + 99, { size: 13, color: C.magenta });
      U.textBox(g, ab.desc, 12 + U.measure(ab.name.toLowerCase(), 13) + 6, y + 99, 210 - U.measure(ab.name.toLowerCase(), 13), { size: 12, color: C.g2, max: 2, lh: 11 });
    }
  };

  // ---------- keep / dissolve ----------
  U.screen('keep', {
    music: 'home',
    enter: function (a) { this.a = a; this.m = a.mon; this.sel = a.dissolveOnly ? 1 : 0; this.phase = 'pick'; this.pt = 0; this.gain = 0; },
    update: function (dt) {
      this.pt += dt;
      if (this.phase === 'dissolving' && this.pt > 1300) { this.phase = 'done'; }
    },
    items: function () {
      var st = G().state(), full = st.team.length >= 3 && st.box.length >= 60;
      if (this.a.dissolveOnly) return [{ label: 'cancel' }, { label: 'dissolve → +' + G().scrapValue(this.m) + ' scrap', color: C.teal }];
      var where = st.team.length < 3 ? 'team' : 'box';
      return [{ label: full ? 'keep (box full)' : 'keep → ' + where, disabled: full }, { label: 'dissolve → +' + G().scrapValue(this.m) + ' scrap', color: C.teal }];
    },
    draw: function (g, t) {
      U.gfx.backdrop(g, 'lab', t);
      var m = this.m;
      T(g, this.a.why === 'captured' ? 'shackled!' : this.a.dissolveOnly ? 'dissolve?' : 'new beast', 12, 8, { size: 22, color: vcol(m.variant) });
      U.rect(g, 12, 30, 216, 1, C.g3);
      if (this.phase === 'pick') {
        U.monCard(g, m, 40, t);
        // moves
        T(g, 'moves', 12, 174, { size: 13, color: C.g3 });
        for (var i = 0; i < m.moves.length; i++) { var mv = G().move(m.moves[i]); T(g, mv.name.toLowerCase(), 12 + (i % 2) * 112, 188 + (i >> 1) * 13, { size: 13, color: C[mv.cls] || C.g2 }); }
        U.panel(g, 8, 222, 224, 48, {});
        U.list(g, this.items(), this.sel, 12, 228, 216, 2, { rh: 18, size: 16 });
        U.hints(g, [['wheel', 'pick'], ['press', 'ok']]);
      } else {
        // dissolve: the sprite shreds upward into scrap
        var p = Math.min(1, this.pt / 1100);
        var bands = 16;
        for (var b = 0; b < bands; b++) {
          var by = b * 6, off = Math.max(0, p * 1.6 - (bands - b) / bands * 0.6);
          g.save(); g.beginPath(); g.rect(0, 60 + by, 240, 6); g.clip();
          g.globalAlpha = Math.max(0, 1 - off * 1.4);
          U.gfx.monster(g, m.sp, m.variant, { x: 72 + Math.round(Math.sin(b * 1.7 + t / 60) * off * 30), y: 60 - Math.round(off * 60), scale: 3, flip: true, t: t });
          g.restore();
        }
        g.globalAlpha = 1;
        U.gfx.fx(g, 'dissolve', { x: 120, y: 110, t: this.pt, p: p });
        for (var k = 0; k < 24; k++) { var px = 80 + (k * 37) % 80, py = 150 - ((this.pt / 6 + k * 23) % 120); g.fillStyle = k % 3 ? C.teal : C.g; g.globalAlpha = p; g.fillRect(px, py, 2, 2); }
        g.globalAlpha = 1;
        var shown = Math.floor(this.gain * Math.min(1, this.pt / 900));
        T(g, '+' + shown + ' scrap', 120, 200, { size: 26, align: 'center', color: C.teal, glow: C.teal });
        T(g, G().mname(m).toLowerCase() + ' dissolved into data', 120, 228, { size: 14, align: 'center', color: C.g2 });
        if (this.phase === 'done' && (t / 500 | 0) % 2) T(g, 'press to continue', 120, 260, { size: 14, align: 'center', color: C.g });
        U.hints(g, [['press', 'next']]);
      }
    },
    next: function (toast) { var a = this.a; if (a.next) U.go(a.next.screen, a.next.args || {}); else U.go('home', { toast: toast }); },
    input: function (k, a) {
      var self = this;
      if (this.phase === 'done') { if (k === 'press' || k === 'tap') { U.snd.sfx('select'); this.next(); } return; }
      if (this.phase !== 'pick') return;
      if (k === 'tap') { var i = U.listHit(a, 12, 228, 216, 18, 0, 2, 2); if (i < 0) return; this.sel = i; k = 'press'; }
      if (k === 'holdStart') { if (this.a.dissolveOnly) { U.snd.sfx('back'); this.next(); } return; }    // new beasts: must choose
      U.menuInput(this, k, a, 2, function (i) {
        var m = self.m;
        if (i === 0 && self.a.dissolveOnly) { self.next(); return; }
        if (i === 0) {
          var r = G().keep(m);
          if (!r.ok) { U.snd.sfx('error'); U.toast(r.why || 'can\'t keep'); return; }
          U.snd.sfx('keep'); U.snd.cry(m.sp, m.variant);
          self.next(G().mname(m).toLowerCase() + ' joined your ' + r.where);
        } else {
          U.push('confirm', { q: 'dissolve ' + G().mname(m).toLowerCase() + '? it becomes ' + G().scrapValue(m) + ' scrap data. forever.', yes: 'dissolve', no: 'wait', danger: m.variant !== 'normal',
            onYes: function () { self.gain = G().dissolve(m); self.phase = 'dissolving'; self.pt = 0; U.snd.sfx('dissolve'); U.after(900, function () { U.snd.sfx('coin'); }); } });
        }
      });
    }
  });

  // ---------- team ----------
  U.screen('team', {
    music: 'home',
    enter: function (a) { this.sel = a.sel || 0; },
    rows: function () { var st = G().state(); return st.team.length + 2; },
    draw: function (g, t) {
      var st = G().state();
      U.gfx.backdrop(g, 'lab', t);
      T(g, 'team', 12, 8, { size: 22, color: C.g });
      T(g, st.team.length + '/3', 228, 12, { size: 15, align: 'right', color: C.g2 });
      U.rect(g, 12, 30, 216, 1, C.g3);
      U.panel(g, 8, 40, 224, 3 * 38 + 8, {});
      for (var i = 0; i < 3; i++) {
        var m = st.team[i], y = 46 + i * 38;
        if (m) { U.monRow(g, m, 12, y, 216, this.sel === i, {}); if (i === 0) T(g, 'lead', 52 + U.measure(G().mname(m), 15) + 4, y + 4, { size: 12, color: C.rust }); }
        else T(g, '- empty slot -', 120, y + 10, { size: 14, align: 'center', color: C.g4 });
      }
      var n = st.team.length;
      var extra = [{ label: 'box', right: st.box.length + '/60' }, { label: 'back' }];
      U.panel(g, 8, 172, 224, 46, {});
      U.list(g, extra, this.sel - n, 12, 178, 216, 2, { rh: 18, size: 16 });
      var cur = st.team[this.sel];
      if (cur) {
        var es = G().evoStatus(cur);
        T(g, es.ready ? es.text + '!' : es.text + ' · press for details', 120, 228, { size: 14, align: 'center', color: es.ready ? C.yellow : C.g3 });
      }
      U.hints(g, [['wheel', 'move'], ['press', 'open'], ['hold', 'back']]);
    },
    input: function (k, a) {
      var st = G().state(), n = st.team.length, rows = n + 2, self = this;
      if (k === 'tap') {
        if (a.y >= 46 && a.y < 46 + 3 * 38) { var i = Math.floor((a.y - 46) / 38); if (i >= n) return; this.sel = i; k = 'press'; }
        else { var j = U.listHit(a, 12, 178, 216, 18, 0, 2, 2); if (j < 0) return; this.sel = n + j; k = 'press'; }
      }
      U.menuInput(this, k, a, rows, function (i) {
        if (i < n) U.go('mon', { mon: st.team[i], from: 'team', back: { screen: 'team', args: { sel: i } } });
        else if (i === n) U.go('box', {});
        else U.go('home');
      }, function () { U.go('home'); });
    }
  });

  // ---------- mon detail + actions ----------
  U.screen('mon', {
    music: 'home',
    enter: function (a) { this.a = a; this.m = a.mon; this.sel = 0; },
    actions: function () {
      var m = this.m, f = CB.game && CB.game.find ? CB.game.find(m) : null, where = f ? f.where : this.a.from, out = [];
      var e = G().evolveInfo(m);
      if (where === 'team' && f && f.i > 0) out.push({ label: 'make lead', id: 'lead' });
      if (e && e.ready) out.push({ label: 'evolve' + (e.item ? ' (' + G().item(e.item).name.toLowerCase() + ')' : ''), id: 'evolve', color: C.yellow });
      out.push({ label: 'moves', id: 'moves' });
      out.push({ label: 'feed / use item', id: 'item' });
      if (where === 'team') out.push({ label: 'send to box', id: 'tobox' });
      if (where === 'box') out.push({ label: 'move to team', id: 'toteam' });
      out.push({ label: 'dissolve', id: 'dissolve', color: C.teal });
      out.push({ label: 'back', id: 'back' });
      return out;
    },
    draw: function (g, t) {
      var m = this.m;
      U.gfx.backdrop(g, 'lab', t);
      T(g, 'beast', 12, 8, { size: 22, color: C.g });
      var es = G().evoStatus(m);
      T(g, es.text, 228, 12, { size: 14, align: 'right', color: es.color });
      U.rect(g, 12, 30, 216, 1, C.g3);
      U.monCard(g, m, 38, t);
      T(g, 'mood ' + G().moodText(m) + ' · hunger ' + Math.round(m.hunger || 0) + '%', 12, 170, { size: 13, color: C.g2 });
      var acts = this.actions();
      U.panel(g, 8, 186, 224, 5 * 17 + 8, {});
      U.list(g, acts, this.sel, 12, 190, 214, 5, { rh: 17, size: 15 });
      U.hints(g, [['wheel', 'move'], ['press', 'ok'], ['hold', 'back']]);
    },
    back: function () { var b = this.a.back || { screen: 'team' }; U.go(b.screen, b.args || {}); },
    input: function (k, a) {
      var self = this, acts = this.actions(), m = this.m;
      if (k === 'tap') { var top = Math.max(0, Math.min(this.sel - 2, acts.length - 5)); var i = U.listHit(a, 12, 190, 214, 17, top, acts.length, 5); if (i < 0) return; this.sel = i; k = 'press'; }
      this.sel = Math.min(this.sel, acts.length - 1);
      U.menuInput(this, k, a, acts.length, function (i) {
        var id = acts[i].id, r;
        if (id === 'lead') { var f = CB.game.find(m); CB.game.setLead(f.i); G().save(); U.toast(G().mname(m).toLowerCase() + ' leads now'); self.sel = 0; }
        else if (id === 'evolve') U.go('evolve', { mon: m, next: { screen: 'mon', args: { mon: m, from: self.a.from, back: self.a.back } } });
        else if (id === 'moves') U.go('moves', { mon: m, back: { screen: 'mon', args: self.a } });
        else if (id === 'item') U.go('bag', { target: m, back: { screen: 'mon', args: self.a } });
        else if (id === 'tobox') { r = CB.game.toBox(m); if (r.ok) { G().save(); U.toast('sent to the box'); self.a.from = 'box'; self.sel = 0; } else { U.snd.sfx('error'); U.toast(r.why); } }
        else if (id === 'toteam') {
          var st = G().state();
          if (st.team.length < 3) { r = CB.game.toTeam(m); G().save(); U.toast('joined the team'); self.a.from = 'team'; self.sel = 0; }
          else U.push('pick', { title: 'swap out who?', list: st.team.slice(), onPick: function (o) { CB.game.toTeam(m, st.team.indexOf(o)); G().save(); U.toast(G().mname(o).toLowerCase() + ' went to the box'); self.a.from = 'team'; self.sel = 0; } });
        }
        else if (id === 'dissolve') {
          var cd = G().canDissolve(m);
          if (!cd.ok) { U.snd.sfx('error'); U.toast(cd.why); return; }
          U.go('keep', { mon: m, why: 'owned', dissolveOnly: true, next: { screen: self.a.from === 'box' ? 'box' : 'team' } });
        }
        else self.back();
      }, function () { self.back(); });
    }
  });

  // ---------- moves: equip known moves ----------
  U.screen('moves', {
    music: 'home',
    enter: function (a) { this.a = a; this.m = a.mon; this.sel = 0; this.swap = -1; },
    list: function () { var m = this.m; return (m.known && m.known.length ? m.known : m.moves).slice(); },
    draw: function (g, t) {
      var m = this.m, L = this.list();
      U.gfx.backdrop(g, 'lab', t);
      T(g, 'moves', 12, 8, { size: 22, color: C.g });
      T(g, G().mname(m), 228, 12, { size: 15, align: 'right', color: vcol(m.variant) });
      U.rect(g, 12, 30, 216, 1, C.g3);
      T(g, this.swap >= 0 ? 'pick a slot to replace' : 'equipped (max 4) are lit', 12, 36, { size: 13, color: this.swap >= 0 ? C.yellow : C.g3 });
      var items;
      if (this.swap >= 0) items = m.moves.map(function (id, i) { var mv = G().move(id); return { label: (i + 1) + '. ' + mv.name.toLowerCase(), right: mv.cls, rightColor: C[mv.cls] }; });
      else items = L.map(function (id) { var mv = G().move(id), on = m.moves.indexOf(id) >= 0; return { label: (on ? '■ ' : '□ ') + mv.name.toLowerCase(), color: on ? C.g : C.dim, right: mv.power ? 'pow ' + mv.power : 'status', rightColor: C[mv.cls] }; });
      U.panel(g, 8, 52, 224, 8 * 17 + 8, {});
      var lt = U.list(g, items, this.sel, 12, 56, 214, 8, { rh: 17, size: 15 });
      this.top = lt.top;
      var id = this.swap >= 0 ? m.moves[this.sel] : L[this.sel], mv = G().move(id);
      if (mv) {
        U.panel(g, 8, 204, 224, 62, { border: C[mv.cls] || C.g3 });
        U.gfx.icon(g, mv.cls, 14, 210, 1);
        T(g, mv.name.toLowerCase(), 34, 210, { size: 16, color: C[mv.cls] || C.g });
        T(g, 'pow ' + (mv.power || '-') + '  acc ' + mv.acc + '  cool ' + mv.cool, 14, 228, { size: 13, color: C.g2 });
        T(g, U.G.moveDesc(mv), 14, 243, { size: 13, color: C.bone });
      }
      U.hints(g, [['wheel', 'move'], ['press', this.swap >= 0 ? 'replace' : 'equip'], ['hold', 'back']]);
    },
    input: function (k, a) {
      var self = this, m = this.m, L = this.list(), n = this.swap >= 0 ? m.moves.length : L.length;
      if (k === 'tap') { var i = U.listHit(a, 12, 56, 214, 17, this.top || 0, n, 8); if (i < 0) return; this.sel = i; k = 'press'; }
      U.menuInput(this, k, a, n, function (i) {
        if (self.swap >= 0) { CB.mon.equip(m, L[self.swap], i); G().save(); U.snd.sfx('statUp'); self.sel = self.swap; self.swap = -1; return; }
        var id = L[i];
        if (m.moves.indexOf(id) >= 0) { U.toast('already equipped'); return; }
        if (m.moves.length < 4) { CB.mon.equip(m, id); G().save(); return; }
        self.swap = i; self.sel = 0;
      }, function () { if (self.swap >= 0) { self.sel = self.swap; self.swap = -1; } else { var b = self.a.back; U.go(b.screen, b.args); } });
    }
  });

  // ---------- box ----------
  U.screen('box', {
    music: 'home',
    enter: function (a) { this.sel = a.sel || 0; this.top = 0; },
    draw: function (g, t) {
      var st = G().state(), box = st.box;
      U.gfx.backdrop(g, 'lab', t);
      T(g, 'box', 12, 8, { size: 22, color: C.g });
      T(g, box.length + '/60', 228, 12, { size: 15, align: 'right', color: C.g2 });
      U.rect(g, 12, 30, 216, 1, C.g3);
      var cols = 5, cw = 44, ch = 46, rows = 4, x0 = 10, y0 = 38;
      var row = Math.floor(this.sel / cols);
      if (row < this.top) this.top = row; if (row >= this.top + rows) this.top = row - rows + 1;
      for (var r = 0; r < rows; r++) for (var c = 0; c < cols; c++) {
        var i = (this.top + r) * cols + c, x = x0 + c * cw, y = y0 + r * ch, m = box[i], on = i === this.sel;
        if (i >= 60) continue;
        U.rect(g, x, y, cw - 4, ch - 4, on ? 'rgba(125,255,160,0.15)' : 'rgba(3,6,4,0.75)');
        U.frame(g, x, y, cw - 4, ch - 4, on ? C.g : C.g4);
        if (m) { U.gfx.monster(g, m.sp, m.variant, { x: x + 4, y: y + 1, scale: 1, frame: on ? (t / 400 | 0) % 2 : 0, t: t }); T(g, 'lv' + m.lvl, x + 20, y + 30, { size: 11, align: 'center', color: on ? C.g : C.g3 }); }
      }
      U.rect(g, 232, y0, 2, rows * ch - 4, C.g4); U.rect(g, 232, y0 + Math.round(this.top / 12 * (rows * ch)), 2, Math.round(rows / 12 * rows * ch), C.g2);
      var m2 = box[this.sel];
      U.panel(g, 8, 226, 224, 52, {});
      if (m2) {
        var sp = G().sp(m2.sp);
        T(g, G().mname(m2), 16, 230, { size: 16, color: vcol(m2.variant) });
        T(g, 'lv' + m2.lvl + ' ' + sp.cls + ' · ' + G().tribeName(sp.tribe) + (m2.variant !== 'normal' ? ' · ' + m2.variant : ''), 16, 247, { size: 14, color: C.g2 });
        T(g, 'hp ' + m2.hp + '/' + m2.stats.hp, 224, 230, { size: 14, align: 'right', color: C.g2 });
      } else U.textBox(g, box.length ? 'empty slot' : 'box is empty. captures land here when the team is full', 16, 232, 208, { size: 14, color: C.g3, max: 3, lh: 13 });
      U.hints(g, [['wheel', 'move'], ['press', 'open'], ['hold', 'back']]);
    },
    input: function (k, a) {
      var box = G().state().box;
      if (k === 'tap') {
        if (a.y >= 38 && a.y < 38 + 4 * 46 && a.x < 230) { var i = (this.top + Math.floor((a.y - 38) / 46)) * 5 + Math.floor((a.x - 10) / 44); if (i === this.sel) k = 'press'; else { this.sel = U.clamp(i, 0, 59); U.snd.sfx('tick'); return; } } else return;
      }
      if (k === 'wheel') { this.sel = (this.sel + a + 60) % 60; U.snd.sfx('tick'); }
      else if (k === 'press') { var m = box[this.sel]; if (!m) { U.snd.sfx('error'); return; } U.snd.sfx('select'); U.go('mon', { mon: m, from: 'box', back: { screen: 'box', args: { sel: this.sel } } }); }
      else if (k === 'holdStart') { U.snd.sfx('back'); U.go('team', { sel: G().state().team.length }); }
    }
  });

  // ---------- pick (modal): choose a monster ----------
  U.screen('pick', {
    modal: true,
    // args: {title, list:[Monster], filter(m)→{ok, why}, onPick(m), onCancel()}
    enter: function (a) { this.a = a; this.sel = 0; this.top = 0; },
    draw: function (g, t) {
      var a = this.a, L = a.list, rows = Math.min(6, Math.max(1, L.length));
      g.fillStyle = 'rgba(0,0,0,0.75)'; g.fillRect(0, 0, 240, 320);
      var h = rows * 36 + 28, y = Math.max(20, 150 - h / 2);
      U.panel(g, 6, y, 228, h, { border: C.g2, title: a.title || 'pick a beast' });
      if (this.sel < this.top) this.top = this.sel; if (this.sel >= this.top + rows) this.top = this.sel - rows + 1;
      if (!L.length) T(g, 'nobody fits', 120, y + 14, { size: 15, align: 'center', color: C.g3 });
      for (var i = 0; i < rows && this.top + i < L.length; i++) {
        var m = L[this.top + i], f = a.filter ? a.filter(m) : { ok: true };
        U.monRow(g, m, 10, y + 12 + i * 36, 218, this.top + i === this.sel, { disabled: !f.ok, note: f.ok ? (f.note || '') : f.why, noteColor: f.ok ? C.g3 : C.red2 });
      }
      U.hints(g, [['wheel', 'move'], ['press', 'pick'], ['hold', 'cancel']]);
    },
    input: function (k, p) {
      var a = this.a, L = a.list, self = this;
      if (k === 'tap') { var rows = Math.min(6, Math.max(1, L.length)), h = rows * 36 + 28, y = Math.max(20, 150 - h / 2), i = Math.floor((p.y - y - 12) / 36); if (i < 0 || i >= rows || this.top + i >= L.length) return; this.sel = this.top + i; k = 'press'; }
      if (!L.length) { if (k === 'press' || k === 'holdStart') { U.pop(); a.onCancel && a.onCancel(); } return; }
      U.menuInput(this, k, p, L.length, function (i) {
        var m = L[i], f = a.filter ? a.filter(m) : { ok: true };
        if (!f.ok) { U.snd.sfx('error'); U.toast(f.why || 'can\'t'); return; }
        U.pop(m); a.onPick && a.onPick(m);
      }, function () { U.pop(); a.onCancel && a.onCancel(); });
    }
  });

  // ---------- bag: eggs + items ----------
  U.screen('bag', {
    music: 'home',
    // args: {target: Monster (optional: use items on this one), back}
    enter: function (a) { this.a = a; this.sel = 0; this.top = 0; },
    rows: function () {
      var st = G().state(), out = [];
      st.eggs.forEach(function (e) { var ready = !(e.steps > 0); out.push({ egg: e, label: (e.variant === 'holo' ? 'glittering ' : '') + G().tribeName(e.style ? e.style.tribe : 0) + ' egg', right: ready ? 'ready!' : e.steps + ' steps', rightColor: ready ? C.yellow : C.g3, icon: 'breed' }); });
      G().bag().forEach(function (b) { out.push({ id: b.id, it: b.item, label: b.item.name.toLowerCase(), right: 'x' + b.n, icon: G().itemIcon(b.item) }); });
      return out;
    },
    draw: function (g, t) {
      var R = this.rows(), st = G().state();
      U.gfx.backdrop(g, 'lab', t);
      T(g, this.a.target ? 'use on ' + G().mname(this.a.target).toLowerCase() : 'bag', 12, 8, { size: 22, color: C.g });
      U.gfx.icon(g, 'scrap', 170, 10, 1); T(g, String(st.player.scrap), 228, 12, { size: 15, align: 'right', color: C.teal });
      U.rect(g, 12, 30, 216, 1, C.g3);
      if (!R.length) { T(g, 'empty. scan codes for loot', 120, 120, { size: 16, align: 'center', color: C.g3 }); }
      U.panel(g, 8, 38, 224, 9 * 19 + 8, {});
      var lt = U.list(g, R, this.sel, 12, 42, 214, 9, { rh: 19, size: 15 });
      this.top = lt.top;
      var r = R[this.sel];
      U.panel(g, 8, 224, 224, 56, {});
      if (r && r.egg) {
        var e = r.egg, sz = U.gfx.EGG();
        U.gfx.egg(g, e.style, { x: 16, y: 230, scale: 1.5 * 30 / sz[1] * 1.0, wobble: e.steps > 0 ? 0 : 0.5, holo: e.variant === 'holo', t: t });
        U.textBox(g, e.steps > 0 ? 'warming. scan or battle ' + e.steps + ' more times' : 'it\'s moving! press to hatch', 52, 230, 174, { size: 14, color: e.steps > 0 ? C.g2 : C.yellow, max: 2, lh: 13 });
        T(g, e.from === 'breed' ? 'spliced egg' : 'from code ' + (e.from || ''), 52, 260, { size: 12, color: C.g3 });
      } else if (r) {
        U.gfx.icon(g, r.icon, 14, 232, 2);
        U.textBox(g, r.it.desc, 52, 230, 174, { size: 14, color: C.bone, max: 3, lh: 14 });
      }
      U.hints(g, [['wheel', 'move'], ['press', 'use'], ['hold', 'back']]);
    },
    back: function () { var b = this.a.back; if (b) U.go(b.screen, b.args || {}); else U.go('home'); },
    input: function (k, a) {
      var self = this, R = this.rows();
      if (k === 'tap') { var i = U.listHit(a, 12, 42, 214, 19, this.top, R.length, 9); if (i < 0) return; this.sel = i; k = 'press'; }
      if (!R.length) { if (k === 'holdStart' || k === 'press') this.back(); return; }
      this.sel = Math.min(this.sel, R.length - 1);
      U.menuInput(this, k, a, R.length, function (i) {
        var r = R[i];
        if (r.egg) {
          if (r.egg.steps > 0) { U.snd.sfx('error'); U.toast('not ready. scan more codes to warm it'); return; }
          U.go('hatch', { egg: r.egg, from: r.egg.from === 'breed' || r.egg.bred ? 'breed' : 'scan' }); return;
        }
        var it = r.it;
        if (G().isMegaItem(r.id)) {
          var tryMega = function (m) {
            var c = G().canMega(m);
            if (!c.ok) { U.snd.sfx('error'); U.shake(2, 150); U.toast(c.why === 'nothing happens' || !c.why ? G().mname(m).toLowerCase() + ' doesn\'t react to the shard' : 'not ready: ' + c.why, 1800, C.red2); return; }
            U.push('confirm', { title: 'mega', q: 'feed the shard to ' + G().mname(m).toLowerCase() + '? a mega is forever.', yes: 'do it', no: 'not yet', danger: true,
              onYes: function () { U.go('mega', { mon: m, next: { screen: 'mon', args: { mon: m, from: (CB.game.find(m) || {}).where || 'team', back: { screen: 'team' } } } }); } });
          };
          if (self.a.target) { tryMega(self.a.target); return; }
          U.push('pick', { title: 'awaken who?', list: G().all(), filter: function (m) { var c = G().canMega(m); return c.ok ? { ok: true, note: 'resonating!', noteColor: C.red2 } : { ok: true, note: c.why, noteColor: C.g3 }; }, onPick: tryMega });
          return;
        }
        if (it.kind === 'shackle' || it.kind === 'catalyst') { U.snd.sfx('error'); U.toast(it.kind === 'shackle' ? 'use shackles in battle' : 'use catalysts when breeding'); return; }
        var use = function (m) {
          var res = G().useItem(r.id, m);
          if (!res.ok) { U.snd.sfx('error'); U.toast(res.msg); return; }
          var evs = res.events || [], evo = evs.filter(function (e) { return e.t === 'evolve'; })[0];
          U.snd.sfx(it.kind === 'food' ? 'item' : it.kind === 'potion' ? 'heal' : 'statUp'); U.toast(res.msg);
          if (it.kind === 'potion') U.flash(C.g, 150);
          if (evo) U.go('evolve', { mon: m, from: evo.from, to: evo.to, done: true, next: { screen: 'bag', args: self.a } });
          else U.G.levelEvents(evs, m);
        };
        if (it.team) { use(null); return; }
        if (self.a.target) { use(self.a.target); return; }
        U.push('pick', { title: 'use ' + it.name.toLowerCase() + ' on', list: G().all(), onPick: use });
      }, function () { self.back(); });
    }
  });
})();

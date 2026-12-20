/* CODEBEASTZ — ui/screens/train.js (owner: GUI)
 * train (pick beast + stat) · trainGame (renders CB.train specs: timing / hold / mash / track) · breed
 */
(function () {
  'use strict';
  var U = CB.ui, C = U.C, T = U.text, G = function () { return U.G; };
  var STATS = [
    { stat: 'atk', name: 'strike', col: C.rust }, { stat: 'def', name: 'brace', col: C.teal },
    { stat: 'spd', name: 'rush', col: C.yellow }, { stat: 'hp', name: 'endure', col: C.red2 }
  ];

  // ---------- train menu ----------
  U.screen('train', {
    music: 'home',
    enter: function (a) { var st = G().state(); this.m = a.mon || st.team[0]; this.sel = a.sel || 0; },
    items: function () {
      var m = this.m, cap = (CB.mon && CB.mon.TRAIN_CAP) || 40, tr = (m && m.train) || {};
      return STATS.map(function (s) { return { label: s.stat + ' · ' + s.name, right: (tr[s.stat] || 0) + '/' + cap, rightColor: (tr[s.stat] || 0) >= cap ? C.yellow : C.g2, color: s.col }; })
        .concat([{ label: 'switch beast' }, { label: 'back' }]);
    },
    draw: function (g, t) {
      U.gfx.backdrop(g, 'lab', t);
      T(g, 'train', 12, 8, { size: 22, color: C.rust });
      U.rect(g, 12, 30, 216, 1, C.g3);
      var m = this.m;
      if (m) {
        U.panel(g, 8, 38, 224, 74, {});
        U.gfx.monster(g, m.sp, m.variant, { x: 12, y: 42, scale: 2, frame: (t / 300 | 0) % 2, flip: true, t: t });
        T(g, G().mname(m), 84, 44, { size: 17, color: U.vcol(m.variant) });
        T(g, 'lv' + m.lvl, 226, 44, { size: 16, align: 'right', color: C.bone });
        T(g, 'atk ' + m.stats.atk + '  def ' + m.stats.def, 84, 62, { size: 14, color: C.g2 });
        T(g, 'spd ' + m.stats.spd + '  hp ' + m.stats.hp, 84, 76, { size: 14, color: C.g2 });
        var hun = m.hunger || 0;
        T(g, 'hunger', 84, 92, { size: 12, color: C.g3 }); U.bar(g, 120, 96, 60, 4, hun / 100, hun > 70 ? C.red2 : C.rust);
        if (hun >= 90) T(g, 'too hungry!', 226, 91, { size: 12, align: 'right', color: C.red2 });
      }
      U.panel(g, 8, 122, 224, 6 * 18 + 8, {});
      U.list(g, this.items(), this.sel, 12, 126, 214, 6, { rh: 18, size: 16 });
      var s = STATS[this.sel];
      if (s) T(g, { atk: 'timing: press in the zone', def: 'hold, release in the band', spd: 'spin the wheel fast', hp: 'wheel: stay in the zone' }[s.stat], 120, 244, { size: 14, align: 'center', color: C.g3 });
      T(g, 'each session costs hunger', 120, 260, { size: 12, align: 'center', color: C.g4 === C.g4 ? '#3d6b4d' : C.g3 });
      U.hints(g, [['wheel', 'move'], ['press', 'train'], ['hold', 'back']]);
    },
    input: function (k, a) {
      var self = this;
      if (k === 'tap') { var i = U.listHit(a, 12, 126, 214, 18, 0, 6, 6); if (i < 0) return; this.sel = i; k = 'press'; }
      U.menuInput(this, k, a, 6, function (i) {
        if (i < 4) {
          var c = CB.train ? CB.train.canTrain(self.m) : { ok: false, why: 'training offline' };
          if (!c.ok) { U.snd.sfx('error'); U.toast(c.why); return; }
          U.go('trainGame', { mon: self.m, stat: STATS[i].stat, sel: i });
        } else if (i === 4) U.push('pick', { title: 'who trains?', list: G().all(), filter: function (m) { return CB.train ? CB.train.canTrain(m) : { ok: true }; }, onPick: function (m) { self.m = m; } });
        else U.go('home');
      }, function () { U.go('home'); });
    }
  });

  // ---------- the mini-games ----------
  U.screen('trainGame', {
    music: 'battle',
    enter: function (a) {
      this.a = a; this.m = a.mon; this.spec = CB.train.run(a.stat, this.m);
      this.phase = 'ready'; this.pt = 0; this.input0 = []; this.round = 0; this.count = 0; this.cur = 0.5; this.inside = 0; this.total = 0;
      this.holding = false; this.holdT = 0; this.flash = null; this.res = null;
    },
    start: function () { this.phase = 'play'; this.pt = 0; U.snd.sfx('train', { p: 0 }); },
    finish: function () {
      var s = this.spec, inp;
      if (s.type === 'timing' || s.type === 'hold') inp = this.input0;
      else if (s.type === 'mash') inp = this.count;
      else inp = this.total ? this.inside / this.total : 0;
      var score = CB.train.score(s, inp);
      this.res = CB.train.apply(this.m, s.stat, score);
      this.res.score = score;
      this.phase = 'result'; this.pt = 0;
      G().save();
      var r = this.res;
      if (r.perfect) { U.snd.sfx('trainPerfect'); U.flash(C.yellow, 250); } else if (r.gain > 0) U.snd.sfx('statUp'); else U.snd.sfx('error');
      var lv = (r.events || []).filter(function (e) { return e.t === 'levelUp'; });
      if (lv.length) U.after(900, function () { U.snd.sfx('levelUp'); U.toast('level up! lv' + lv[lv.length - 1].lvl, 1800, C.yellow); });
    },
    update: function (dt) {
      this.pt += dt;
      if (this.phase !== 'play') return;
      var s = this.spec;
      if (s.type === 'hold' && this.holding) {
        this.holdT += dt;
        if (this.holdT / s.fill >= 1) { this.recordHold(1); }
      }
      if (s.type === 'track') {
        var z = CB.train.zoneAt(s, this.pt), half = s.width / 2;
        this.total += dt; if (Math.abs(this.cur - z) <= half) this.inside += dt;
      }
      if ((s.type === 'mash' || s.type === 'track') && this.pt >= s.duration) this.finish();
      if (s.type === 'timing' && this.pt > s.duration) { while (this.input0.length < s.rounds) this.input0.push(null); this.finish(); }
      if (this.flash) { this.flash.t += dt; if (this.flash.t > 500) this.flash = null; }
    },
    recordHold: function (v) {
      var s = this.spec, z = s.zones[this.round];
      this.input0.push(v); this.holding = false; this.holdT = 0;
      var ok = v < 1 && v >= z.lo && v <= z.hi, near = v < 1 && v >= z.lo - 0.06 && v <= z.hi + 0.06;
      this.flash = { t: 0, txt: v >= 1 ? 'overload!' : ok ? 'solid!' : near ? 'close' : 'miss', c: ok ? C.g : near ? C.yellow : C.red2 };
      U.snd.sfx(ok ? 'train' : 'miss', { p: this.round / s.rounds });
      if (ok) U.shake(2, 120);
      this.round++;
      if (this.round >= s.rounds) { var self = this; U.after(400, function () { if (self.phase === 'play') self.finish(); }); }
    },
    draw: function (g, t) {
      var s = this.spec, m = this.m;
      U.gfx.backdrop(g, 'lab', t);
      T(g, s.title.toLowerCase(), 12, 8, { size: 22, color: C.rust });
      T(g, s.stat, 228, 12, { size: 15, align: 'right', color: C.g2 });
      U.rect(g, 12, 30, 216, 1, C.g3);
      // the beast reacts
      var react = this.flash ? 1 : 0;
      U.gfx.monster(g, m.sp, m.variant, { x: 88, y: 40 - react * 4, scale: 2, frame: (t / (this.phase === 'play' ? 180 : 450) | 0) % 2, flip: true, t: t });
      if (this.phase === 'ready') {
        U.panel(g, 16, 120, 208, 110, { title: 'how to', border: C.rust });
        U.textBox(g, s.desc, 26, 134, 188, { size: 16, color: C.bone, align: 'center', lh: 15 });
        var how = { timing: 'press = strike', hold: 'hold side button / touch, let go', mash: 'wheel (or press) fast!', track: 'wheel up / down to steer' }[s.type];
        T(g, how, 120, 180, { size: 14, align: 'center', color: C.g2 });
        if ((t / 500 | 0) % 2) T(g, 'press to start', 120, 204, { size: 16, align: 'center', color: C.g });
        U.hints(g, [['press', 'start'], ['hold', 'back']]);
        return;
      }
      if (this.phase === 'result') return this.drawResult(g, t);
      var bx = 20, bw = 200, by = 140, bh = 22;
      if (s.type === 'timing') {
        var z = s.zones[Math.min(this.round, s.rounds - 1)], cpos = CB.train.cursorAt(s, this.pt);
        U.panel(g, bx - 4, by - 4, bw + 8, bh + 8, { notch: 2 });
        U.rect(g, bx, by, bw, bh, '#0a140e');
        U.rect(g, Math.round(bx + (z.c - z.w * 0.8) * bw), by, Math.round(z.w * 1.6 * bw), bh, 'rgba(209,26,42,0.25)');
        U.rect(g, Math.round(bx + (z.c - z.w / 2) * bw), by, Math.round(z.w * bw), bh, C.red);
        U.rect(g, Math.round(bx + z.c * bw), by, 1, bh, C.red2);
        U.rect(g, Math.round(bx + cpos * bw) - 1, by - 6, 3, bh + 12, C.bone);
        for (var r = 0; r < s.rounds; r++) U.rect(g, 120 - s.rounds * 7 + r * 14, by + 36, 10, 6, r < this.round ? (this.input0[r] != null && Math.abs(this.input0[r] - s.zones[r].c) <= s.zones[r].w / 2 ? C.g : C.red) : C.g4);
        T(g, 'round ' + Math.min(this.round + 1, s.rounds) + '/' + s.rounds, 120, by + 48, { size: 14, align: 'center', color: C.g2 });
      } else if (s.type === 'hold') {
        var hz = s.zones[Math.min(this.round, s.rounds - 1)], fill = this.holding ? Math.min(1, this.holdT / s.fill) : 0;
        var mx = 104, mw = 32, my = 112, mh = 120;
        U.panel(g, mx - 4, my - 4, mw + 8, mh + 8, { notch: 2 });
        U.rect(g, mx, my, mw, mh, '#0a140e');
        U.rect(g, mx, Math.round(my + mh - hz.hi * mh), mw, Math.round((hz.hi - hz.lo) * mh), 'rgba(90,160,176,0.55)');
        U.frame(g, mx, Math.round(my + mh - hz.hi * mh), mw, Math.round((hz.hi - hz.lo) * mh), C.teal);
        U.rect(g, mx + 3, Math.round(my + mh - fill * mh), mw - 6, Math.round(fill * mh), fill > hz.hi ? C.red2 : C.bone);
        U.rect(g, mx, my, mw, 2, C.red);
        T(g, this.holding ? 'let go in the band!' : 'hold...', 120, my + mh + 8, { size: 15, align: 'center', color: this.holding ? C.teal : C.g2 });
        T(g, 'round ' + Math.min(this.round + 1, s.rounds) + '/' + s.rounds, 200, my + 50, { size: 13, align: 'center', color: C.g2 });
      } else if (s.type === 'mash') {
        var left = Math.max(0, s.duration - this.pt), f = Math.min(1, this.count / s.target);
        U.panel(g, bx - 4, by - 4, bw + 8, bh + 8, { notch: 2 });
        U.bar(g, bx, by, bw, bh, f, f >= 1 ? C.yellow : C.rust);
        T(g, this.count + ' / ' + s.target, 120, by + 30, { size: 22, align: 'center', color: f >= 1 ? C.yellow : C.bone });
        T(g, (left / 1000).toFixed(1) + 's', 120, by + 56, { size: 18, align: 'center', color: left < 1500 ? C.red2 : C.g });
        // speed lines
        for (var i = 0; i < 8; i++) { var ly = 50 + i * 9, lx = (240 - ((t * (0.3 + f) + i * 47) % 260)); U.rect(g, Math.round(lx), ly, 18, 1, 'rgba(255,210,58,0.4)'); }
      } else if (s.type === 'track') {
        var zc = CB.train.zoneAt(s, this.pt), half = s.width / 2, inZ = Math.abs(this.cur - zc) <= half;
        U.panel(g, bx - 4, by - 4, bw + 8, bh + 8, { notch: 2 });
        U.rect(g, bx, by, bw, bh, '#0a140e');
        U.rect(g, Math.round(bx + (zc - half) * bw), by, Math.round(s.width * bw), bh, inZ ? 'rgba(125,255,160,0.5)' : 'rgba(255,74,87,0.35)');
        U.rect(g, Math.round(bx + this.cur * bw) - 1, by - 6, 3, bh + 12, C.bone);
        var left2 = Math.max(0, s.duration - this.pt);
        T(g, Math.round(this.total ? this.inside / this.total * 100 : 0) + '% inside', 120, by + 30, { size: 18, align: 'center', color: inZ ? C.g : C.red2 });
        T(g, (left2 / 1000).toFixed(1) + 's', 120, by + 52, { size: 16, align: 'center', color: C.g2 });
      }
      if (this.flash) { g.globalAlpha = 1 - this.flash.t / 500; T(g, this.flash.txt, 120, 104 - this.flash.t / 30, { size: 20, align: 'center', color: this.flash.c }); g.globalAlpha = 1; }
      U.hints(g, s.type === 'timing' ? [['press', 'strike']] : s.type === 'hold' ? [['hold', 'charge'], ['release', 'brace']] : s.type === 'mash' ? [['wheel', 'rush!']] : [['wheel', 'steer']]);
    },
    drawResult: function (g, t) {
      var r = this.res;
      U.panel(g, 16, 116, 208, 140, { title: 'result', border: r.perfect ? C.yellow : C.g2 });
      var pct = Math.round((r.score || 0) * 100), shown = Math.min(pct, Math.floor(this.pt / 12));
      T(g, shown + '%', 120, 128, { size: 34, align: 'center', color: r.perfect ? C.yellow : C.bone, glow: r.perfect ? C.yellow : null });
      if (r.perfect && this.pt > 600) T(g, 'PERFECT', 120, 162, { size: 20, align: 'center', color: C.yellow });
      if (!r.ok) T(g, r.why || 'no gain', 120, 186, { size: 15, align: 'center', color: C.red2 });
      else if (this.pt > 500) {
        T(g, r.gain > 0 ? this.spec.stat + ' training +' + r.gain : 'no gain this time', 120, 186, { size: 16, align: 'center', color: r.gain ? C.g : C.rust2 });
        T(g, '+' + (r.xp || 0) + ' xp · hunger up', 120, 204, { size: 14, align: 'center', color: C.g2 });
      }
      if (this.pt > 900 && (t / 500 | 0) % 2) T(g, 'press: again · hold: done', 120, 232, { size: 14, align: 'center', color: C.g });
      U.hints(g, [['press', 'again'], ['hold', 'done']]);
    },
    input: function (k, a) {
      var s = this.spec;
      if (this.phase === 'ready') {
        if (k === 'press' || k === 'tap') this.start();
        else if (k === 'holdStart') { U.snd.sfx('back'); U.go('train', { mon: this.m, sel: this.a.sel }); }
        return;
      }
      if (this.phase === 'result') {
        if (this.pt < 700) return;
        if (k === 'press' || k === 'tap') { var c = CB.train.canTrain(this.m); if (!c.ok) { U.snd.sfx('error'); U.toast(c.why); U.go('train', { mon: this.m, sel: this.a.sel }); return; } U.go('trainGame', this.a, { instant: false }); }
        else if (k === 'holdStart') { U.snd.sfx('back'); U.go('train', { mon: this.m, sel: this.a.sel }); }
        return;
      }
      if (s.type === 'timing') {
        if ((k === 'press' || k === 'tap') && this.round < s.rounds) {
          var pos = CB.train.cursorAt(s, this.pt), z = s.zones[this.round], d = Math.abs(pos - z.c);
          this.input0.push(pos);
          var ok = d <= z.w / 2, near = d <= z.w * 0.8;
          this.flash = { t: 0, txt: ok ? (d < z.w * 0.12 ? 'crit!' : 'hit!') : near ? 'graze' : 'miss', c: ok ? C.g : near ? C.yellow : C.red2 };
          U.snd.sfx(ok ? 'hitPower' : 'miss'); if (ok) U.shake(2, 120);
          this.round++;
          if (this.round >= s.rounds) { var self = this; U.after(450, function () { if (self.phase === 'play') self.finish(); }); }
        }
      } else if (s.type === 'hold') {
        if (this.round >= s.rounds) return;
        if (k === 'holdStart') { this.holding = true; this.holdT = 380; U.snd.sfx('tick'); }       // native hold fires after 380 ms: start the meter there
        else if (k === 'holdEnd' && this.holding) this.recordHold(Math.min(1, this.holdT / s.fill));
        else if (k === 'press' || k === 'tap') { this.flash = { t: 0, txt: 'hold it!', c: C.rust2 }; U.snd.sfx('error'); }
      } else if (s.type === 'mash') {
        if (k === 'wheel' || k === 'press' || k === 'tap') { this.count++; U.snd.sfx('train', { p: Math.min(1, this.count / s.target) }); if (this.count === s.target) { U.flash(C.yellow, 120); } }
      } else if (s.type === 'track') {
        if (k === 'wheel') { this.cur = U.clamp(this.cur + a * (s.step || 0.05), 0, 1); U.snd.sfx('tick'); }
        else if (k === 'tap') { this.cur = U.clamp((a.x - 20) / 200, 0, 1); }
      }
    }
  });

  // ---------- breed ----------
  U.screen('breed', {
    music: 'home',
    enter: function (a) { this.sel = 0; this.A = a.A || null; this.B = a.B || null; this.cat = null; this.phase = 'pick'; this.pt = 0; this.egg = null; },
    catalysts: function () { return [null].concat(G().bag('catalyst').map(function (r) { return r.id; })); },
    check: function () { return CB.breed ? CB.breed.canBreed(this.A, this.B, this.cat) : { ok: false, why: 'breeding offline' }; },
    items: function () {
      var c = this.A && this.B ? this.check() : null;
      return [
        { label: 'parent a', right: this.A ? G().mname(this.A).toLowerCase() : 'pick', rightColor: this.A ? U.vcol(this.A.variant) : C.g3 },
        { label: 'parent b', right: this.B ? G().mname(this.B).toLowerCase() : 'pick', rightColor: this.B ? U.vcol(this.B.variant) : C.g3 },
        { label: 'catalyst', right: this.cat ? G().item(this.cat).name.toLowerCase() : 'none', rightColor: this.cat ? C.magenta : C.g3 },
        { label: c && c.ok ? 'splice! (' + c.cost + ' scrap)' : 'splice', color: C.magenta, disabled: !(c && c.ok) },
        { label: 'back' }
      ];
    },
    update: function (dt) {
      this.pt += dt;
      if (this.phase === 'splice' && this.pt > 2200) { this.phase = 'egg'; this.pt = 0; U.snd.sfx('item'); U.flash(C.magenta, 200); }
    },
    draw: function (g, t) {
      U.gfx.backdrop(g, 'breed', t);
      T(g, 'breed', 12, 8, { size: 22, color: C.magenta });
      U.gfx.icon(g, 'scrap', 170, 10, 1); T(g, String(G().state().player.scrap), 228, 12, { size: 15, align: 'right', color: C.teal });
      U.rect(g, 12, 30, 216, 1, C.g3);
      var A = this.A, B = this.B;
      // the pod
      var ph = this.phase, p = ph === 'splice' ? Math.min(1, this.pt / 2200) : 0;
      var ax = ph === 'pick' ? 14 : Math.round(U.lerp(14, 56, p)), bx2 = ph === 'pick' ? 162 : Math.round(U.lerp(162, 120, p));
      if (ph !== 'egg') {
        if (A) U.gfx.monster(g, A.sp, A.variant, { x: ax, y: 44, scale: 2, frame: (t / 400 | 0) % 2, flip: true, t: t, fade: 1 - p * 0.6 }); else { U.frame(g, 22, 52, 48, 48, C.g4); T(g, 'a', 46, 66, { size: 20, align: 'center', color: C.g4 }); }
        if (B) U.gfx.monster(g, B.sp, B.variant, { x: bx2, y: 44, scale: 2, frame: (t / 400 | 0) % 2, t: t, fade: 1 - p * 0.6 }); else { U.frame(g, 170, 52, 48, 48, C.g4); T(g, 'b', 194, 66, { size: 20, align: 'center', color: C.g4 }); }
        // dna helix between them
        for (var i = 0; i < 14; i++) {
          var hx = 84 + i * 5, w = Math.sin(t / 200 + i * 0.6) * 10 * (A && B ? 1 : 0.3);
          g.fillStyle = i % 2 ? C.magenta : C.cyan; g.fillRect(hx, Math.round(76 + w), 2, 2); g.fillRect(hx, Math.round(76 - w), 2, 2);
        }
        if (ph === 'splice') { for (var k = 0; k < 10; k++) { var ang = t / 150 + k * 0.63, rr = 30 * (1 - p); U.rect(g, Math.round(120 + Math.cos(ang) * rr), Math.round(76 + Math.sin(ang) * rr), 2, 2, k % 2 ? C.magenta : C.bone); } }
      } else if (this.egg) {
        var sz = U.gfx.EGG(), es = 2, drop = (1 - U.ease.out(Math.min(1, this.pt / 500))) * -60;
        U.gfx.egg(g, this.egg.style, { x: Math.round(120 - sz[0] * es / 2), y: Math.round(112 - sz[1] * es + drop), scale: es, holo: this.egg.variant === 'holo', wobble: 0.3, t: t });
      }
      if (ph === 'pick') {
        var odds = A && B && CB.breed && CB.breed.odds ? CB.breed.odds(A, B, this.cat) : null;
        if (odds) {
          U.rect(g, 24, 108, 192, 32, 'rgba(3,5,4,0.8)');
          var lines = odds.lines.slice(0, 2).map(function (l) { var seen = G().dexEntry(l.sp).seen.some(function (x) { return x; }); return (seen ? G().sp(l.sp).name.toLowerCase() : '???') + ' ' + Math.round(l.p * 100) + '%'; });
          T(g, lines.join(' · '), 120, 112, { size: 13, align: 'center', color: C.g2 });
          T(g, 'special ' + Math.round(odds.special * 100) + '% · holo ' + Math.round(odds.holo * 100) + '%', 120, 126, { size: 13, align: 'center', color: C.yellow });
        } else T(g, 'two beasts lv10+ and some scrap', 120, 116, { size: 14, align: 'center', color: C.g3 });
        U.panel(g, 8, 144, 224, 5 * 18 + 8, {});
        U.list(g, this.items(), this.sel, 12, 148, 214, 5, { rh: 18, size: 16 });
        var c = A && B ? this.check() : null;
        if (c && !c.ok) T(g, c.why, 120, 250, { size: 14, align: 'center', color: C.red2 });
        U.hints(g, [['wheel', 'move'], ['press', 'ok'], ['hold', 'back']]);
      } else {
        U.panel(g, 8, 210, 224, 70, { border: C.magenta, title: ph === 'egg' ? 'egg' : 'splicing' });
        if (ph === 'splice') T(g, 'splicing code...', 16, 222, { size: 16, color: C.bone });
        else {
          T(g, 'a spliced egg drops out!', 16, 220, { size: 16, color: C.bone });
          T(g, 'warm it: ' + (this.egg ? this.egg.steps : '?') + ' scans or battles', 16, 238, { size: 14, color: C.g2 });
          if (this.pt > 600 && (t / 500 | 0) % 2) T(g, 'press to continue', 16, 258, { size: 14, color: C.g });
        }
        U.hints(g, [['press', 'next']]);
      }
    },
    input: function (k, a) {
      var self = this;
      if (this.phase === 'splice') return;
      if (this.phase === 'egg') { if ((k === 'press' || k === 'tap') && this.pt > 600) { U.snd.sfx('select'); U.go('home', { toast: 'egg added to the rack (bag)' }); } return; }
      if (k === 'tap') { var i = U.listHit(a, 12, 148, 214, 18, 0, 5, 5); if (i < 0) return; this.sel = i; k = 'press'; }
      var pickFilter = function (other) {
        return function (m) {
          if (other && m.uid === other.uid) return { ok: false, why: 'already picked' };
          if (m.lvl < 10) return { ok: false, why: 'needs lv10' };
          if (G().isSecret(m.sp)) return { ok: false, why: 'one of a kind' };
          return { ok: true };
        };
      };
      U.menuInput(this, k, a, 5, function (i) {
        if (i === 0) U.push('pick', { title: 'parent a', list: G().all(), filter: pickFilter(self.B), onPick: function (m) { self.A = m; U.snd.cry(m.sp, m.variant); } });
        else if (i === 1) U.push('pick', { title: 'parent b', list: G().all(), filter: pickFilter(self.A), onPick: function (m) { self.B = m; U.snd.cry(m.sp, m.variant); } });
        else if (i === 2) { var cs = self.catalysts(); self.cat = cs[(cs.indexOf(self.cat) + 1) % cs.length]; if (cs.length === 1) U.toast('no catalysts in the bag'); }
        else if (i === 3) {
          var r = CB.game && CB.game.breed ? CB.game.breed(self.A, self.B, self.cat) : { ok: false, why: 'breeding offline' };
          if (!r.ok) { U.snd.sfx('error'); U.toast(r.why || 'can\'t'); return; }
          G().save(); self.egg = r.egg; self.phase = 'splice'; self.pt = 0; U.snd.sfx('breed');
        } else U.go('home');
      }, function () { U.go('home'); });
    }
  });
})();

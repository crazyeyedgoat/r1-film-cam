/* CODEBEASTZ — ui/screens/hatch.js (owner: GUI)
 * hatch: wheel warms the egg, press taps the shell → cracks → burst → reveal
 * name:  wheel letter picker
 */
(function () {
  'use strict';
  var U = CB.ui, C = U.C, T = U.text, G = function () { return U.G; };

  U.screen('hatch', {
    music: 'hatch',
    // args: {egg, from:'first'|'scan'|'breed'}
    enter: function (a) {
      this.a = a; this.egg = a.egg; this.heat = 0; this.crack = 0; this.phase = 'warm'; this.pt = 0;
      this.wob = 0; this.mon = null; this.tapFx = [];
      this.phone = !!(U.isPhone && U.isPhone());         // phones: big chunks of warmth per flick/tap (the pocket keeps its wheel feel)
      this.hint = this.phone ? 'flick the dial or tap A to warm it' : 'wheel to warm it';
      this.sparks = [];
    },
    update: function (dt) {
      this.pt += dt;
      if (this.phase === 'warm') {
        this.heat = Math.max(0, this.heat - dt * 0.00012);
        this.wob = Math.max(0, this.wob - dt * 0.003);
      }
      if (this.phase === 'burst' && this.pt > 900) { this.phase = 'reveal'; this.pt = 0; }
      for (var i = this.sparks.length - 1; i >= 0; i--) { var s = this.sparks[i]; s.t += dt; s.x += s.vx * dt / 16; s.y += s.vy * dt / 16; s.vy += 0.05 * dt / 16; if (s.t > 700) this.sparks.splice(i, 1); }
    },
    draw: function (g, t) {
      U.gfx.backdrop(g, 'hatch', t);
      var egg = this.egg, sz = U.gfx.EGG(), sc = 3, ew = sz[0] * sc, eh = sz[1] * sc;
      var ex = Math.round(120 - ew / 2), ey = Math.round(178 - eh);
      // heat glow under the egg
      var hg = this.heat;
      if (this.phase !== 'reveal') {
        g.fillStyle = 'rgba(224,122,42,' + (0.08 + hg * 0.35).toFixed(3) + ')';
        g.beginPath(); g.ellipse(120, 180, 40 + hg * 16, 9, 0, 0, Math.PI * 2); g.fill();
        g.fillStyle = 'rgba(0,0,0,0.5)'; g.beginPath(); g.ellipse(120, 180, 30, 6, 0, 0, Math.PI * 2); g.fill();
      }
      if (this.phase === 'warm') {
        U.gfx.egg(g, egg.style, { x: ex, y: ey, scale: sc, crack: this.crack, wobble: Math.min(1, this.wob + hg * 0.25), holo: egg.variant === 'holo', t: t });
        // heat meter
        U.panel(g, 208, 70, 18, 112, { notch: 2 });
        var hh = Math.round(104 * hg);
        var col = hg > 0.55 ? C.rust : hg > 0.3 ? C.yellow : C.teal;
        U.rect(g, 212, 178 - hh, 10, hh, col);
        U.rect(g, 210, 178 - Math.round(104 * 0.55), 14, 1, C.bone);
        T(g, 'heat', 217, 186, { size: 12, align: 'center', color: C.g2 });
        // crack pips
        for (var i = 0; i < 3; i++) U.rect(g, 16, 80 + i * 12, 8, 8, i < this.crack ? C.bone : C.g4);
        T(g, 'cracks', 12, 118, { size: 11, color: C.g3 });
      } else if (this.phase === 'burst') {
        var p = this.pt / 900;
        U.gfx.fx(g, 'hatch_burst', { x: 120, y: 140, t: this.pt, p: p });
        g.strokeStyle = 'rgba(232,226,208,' + (1 - p).toFixed(3) + ')'; g.lineWidth = 6 * (1 - p) + 1;
        g.beginPath(); g.arc(120, 140, 10 + p * 110, 0, Math.PI * 2); g.stroke();
        g.fillStyle = 'rgba(232,226,208,' + (0.6 * (1 - p)).toFixed(3) + ')';
        g.beginPath(); g.arc(120, 140, 30 * (1 - p) + 4, 0, Math.PI * 2); g.fill();
        // egg shell shards flying out
        var sz2 = U.gfx.EGG();
        for (var sh = 0; sh < 8; sh++) { var an = sh / 8 * Math.PI * 2 + 0.3, dist = p * 90; g.save(); g.translate(120 + Math.cos(an) * dist, 140 + Math.sin(an) * dist + p * p * 40); g.rotate(p * 6 + sh); g.globalAlpha = 1 - p; U.rect(g, -3, -2, 6, 4, sh % 2 ? C.bone : '#9aa'); g.restore(); }
      } else if (this.phase === 'reveal' && this.mon) {
        var m = this.mon, pop = U.ease.back(Math.min(1, this.pt / 380)), s = 3;
        var bob = (t / 500 | 0) % 2;
        g.save(); g.translate(120, 180); g.scale(pop, pop);
        g.fillStyle = 'rgba(0,0,0,0.5)'; g.beginPath(); g.ellipse(0, 0, 34, 7, 0, 0, Math.PI * 2); g.fill();
        U.gfx.monster(g, m.sp, m.variant, { x: -48, y: -96 + 2, scale: s, frame: bob, flip: true, t: t });
        g.restore();
        if (m.variant !== 'normal') U.gfx.fx(g, 'sparkle', { x: 120 + Math.sin(t / 300) * 40, y: 120 + Math.cos(t / 260) * 30, t: t % 600, p: (t % 600) / 600 });
      }
      for (var k = 0; k < this.sparks.length; k++) { var sp = this.sparks[k]; g.globalAlpha = 1 - sp.t / 700; U.rect(g, Math.round(sp.x), Math.round(sp.y), 2, 2, sp.c); }
      g.globalAlpha = 1;

      // text panel
      U.panel(g, 8, 214, 224, 74, { title: this.phase === 'reveal' ? 'hatched' : 'egg' });
      if (this.phase === 'warm') {
        T(g, this.a.from === 'breed' ? 'a bred egg. it hums.' : 'an egg leaked out of the code.', 16, 224, { size: 15, color: C.bone });
        T(g, '> ' + this.hint, 16, 242, { size: 15, color: this.heat > 0.55 ? C.rust2 : C.g });
        T(g, this.phone ? 'warm it up, then tap A when it glows' : 'warm it up, then tap the shell', 16, 262, { size: 13, color: C.g2 });
      } else if (this.phase === 'reveal' && this.mon) {
        var sp2 = G().sp(this.mon.sp);
        var vn = this.mon.variant === 'holo' ? ' [HOLO]' : this.mon.variant === 'special' ? ' [SPECIAL]' : '';
        T(g, 'it\'s a ' + sp2.name + '!' + vn, 16, 224, { size: 16, color: this.mon.variant === 'holo' ? C.cyan : this.mon.variant === 'special' ? C.yellow : C.g });
        U.gfx.icon(g, sp2.cls, 16, 243, 1);
        T(g, sp2.cls + ' / ' + G().tribeName(sp2.tribe) + ' / ' + G().rarityName(sp2.rarity), 36, 245, { size: 14, color: C.g2 });
        if ((t / 500 | 0) % 2) T(g, 'press to continue', 16, 266, { size: 14, color: C.g });
      }
      U.hints(g, this.phase === 'warm' ? [['wheel', 'warm'], ['press', 'tap']] : [['press', 'next']]);
    },
    input: function (k, a) {
      if (this.phase === 'warm') {
        if (k === 'wheel') {
          this.heat = Math.min(1, this.heat + (this.phone ? 0.2 : 0.07)); this.wob = Math.min(1, this.wob + 0.35);
          U.snd.sfx('eggWarm', { p: this.heat });
          if (this.heat > 0.55) this.hint = 'hot! tap the shell'; else this.hint = 'keep warming...';
          this.sparks.push({ x: 120 + (Math.random() * 40 - 20), y: 176, vx: Math.random() - 0.5, vy: -1 - Math.random(), t: 0, c: C.rust });
        } else if (k === 'press' || k === 'tap') {
          if (this.heat < 0.55) {
            if (this.phone) {     // phone: a tap on a cold egg rubs warmth into it (two taps per crack, no swiping needed)
              this.heat = Math.min(1, this.heat + 0.3); this.wob = 1; U.snd.sfx('eggWarm', { p: this.heat });
              this.hint = this.heat >= 0.55 ? 'hot! tap again to crack it' : 'warming...';
              for (var w = 0; w < 4; w++) this.sparks.push({ x: 120 + (Math.random() * 40 - 20), y: 176, vx: Math.random() - 0.5, vy: -1 - Math.random(), t: 0, c: C.rust });
              return;
            }
            this.hint = 'too cold. warm it more'; this.wob = 0.6; U.snd.sfx('tick'); return;
          }
          this.crack++; this.heat = Math.max(0, this.heat - 0.32); this.wob = 1;
          U.snd.sfx('eggCrack', { n: Math.min(3, this.crack) }); U.shake(2 + this.crack, 200);
          for (var i = 0; i < 8; i++) this.sparks.push({ x: 120, y: 130, vx: (Math.random() - 0.5) * 4, vy: -Math.random() * 3, t: 0, c: C.bone });
          if (this.crack >= 4) {
            this.phase = 'burst'; this.pt = 0;
            this.mon = G().hatch(this.egg);
            U.snd.sfx('hatch'); U.flash('#e8e2d0', 400); U.shake(5, 400);
            var m = this.mon;
            U.after(950, function () { U.snd.cry(m.sp, m.variant); if (m.variant === 'holo') U.snd.sfx('holoShine'); else if (m.variant === 'special') U.snd.sfx('specialShine'); });
            G().dexMark(m.sp, m.variant, 'caught');
            this.hint = '';
          } else this.hint = this.crack === 3 ? 'one more tap!' : 'it cracked! warm it again';
        } else if (k === 'holdStart' && this.a.from !== 'first') {
          // leave the egg for later: put it back in the egg list
          U.snd.sfx('back'); G().stashEgg(this.egg); U.toast('egg stored for later'); U.go('home');
        }
      } else if (this.phase === 'reveal') {
        if (k === 'press' || k === 'tap') {
          U.snd.sfx('select');
          var m = this.mon, from = this.a.from;
          U.go('name', { mon: m, next: from === 'first' ? { screen: 'firstKeep' } : { screen: 'keep', args: { mon: m, why: 'hatched' } } });
        }
      }
    }
  });

  // first monster: always kept, straight home
  U.screen('firstKeep', {
    enter: function (a) {
      var st = G().state(), m = a.mon;
      if (st.team.indexOf(m) < 0) G().keep(m);
      st.flags = st.flags || {}; st.flags.started = true;
      G().save();
      U.go('home', { welcome: true }, { instant: true });
    }
  });

  // ---------- name ----------
  var CHARS = 'abcdefghijklmnopqrstuvwxyz0123456789-'.split('').concat(['del', 'ok']);
  U.screen('name', {
    music: 'hatch',
    enter: function (a) { this.a = a; this.m = a.mon; this.name = ''; this.sel = CHARS.length - 1; this.max = 10; },
    draw: function (g, t) {
      U.gfx.backdrop(g, 'hatch', t);
      g.fillStyle = 'rgba(3,5,4,0.55)'; g.fillRect(0, 0, 240, 320);
      var sp = G().sp(this.m.sp);
      T(g, 'name it', 12, 10, { size: 22, color: C.g });
      U.rect(g, 12, 32, 216, 1, C.g3);
      U.gfx.monster(g, this.m.sp, this.m.variant, { x: 88, y: 40, scale: 2, frame: (t / 500 | 0) % 2, flip: true, t: t });
      // name slots
      var nm = this.name, x0 = 120 - this.max * 6;
      for (var i = 0; i < this.max; i++) {
        var ch = nm[i] || '';
        U.rect(g, x0 + i * 12 + 1, 132, 10, 1, i === nm.length && (t / 300 | 0) % 2 ? C.g : C.g3);
        if (ch) T(g, ch, x0 + i * 12 + 6, 113, { size: 20, align: 'center', color: C.bone });
      }
      if (!nm) T(g, sp.name.toLowerCase(), 120, 113, { size: 20, align: 'center', color: C.g3 });
      // carousel
      U.panel(g, 8, 150, 224, 70, {});
      var n = CHARS.length;
      for (var d = -4; d <= 4; d++) {
        var k = (this.sel + d + n) % n, c = CHARS[k], x = 120 + d * 24;
        var on = d === 0, sz = on ? 26 : 18 - Math.abs(d) * 1.5;
        g.globalAlpha = on ? 1 : 0.85 - Math.abs(d) * 0.15;
        var col = c === 'ok' ? C.g : c === 'del' ? C.red2 : C.bone;
        if (on) { U.rect(g, x - 13, 162, 26, 30, 'rgba(125,255,160,0.15)'); U.frame(g, x - 13, 162, 26, 30, C.g); }
        T(g, c, x, on ? 164 : 170, { size: c.length > 1 ? (on ? 16 : 12) : sz, align: 'center', color: col, shadow: false });
      }
      g.globalAlpha = 1;
      T(g, CHARS[this.sel] === 'ok' ? (nm ? 'press: done' : 'press: keep "' + sp.name.toLowerCase() + '"') : CHARS[this.sel] === 'del' ? 'press: delete a letter' : 'press: add "' + CHARS[this.sel] + '"', 120, 198, { size: 14, align: 'center', color: C.g2 });
      T(g, 'hold: skip naming', 120, 236, { size: 13, align: 'center', color: C.g3 });
      U.hints(g, [['wheel', 'letter'], ['press', 'add'], ['hold', 'skip']]);
    },
    finish: function () {
      if (this.name) this.m.nick = this.name.toUpperCase();
      U.snd.sfx('keep');
      var nx = this.a.next || { screen: 'home' };
      var args = nx.args || {}; args.mon = this.m;
      U.go(nx.screen, args);
    },
    input: function (k, a) {
      var n = CHARS.length;
      if (k === 'tap') {
        if (a.y > 150 && a.y < 220) { var d = Math.round((a.x - 120) / 24); if (d === 0) k = 'press'; else { this.sel = (this.sel + d + n) % n; U.snd.sfx('tick'); return; } }
        else return;
      }
      if (k === 'wheel') { this.sel = (this.sel + a + n) % n; U.snd.sfx('tick'); }
      else if (k === 'press') {
        var c = CHARS[this.sel];
        if (c === 'ok') this.finish();
        else if (c === 'del') { if (this.name) { this.name = this.name.slice(0, -1); U.snd.sfx('back'); } else U.snd.sfx('error'); }
        else if (this.name.length < this.max) { this.name += c; U.snd.sfx('select'); if (this.name.length === this.max) this.sel = n - 1; }
        else U.snd.sfx('error');
      } else if (k === 'holdStart') { this.name = ''; this.finish(); }
    }
  });
})();

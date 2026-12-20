/* CODEBEASTZ — ui/screens/mega.js (owner: GUI)
 * The secret MEGA evolution cutscene. Triggered by using a MEGA SHARD from the bag on an eligible beast
 * (CB.mon.canMega / CB.mon.mega via CB.ui.G.canMega / doMega). Permanent, so the bag asks to confirm first.
 *   phases: charge (aura gathers, sprite shakes, boss sting) → tear (screen rips, red/black flicker between forms)
 *           → burst (white→red flash, aura rings) → reveal (MEGA name)
 */
(function () {
  'use strict';
  var U = CB.ui, C = U.C, T = U.text, G = function () { return U.G; };
  var CHARGE = 1100, TEAR = 1700;   // burst lands on the 'mega' sfx detonation (~2.8 s)

  U.screen('mega', {
    music: function () { return 'boss'; },
    enter: function (a) {
      this.a = a; this.m = a.mon; this.pt = 0; this.phase = 'charge';
      this.from = this.m.sp; this.to = G().megaOf(this.m.sp); this.variant = this.m.variant;
      this.oldName = G().sp(this.from).name; this.parts = [];
      U.snd.sfx('mega'); U.shake(2, CHARGE);
    },
    update: function (dt) {
      this.pt += dt;
      if (this.phase === 'charge' && this.pt > CHARGE) { this.phase = 'tear'; this.pt = 0; U.flash(C.red, 200); }
      else if (this.phase === 'tear') { if (Math.random() < dt / 260) U.shake(3 + Math.random() * 3, 120); if (this.pt > TEAR) this.burst(); }
      for (var i = this.parts.length - 1; i >= 0; i--) { var p = this.parts[i]; p.t += dt; p.x += p.vx * dt / 16; p.y += p.vy * dt / 16; p.vy += 0.03 * dt / 16; if (p.t > p.d) this.parts.splice(i, 1); }
      if (this.phase === 'reveal' && Math.random() < dt / 120) this.spark(1);
    },
    spark: function (n, big) {
      for (var i = 0; i < n; i++) { var a = Math.random() * Math.PI * 2, v = big ? 2 + Math.random() * 4 : 0.5 + Math.random(); this.parts.push({ x: 120, y: 112, vx: Math.cos(a) * v, vy: Math.sin(a) * v - (big ? 0 : 0.6), t: 0, d: big ? 900 : 700, c: Math.random() < 0.6 ? C.red2 : Math.random() < 0.5 ? C.rust2 : C.bone }); }
    },
    burst: function () {
      var r = G().doMega(this.m);
      if (!r || !r.ok) { this.phase = 'fail'; this.why = (r && r.why) || 'the shard went dark'; this.pt = 0; U.snd.sfx('error'); U.snd.music('home'); return; }
      if (r.to != null) this.to = r.to;
      this.events = r.events || [];
      this.phase = 'reveal'; this.pt = 0;
      U.flash('#ffffff', 300); U.after(120, function () { U.flash(C.red, 500); });
      U.shake(7, 600); this.spark(40, true);
      var m = this.m; U.after(500, function () { U.snd.cry(m.sp, m.variant); });
      var learned = this.events.filter(function (e) { return e.t === 'learn'; });
      if (learned.length) U.after(1800, function () { U.toast('learned ' + learned.map(function (e) { return G().move(e.move).name.toLowerCase(); }).join(', '), 2200, C.red2); });
    },
    aura: function (g, t, k) {
      // pulsing red rings + vertical aura flames around the sprite centre
      for (var i = 0; i < 3; i++) {
        var p = ((t / 700) + i / 3) % 1;
        g.strokeStyle = 'rgba(255,74,87,' + ((1 - p) * 0.6 * k).toFixed(3) + ')'; g.lineWidth = 2;
        g.beginPath(); g.ellipse(120, 112, 30 + p * 60, 20 + p * 40, 0, 0, Math.PI * 2); g.stroke();
      }
      for (var j = 0; j < 16; j++) {
        var fx = 72 + j * 6, fh = (14 + 10 * Math.sin(t / 90 + j * 1.7)) * k;
        g.fillStyle = j % 2 ? 'rgba(209,26,42,0.35)' : 'rgba(224,122,42,0.25)';
        g.fillRect(fx, Math.round(160 - fh), 4, Math.round(fh));
      }
    },
    draw: function (g, t) {
      var ph = this.phase, x = 72, y = 64, s = 3;
      g.fillStyle = '#060102'; g.fillRect(0, 0, 240, 320);
      U.gfx.backdrop(g, 'arena', t);
      g.fillStyle = 'rgba(10,0,2,' + (ph === 'charge' ? Math.min(0.75, this.pt / CHARGE) : 0.75).toFixed(3) + ')'; g.fillRect(0, 0, 240, 320);
      if (ph === 'charge') {
        var k = this.pt / CHARGE;
        this.aura(g, t, k);
        var jx = Math.round((Math.random() - 0.5) * 4 * k);
        U.gfx.monster(g, this.from, this.variant, { x: x + jx, y: y, scale: s, flip: true, t: t, hurt: (t / 90 | 0) % Math.max(2, Math.round(8 - k * 6)) === 0 });
        // energy gathering inward
        for (var i = 0; i < 14; i++) { var a = i / 14 * Math.PI * 2 + t / 400, r = 90 * (1 - ((t / 600 + i / 14) % 1)); U.rect(g, Math.round(120 + Math.cos(a) * r), Math.round(112 + Math.sin(a) * r * 0.8), 2, 2, i % 2 ? C.red2 : C.rust); }
      } else if (ph === 'tear') {
        var q = this.pt / TEAR, period = U.lerp(260, 50, q);
        this.aura(g, t, 1);
        var showNew = Math.floor(this.pt / period) % 2 === 1;
        U.gfx.silhouette(g, showNew && this.to != null ? this.to : this.from, this.variant, { x: x, y: y, scale: s, t: t }, showNew ? C.red2 : '#120204');
        if (!showNew) U.gfx.monster(g, this.from, this.variant, { x: x, y: y, scale: s, flip: true, t: t, fade: 0.5 });
        this.tear(g, t, 0.4 + q * 0.6);
      } else if (ph === 'reveal') {
        this.aura(g, t, 1);
        var pop = U.ease.back(Math.min(1, this.pt / 500));
        g.save(); g.translate(120, 160); g.scale(pop, pop);
        U.gfx.monster(g, this.m.sp, this.m.variant, { x: -48, y: -96, scale: s, frame: (t / 450 | 0) % 2, flip: true, t: t });
        g.restore();
        if (this.pt < 260) this.tear(g, t, 1 - this.pt / 260);
      } else if (ph === 'fail') {
        U.gfx.monster(g, this.from, this.variant, { x: x, y: y, scale: s, flip: true, t: t });
      }
      for (var p = 0; p < this.parts.length; p++) { var pp = this.parts[p]; g.globalAlpha = Math.max(0, 1 - pp.t / pp.d); U.rect(g, Math.round(pp.x), Math.round(pp.y), 2, 2, pp.c); }
      g.globalAlpha = 1;
      U.panel(g, 8, 212, 224, 74, { title: 'mega', border: C.red, titleColor: C.bone });
      if (ph === 'charge') { T(g, 'the shard bites into ' + G().mname(this.m).toLowerCase() + '...', 16, 224, { size: 15, color: C.bone }); T(g, 'something is waking up', 16, 244, { size: 14, color: C.red2 }); }
      else if (ph === 'tear') { var gl = 'SIGNAL OVERRIDE'.split('').map(function (c) { return Math.random() < 0.15 ? String.fromCharCode(33 + (Math.random() * 60 | 0)) : c; }).join(''); T(g, gl, 16, 224, { size: 18, color: C.red2 }); T(g, 'the code is tearing open', 16, 246, { size: 14, color: C.bone }); }
      else if (ph === 'reveal') {
        T(g, this.oldName.toLowerCase() + ' broke the limit!', 16, 222, { size: 15, color: C.bone });
        T(g, G().sp(this.m.sp).name, 16, 238, { size: 24, color: C.red2, glow: C.red });
        if (this.pt > 1200 && (t / 500 | 0) % 2) T(g, 'press to continue', 16, 266, { size: 14, color: C.g });
      } else { T(g, 'the shard went cold.', 16, 224, { size: 15, color: C.rust2 }); T(g, this.why, 16, 242, { size: 14, color: C.g2 }); if ((t / 500 | 0) % 2) T(g, 'press to continue', 16, 264, { size: 14, color: C.g }); }
      if (ph === 'reveal' || ph === 'fail') U.hints(g, [['press', 'next']]);
    },
    // screen tear: shift horizontal slices of what's been drawn, with red/cyan fringes
    tear: function (g, t, k) {
      var R = U.RES, cv = g.canvas;
      g.save(); g.setTransform(1, 0, 0, 1, 0, 0);
      for (var i = 0; i < 9; i++) {
        var y = ((i * 53 + (t / 7 | 0) * 17) % 300) | 0, h = 3 + ((i * 7 + (t / 40 | 0)) % 14), off = Math.round(((i * 31 + (t / 30 | 0) * 13) % 41 - 20) * k);
        if (!off) continue;
        g.drawImage(cv, 0, y * R, cv.width, h * R, off * R, y * R, cv.width, h * R);
        g.fillStyle = i % 2 ? 'rgba(255,40,60,0.28)' : 'rgba(95,244,255,0.16)'; g.fillRect(0, y * R, cv.width, Math.max(1, R));
      }
      g.restore();
    },
    input: function (k) {
      if ((this.phase === 'reveal' && this.pt > 1200) || this.phase === 'fail') {
        if (k === 'press' || k === 'tap') { U.snd.sfx('select'); var nx = this.a.next || { screen: 'home' }; U.go(nx.screen, nx.args || {}); }
      }
    }
  });
})();

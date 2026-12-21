/* CODEBEASTZ — ui/screens/home.js (owner: GUI)
 * home: lead monster idles, mood, night sleep, menu ring.  arena: CPU ladder.
 */
(function () {
  'use strict';
  var U = CB.ui, C = U.C, T = U.text, G = function () { return U.G; };
  var MENU = [
    { id: 'scan', label: 'scan', go: 'scan' },
    { id: 'team', label: 'team', go: 'team' },
    { id: 'battle', label: 'arena', go: 'arena' },
    { id: 'train', label: 'train', go: 'train' },
    { id: 'breed', label: 'breed', go: 'breed' },
    { id: 'dex', label: 'dex', go: 'dex' },
    { id: 'bag', label: 'bag', go: 'bag' },
    { id: 'options', label: 'options', go: 'options' },
    { id: 'link', label: 'link', go: 'link', icon: function () { return U.G.iconOr('link', 'scan'); } }
  ];
  U.HOME_MENU = MENU;

  U.screen('home', {
    music: function () { return G().asleep() ? null : 'home'; },
    enter: function (a) {
      this.sel = this.sel || 0; this.rot = this.sel; this.hearts = []; this.walk = 0; this.dir = 1; this.wx = 0;
      G().tickAll();
      var st = G().state();
      var ready = G().readyEggs().length;
      if (ready && ready !== U._eggToast && !a.welcome && !a.toast) U.toast(ready + ' egg' + (ready > 1 ? 's are' : ' is') + ' ready to hatch. open bag', 2000, C.rust2);
      U._eggToast = ready;
      if (a.welcome) { var m = st.team[0]; U.toast('welcome home, ' + G().mname(m).toLowerCase(), 2000); }
      if (a.toast) U.toast(a.toast, 2000);
      this.lastSave = U.now;
    },
    update: function (dt) {
      this.rot += (this.sel - this.rot) * Math.min(1, dt / 90);
      // wander
      if (!G().asleep()) {
        this.walk += dt;
        if (this.walk > 2400) { this.walk = 0; this.dir = Math.random() < 0.5 ? -1 : 1; }
        if (this.walk < 900) this.wx = U.clamp(this.wx + this.dir * dt * 0.02, -46, 46);
      }
      for (var i = this.hearts.length - 1; i >= 0; i--) { var h = this.hearts[i]; h.t += dt; if (h.t > 1000) this.hearts.splice(i, 1); }
    },
    draw: function (g, t) {
      var st = G().state(), m = st.team[0];
      var night = G().asleep();
      U.gfx.backdrop(g, 'home', t);
      // status bar
      U.rect(g, 0, 0, 240, 18, 'rgba(3,5,4,0.88)'); U.rect(g, 0, 18, 240, 1, C.g3);
      var d = new Date(), hh = U.pad(d.getHours(), 2), mm = U.pad(d.getMinutes(), 2);
      T(g, hh + ((t / 500 | 0) % 2 ? ':' : ' ') + mm, 6, 2, { size: 15, color: C.g });
      U.gfx.icon(g, 'scrap', 70, 1, 1);
      T(g, String(st.player.scrap || 0), 88, 2, { size: 15, color: C.teal });
      for (var i = 0; i < 3; i++) {
        var tm = st.team[i], cx = 170 + i * 22;
        if (!tm) { U.frame(g, cx, 4, 18, 10, C.g4); continue; }
        var f = tm.hp / tm.stats.hp;
        U.frame(g, cx, 4, 18, 10, i === 0 ? C.g : C.g3);
        U.rect(g, cx + 2, 6, Math.max(tm.hp > 0 ? 1 : 0, Math.round(14 * f)), 6, tm.hp <= 0 ? C.red : U.hpColor(f));
      }
      if (!m) { T(g, 'no beasts. scan a code.', 120, 140, { size: 16, align: 'center', color: C.g2 }); }
      else {
        var sp = G().sp(m.sp);
        // lead monster
        var bob = night ? 0 : (t / 450 | 0) % 2;
        var mx = Math.round(120 - 48 + this.wx), my = 66;
        g.fillStyle = 'rgba(0,0,0,0.55)'; g.beginPath(); g.ellipse(120 + this.wx, my + 94, 32, 6, 0, 0, Math.PI * 2); g.fill();
        U.gfx.monster(g, m.sp, m.variant, { x: mx, y: my, scale: 3, frame: bob, flip: this.dir > 0, t: t, fade: night ? 0.75 : 1 });
        if (night) {
          g.fillStyle = 'rgba(4,8,24,0.45)'; g.fillRect(0, 19, 240, 200);
          for (var z = 0; z < 3; z++) { var zp = ((t / 1200) + z / 3) % 1; g.globalAlpha = 1 - zp; T(g, 'z', 150 + this.wx + zp * 22, 80 - zp * 40, { size: 14 + z * 4, color: C.teal }); }
          g.globalAlpha = 1;
        }
        for (var k = 0; k < this.hearts.length; k++) { var h = this.hearts[k]; g.globalAlpha = 1 - h.t / 1000; U.gfx.icon(g, 'heart', Math.round(h.x), Math.round(h.y - h.t / 30), 1); }
        g.globalAlpha = 1;
        // nameplate
        U.panel(g, 30, 166, 180, 40, { notch: 3 });
        var nm = G().mname(m);
        T(g, nm, 38, 168, { size: 16, color: m.variant === 'holo' ? C.cyan : m.variant === 'special' ? C.yellow : C.g });
        T(g, 'lv' + m.lvl, 202, 168, { size: 16, align: 'right', color: C.bone });
        U.gfx.icon(g, sp.cls, 36, 185, 1);
        T(g, night ? 'asleep...' : G().moodText(m), 56, 186, { size: 14, color: night ? C.teal : C.g2 });
        // mood & hunger pips
        var mood = m.mood == null ? 50 : m.mood, hun = m.hunger == null ? 0 : m.hunger;
        U.bar(g, 150, 188, 26, 4, mood / 100, C.red2); U.bar(g, 150, 195, 26, 4, 1 - hun / 100, C.rust);
        T(g, 'v', 180, 184, { size: 11, color: C.red2, shadow: false }); T(g, 'f', 180, 191, { size: 11, color: C.rust, shadow: false });
      }
      // menu ring
      var n = MENU.length;
      U.rect(g, 0, 222, 240, 98, 'rgba(3,5,4,0.86)'); U.rect(g, 0, 222, 240, 1, C.g3);
      for (var j = -3; j <= 3; j++) {
        var idx = Math.round(this.rot) + j, k2 = ((idx % n) + n) % n, off = idx - this.rot;
        var x = 120 + off * 46, sc = Math.abs(off) < 0.5 ? 2 : 1;
        var a = 1 - Math.min(0.75, Math.abs(off) * 0.25);
        g.globalAlpha = a;
        var s = sc === 2 ? 2 : 1;
        U.gfx.icon(g, MENU[k2].icon ? MENU[k2].icon() : MENU[k2].id, Math.round(x - 8 * s), Math.round(sc === 2 ? 236 : 244), s);
        g.globalAlpha = 1;
      }
      U.frame(g, 102, 232, 36, 40, C.g);
      var lbl = MENU[this.sel].label;
      T(g, lbl, 120, 276, { size: 18, align: 'center', color: C.g });
      if (MENU[this.sel].id === 'breed' && !G().breedReady()) T(g, 'needs 2 beasts lv10+', 120, 293, { size: 11, align: 'center', color: C.g3 });
      U.hints(g, [['wheel', 'menu'], ['press', 'open'], ['hold', 'pet']]);
    },
    input: function (k, a) {
      var n = MENU.length, st = G().state();
      if (k === 'wheel') { this.sel = (this.sel + a + n) % n; if (Math.abs(this.sel - this.rot) > 2) this.rot = this.sel - a; U.snd.sfx('tick'); }
      else if (k === 'press') { U.snd.sfx('select'); U.go(MENU[this.sel].go, {}); }
      else if (k === 'tap') {
        if (a.y > 222) { var off = Math.round((a.x - 120) / 46); if (off === 0) { U.snd.sfx('select'); U.go(MENU[this.sel].go, {}); } else { this.sel = (this.sel + off + n * 3) % n; U.snd.sfx('tick'); } }
        else if (a.y > 40 && a.y < 170) this.pet();
      } else if (k === 'holdStart') this.pet();
    },
    pet: function () {
      var m = G().state().team[0]; if (!m) return;
      if (G().asleep()) { U.toast('shh. it\'s asleep', 1000, C.teal); U.snd.sfx('tick'); return; }
      this.hearts.push({ x: 112 + this.wx + Math.random() * 20 - 10, y: 70, t: 0 });
      U.snd.cry(m.sp, m.variant);
      G().pet(m);
    }
  });

  // ---------- arena: CPU ladder ----------
  U.screen('arena', {
    music: 'arena',
    enter: function () {
      var st = G().state(); st.flags = st.flags || {};
      this.rank = st.flags.arenaRank || 0;
      this.sel = 0;
      this.preview = G().arenaTeam(this.rank);
    },
    draw: function (g, t) {
      U.gfx.backdrop(g, 'arena', t);
      g.fillStyle = 'rgba(3,5,4,0.5)'; g.fillRect(0, 0, 240, 320);
      T(g, 'the arena', 12, 10, { size: 22, color: C.red2 });
      U.rect(g, 12, 32, 216, 1, C.red);
      T(g, 'rank ' + (this.rank + 1) + ' / ' + G().arenaRanks(), 228, 14, { size: 14, align: 'right', color: C.bone });
      var info = CB.battle && CB.battle.arenaInfo ? CB.battle.arenaInfo(this.rank) : null;
      T(g, info ? info.name.toLowerCase() : 'next challenger', 16, 38, { size: 17, color: C.bone });
      if (info) T(g, info.title, 16, 53, { size: 12, color: C.g3 });
      var team = this.preview || [];
      for (var i = 0; i < team.length; i++) {
        var m = team[i], x = 16 + i * 72;
        U.panel(g, x, 68, 66, 88, { border: C.red, notch: 3 });
        U.gfx.monster(g, m.sp, m.variant, { x: x + 1, y: 70, scale: 2, frame: (t / 500 + i | 0) % 2, t: t });
        T(g, G().sp(m.sp).name, x + 33, 134, { size: 12, align: 'center', color: C.bone });
        T(g, 'lv' + m.lvl, x + 33, 144, { size: 12, align: 'center', color: C.g2 });
      }
      var st = G().state();
      var alive = st.team.filter(function (m) { return m.hp > 0; }).length;
      U.panel(g, 16, 166, 208, 64, {});
      U.list(g, [{ label: 'fight', color: alive ? C.red2 : C.dim, disabled: !alive }, { label: 'heal team (' + G().healCost() + ' scrap)', disabled: st.player.scrap < G().healCost() }, { label: 'back' }], this.sel, 20, 172, 200, 3, { rh: 18, size: 16 });
      T(g, alive ? 'win: xp + loot + rank up' : 'your team is down. heal first', 120, 240, { size: 13, align: 'center', color: alive ? C.g3 : C.red2 });
      U.hints(g, [['wheel', 'move'], ['press', 'ok'], ['hold', 'back']]);
    },
    input: function (k, a) {
      var self = this;
      if (k === 'tap') { var i = U.listHit(a, 20, 172, 200, 18, 0, 3, 3); if (i < 0) return; this.sel = i; k = 'press'; }
      U.menuInput(this, k, a, 3, function (i) {
        var st = G().state();
        if (i === 0) {
          if (!st.team.some(function (m) { return m.hp > 0; })) { U.snd.sfx('error'); U.toast('no beast can fight'); return; }
          U.go('battle', { enemy: self.preview, arena: { rank: self.rank }, wild: false, canCapture: false, kind: 'arena' });
        } else if (i === 1) {
          if (G().healTeamPaid()) { U.snd.sfx('heal'); U.flash(C.g, 200); U.toast('team patched up'); } else { U.snd.sfx('error'); U.toast('not enough scrap'); }
        } else U.go('home');
      }, function () { U.go('home'); });
    }
  });
})();

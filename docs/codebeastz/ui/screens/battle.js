/* CODEBEASTZ — ui/screens/battle.js (owner: GUI)
 * Battle: menus over CB.battle, and an animator that plays the engine's events in order with fx.
 */
(function () {
  'use strict';
  var U = CB.ui, C = U.C, T = U.text, G = function () { return U.G; };
  var ESX = 150, ESY = 38, PSX = 10, PSY = 90;          // sprite boxes: enemy (scale 2), player (scale 3)
  var MAIN = ['fight', 'swap', 'bag', 'capture', 'run'];

  function sideCenter(side) { return side === 1 ? { x: ESX + 32, y: ESY + 40 } : { x: PSX + 48, y: PSY + 60 }; }

  U.screen('battle', {
    music: function (a) { return a.kind === 'ghost' || a.kind === 'live' ? 'arena' : a.kind === 'arena' ? (a.arena && a.arena.rank >= 9 ? 'boss' : 'arena') : (a.kind === 'boss' || a.kind === 'grudge') ? 'boss' : 'battle'; },
    exit: function () {
      U.snd.stopLoop('lowHp');
      var lb = this.lb; if (lb && this.liveOff) this.liveOff.forEach(function (h) { lb.off(h[0], h[1]); });
    },
    enter: function (a) {
      this.a = a; this.mode = 'anim'; this.sel = 0; this.sub = 0; this.q = []; this.cur = null; this.msg = ''; this.msgT = 0;
      this.fx = []; this.after = null; this.lowWarned = {};
      var st = G().state();
      var opts = { wild: a.wild !== false, canCapture: a.canCapture !== false && a.wild !== false };
      if (a.kind === 'ghost') { opts.wild = false; opts.canCapture = false; opts.trainer = 'the ghost of ' + ((a.ghost && a.ghost.name) || '???').toLowerCase(); opts.ai = 2; }
      if (a.arena) { opts.wild = false; opts.canCapture = false; opts.arena = a.arena.rank; opts.trainer = CB.battle.arenaInfo ? CB.battle.arenaInfo(a.arena.rank).name.toLowerCase() : 'the challenger'; }
      this.lb = null;
      if (a.live) {            // LIVE LINK: a lockstep CB.battle shared with a friend; we always look at it from our side (0 = me)
        var lb = this.lb = a.live, raw = lb.battle, my = lb.mySide, self0 = this;
        this.b = {
          raw: raw,
          active: function (s) { return raw.active(s === 0 ? my : 1 - my); },
          get sides() { return [raw.sides[my], raw.sides[1 - my]]; },
          v: function (m) { return raw.v(m); },
          options: function () { return lb.options(); },
          get state() { return raw.state === 'over' ? 'over' : lb.state === 'waiting' ? 'waiting' : raw.state === 'needSwitch' ? (lb.needsMe() ? 'needSwitch' : 'waiting') : raw.state; },
          get result() { return raw.result ? lb.view(raw.result) : null; },
          intro: []
        };
        this.peerName = ((a.peer && a.peer.name) || 'your friend').toLowerCase();
        this.liveOff = [];
        var on = function (ev, fn) { lb.on(ev, fn); self0.liveOff.push([ev, fn]); };
        on('events', function (evs) { self0.play(evs); });
        on('timeout', function () { U.toast('time\'s up: auto-pick', 1200, C.rust2); });
        on('desync', function () { U.snd.sfx('linkLost'); U.toast('signal corrupted', 1600, C.red2); });
        on('waiting', function () { if (self0.mode !== 'anim') { self0.mode = 'wait'; self0.waitT = U.now; } });
        this.pendingQ = (a.liveQueue || []).slice();   // events that arrived before this screen opened (played below)
        if (a.liveQueue) a.liveQueue.length = 0;
        if (U.linkLive) U.linkLive.queue = null;
      } else if (a.battle) this.b = a.battle;          // prebuilt (ghost battles: CB.link.ghostBattle)
      else this.b = CB.battle.start(st.team, a.enemy, opts);
      var b = this.b;
      this.d = [0, 1].map(function (s) {
        var m = b.active(s);
        return { idx: b.sides[s].active, m: m, hp: m ? m.hp : 0, hpTo: m ? m.hp : 0, max: m ? m.stats.hp : 1, lunge: 0, hurt: 0, fade: 1, enter: 1, shrink: 1, dodge: 0 };
      });
      this.d[1].enter = 0; this.d[0].enter = 0;
      if (!this.lb) this.play(b.intro || []);
      else {
        var self1 = this, pq = this.pendingQ || []; this.pendingQ = null;
        pq.forEach(function (evs) { self1.play(evs); });
        if (!this.q.length && !this.cur) { this.d[0].enter = this.d[1].enter = 1; this.queueDone(); }
      }
    },
    // ---------- event queue ----------
    play: function (evs) {
      var self = this;
      evs.forEach(function (e) { if (e.t !== 'turn') self.q.push(e); });
      this.mode = 'anim';
      if (!this.cur) this.nextEv();
    },
    nextEv: function () {
      var e = this.cur = this.q.shift() || null;
      if (!e) { this.queueDone(); return; }
      e.age = 0; e.dur = this.evDur(e);
      if (e.text) { this.msg = e.text; this.msgT = 0; }
      this.startEv(e);
    },
    evDur: function (e) {
      switch (e.t) {
        case 'intro': return 1300;
        case 'move': return e.miss ? 900 : 1050;
        case 'faint': return 1100;
        case 'switch': return 1000;
        case 'captureTry': return 1000 + (e.shakes || 0) * 550 + 900;
        case 'end': return 300;
        case 'error': return 10;
        case 'needSwitch': return 10;
        default: return e.text ? 850 : 10;
      }
    },
    startEv: function (e) {
      var self = this, d = this.d;
      if (e.t === 'intro') { d[1].enter = 0.001; d[0].enter = 0.001; if (e.sfx) U.snd.sfx(e.sfx); var em = d[1].m; U.after(500, function () { em && U.snd.cry(em.sp, em.variant); }); }
      else if (e.t === 'move') {
        var tgt = 1 - e.side;
        d[e.side].lunge = 1;
        var mv = G().move(e.move);
        U.after(220, function () {
          if (e.miss) { U.snd.sfx('miss'); d[tgt].dodge = 1; return; }
          if (e.dmg > 0 || mv.power > 0) {
            U.snd.sfx({ magic: 'hitMagic', tech: 'hitTech', power: 'hitPower' }[mv.cls] || 'hitPower');
            if (e.crit) U.snd.sfx('crit', { vol: 0.8 });
            d[tgt].hurt = 1;
            var c = sideCenter(tgt);
            self.fx.push({ n: mv.cls, x: c.x, y: c.y, t: 0, d: 500 }); self.fx.push({ n: e.crit ? 'crit' : 'hit', x: c.x, y: c.y, t: 0, d: 400 });
            if (e.crit) { U.shake(5, 350); U.flash('#fff', 120); } else U.shake(e.eff > 1 ? 3 : 1, 160);
            if (e.eff > 1) self.pop('super!', tgt, C.yellow); else if (e.eff < 1) self.pop('weak', tgt, C.dim);
            if (e.dmg) self.pop('-' + e.dmg, tgt, C.red2);
          } else if (e.sfx) U.snd.sfx(e.sfx);
          if (e.hp != null) self.setHp(tgt, e.hp, e.maxHp);
        });
      }
      else if (e.t === 'status' || e.t === 'heal' || e.t === 'recoil' || e.t === 'ability' || e.t === 'item') {
        var s = e.side != null ? e.side : 0;
        if (e.sfx) U.snd.sfx(e.sfx);
        else if (e.t === 'heal' || e.t === 'item') U.snd.sfx('heal');
        else if (e.status === 'buff') U.snd.sfx('statUp'); else if (e.status === 'debuff' || e.status === 'corrode') U.snd.sfx('statDown');
        var c2 = sideCenter(s);
        var fxn = e.t === 'heal' || e.t === 'item' ? 'heal' : e.status === 'buff' ? 'levelup' : e.status === 'corrode' || e.status === 'corrodeTick' ? 'dissolve' : e.t === 'ability' ? 'sparkle' : e.status === 'stun' ? 'tech' : 'hit';
        this.fx.push({ n: fxn, x: c2.x, y: c2.y, t: 0, d: 600 });
        if (e.dmg && (e.t === 'recoil' || e.status === 'corrodeTick')) { d[s].hurt = 0.6; this.pop('-' + e.dmg, s, C.red2); }
        if (e.amount && e.t === 'heal') this.pop('+' + e.amount, s, C.g);
        if (e.hp != null) this.setHp(s, e.hp, e.maxHp);
      }
      else if (e.t === 'faint') { U.snd.sfx('faint'); var fm = d[e.side].m; if (fm) U.snd.cry(fm.sp, fm.variant); }
      else if (e.t === 'switch') {
        var b = this.b, nm = b.sides[e.side].team[e.i];
        var ds = d[e.side];
        ds.out = 1;   // slide old out, then swap
        U.after(380, function () {
          ds.idx = e.i; ds.m = nm; ds.hp = ds.hpTo = nm.hp; ds.max = nm.stats.hp; ds.fade = 1; ds.enter = 0.001; ds.out = 0; ds.shrink = 1;
          if (e.side === 0) self.lowCheck();
          U.snd.cry(nm.sp, nm.variant);
        });
        U.snd.sfx('swap');
      }
      else if (e.t === 'captureTry') {
        var dd = d[1];
        U.snd.sfx('select');
        this.cap = { t: 0, shakes: e.shakes || 0, ok: e.ok, item: e.item };
        U.after(500, function () { U.snd.sfx('capture'); });
        for (var k = 0; k < (e.shakes || 0); k++) (function (k) { U.after(1000 + k * 550, function () { U.snd.sfx('captureShake'); U.shake(1, 100); }); })(k);
        U.after(1000 + (e.shakes || 0) * 550, function () {
          if (e.ok) { U.snd.sfx('victory'); U.flash(C.bone, 200); self.fx.push({ n: 'capture', x: ESX + 32, y: ESY + 50, t: 0, d: 800 }); }
          else { U.snd.sfx('captureFail'); U.shake(3, 200); }
        });
      }
      else if (e.t === 'run') U.snd.sfx(e.ok ? 'run' : 'error');
      else if (e.t === 'error') U.toast(e.text || 'can\'t do that', 1200, C.red2);
      else if (e.t === 'end') { this.looping = false; U.snd.stopLoop('lowHp'); U.snd.music(null); U.snd.sfx(e.result === 'lose' ? 'defeat' : 'victory'); }
    },
    setHp: function (side, hp, max) {
      var ds = this.d[side]; ds.hpTo = Math.max(0, hp); if (max) ds.max = max;
      if (side === 0) this.lowCheck();
    },
    lowCheck: function () {
      var ds = this.d[0], low = ds.m && ds.hpTo > 0 && ds.hpTo / ds.max < 0.25 && this.b.state !== 'over';
      if (low && !this.looping) { this.looping = true; U.after(400, function () { U.snd.loop('lowHp', 0.9); }); }
      else if (!low && this.looping) { this.looping = false; U.snd.stopLoop('lowHp'); }
    },
    pop: function (txt, side, col) { var c = sideCenter(side); this.fx.push({ txt: txt, x: c.x + (Math.random() * 16 - 8), y: c.y - 24, t: 0, d: 900, c: col }); },
    queueDone: function () {
      var b = this.b;
      // resync display to engine truth
      for (var s = 0; s < 2; s++) { var m = b.active(s), ds = this.d[s]; if (m && ds.m === m) { ds.hpTo = m.hp; ds.max = m.stats.hp; } }
      if (b.state === 'over') { this.finish(); return; }
      if (b.state === 'waiting') { this.mode = 'wait'; this.waitT = U.now; this.msg = 'waiting for ' + this.peerName + '...'; return; }
      if (b.state === 'needSwitch') { this.mode = 'needSwitch'; this.sub = 0; this.msg = 'choose your next beast'; return; }
      this.mode = 'menu'; this.msg = 'what will ' + G().mname(b.active(0)).toLowerCase() + ' do?';
    },
    // ---------- after battle ----------
    finish: function () {
      var b = this.b, res = b.result ? b.result.result : 'run', self = this;
      var evs = this.lb ? this.lb.reward() : (CB.game && CB.game.afterBattle) ? CB.game.afterBattle(b.raw || b) : [];
      G().save();
      var msgs = [];
      var head = { win: 'you win!', lose: this.lb ? 'you lost the link battle' : 'your team is scrap...', run: this.lb ? 'forfeit' : 'you got away', captured: 'captured!', draw: 'draw' }[res] || res;
      if (this.lb && b.result && b.result.text && (b.result.disconnect || res === 'draw')) head = b.result.text;
      msgs.push({ text: head, sfx: null });
      var evolve = [], captured = null;
      evs.forEach(function (e) {
        if (e.t === 'levelUp') { var m = G().all().filter(function (x) { return x.uid === e.uid; })[0]; msgs.push({ text: (m ? G().mname(m).toLowerCase() + ' ' : '') + 'grew to lv' + e.lvl + '!', sfx: 'levelUp' }); }
        else if (e.t === 'learn') { var m2 = G().all().filter(function (x) { return x.uid === e.uid; })[0]; msgs.push({ text: (m2 ? G().mname(m2).toLowerCase() : 'it') + (e.full ? ' can learn ' : ' learned ') + G().move(e.move).name.toLowerCase() + (e.full ? ' (team > moves)' : ''), sfx: 'statUp' }); }
        else if (e.t === 'canEvolve') { var m3 = G().all().filter(function (x) { return x.uid === e.uid; })[0]; if (m3) { if (!e.item) evolve.push(m3); else msgs.push({ text: G().mname(m3).toLowerCase() + ' can evolve with a ' + G().item(e.item).name.toLowerCase() }); } }
        else if (e.t === 'captured') captured = e.mon;
        else if (e.text) msgs.push({ text: e.text, sfx: e.t === 'scrap' || e.t === 'item' ? 'coin' : e.t === 'rank' ? 'levelUp' : null });
      });
      if (res === 'lose') msgs.push({ text: 'your beasts limp home with 1 hp. heal them up' });
      // what comes next: evolutions, then keep/dissolve for a capture, then home/arena
      var dest = { screen: this.a.kind === 'arena' ? 'arena' : this.a.kind === 'ghost' ? 'ghosts' : this.a.kind === 'live' ? 'linkLobby' : 'home', args: {} };
      if (captured) dest = { screen: 'keep', args: { mon: captured, why: 'captured', next: dest } };
      for (var i = evolve.length - 1; i >= 0; i--) dest = { screen: 'evolve', args: { mon: evolve[i], next: dest } };
      this.after = { msgs: msgs, i: 0, dest: dest, res: res };
      this.mode = 'after'; this.msg = msgs[0].text; this.msgT = 0;
      
    },
    // ---------- update / draw ----------
    update: function (dt) {
      var d = this.d;
      for (var s = 0; s < 2; s++) {
        var ds = d[s];
        if (ds.hp !== ds.hpTo) { var sp = Math.max(ds.max / 30, 1) * dt / 33; ds.hp = ds.hp < ds.hpTo ? Math.min(ds.hpTo, ds.hp + sp) : Math.max(ds.hpTo, ds.hp - sp); }
        if (ds.lunge > 0) ds.lunge = Math.max(0, ds.lunge - dt / 380);
        if (ds.hurt > 0) ds.hurt = Math.max(0, ds.hurt - dt / 500);
        if (ds.dodge > 0) ds.dodge = Math.max(0, ds.dodge - dt / 400);
        if (ds.enter > 0 && ds.enter < 1) ds.enter = Math.min(1, ds.enter + dt / 450);
        if (ds.out > 0) ds.out = Math.min(1, ds.out + dt / 350);
      }
      if (this.cur) {
        var e = this.cur; e.age += dt;
        if (e.t === 'faint') d[e.side].fade = Math.max(0, 1 - e.age / 700);
        if (this.cap) this.cap.t += dt;
        if (e.age >= e.dur) {
          if (e.t === 'captureTry') { if (!e.ok) d[1].shrink = 1; this.cap = null; }
          this.cur = null; this.nextEv();
        }
      }
      var c0 = Math.floor(this.msgT / 14); this.msgT += dt;
      var c1 = Math.floor(this.msgT / 14);
      if (c1 > c0 && c1 < this.msg.length && Math.floor(c1 / 3) > Math.floor(c0 / 3)) U.snd.sfx('textBlip');
      for (var i = this.fx.length - 1; i >= 0; i--) { this.fx[i].t += dt; if (this.fx[i].t > this.fx[i].d) this.fx.splice(i, 1); }
    },
    drawMon: function (g, side, t) {
      var ds = this.d[side]; if (!ds.m) return;
      var m = ds.m, sc = side === 1 ? 2 : 3, bx = side === 1 ? ESX : PSX, by = side === 1 ? ESY : PSY;
      var dir = side === 1 ? -1 : 1;
      var ex = (1 - U.ease.out(Math.max(0, ds.enter))) * (side === 1 ? 120 : -120);
      var ox = Math.round(ex + dir * Math.sin(ds.lunge * Math.PI) * 14 - dir * Math.sin(ds.dodge * Math.PI) * 10 + (ds.out ? -dir * ds.out * 140 : 0));
      var oy = Math.round((1 - ds.fade) * 20);
      // platform shadow
      g.fillStyle = 'rgba(0,0,0,0.45)'; g.beginPath(); g.ellipse(bx + 16 * sc + (ds.out ? 0 : ex), by + 30 * sc, 12 * sc, 3 * sc, 0, 0, Math.PI * 2); g.fill();
      var hurt = ds.hurt > 0 && ((t / 70) | 0) % 2 === 0;
      var shrink = side === 1 && this.cap ? Math.max(0, 1 - Math.max(0, this.cap.t - 400) / 400) : 1;
      if (side === 1 && this.cap && !this.cap.ok && this.cap.t > 1000 + this.cap.shakes * 550) shrink = 1;
      if (shrink <= 0) return;
      g.save();
      if (shrink < 1) { var cx = bx + 16 * sc, cy = by + 16 * sc; g.translate(cx, cy); g.scale(shrink, shrink); g.translate(-cx, -cy); g.globalAlpha = shrink; }
      U.gfx.monster(g, m.sp, m.variant, { x: bx + ox, y: by + oy, scale: sc, frame: ((t / 420) | 0) % 2, flip: side === 0, hurt: hurt, fade: ds.fade, t: t });
      g.restore();
    },
    drawInfo: function (g, side, x, y, w) {
      var ds = this.d[side]; if (!ds.m) return;
      var m = ds.m, sp = G().sp(m.sp), f = ds.hp / ds.max;
      U.panel(g, x, y, w, 40, { notch: 3, border: m.variant === 'holo' ? C.cyan : m.variant === 'special' ? C.yellow : C.g3 });
      U.gfx.icon(g, sp.cls, x + 4, y + 3, 1);
      T(g, G().mname(m), x + 22, y + 3, { size: 15, color: U.vcol(m.variant) });
      T(g, 'lv' + m.lvl, x + w - 5, y + 3, { size: 14, align: 'right', color: C.bone });
      T(g, 'hp', x + 5, y + 19, { size: 12, color: C.g3 });
      U.bar(g, x + 20, y + 22, w - 26, 6, f, U.hpColor(f));
      // team pips
      var team = this.b.sides[side].team;
      for (var i = 0; i < team.length; i++) U.rect(g, x + w - 6 - (team.length - i) * 7, y + 33, 5, 3, team[i].hp > 0 ? C.g2 : C.red);
      if (side === 0) {
        T(g, Math.ceil(ds.hp) + '/' + ds.max, x + 5, y + 28, { size: 12, color: C.g2 });
        var v = this.b.v ? this.b.v(m) : null;
        if (v) { var tags = []; if (v.corrode > 0) tags.push('cor'); if (v.stun) tags.push('stn'); if (v.shield > 0) tags.push('shd'); if (tags.length) T(g, tags.join(' '), x + 48, y + 28, { size: 12, color: C.rust }); }
      } else {
        var v2 = this.b.v ? this.b.v(m) : null;
        if (v2) { var t2 = []; if (v2.corrode > 0) t2.push('cor'); if (v2.stun) t2.push('stn'); if (v2.shield > 0) t2.push('shd'); if (t2.length) T(g, t2.join(' '), x + 5, y + 28, { size: 12, color: C.rust }); }
      }
    },
    draw: function (g, t) {
      var a = this.a, b = this.b;
      var em = this.d[1].m;
      var bd = a.kind === 'arena' || a.kind === 'ghost' || a.kind === 'live' ? 'arena' : (['battle_rust', 'battle_rot', 'battle_void'][em ? G().sp(em.sp).tribe : 0] || 'battle_void');
      U.gfx.backdrop(g, bd, t);
      if (a.kind === 'grudge' || a.kind === 'boss') { g.fillStyle = 'rgba(209,26,42,' + (0.08 + 0.05 * Math.sin(t / 300)).toFixed(3) + ')'; g.fillRect(0, 0, 240, 320); }
      this.drawMon(g, 1, t);
      this.drawMon(g, 0, t);
      // capture shackle
      if (this.cap) {
        var c = this.cap, p = Math.min(1, c.t / 400);
        var sx = U.lerp(60, ESX + 24, p), sy = U.lerp(150, ESY + 46, p) - Math.sin(p * Math.PI) * 40;
        var wob = 0;
        if (c.t > 1000 && c.t < 1000 + c.shakes * 550) wob = Math.sin((c.t - 1000) / 550 * Math.PI * 2) * 3;
        var gone = !c.ok && c.t > 1000 + c.shakes * 550;
        if (!gone) U.gfx.icon(g, 'shackle', Math.round(sx - 8 + wob), Math.round(sy - 8), 1);
      }
      for (var i = 0; i < this.fx.length; i++) {
        var f = this.fx[i];
        if (f.txt) { g.globalAlpha = Math.max(0, 1 - f.t / f.d); T(g, f.txt, f.x, f.y - f.t / 30, { size: 16, align: 'center', color: f.c }); g.globalAlpha = 1; }
        else U.gfx.fx(g, f.n, { x: f.x, y: f.y, t: f.t, p: f.t / f.d });
      }
      this.drawInfo(g, 1, 4, 6, 132);
      this.drawInfo(g, 0, 108, 150, 128);
      // message box
      U.panel(g, 4, 194, 232, 34, { border: C.g3 });
      var shown = this.msg.slice(0, Math.floor(this.msgT / 14) + 1);
      U.textBox(g, shown, 10, 197, 220, { size: 14, color: C.bone, max: 2, lh: 13 });
      // menus
      U.panel(g, 4, 230, 232, 76, {});
      if (this.mode === 'menu') this.drawMain(g);
      else if (this.mode === 'moves') this.drawMoves(g);
      else if (this.mode === 'swap' || this.mode === 'needSwitch') this.drawSwap(g);
      else if (this.mode === 'bag') this.drawBag(g);
      else if (this.mode === 'capture') this.drawCapture(g);
      else if (this.mode === 'wait') {
        var secs = Math.floor((U.now - (this.waitT || U.now)) / 1000), dots = '...'.slice(0, 1 + ((t / 400 | 0) % 3));
        T(g, 'waiting for ' + this.peerName + dots, 120, 244, { size: 16, align: 'center', color: C.cyan });
        T(g, 'locked in · ' + secs + 's', 120, 262, { size: 13, align: 'center', color: C.g3 });
        U.gfx.icon(g, U.G.iconOr('signal', 'link'), 112, 278, 1);
      }
      else if (this.mode === 'after') { if ((t / 450 | 0) % 2) T(g, 'press', 228, 288, { size: 14, align: 'right', color: C.g }); this.drawTeamMini(g); }
      else this.drawTeamMini(g);
      if (this.lb && this.lb.deadline && (this.mode === 'menu' || this.mode === 'moves' || this.mode === 'swap' || this.mode === 'needSwitch')) {
        var left = Math.max(0, Math.ceil((this.lb.deadline - Date.now()) / 1000));
        T(g, '0:' + U.pad(left, 2), 230, 216, { size: 13, align: 'right', color: left <= 10 ? C.red2 : C.g3 });
      }
      if (this.lb && this.mode === 'wait') { U.hints(g, [['hold', 'forfeit']]); return; }
      var h = { menu: [['wheel', 'pick'], ['press', 'ok']], moves: [['wheel', 'move'], ['press', 'use'], ['hold', 'back']], anim: [['press', 'faster']], after: [['press', 'next']] }[this.mode] || [['wheel', 'pick'], ['press', 'ok'], ['hold', 'back']];
      U.hints(g, h);
    },
    drawTeamMini: function (g) {
      var team = this.b.sides[0].team;
      for (var i = 0; i < team.length; i++) { var m = team[i]; g.globalAlpha = m.hp > 0 ? 1 : 0.35; U.gfx.monster(g, m.sp, m.variant, { x: 12 + i * 40, y: 238, scale: 1, flip: true }); }
      g.globalAlpha = 1;
    },
    mainItems: function () {
      var o = this.b.options();
      return [
        { label: 'fight', color: C.red2 },
        { label: 'swap', disabled: !(o.canSwitch && o.canSwitch.length) },
        { label: 'bag', disabled: o.canItem === false },
        { label: o.canCapture ? 'capture ' + Math.round(o.captureChance * 100) + '%' : 'capture', disabled: !o.canCapture },
        { label: o.runIsForfeit ? 'forfeit' : 'run' }
      ];
    },
    drawMain: function (g) {
      var it = this.mainItems();
      for (var i = 0; i < it.length; i++) {
        var x = 10 + (i % 2) * 114, y = 236 + (i >> 1) * 22, on = i === this.sel;
        if (on) { U.rect(g, x, y, 108, 20, 'rgba(125,255,160,0.14)'); U.frame(g, x, y, 108, 20, C.g); }
        T(g, (on ? '> ' : '  ') + it[i].label, x + 4, y + 2, { size: 16, color: it[i].disabled ? C.dim : on ? (it[i].color || C.g) : C.g2 });
      }
      var o = this.b.options();
      if (this.sel === 3 && o.captureLocked) T(g, 'weaken it first', 124, 282, { size: 13, color: C.g3 });
    },
    drawMoves: function (g) {
      var o = this.b.options(), mv = o.moves || [];
      if (o.flail) { T(g, 'every move is cooling down', 120, 244, { size: 14, align: 'center', color: C.rust }); T(g, 'press: flail wildly', 120, 262, { size: 14, align: 'center', color: C.g }); return; }
      for (var i = 0; i < mv.length; i++) {
        var m = mv[i], y = 234 + i * 17, on = i === this.sub;
        if (on) { U.rect(g, 8, y, 224, 16, 'rgba(125,255,160,0.14)'); U.rect(g, 8, y, 2, 16, C.g); }
        g.globalAlpha = m.ready ? 1 : 0.45;
        U.gfx.icon(g, m.cls, 12, y, 1);
        T(g, m.name.toLowerCase(), 31, y + 1, { size: 15, color: on ? C.g : C.g2 });
        var eff = m.eff > 1 ? '+' : m.eff < 1 ? '-' : '';
        if (eff) T(g, eff, 150, y + 1, { size: 15, color: m.eff > 1 ? C.yellow : C.dim });
        T(g, m.ready ? (m.power ? 'p' + m.power : 'fx') : 'cool ' + m.cdLeft, 226, y + 1, { size: 14, align: 'right', color: m.ready ? C.bone : C.rust });
        g.globalAlpha = 1;
      }
    },
    swapList: function () { var b = this.b; return b.sides[0].team.map(function (m, i) { return { m: m, i: i, ok: m.hp > 0 && i !== b.sides[0].active }; }); },
    drawSwap: function (g) {
      var L = this.swapList();
      for (var i = 0; i < L.length; i++) {
        var r = L[i], y = 234 + i * 23, on = i === this.sub;
        if (on) { U.rect(g, 8, y, 224, 22, 'rgba(125,255,160,0.14)'); U.rect(g, 8, y, 2, 22, C.g); }
        g.globalAlpha = r.ok ? 1 : 0.4;
        T(g, G().mname(r.m), 14, y + 3, { size: 15, color: on ? C.g : C.g2 });
        T(g, 'lv' + r.m.lvl, 130, y + 3, { size: 14, color: C.bone });
        var f = r.m.hp / r.m.stats.hp; U.bar(g, 160, y + 9, 66, 5, f, r.m.hp <= 0 ? C.red : U.hpColor(f));
        g.globalAlpha = 1;
      }
    },
    bagList: function () {
      var o = this.b.options(), out = G().bag().filter(function (r) { return r.item.kind === 'potion' || (r.item.kind === 'shackle' && o.canCapture); });
      return out;
    },
    drawBag: function (g) {
      var L = this.bagList();
      if (!L.length) { T(g, 'nothing useful in the bag', 120, 252, { size: 15, align: 'center', color: C.g3 }); return; }
      var items = L.map(function (r) { return { label: r.item.name.toLowerCase(), right: 'x' + r.n, icon: G().itemIcon(r.item) }; });
      U.list(g, items, this.sub, 8, 234, 222, 4, { rh: 17, size: 15 });
    },
    capList: function () {
      var foe = this.b.active(1), out = [{ id: null, label: 'bare hands' }];
      G().bag('shackle').forEach(function (r) { out.push({ id: r.id, label: r.item.name.toLowerCase() + ' x' + r.n }); });
      out.forEach(function (o) { o.right = Math.round(CB.battle.captureChance(foe, o.id) * 100) + '%'; });
      return out;
    },
    drawCapture: function (g) {
      var L = this.capList().map(function (o) { return { label: o.label, right: o.right, icon: 'shackle' }; });
      U.list(g, L, this.sub, 8, 234, 222, 4, { rh: 17, size: 15 });
    },
    act: function (action) {
      if (this.lb) {
        var r = this.lb.choose(action);
        if (!r.ok) { U.snd.sfx('error'); U.toast((r.error && r.error.text) || 'can\'t', 1200, C.red2); return false; }
        if (this.mode !== 'anim') { this.mode = 'wait'; this.waitT = U.now; this.msg = 'waiting for ' + this.peerName + '...'; }
        return true;
      }
      var evs = this.b.choose(action);
      if (evs.length === 1 && evs[0].t === 'error') { U.snd.sfx('error'); U.toast(evs[0].text || 'can\'t', 1200, C.red2); return false; }
      G().save();
      this.play(evs); return true;
    },
    input: function (k, a) {
      var self = this, b = this.b;
      if (this.mode === 'wait') {
        if (k === 'holdStart' && this.lb) U.push('confirm', { q: 'forfeit the match?', yes: 'forfeit', no: 'fight on', onYes: function () { self.lb.forfeit(); } });
        return;
      }
      if (this.mode === 'anim') {
        if ((k === 'press' || k === 'tap') && this.cur && this.cur.t !== 'captureTry' && this.cur.age > 250) this.cur.age = Math.max(this.cur.age, this.cur.dur - 120);
        return;
      }
      if (this.mode === 'after') {
        if (k !== 'press' && k !== 'tap') return;
        var A = this.after; A.i++;
        U.snd.sfx('select');
        if (A.i < A.msgs.length) { this.msg = A.msgs[A.i].text; this.msgT = 0; if (A.msgs[A.i].sfx) U.snd.sfx(A.msgs[A.i].sfx); }
        else { this.mode = 'done'; U.go(A.dest.screen, A.dest.args); }
        return;
      }
      if (this.mode === 'menu') {
        if (k === 'tap') { if (a.y < 236 || a.y > 302) return; var i = ((a.y - 236) / 22 | 0) * 2 + (a.x > 120 ? 1 : 0); if (i > 4) return; this.sel = i; k = 'press'; }
        var items = this.mainItems();
        U.menuInput(this, k, a, 5, function (i) {
          if (items[i].disabled) { U.snd.sfx('error'); if (i === 3) U.toast(b.options().captureLocked ? 'weaken it first' : 'can\'t capture this one', 1200); return; }
          var o = b.options();
          if (i === 0) { if (o.flail) { self.act({ move: 0 }); return; } self.mode = 'moves'; self.sub = 0; }
          else if (i === 1) { self.mode = 'swap'; self.sub = 0; }
          else if (i === 2) { self.mode = 'bag'; self.sub = 0; }
          else if (i === 3) { self.mode = 'capture'; self.sub = 0; }
          else if (i === 4) {
            if (o.runIsForfeit) U.push('confirm', { q: 'forfeit the match?', yes: 'forfeit', no: 'fight on', onYes: function () { if (self.lb) { self.lb.forfeit(); self.mode = 'wait'; self.waitT = U.now; } else self.act({ run: true }); } });
            else self.act({ run: true });
          }
        });
        return;
      }
      var back = function () { self.mode = 'menu'; };
      var n, list;
      if (this.mode === 'moves') {
        var mv = b.options().moves || [];
        if (b.options().flail) { if (k === 'press' || k === 'tap') this.act({ move: 0 }); else if (k === 'holdStart') back(); return; }
        if (k === 'tap') { var mi = Math.floor((a.y - 234) / 17); if (mi < 0 || mi >= mv.length) return; this.sub = mi; k = 'press'; }
        this.subInput(k, a, mv.length, function (i) { if (!mv[i].ready) { U.snd.sfx('error'); U.toast('cooling down: ' + mv[i].cdLeft + ' turn' + (mv[i].cdLeft > 1 ? 's' : ''), 1000); return; } self.act({ move: i }); }, back);
      } else if (this.mode === 'swap' || this.mode === 'needSwitch') {
        list = this.swapList();
        if (k === 'tap') { var si = Math.floor((a.y - 234) / 23); if (si < 0 || si >= list.length) return; this.sub = si; k = 'press'; }
        this.subInput(k, a, list.length, function (i) { if (!list[i].ok) { U.snd.sfx('error'); U.toast(list[i].m.hp <= 0 ? 'it\'s down' : 'already out', 900); return; } self.act({ switch: list[i].i }); }, this.mode === 'needSwitch' ? null : back);
      } else if (this.mode === 'bag') {
        list = this.bagList();
        if (!list.length) { if (k === 'press' || k === 'holdStart' || k === 'tap') back(); return; }
        if (k === 'tap') { var bi = U.listHit(a, 8, 234, 222, 17, Math.max(0, Math.min(this.sub - 2, list.length - 4)), list.length, 4); if (bi < 0) return; this.sub = bi; k = 'press'; }
        this.subInput(k, a, list.length, function (i) {
          var r = list[i];
          if (r.item.kind === 'shackle') self.act({ capture: true, item: r.id });
          else self.act({ item: r.id, target: b.sides[0].active });
        }, back);
      } else if (this.mode === 'capture') {
        list = this.capList();
        if (k === 'tap') { var ci = U.listHit(a, 8, 234, 222, 17, Math.max(0, Math.min(this.sub - 2, list.length - 4)), list.length, 4); if (ci < 0) return; this.sub = ci; k = 'press'; }
        this.subInput(k, a, list.length, function (i) { self.act(list[i].id ? { capture: true, item: list[i].id } : { capture: true }); }, back);
      }
    },
    subInput: function (k, a, n, onPick, onBack) {
      if (k === 'wheel') { this.sub = (this.sub + a + n) % n; U.snd.sfx('tick'); }
      else if (k === 'press') { U.snd.sfx('select'); onPick(this.sub); }
      else if (k === 'holdStart' && onBack) { U.snd.sfx('back'); onBack(); }
    }
  });
})();

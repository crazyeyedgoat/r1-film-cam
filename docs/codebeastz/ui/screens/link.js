/* DATAVORE — ui/screens/link.js (owner: GUI)
 * LINK (DESIGN §9): link menu · linkShare (QR + text + share sheet) · ghosts (saved ghosts, scan/paste a code) · linkCode (what a DV1- code is)
 * · giftMake · linkHost / linkJoin / linkLobby / linkTrade (live, see below). Live battles reuse the battle screen (args.live).
 */
(function () {
  'use strict';
  var U = CB.ui, C = U.C, T = U.text, G = function () { return U.G; }, LK = function () { return U.LK; };

  function header(g, t, title, right, col) {
    U.gfx.backdrop(g, 'link', t);
    g.fillStyle = 'rgba(3,5,4,0.35)'; g.fillRect(0, 0, 240, 320);
    T(g, title, 12, 8, { size: 22, color: col || C.cyan });
    if (right) T(g, right, 228, 12, { size: 14, align: 'right', color: C.g2 });
    U.rect(g, 12, 30, 216, 1, col === C.red2 ? C.red : C.g3);
  }
  U.linkHeader = header;

  // ---------- DOM text box for pasting a code (phone / web only) ----------
  U.textPrompt = function (o) {
    var stage = document.getElementById('stage'), box = document.createElement('div');
    box.id = 'textprompt';
    box.style.cssText = 'position:absolute;left:6%;right:6%;top:18%;z-index:20;background:#030504;border:1px solid #3fa868;padding:10px;font:16px VT323,monospace;color:#7dffa0;touch-action:auto';
    box.innerHTML = '<div style="margin-bottom:6px">' + (o.title || 'paste a code') + '</div><textarea rows="4" style="width:100%;box-sizing:border-box;background:#08100b;color:#e8e2d0;border:1px solid #1f5a3a;font:14px monospace;touch-action:auto;-webkit-user-select:text;user-select:text" placeholder="DV1-..."></textarea>' +
      '<div style="display:flex;gap:8px;margin-top:8px"><button data-k="ok" style="flex:1;background:#1f5a3a;color:#e8e2d0;border:0;padding:8px;font:18px VT323,monospace">ok</button><button data-k="no" style="flex:1;background:#2a0b0b;color:#ff4a57;border:0;padding:8px;font:18px VT323,monospace">cancel</button></div>';
    stage.appendChild(box);
    var ta = box.querySelector('textarea'); setTimeout(function () { ta.focus(); }, 50);
    function close(ok) { var v = ta.value; box.remove(); U._prompt = null; if (ok) o.onOk && o.onOk(v); else o.onCancel && o.onCancel(); }
    box.querySelector('[data-k=ok]').onclick = function () { close(true); };
    box.querySelector('[data-k=no]').onclick = function () { close(false); };
    U._prompt = { close: close, el: box };
  };

  // ---------- LINK menu ----------
  U.screen('link', {
    music: 'link',
    enter: function (a) { this.sel = a.sel || 0; if (a.toast) U.toast(a.toast, 2000, C.rust2); },
    items: function () {
      return [
        { label: 'share my team', id: 'share', right: 'qr' },
        { label: 'fight a ghost', id: 'ghosts', right: LK().ghosts().length ? LK().ghosts().length + ' saved' : '' },
        { label: 'host a live link', id: 'host', color: C.cyan },
        { label: 'join a live link', id: 'join', color: C.cyan },
        { label: 'gift a beast', id: 'gift', color: C.magenta },
        { label: 'back', id: 'back' }
      ];
    },
    draw: function (g, t) {
      header(g, t, 'link', LK().meText());
      U.gfx.icon(g, U.G.iconOr('signal', 'link'), 104, 42, 2);
      T(g, 'play with friends. no accounts.', 120, 80, { size: 13, align: 'center', color: C.g2 });
      var it = this.items();
      U.panel(g, 16, 98, 208, it.length * 19 + 8, {});
      U.list(g, it, this.sel, 20, 102, 200, it.length, { rh: 19, size: 16 });
      U.textBox(g, 'live links are peer to peer. friends see each other\'s ip. strict networks may block them: ghost battles always work.', 16, 232, 208, { size: 12, color: C.g3, lh: 11, max: 4 });
      U.hints(g, [['wheel', 'move'], ['press', 'ok'], ['hold', 'back']]);
    },
    input: function (k, a) {
      var self = this, it = this.items();
      if (k === 'tap') { var i = U.listHit(a, 20, 102, 200, 19, 0, it.length, it.length); if (i < 0) return; this.sel = i; k = 'press'; }
      U.menuInput(this, k, a, it.length, function (i) {
        var id = it[i].id;
        if (id === 'share') {
          if (!G().state().team.length) { U.snd.sfx('error'); U.toast('no team to share'); return; }
          U.go('linkShare', { kind: 'team', code: LK().teamCode() });
        } else if (id === 'ghosts') U.go('ghosts', {});
        else if ((id === 'host' || id === 'join') && !LK().available()) { U.snd.sfx('error'); U.push('msg', { title: 'live link', text: 'this device can\'t do live links. try a ghost battle' }); }
        else if (id === 'host') U.go('linkHost', {});
        else if (id === 'join') U.go('linkJoin', {});
        else if (id === 'gift') U.go('giftMake', {});
        else U.go('home');
      }, function () { U.go('home'); });
    }
  });

  // ---------- share a code: QR + text + share sheet ----------
  U.screen('linkShare', {
    music: 'link',
    enter: function (a) { this.a = a; this.sel = 0; U.snd.sfx('qrShow'); },
    items: function () { var o = []; if (LK().canShare()) o.push({ label: 'share / copy', id: 'share' }); o.push({ label: 'done', id: 'done' }); return o; },
    draw: function (g, t) {
      var a = this.a, gift = a.kind === 'gift';
      header(g, t, gift ? 'gift code' : 'my team', LK().meText(), gift ? C.magenta : C.cyan);
      var w = LK().drawQR(g, a.code, 120, 36, 184, { holo: gift });
      var y = 38 + w + 4;
      T(g, gift ? 'one beast, one use. scan it on their device' : 'friends scan this to fight your ghost', 120, y, { size: 13, align: 'center', color: C.bone });
      // the text form, in short rows
      var s = a.code, rows = [], per = 38;
      for (var i = 0; i < s.length && rows.length < 3; i += per) rows.push(s.slice(i, i + per));
      if (s.length > per * 3) rows[2] = rows[2].slice(0, per - 3) + '...';
      for (var r = 0; r < rows.length; r++) T(g, rows[r], 120, y + 15 + r * 10, { size: 10, align: 'center', color: C.g3, font: '"Share Tech Mono", monospace' });
      var it = this.items();
      U.list(g, it, this.sel, 60, 286 - it.length * 17, 120, it.length, { rh: 17, size: 15 });
      U.hints(g, [['wheel', 'move'], ['press', 'ok'], ['hold', 'back']]);
    },
    back: function () { U.go(this.a.back || 'link', {}); },
    input: function (k, a) {
      var self = this, it = this.items();
      if (k === 'tap') { var i = U.listHit(a, 60, 286 - it.length * 17, 120, 17, 0, it.length, it.length); if (i < 0) return; this.sel = i; k = 'press'; }
      U.menuInput(this, k, a, it.length, function (i) {
        if (it[i].id === 'share') LK().share(self.a.code).then(function (ok) { U.toast(ok ? 'shared' : 'copy failed', 1000); });
        else self.back();
      }, function () { self.back(); });
    }
  });

  // ---------- ghosts: saved list + new code ----------
  U.screen('ghosts', {
    music: 'link',
    enter: function () { this.sel = 0; },
    items: function () {
      var out = [{ label: 'scan a code', id: 'scan', color: C.cyan }];
      if (U.mode() !== 'g1') out.push({ label: 'paste a code', id: 'paste', color: C.cyan });
      LK().ghosts().forEach(function (gh) { out.push({ label: (gh.name || '???').toLowerCase() + ' #' + (gh.tag || '----'), id: 'ghost', gh: gh, right: gh.lvl ? 'lv' + gh.lvl : '' }); });
      out.push({ label: 'back', id: 'back' });
      return out;
    },
    draw: function (g, t) {
      header(g, t, 'ghosts', 'async battles');
      var it = this.items();
      U.panel(g, 12, 40, 216, 10 * 18 + 8, {});
      this.lt = U.list(g, it, this.sel, 16, 44, 206, 10, { rh: 18, size: 15 });
      U.textBox(g, 'a ghost is an ai copy of a friend\'s team. win for xp + scrap. no capture.', 16, 238, 208, { size: 12, color: C.g3, lh: 11, max: 3 });
      U.hints(g, [['wheel', 'move'], ['press', 'ok'], ['hold', 'back']]);
    },
    input: function (k, a) {
      var it = this.items();
      if (k === 'tap') { var i = U.listHit(a, 16, 44, 206, 18, this.lt ? this.lt.top : 0, it.length, 10); if (i < 0) return; this.sel = i; k = 'press'; }
      U.menuInput(this, k, a, it.length, function (i) {
        var r = it[i];
        if (r.id === 'scan') U.go('scan', { mode: 'link' });
        else if (r.id === 'paste') U.textPrompt({ title: 'paste a DV1- code', onOk: function (v) { if (v && v.trim()) U.go('linkCode', { text: v.trim() }); } });
        else if (r.id === 'ghost') U.go('linkCode', { text: r.gh.code });
        else U.go('link', { sel: 1 });
      }, function () { U.go('link', { sel: 1 }); });
    }
  });

  // ---------- a scanned / pasted DV1- code ----------
  U.screen('linkCode', {
    music: 'arena',
    enter: function (a) {
      this.a = a; this.sel = 0; this.pt = 0;
      var p = this.p = LK().parse(a.text);
      this.team = null; this.mon = null;
      if (!p.ok) { U.snd.sfx('scanFail'); return; }
      if (p.kind === 'team') { this.team = LK().ghostTeam(p); LK().saveGhost(p); U.snd.sfx('encounter'); }
      else if (p.kind === 'gift') U.snd.sfx('qrShow');
    },
    update: function (dt) { this.pt += dt; },
    items: function () {
      var p = this.p;
      if (!p.ok) return [{ label: 'back', id: 'back' }];
      if (p.kind === 'team') return [{ label: 'fight the ghost', id: 'fight', color: C.red2 }, { label: 'back', id: 'back' }];
      return [{ label: 'unwrap the gift', id: 'redeem', color: C.magenta }, { label: 'back', id: 'back' }];
    },
    draw: function (g, t) {
      var p = this.p;
      header(g, t, !p.ok ? 'bad code' : p.kind === 'team' ? 'ghost' : 'gift', p.ok ? ((p.name || '???').toLowerCase() + ' #' + (p.tag || '----')) : '', !p.ok ? C.red2 : p.kind === 'team' ? C.cyan : C.magenta);
      if (!p.ok) {
        T(g, '?!', 120, 90, { size: 48, align: 'center', color: C.red2 });
        U.textBox(g, p.why || 'that code is broken', 30, 160, 180, { size: 16, color: C.bone, align: 'center', lh: 15 });
      } else if (this.team) {
        var tm = this.team;
        for (var i = 0; i < tm.length; i++) {
          var m = tm[i], x = 16 + i * 72, sh = 0.5 + 0.5 * Math.sin(t / 300 + i);
          U.panel(g, x, 48, 66, 92, { border: C.cyan, notch: 3 });
          g.globalAlpha = 0.75 + 0.2 * sh;
          U.gfx.monster(g, m.sp, m.variant, { x: x + 1, y: 52, scale: 2, frame: (t / 500 + i | 0) % 2, t: t });
          g.globalAlpha = 1;
          T(g, G().mname(m), x + 33, 114, { size: 12, align: 'center', color: C.bone });
          T(g, 'lv' + m.lvl, x + 33, 125, { size: 12, align: 'center', color: C.g2 });
        }
        T(g, 'beat it for xp + scrap. it joins your ghosts', 120, 150, { size: 13, align: 'center', color: C.g3 });
      } else {
        var bob = Math.sin(t / 250) * 3;
        U.gfx.icon(g, U.G.iconOr('gift', 'star'), 96, Math.round(70 + bob), 3);
        T(g, 'a gift from ' + (p.name || '???').toLowerCase(), 120, 130, { size: 16, align: 'center', color: C.bone });
      }
      var it = this.items();
      U.panel(g, 40, 200, 160, it.length * 19 + 8, {});
      U.list(g, it, this.sel, 44, 204, 152, it.length, { rh: 19, size: 16 });
      U.hints(g, [['wheel', 'move'], ['press', 'ok'], ['hold', 'back']]);
    },
    input: function (k, a) {
      var self = this, it = this.items();
      if (k === 'tap') { var i = U.listHit(a, 44, 204, 152, 19, 0, it.length, it.length); if (i < 0) return; this.sel = i; k = 'press'; }
      U.menuInput(this, k, a, it.length, function (i) {
        var id = it[i].id, p = self.p;
        if (id === 'fight') {
          if (!G().state().team.some(function (m) { return m.hp > 0; })) { U.snd.sfx('error'); U.toast('your team is down. heal first'); return; }
          var gb = null; try { gb = LK().ghostBattle(p); } catch (e) { U.snd.sfx('error'); U.toast(e.message, 1600, C.red2); return; }
          U.go('battle', gb ? { battle: gb, kind: 'ghost', ghost: { name: p.name, tag: p.tag } } : { enemy: self.team, wild: false, canCapture: false, kind: 'ghost', ghost: { name: p.name, tag: p.tag } });
        } else if (id === 'redeem') {
          var r = LK().redeem(p);
          if (!r.ok) { U.snd.sfx('error'); U.toast(r.why || 'can\'t redeem', 1600, C.red2); return; }
          G().save(); U.snd.sfx('giftRedeem'); U.after(600, function () { U.snd.cry(r.mon.sp, r.mon.variant); });
          U.go('keep', { mon: r.mon, why: 'gift', next: { screen: 'link' } });
        } else U.go('link', {});
      }, function () { U.go('link', {}); });
    }
  });

  // ---------- make a gift code ----------
  U.screen('giftMake', {
    music: 'link',
    enter: function () {
      var self = this;
      U.after(10, function () {
        U.push('pick', { title: 'gift which beast?', list: G().all(), filter: function (m) { var c = G().canDissolve(m); return c.ok ? { ok: true } : c; },
          onPick: function (m) {
            U.push('confirm', { title: 'gift', q: G().mname(m).toLowerCase() + ' leaves your box for good. the code works once.', yes: 'make code', no: 'keep it', danger: true,
              onYes: function () {
                var r = LK().giftCode(m);
                if (!r || !r.ok) { U.snd.sfx('error'); U.toast((r && r.why) || 'can\'t gift', 1600, C.red2); U.go('link', { sel: 4 }); return; }
                G().save(); U.snd.sfx('giftMake');
                U.go('linkShare', { kind: 'gift', code: r.code, back: 'link' });
              }, onNo: function () { U.go('link', { sel: 4 }); } });
          }, onCancel: function () { U.go('link', { sel: 4 }); } });
      });
    },
    draw: function (g, t) { header(g, t, 'gift', '', C.magenta); }
  });

  // =====================================================================================================
  // LIVE LINK (CB.link sessions). One session at a time: U.linkLive = {s, queue}. Global session events steer the screens.
  // =====================================================================================================
  var LIVE_SCREENS = ['linkHost', 'linkJoin', 'linkLobby', 'linkTrade'];
  function stopSearch() { try { CB.sfx && CB.sfx.stopLoop && CB.sfx.stopLoop('linkSearch'); } catch (e) { } }
  function startSearch() { try { CB.sfx && CB.sfx.loop && CB.sfx.loop('linkSearch', 1.6); } catch (e) { } }
  U.linkClose = function () { var L0 = U.linkLive; U.linkLive = null; stopSearch(); if (L0 && L0.s && L0.s.state !== 'closed') try { L0.s.close(); } catch (e) { } };
  function adopt(sess) {
    U.linkClose();
    var L0 = U.linkLive = { s: sess, status: 'connecting', err: null, unstable: false, invite: null, inviting: false };
    if (!sess) { L0.status = 'error'; L0.err = { msg: 'live links are offline in this build', hint: true }; return L0; }
    startSearch();
    sess.on('ready', function (e) { L0.status = 'waiting'; L0.code = e.code; });
    sess.on('connected', function (e) {
      L0.status = 'connected'; stopSearch(); U.snd.sfx('linkConnect'); U.flash(C.cyan, 200);
      if (U.curName() === 'linkHost' || U.curName() === 'linkJoin') U.go('linkLobby', {});
    });
    sess.on('error', function (e) {
      stopSearch(); L0.status = 'error'; L0.err = { msg: e.msg || e.why || 'link failed', hint: /blocked|noAnswer|broker|unsupported/.test(e.why || '') };
      U.snd.sfx('linkLost');
    });
    sess.on('unstable', function () { L0.unstable = true; });
    sess.on('stable', function () { L0.unstable = false; });
    sess.on('disconnected', function (e) {
      stopSearch();
      if (L0.status === 'error') return;
      L0.status = 'closed'; L0.err = L0.err || { msg: e.msg || 'link closed' };
      var c = U.curName();
      if (c === 'linkLobby' || c === 'linkTrade') { U.snd.sfx('linkLost'); U.go('link', { toast: L0.err.msg }); }
    });
    sess.on('battleInvite', function (e) {
      if (U.curName() === 'battle') { sess.declineBattle(); return; }
      U.snd.sfx('opponentLocked');
      U.push('confirm', { title: 'battle', q: ((e.from && e.from.name) || 'your friend').toLowerCase() + ' wants a live battle', yes: 'fight', no: 'not now',
        onYes: function () { var r = sess.acceptBattle(U.G.state().team); if (!r.ok) U.toast(r.msg || 'can\'t', 1200, C.red2); else L0.inviting = true; },
        onNo: function () { sess.declineBattle(); } });
    });
    sess.on('battleDeclined', function () { L0.inviting = false; U.snd.sfx('error'); U.toast('they said not now', 1400); });
    sess.on('battle', function (lb) {
      L0.inviting = false; L0.queue = [];
      lb.on('events', function (evs) { if (L0.queue) L0.queue.push(evs); });       // buffer the intro until the battle screen is up
      var q = L0.queue;
      U.after(1, function () { U.go('battle', { live: lb, kind: 'live', peer: sess.peer, liveQueue: q }); });
    });
    sess.on('trade', function (tr) { if (U.curName() === 'linkLobby' && tr.theirs && tr.state !== 'done' && tr.state !== 'cancelled') U.go('linkTrade', {}); });
    return L0;
  }
  U.linkAdopt = adopt;          // tests / other transports: hand in any CB.link Session
  function statusLine(L0) {
    if (!L0) return { text: 'no link', col: C.g3 };
    if (L0.status === 'error' || L0.status === 'closed') return { text: L0.err ? L0.err.msg : 'link closed', col: C.red2 };
    if (L0.status === 'connected') return { text: L0.unstable ? 'signal unstable...' : 'linked', col: L0.unstable ? C.rust2 : C.g };
    if (L0.status === 'waiting') return { text: 'waiting for a friend' + '...'.slice(0, 1 + ((U.now / 400 | 0) % 3)), col: C.cyan };
    return { text: 'reaching the link server' + '...'.slice(0, 1 + ((U.now / 400 | 0) % 3)), col: C.g2 };
  }
  function drawStatus(g, L0, y) {
    var st = statusLine(L0);
    U.textBox(g, st.text, 16, y, 208, { size: 15, color: st.col, align: 'center', lh: 14, max: 2 });
    if (L0 && L0.err && L0.err.hint) U.textBox(g, LK().NET_HINT, 16, y + 32, 208, { size: 13, color: C.rust2, align: 'center', lh: 12, max: 2 });
  }

  // ---------- host: show a 5-letter code ----------
  U.screen('linkHost', {
    music: 'link',
    enter: function (a) { this.L = adopt(a && a.session ? a.session : LK().host()); this.t0 = U.now; },
    draw: function (g, t) {
      header(g, t, 'host', LK().meText());
      var L0 = this.L, code = (L0 && (L0.code || (L0.s && L0.s.code))) || '';
      T(g, 'your link code', 120, 44, { size: 15, align: 'center', color: C.g2 });
      for (var i = 0; i < 5; i++) {
        var x = 120 - 5 * 21 + i * 42, ch = L0 && L0.status === 'waiting' ? code[i] || '' : '';
        U.panel(g, x, 64, 38, 48, { border: ch ? C.cyan : C.g4, notch: 3 });
        if (ch) T(g, ch, x + 19, 66, { size: 40, align: 'center', color: C.bone, glow: C.cyan });
        else T(g, '-', x + 19, 72, { size: 30, align: 'center', color: C.g4 });
      }
      T(g, 'tell your friend this code', 120, 120, { size: 13, align: 'center', color: C.g3 });
      drawStatus(g, L0, 150);
      if (L0 && (L0.status === 'waiting' || L0.status === 'connecting')) { for (var k = 0; k < 3; k++) { var p = ((t / 900) + k / 3) % 1; g.strokeStyle = 'rgba(95,244,255,' + (1 - p).toFixed(2) + ')'; g.beginPath(); g.arc(120, 230, 8 + p * 30, 0, Math.PI * 2); g.stroke(); } U.gfx.icon(g, U.G.iconOr('signal', 'link'), 112, 222, 1); }
      U.hints(g, [['hold', 'cancel']].concat(L0 && L0.status === 'error' ? [['press', 'retry']] : []));
    },
    input: function (k) {
      if (k === 'holdStart') { U.snd.sfx('back'); U.linkClose(); U.go('link', { sel: 2 }); }
      else if ((k === 'press' || k === 'tap') && this.L && this.L.status === 'error') { U.snd.sfx('select'); this.enter(); }
    }
  });

  // ---------- join: pick 5 letters ----------
  U.screen('linkJoin', {
    music: 'link',
    enter: function (a) { this.code = ''; this.abc = LK().ALPHABET().split('').concat(['del', 'ok']); this.sel = 0; this.L = a && a.session ? adopt(a.session) : null; if (this.L) this.code = a.session.code || ''; },
    draw: function (g, t) {
      header(g, t, 'join', LK().meText());
      T(g, 'your friend\'s link code', 120, 44, { size: 15, align: 'center', color: C.g2 });
      for (var i = 0; i < 5; i++) {
        var x = 120 - 5 * 21 + i * 42, ch = this.code[i] || '', cur = i === this.code.length && !this.L;
        U.panel(g, x, 64, 38, 48, { border: ch ? C.cyan : cur ? C.g : C.g4, notch: 3 });
        if (ch) T(g, ch, x + 19, 66, { size: 40, align: 'center', color: C.bone });
        else if (cur && (t / 400 | 0) % 2) U.rect(g, x + 12, 100, 14, 2, C.g);
      }
      if (!this.L) {
        U.panel(g, 8, 128, 224, 60, {});
        var n = this.abc.length;
        for (var d = -4; d <= 4; d++) {
          var kk = (this.sel + d + n) % n, c = this.abc[kk], xx = 120 + d * 24, on = d === 0;
          g.globalAlpha = on ? 1 : 0.85 - Math.abs(d) * 0.15;
          if (on) { U.rect(g, xx - 13, 138, 26, 30, 'rgba(95,244,255,0.15)'); U.frame(g, xx - 13, 138, 26, 30, C.cyan); }
          T(g, c, xx, on ? 140 : 146, { size: c.length > 1 ? (on ? 16 : 12) : (on ? 26 : 18), align: 'center', color: c === 'ok' ? C.g : c === 'del' ? C.red2 : C.bone, shadow: false });
        }
        g.globalAlpha = 1;
        T(g, this.code.length === 5 ? 'press: link up' : 'press: add ' + this.abc[this.sel], 120, 196, { size: 14, align: 'center', color: C.g2 });
      } else drawStatus(g, this.L, 140);
      U.hints(g, this.L ? [['hold', 'cancel']].concat(this.L.status === 'error' ? [['press', 'retry']] : []) : [['wheel', 'letter'], ['press', 'add'], ['hold', 'back']]);
    },
    go: function () { U.snd.sfx('select'); this.L = adopt(LK().join(this.code)); },
    input: function (k, a) {
      var n = this.abc.length;
      if (this.L) {
        if (k === 'holdStart') { U.snd.sfx('back'); U.linkClose(); this.L = null; if (this.code.length === 5) this.code = this.code.slice(0, 4); }
        else if ((k === 'press' || k === 'tap') && this.L.status === 'error') this.go();
        return;
      }
      if (k === 'tap') { if (a.y > 128 && a.y < 188) { var d = Math.round((a.x - 120) / 24); if (d === 0) k = 'press'; else { this.sel = (this.sel + d + n) % n; U.snd.sfx('tick'); return; } } else return; }
      if (k === 'wheel') { this.sel = (this.sel + a + n) % n; U.snd.sfx('tick'); }
      else if (k === 'press') {
        var c = this.abc[this.sel];
        if (c === 'del') { if (this.code) { this.code = this.code.slice(0, -1); U.snd.sfx('back'); } }
        else if (c === 'ok') { if (this.code.length === 5) this.go(); else { U.snd.sfx('error'); U.toast('5 letters', 900); } }
        else if (this.code.length < 5) { this.code += c; U.snd.sfx('select'); if (this.code.length === 5) this.sel = n - 1; }
        else this.go();
      } else if (k === 'holdStart') { U.snd.sfx('back'); U.go('link', { sel: 3 }); }
    }
  });

  // ---------- lobby: battle / trade / disconnect ----------
  U.screen('linkLobby', {
    music: 'link',
    enter: function () { this.sel = 0; var L0 = U.linkLive; if (!L0 || !L0.s || L0.s.state === 'closed') U.after(10, function () { U.go('link', { toast: (L0 && L0.err && L0.err.msg) || 'link closed' }); }); },
    items: function () { var L0 = U.linkLive; return [{ label: L0 && L0.inviting ? 'battle (asked...)' : 'battle', id: 'battle', color: C.red2 }, { label: 'trade', id: 'trade', color: C.magenta }, { label: 'disconnect', id: 'bye' }]; },
    draw: function (g, t) {
      var L0 = U.linkLive, s = L0 && L0.s, peer = (s && s.peer) || { name: '???', tag: '----' };
      header(g, t, 'linked', s && s.rtt != null ? s.rtt + 'ms' : '');
      var me = LK().me();
      U.panel(g, 12, 44, 96, 50, { border: C.g2, notch: 3 }); T(g, 'you', 60, 48, { size: 12, align: 'center', color: C.g3 }); T(g, me.name.toLowerCase(), 60, 60, { size: 17, align: 'center', color: C.bone }); T(g, '#' + me.tag, 60, 77, { size: 12, align: 'center', color: C.g2 });
      U.panel(g, 132, 44, 96, 50, { border: C.cyan, notch: 3 }); T(g, 'friend', 180, 48, { size: 12, align: 'center', color: C.g3 }); T(g, String(peer.name).toLowerCase(), 180, 60, { size: 17, align: 'center', color: C.bone }); T(g, '#' + peer.tag, 180, 77, { size: 12, align: 'center', color: C.cyan });
      for (var i = 0; i < 6; i++) { var px = 110 + ((t / 30 + i * 4) % 22); U.rect(g, Math.round(px), 68 + (i % 2) * 3, 2, 2, i % 2 ? C.cyan : C.g); }
      var st = statusLine(L0); T(g, st.text, 120, 102, { size: 14, align: 'center', color: st.col });
      var it = this.items();
      U.panel(g, 40, 128, 160, it.length * 20 + 8, {});
      U.list(g, it, this.sel, 44, 132, 152, it.length, { rh: 20, size: 17 });
      T(g, 'battles start at full hp. no capture.', 120, 210, { size: 12, align: 'center', color: C.g3 });
      T(g, 'win: xp + scrap. trades are final.', 120, 223, { size: 12, align: 'center', color: C.g3 });
      U.hints(g, [['wheel', 'move'], ['press', 'ok'], ['hold', 'disconnect']]);
    },
    input: function (k, a) {
      var self = this, it = this.items(), L0 = U.linkLive;
      if (k === 'tap') { var i = U.listHit(a, 44, 132, 152, 20, 0, it.length, it.length); if (i < 0) return; this.sel = i; k = 'press'; }
      U.menuInput(this, k, a, it.length, function (i) {
        var id = it[i].id;
        if (!L0 || !L0.s) return;
        if (id === 'battle') {
          if (!U.G.state().team.length) { U.snd.sfx('error'); return; }
          var r = L0.s.inviteBattle(U.G.state().team);
          if (!r.ok) { U.snd.sfx('error'); U.toast(r.msg || 'can\'t', 1400, C.red2); return; }
          L0.inviting = true; U.toast('asked ' + String((L0.s.peer || {}).name || 'your friend').toLowerCase() + ' to battle', 1400, C.cyan);
        } else if (id === 'trade') U.go('linkTrade', {});
        else U.push('confirm', { q: 'cut the link?', yes: 'disconnect', no: 'stay', onYes: function () { U.linkClose(); U.go('link', {}); } });
      }, function () { U.push('confirm', { q: 'cut the link?', yes: 'disconnect', no: 'stay', onYes: function () { U.linkClose(); U.go('link', {}); } }); });
    }
  });

  // ---------- trade ----------
  U.screen('linkTrade', {
    music: 'link',
    enter: function () { this.sel = 0; this.pt = 0; this.anim = null; this.seenDone = false; },
    tr: function () { var L0 = U.linkLive; return L0 && L0.s ? L0.s.trade : null; },
    update: function (dt) {
      this.pt += dt;
      var tr = this.tr();
      if (tr && tr.state === 'done' && !this.seenDone) { this.seenDone = true; this.anim = { t: 0, got: tr.received, gave: tr.gave, partial: tr.partial }; U.snd.sfx('tradeSwap'); U.G.save(); }
      if (this.anim) this.anim.t += dt;
    },
    items: function () {
      var tr = this.tr();
      if (!tr) return [{ label: 'back', id: 'back' }];
      if (this.anim) return [{ label: 'done', id: 'lobby' }];
      var out = [{ label: tr.mine ? 'change my offer' : 'offer a beast', id: 'offer', color: C.magenta }];
      out.push({ label: tr.myConfirm ? 'confirmed. waiting...' : 'confirm trade', id: 'confirm', disabled: !(tr.mine && tr.theirs) || tr.myConfirm, color: C.g });
      out.push({ label: 'cancel', id: 'cancel' });
      return out;
    },
    slot: function (g, m, x, label, col, ok, t) {
      U.panel(g, x, 44, 100, 112, { border: m ? col : C.g4, notch: 3 });
      T(g, label, x + 50, 47, { size: 12, align: 'center', color: C.g3 });
      if (m) {
        U.gfx.monster(g, m.sp, m.variant, { x: x + 18, y: 60, scale: 2, frame: (t / 450 | 0) % 2, flip: x < 120, t: t });
        T(g, G().mname(m), x + 50, 126, { size: 13, align: 'center', color: U.vcol(m.variant) });
        T(g, 'lv' + m.lvl + (m.variant !== 'normal' ? ' ' + m.variant : ''), x + 50, 139, { size: 12, align: 'center', color: C.g2 });
      } else T(g, '?', x + 50, 86, { size: 30, align: 'center', color: C.g4 });
      if (ok) U.gfx.icon(g, 'star', x + 82, 48, 1);
    },
    draw: function (g, t) {
      var tr = this.tr(), L0 = U.linkLive, peer = (L0 && L0.s && L0.s.peer) || { name: 'friend' };
      header(g, t, 'trade', String(peer.name).toLowerCase(), C.magenta);
      if (!tr) { T(g, 'no link', 120, 120, { size: 18, align: 'center', color: C.red2 }); return; }
      if (this.anim) {
        var p = Math.min(1, this.anim.t / 1400), A = this.anim;
        var gx = U.lerp(30, 140, U.ease.inOut(p)), rx = U.lerp(140, 30, U.ease.inOut(p));
        if (A.gave) U.gfx.monster(g, A.gave.sp, A.gave.variant, { x: Math.round(gx), y: 66 - Math.round(Math.sin(p * Math.PI) * 20), scale: 2, t: t, fade: 1 - p * 0.7 });
        if (A.got) U.gfx.monster(g, A.got.sp, A.got.variant, { x: Math.round(rx), y: 66 + Math.round(Math.sin(p * Math.PI) * 20), scale: 2, flip: true, t: t });
        if (p < 1) U.gfx.fx(g, 'trade', { x: 120, y: 100, dx: 60, t: this.anim.t });
        if (p >= 1) {
          T(g, A.got ? 'you got ' + G().mname(A.got).toLowerCase() + '!' : 'trade done', 120, 150, { size: 18, align: 'center', color: C.bone });
          if (A.partial) U.textBox(g, 'the link dropped mid-swap. you kept your beast too.', 20, 172, 200, { size: 13, align: 'center', color: C.rust2, lh: 12 });
          else T(g, A.got && A.got.ot ? 'original trainer: ' + String(A.got.ot.name || A.got.ot).toLowerCase() : '', 120, 172, { size: 13, align: 'center', color: C.g3 });
        }
      } else {
        this.slot(g, tr.mine, 12, 'you give', C.magenta, tr.myConfirm, t);
        this.slot(g, tr.theirs, 128, 'you get', C.cyan, tr.theirConfirm, t);
        var msg = tr.state === 'swapping' ? 'swapping...' : tr.state === 'cancelled' ? 'trade cancelled' : tr.state === 'failed' ? ((tr.error && tr.error.msg) || 'trade failed') :
          !tr.mine ? 'offer a beast' : !tr.theirs ? 'waiting for their offer...' : tr.myConfirm && !tr.theirConfirm ? 'waiting for them to confirm...' : tr.theirConfirm && !tr.myConfirm ? 'they confirmed. your turn' : 'both offered. confirm?';
        T(g, msg, 120, 162, { size: 14, align: 'center', color: tr.state === 'cancelled' || tr.state === 'failed' ? C.red2 : C.g2 });
      }
      var it = this.items();
      U.panel(g, 40, 200, 160, it.length * 19 + 8, {});
      U.list(g, it, this.sel, 44, 204, 152, it.length, { rh: 19, size: 15 });
      U.hints(g, [['wheel', 'move'], ['press', 'ok'], ['hold', 'back']]);
    },
    input: function (k, a) {
      var self = this, it = this.items(), tr = this.tr();
      if (this.anim && this.anim.t < 1400) return;
      if (k === 'tap') { var i = U.listHit(a, 44, 204, 152, 19, 0, it.length, it.length); if (i < 0) return; this.sel = i; k = 'press'; }
      this.sel = Math.min(this.sel, it.length - 1);
      U.menuInput(this, k, a, it.length, function (i) {
        var id = it[i].id, r;
        if (id === 'offer') U.push('pick', { title: 'offer which beast?', list: G().all(), filter: function (m) { var st = G().state(); return st.team.length === 1 && st.team[0] === m && !st.box.length ? { ok: false, why: 'your last beast' } : { ok: true }; },
          onPick: function (m) { r = tr.offer(m); if (!r.ok) { U.snd.sfx('error'); U.toast(r.msg || 'can\'t', 1400, C.red2); } else U.snd.sfx('tradeOffer'); } });
        else if (id === 'confirm') { if (it[i].disabled) { U.snd.sfx('error'); return; } r = tr.confirm(); if (!r.ok) { U.snd.sfx('error'); U.toast(r.msg || 'can\'t', 1400, C.red2); } else U.snd.sfx('opponentLocked'); }
        else if (id === 'cancel') { if (tr) tr.cancel(); U.go('linkLobby', {}); }
        else if (id === 'lobby') { if (tr && tr.reset && tr.state === 'done') tr.reset(); U.go('linkLobby', {}); }
        else U.go('link', {});
      }, function () { if (self.anim) { U.go('linkLobby', {}); return; } if (tr && tr.state !== 'swapping') { if (tr.mine || tr.theirs) tr.cancel(); } U.go('linkLobby', {}); });
    }
  });
})();

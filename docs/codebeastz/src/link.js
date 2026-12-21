/* DATAVORE — src/link.js (owner: CODE). LINK: playing with friends without a server or accounts (DESIGN §9).
 * Engine/net only, no DOM. Needs CB.data, CB.mon, CB.battle, CB.rng (+ CB.state / CB.game / CB.dex / CB.save when present).
 * Live link needs the vendored PeerJS client (vendor/peerjs-1.5.5.min.js → window.Peer).
 *
 * IDENTITY   CB.link.trainer() → {name, tag}                     (tag: 4 random chars, saved in CB.state.link.tag)
 * CODES      text form 'DV1-T-<base32>' (team) / 'DV1-G-<base32>' (gift). Base32 = Crockford (0-9 A-Z without I L O U),
 *            so codes are case-insensitive to type and encode as QR ALPHANUMERIC (small QR versions: a full team ≈ v8).
 *            CB.link.teamCode(team?) → string                    (your team, for ghost battles)
 *            CB.link.makeGift(m) → {ok, code} | {ok:false, why, msg}   (the beast LEAVES your team/box)
 *            CB.link.parse(text) → {ok, kind:'team'|'gift', code, trainer:{name,tag}, team?:[Monster], mon?, giftId?} | {ok:false, why, msg}
 *            CB.link.isLinkCode(text) → bool                      (CB.scan routes these here; never treated as product barcodes)
 *            CB.link.redeemGift(textOrParsed) → {ok, mon, where, from} | {ok:false, why, msg}
 *            CB.link.qr(code) → CB.qr matrix                      (needs src/qr.js)
 * GHOSTS     CB.link.ghostBattle(codeOrParsed, team?) → Battle    (arena AI, no capture, xp + scrap; then CB.game.afterBattle)
 *            CB.link.ghosts() → [{code, name, tag, species:[], lvls:[], savedAt}] (last 10)   CB.link.forgetGhost(code)
 * LIVE       CB.link.host(opts?) → Session      CB.link.join(code, opts?) → Session      CB.link.config (broker, STUN, timings)
 *            see the SESSION / LIVE BATTLE / TRADE sections below and src/README.md for the full API.
 *            CB.link.recover() → events  (call after loading a save: settles a trade interrupted by a crash)
 * Error `why` codes (msg is a lowercase line for the screen): see CB.link.MESSAGES.
 */
(function (root) {
  var CB = root.CB = root.CB || {};
  var link = CB.link = CB.link || {};
  var D = function () { return CB.data; };
  link.PROTO = 1;          // wire protocol major
  link.CODE_VER = 1;       // code format (DV1)

  link.config = {
    host: '0.peerjs.com', port: 443, path: '/', secure: true, key: 'peerjs',
    iceServers: [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun.cloudflare.com:3478' }],
    prefix: 'datavore-v1-',         // our ids on the shared public broker
    heartbeatMs: 2000, unstableMs: 8000, dropMs: 30000, turnMs: 60000, joinTimeoutMs: 20000, debug: 0
  };
  link.MESSAGES = {
    notDatavore: 'that\'s not a DATAVORE code',
    newer: 'made by a newer DATAVORE. update the game',
    damaged: 'the code is damaged. check for typos',
    redeemed: 'this gift was already redeemed',
    boxFull: 'your box is full',
    lastBeast: 'you can\'t give away your last beast',
    noBeast: 'pick a beast first',
    notReady: 'both of you need to offer a beast first',
    noSuchCode: 'no one is hosting that link code',
    broker: 'can\'t reach the link server. check your connection',
    blocked: 'the networks couldn\'t connect directly. try a ghost battle',
    noAnswer: 'no answer. check the code, or try a ghost battle',
    version: 'your friend is on a different DATAVORE version. both update',
    busy: 'that link is busy',
    unsupported: 'this device can\'t do live links. try a ghost battle',
    peerLeft: 'your friend left the link',
    timeout: 'the link went quiet for too long'
  };
  function err(why, extra) { var o = { ok: false, why: why, msg: link.MESSAGES[why] || why }; for (var k in extra) o[k] = extra[k]; return o; }

  // ---------------- identity / saved link state (CB.state.link) ----------------
  var TAG_ABC = 'ABCDEFGHJKMNPQRSTVWXYZ23456789';
  function randTag(n) { var s = ''; for (var i = 0; i < n; i++) s += TAG_ABC[Math.floor(Math.random() * TAG_ABC.length)]; return s; }
  link.state = function () {
    var st = CB.state;
    if (!st) return { tag: 'NONE', ghosts: [], redeemed: {}, sent: [], pendingTrade: null };
    var l = st.link = st.link || {};
    if (!l.tag) l.tag = randTag(4);
    l.ghosts = l.ghosts || []; l.redeemed = l.redeemed || {}; l.sent = l.sent || []; if (l.pendingTrade === undefined) l.pendingTrade = null;
    return l;
  };
  link.trainer = function () {
    var name = (CB.state && CB.state.player && CB.state.player.name) || 'GOAT';
    return { name: cleanName(name), tag: link.state().tag };
  };
  function cleanName(s) { return String(s || '').toUpperCase().replace(/[^A-Z0-9 _.\-]/g, '').slice(0, 10) || 'GOAT'; }
  function cleanNick(s) { return String(s || '').replace(/[^\x20-\x7e]/g, '').slice(0, 12); }
  function save() { if (CB.game && CB.game.save) CB.game.save(); }

  // ---------------- bits, base32, crc ----------------
  var B32 = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  function b32enc(bytes) {
    var out = '', buf = 0, bits = 0;
    for (var i = 0; i < bytes.length; i++) {
      buf = (buf << 8) | bytes[i]; bits += 8;
      while (bits >= 5) { bits -= 5; out += B32[(buf >> bits) & 31]; }
      buf &= (1 << bits) - 1;
    }
    if (bits > 0) out += B32[(buf << (5 - bits)) & 31];
    return out;
  }
  function b32dec(s) {
    s = String(s).toUpperCase().replace(/[IL]/g, '1').replace(/O/g, '0');
    var out = [], buf = 0, bits = 0;
    for (var i = 0; i < s.length; i++) {
      var v = B32.indexOf(s[i]);
      if (v < 0) return null;
      buf = ((buf << 5) | v) & 0xFFFF; bits += 5;
      if (bits >= 8) { bits -= 8; out.push((buf >> bits) & 0xFF); }
    }
    return out;
  }
  function crc16(bytes) {   // CRC-16/CCITT-FALSE
    var c = 0xFFFF;
    for (var i = 0; i < bytes.length; i++) { c ^= bytes[i] << 8; for (var k = 0; k < 8; k++) c = c & 0x8000 ? ((c << 1) ^ 0x1021) & 0xFFFF : (c << 1) & 0xFFFF; }
    return c;
  }
  link._b32 = { enc: b32enc, dec: b32dec, crc16: crc16 };
  // bit writer / reader (MSB first)
  function BW() {
    var a = [], cur = 0, n = 0;
    return {
      put: function (v, bits) { for (var i = bits - 1; i >= 0; i--) { cur = (cur << 1) | ((v >>> i) & 1); n++; if (n === 8) { a.push(cur); cur = 0; n = 0; } } },
      str: function (s, max, six) {   // 6-bit text (upper-case names) or 7-bit ascii (nicknames)
        s = String(s).slice(0, max); this.put(s.length, 4);
        for (var i = 0; i < s.length; i++) this.put(six ? SIX.indexOf(s[i]) : s.charCodeAt(i) & 0x7F, six ? 6 : 7);
      },
      bytes: function () { var out = a.slice(); if (n) out.push(cur << (8 - n)); return out; }
    };
  }
  function BR(a) {
    var p = 0;
    return {
      get: function (bits) { var v = 0; for (var i = 0; i < bits; i++) { var byte = a[p >> 3]; if (byte === undefined) throw new Error('eof'); v = (v << 1) | ((byte >> (7 - (p & 7))) & 1); p++; } return v; },
      str: function (six) { var n = this.get(4), s = ''; for (var i = 0; i < n; i++) s += six ? SIX[this.get(6)] || '?' : String.fromCharCode(this.get(7)); return s; }
    };
  }
  var SIX = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 _.-#abcdefghijklmnopqrstuv';   // name/tag alphabet (64)

  // ---------------- monster packing: ~10 bytes + nickname; sanitised on the way in ----------------
  // sp 8 · variant 2 · lvl 6 · genes 4x4 · train 4x6 · moves count 3 + 4x7 · mood 7 · nick (4 + 7/char) · ot (4 + 6/char)
  var VAR = ['normal', 'special', 'holo'];
  function packMon(w, m, ot) {
    w.put(m.sp, 8); w.put(Math.max(0, VAR.indexOf(m.variant)), 2); w.put(m.lvl, 6);
    w.put(m.genes.hp & 15, 4); w.put(m.genes.atk & 15, 4); w.put(m.genes.def & 15, 4); w.put(m.genes.spd & 15, 4);
    var t = m.train || {};
    ['hp', 'atk', 'def', 'spd'].forEach(function (s) { w.put(Math.min(63, t[s] || 0), 6); });
    var mv = (m.moves || []).slice(0, 4);
    w.put(mv.length, 3); mv.forEach(function (id) { w.put(id, 7); });
    w.put(Math.round(Math.max(0, Math.min(100, m.mood == null ? 70 : m.mood))), 7);
    w.str(cleanNick(m.nick), 12, false);
    w.str(String(ot || '').toUpperCase().replace(/[^A-Z0-9 _.\-#]/g, '').slice(0, 15), 15, true);
  }
  function unpackMon(r) {
    var d = D(), sp = r.get(8), vi = r.get(2), lvl = r.get(6);
    var genes = { hp: r.get(4), atk: r.get(4), def: r.get(4), spd: r.get(4) };
    var train = { hp: r.get(6), atk: r.get(6), def: r.get(6), spd: r.get(6) };
    var n = r.get(3), moves = [];
    for (var i = 0; i < n; i++) moves.push(r.get(7));
    var mood = r.get(7), nick = r.str(false), ot = r.str(true);
    var variant = VAR[vi], cap = CB.mon.TRAIN_CAP || 40;
    if (!d.SPECIES[sp] || !variant || lvl < 1 || lvl > d.MAX_LEVEL || n < 1 || n > 4 || mood > 100) throw new Error('bad mon');
    moves.forEach(function (id) { if (!d.MOVES[id]) throw new Error('bad move'); });
    ['hp', 'atk', 'def', 'spd'].forEach(function (s) { if (train[s] > cap) throw new Error('bad train'); });
    var m = CB.mon.create(sp, { variant: variant, level: lvl, genes: genes, nick: cleanNick(nick), moves: moves, from: 'link' });
    moves.forEach(function (id) { if (m.known.indexOf(id) < 0) m.known.push(id); });
    m.train = train; m.mood = mood;
    CB.mon.calc(m); m.hp = m.stats.hp;
    if (ot) { var h = ot.lastIndexOf('#'); m.ot = { name: h > 0 ? ot.slice(0, h) : ot, tag: h > 0 ? ot.slice(h + 1) : '' }; }
    return m;
  }
  function otOf(m, tr) { return m.ot ? m.ot.name + '#' + m.ot.tag : tr.name + '#' + tr.tag; }

  // code body: version 4 · kind 4 · ... · crc16
  function encode(kind, bodyFn) {
    var w = BW();
    w.put(link.CODE_VER, 4); w.put(kind === 'team' ? 1 : 2, 4);
    bodyFn(w);
    var body = w.bytes(), c = crc16(body);
    return 'DV1-' + (kind === 'team' ? 'T' : 'G') + '-' + b32enc(body.concat([c >> 8, c & 0xFF]));
  }
  link.isLinkCode = function (text) { return /^\s*DV\d+-[A-Z]/i.test(String(text || '')); };

  link.teamCode = function (team) {
    team = (team || (CB.state && CB.state.team) || []).slice(0, 3);
    if (!team.length) throw new Error('no team');
    var tr = link.trainer();
    return encode('team', function (w) {
      w.str(tr.name, 10, true); w.str(tr.tag, 4, true);
      w.put(team.length, 2); team.forEach(function (m) { packMon(w, m, m.ot ? otOf(m) : ''); });
    });
  };

  link.parse = function (text) {
    var s = String(text == null ? '' : text).replace(/\s+/g, '').toUpperCase();
    var m = /^DV(\d+)-([A-Z])-?([0-9A-Z]+)$/.exec(s);
    if (!m) return err('notDatavore');
    if (+m[1] > link.CODE_VER) return err('newer');
    var kindL = m[2], kind = kindL === 'T' ? 'team' : kindL === 'G' ? 'gift' : null;
    if (!kind) return err('notDatavore');
    var bytes = b32dec(m[3]);
    if (!bytes || bytes.length < 6) return err('damaged');
    var body = bytes.slice(0, -2), c = (bytes[bytes.length - 2] << 8) | bytes[bytes.length - 1];
    if (crc16(body) !== c) return err('damaged');
    try {
      var r = BR(body);
      if (r.get(4) > link.CODE_VER) return err('newer');
      var k = r.get(4);
      if ((k === 1 ? 'team' : k === 2 ? 'gift' : '') !== kind) return err('damaged');
      var code = 'DV1-' + kindL + '-' + b32enc(bytes);
      if (kind === 'team') {
        var tr = { name: cleanName(r.str(true)), tag: r.str(true) }, n = r.get(2), team = [];
        if (n < 1) return err('damaged');
        for (var i = 0; i < n; i++) team.push(unpackMon(r));
        return { ok: true, kind: 'team', code: code, trainer: tr, team: team };
      }
      var id = ''; for (var j = 0; j < 6; j++) id += ('0' + r.get(8).toString(16)).slice(-2);
      var from = { name: cleanName(r.str(true)), tag: r.str(true) }, mon = unpackMon(r);
      if (!mon.ot) mon.ot = from;
      return { ok: true, kind: 'gift', code: code, giftId: id, trainer: from, mon: mon };
    } catch (e) { return err('damaged'); }
  };
  link.qr = function (code) { return CB.qr.encode(String(code).toUpperCase()); };

  // ---------------- gifts ----------------
  link.makeGift = function (m) {
    var st = CB.state;
    if (!m) return err('noBeast');
    var f = CB.game && CB.game.find(m);
    if (f && f.where === 'team' && st.team.length === 1) return err('lastBeast');
    var tr = link.trainer();
    var code = encode('gift', function (w) {
      for (var i = 0; i < 6; i++) w.put(Math.floor(Math.random() * 256), 8);
      w.str(tr.name, 10, true); w.str(tr.tag, 4, true);
      packMon(w, m, otOf(m, tr));
    });
    if (f) st[f.where].splice(f.i, 1);
    var l = link.state();
    l.sent.unshift({ code: code, sp: m.sp, name: CB.mon.name(m), at: Date.now() }); if (l.sent.length > 20) l.sent.length = 20;
    save();
    return { ok: true, code: code };
  };
  link.redeemGift = function (text) {
    var p = text && typeof text === 'object' && text.kind ? text : link.parse(text);
    if (!p.ok) return p;
    if (p.kind !== 'gift') return err('notDatavore');
    var l = link.state();
    if (l.redeemed[p.giftId]) return err('redeemed');
    var m = p.mon;
    if (CB.game.find(m.uid)) m.uid = CB.mon.newUid();
    var k = CB.game.keep(m);
    if (!k.ok) return err('boxFull');
    l.redeemed[p.giftId] = Date.now();
    save();
    return { ok: true, mon: m, where: k.where, from: p.trainer };
  };

  // ---------------- ghosts ----------------
  link.ghosts = function () { return link.state().ghosts.slice(); };
  link.forgetGhost = function (code) { var l = link.state(); l.ghosts = l.ghosts.filter(function (g) { return g.code !== code; }); };
  function rememberGhost(p) {
    var l = link.state();
    l.ghosts = l.ghosts.filter(function (g) { return g.code !== p.code; });
    l.ghosts.unshift({ code: p.code, name: p.trainer.name, tag: p.trainer.tag, species: p.team.map(function (m) { return m.sp; }),
      lvls: p.team.map(function (m) { return m.lvl; }), savedAt: Date.now() });
    if (l.ghosts.length > 10) l.ghosts.length = 10;
  }
  link.ghostBattle = function (codeOrParsed, team, opts) {
    var p = typeof codeOrParsed === 'string' ? link.parse(codeOrParsed) : codeOrParsed;
    if (!p || !p.ok) throw new Error((p && p.msg) || 'bad code');
    if (p.kind !== 'team') throw new Error(link.MESSAGES.notDatavore);
    rememberGhost(p);
    var foes = p.team.map(function (m, i) { var c = JSON.parse(JSON.stringify(m)); c.uid = 'ghost' + i + '-' + c.uid; c.hp = c.stats.hp; return c; });
    opts = opts || {};
    return CB.battle.start(team || CB.state.team, foes, { wild: false, canCapture: false, ghost: true, ai: opts.ai == null ? 2 : opts.ai,
      trainer: 'the ghost of ' + p.trainer.name.toLowerCase(), seed: opts.seed });
  };

  // ---------------- tiny emitter ----------------
  function Emitter() { this._h = {}; }
  Emitter.prototype.on = function (e, f) { (this._h[e] = this._h[e] || []).push(f); return this; };
  Emitter.prototype.off = function (e, f) { this._h[e] = (this._h[e] || []).filter(function (x) { return x !== f; }); return this; };
  Emitter.prototype.emit = function (e, a) { (this._h[e] || []).slice().forEach(function (f) { try { f(a); } catch (x) { if (root.console) console.error(x); } }); };

  // ================================================================================================
  // SESSION: one link between two players over any transport {send(obj), close()}.
  // Incoming objects go to session.receive(obj); a dead transport calls session.transportClosed().
  //   session: {role:'host'|'guest', code, state:'connecting'|'waiting'|'connected'|'closed', peer:{name,tag}, rtt, unstable}
  //   events: 'ready' {code} (host: code registered, show it) · 'connected' {peer} · 'unstable' · 'stable'
  //           'disconnected' {reason, msg} · 'error' {why, msg} · 'battleInvite' {from} · 'battleDeclined'
  //           'battle' (LiveBattle) · 'trade' (Trade, after every change)
  //   methods: inviteBattle(team?) · acceptBattle(team?) · declineBattle() · trade (Trade) · close()
  // ================================================================================================
  function Session(role, opts) {
    Emitter.call(this);
    this.role = role; this.opts = opts || {}; this.state = 'connecting'; this.peer = null; this.code = null;
    this.lastRx = Date.now(); this.unstable = false; this.conn = null; this.timers = [];
    this.trade = new Trade(this);
    this.battle = null; this.pendingInvite = null; this.myInviteTeam = null;
  }
  Session.prototype = Object.create(Emitter.prototype);
  link.Session = Session;
  var S = Session.prototype;
  S.attach = function (conn) {
    this.conn = conn;
    this.lastRx = Date.now();
    var tr = link.trainer();
    this.send('hello', { proto: link.PROTO, game: 'DATAVORE', name: tr.name, tag: tr.tag });
    var self = this, cfg = link.config;
    this.every(cfg.heartbeatMs, function () {
      if (self.state === 'closed') return;
      self.send('ping', { at: Date.now() });
      var gap = Date.now() - self.lastRx;
      if (gap > cfg.dropMs) self.drop('timeout');
      else if (gap > cfg.unstableMs && !self.unstable) { self.unstable = true; self.emit('unstable', { gap: gap }); }
    });
  };
  S.every = function (ms, fn) { var id = setInterval(fn, ms); this.timers.push(id); return id; };
  S.send = function (t, data) {
    if (!this.conn || this.state === 'closed') return false;
    var msg = { v: link.PROTO, t: t };
    for (var k in data) msg[k] = data[k];
    try { this.conn.send(msg); return true; } catch (e) { return false; }
  };
  S.receive = function (msg) {
    if (!msg || typeof msg !== 'object' || this.state === 'closed') return;
    this.lastRx = Date.now();
    if (this.unstable) { this.unstable = false; this.emit('stable', {}); }
    var t = String(msg.t || '');
    if (t === 'hello') {
      if (msg.game !== 'DATAVORE') { this.fail('notDatavore'); return; }
      if (Math.floor(msg.proto) !== link.PROTO) { this.send('bye', { why: 'version' }); this.fail('version'); return; }
      this.peer = { name: cleanName(msg.name), tag: String(msg.tag || '').slice(0, 4) };
      this.state = 'connected';
      this.emit('connected', { peer: this.peer });
      return;
    }
    if (t === 'ping') { this.send('pong', { at: msg.at }); return; }
    if (t === 'pong') { this.rtt = Date.now() - msg.at; return; }
    if (t === 'bye') { this.drop(msg.why === 'version' || msg.why === 'busy' ? msg.why : 'peerLeft'); return; }
    if (t.indexOf('battle.') === 0) { this.onBattleMsg(msg); return; }
    if (t.indexOf('trade.') === 0) { this.trade.onMsg(msg); return; }
    this.emit('message', msg);
  };
  S.transportClosed = function () {   // the data channel died: wait out dropMs (forfeit time), then disconnect
    if (this.state === 'closed' || !this.conn) return;
    this.conn = null;
    if (!this.unstable) { this.unstable = true; this.emit('unstable', { closed: true }); }
    var self = this, wait = Math.max(0, link.config.dropMs - (Date.now() - this.lastRx));
    this.timers.push(setTimeout(function () { if (self.state !== 'closed') self.drop('peerLeft'); }, wait));
  };
  S.fail = function (why) { if (this.state === 'closed') return; this.emit('error', err(why)); this.close(why); };
  S.drop = function (reason) {
    if (this.state === 'closed') return;
    if (this.battle && this.battle.battle.state !== 'over') this.battle.peerGone();
    this.trade.peerGone();
    this.close(reason);
  };
  S.close = function (reason) {
    if (this.state === 'closed') return;
    if (reason == null) {
      this.send('bye', { why: 'left' });
      if (this.battle && this.battle.battle.state !== 'over') this.battle.forfeitLocal();
    }
    this.state = 'closed';
    this.timers.forEach(function (id) { clearInterval(id); clearTimeout(id); });
    this.timers = [];
    var conn = this.conn, pj = this.peerjs;
    this.conn = null;
    setTimeout(function () { try { if (conn && conn.close) conn.close(); } catch (e) { } try { if (pj) pj.destroy(); } catch (e) { } }, 300);   // let 'bye' out first
    this.emit('disconnected', { reason: reason || 'left', msg: reason ? (link.MESSAGES[reason] || reason) : 'link closed' });
  };

  // ---- battle handshake: the inviter becomes side 0 ----
  function snapshot(team) {
    return (team || CB.state.team).slice(0, 3).map(function (m) { var c = JSON.parse(JSON.stringify(m)); c.origUid = m.uid; return c; });
  }
  S.inviteBattle = function (team) {
    if (this.state !== 'connected') return err('peerLeft');
    if (this.battle && this.battle.battle.state !== 'over') return err('busy');
    this.myInviteTeam = snapshot(team);
    this.send('battle.invite', { from: link.trainer() });
    return { ok: true };
  };
  S.acceptBattle = function (team) {
    if (!this.pendingInvite) return { ok: false, why: 'noInvite', msg: 'no battle invite' };
    this.pendingInvite = null;
    this.send('battle.accept', { team: snapshot(team), trainer: link.trainer() });
    return { ok: true };
  };
  S.declineBattle = function () { this.pendingInvite = null; this.send('battle.decline', {}); };
  S.onBattleMsg = function (msg) {
    if (msg.t === 'battle.invite') { this.pendingInvite = msg.from || this.peer; this.emit('battleInvite', { from: this.pendingInvite }); return; }
    if (msg.t === 'battle.decline') { this.myInviteTeam = null; this.emit('battleDeclined', {}); return; }
    if (msg.t === 'battle.accept') {
      if (!this.myInviteTeam) return;
      var start = { seed: Math.floor(Math.random() * 4294967296) >>> 0, teams: [this.myInviteTeam, msg.team],
        names: [link.trainer().name, cleanName((msg.trainer || this.peer || {}).name)] };
      this.myInviteTeam = null;
      this.send('battle.start', start);
      this.startBattle(start, 0);
      return;
    }
    if (msg.t === 'battle.start') { this.startBattle(msg, 1); return; }
    if (this.battle) this.battle.onMsg(msg);
  };
  S.startBattle = function (start, mySide) {
    var teams = start.teams.map(function (t, sd) {
      return t.slice(0, 3).map(function (m, i) {
        var c = JSON.parse(JSON.stringify(m));
        c.origUid = m.origUid || m.uid;
        c.uid = 'L' + sd + i;
        CB.mon.calc(c);
        c.hp = c.stats.hp;   // link battles start at full health and never touch your saved beasts' hp
        delete c.wild;
        return c;
      });
    });
    var b = CB.battle.start(teams[0], teams[1], { live: true, wild: false, canCapture: false, seed: start.seed, names: start.names });
    this.battle = new LiveBattle(this, b, mySide);
    this.emit('battle', this.battle);
    this.battle.begin();
  };

  // ================================================================================================
  // LIVE BATTLE (lockstep). Both peers run the same CB.battle (side 0 = the inviter). Each step both lock a choice; a
  // choice message carries the hash of the state BEFORE that step, so any divergence is caught → 'desync' → draw.
  //   lb: {mySide, battle, state:'choose'|'waiting'|'over', step, deadline (ms epoch, auto-pick after config.turnMs)}
  //   lb.options() → like battle.options() for MY side (+ waiting, deadline). lb.mine()/theirs() → active Monsters
  //   lb.mineTeam()/theirTeam() · lb.choose({move:i}|{switch:i}) → {ok, waiting} | {ok:false, error} · lb.forfeit()
  //   lb.reward() → events (xp + scrap to your real beasts; call once after 'end')
  //   events: 'events' [battle events, MY perspective: side 0 = me] · 'waiting' · 'timeout' {action} · 'desync' · 'end' (end event)
  // ================================================================================================
  function LiveBattle(session, battle, mySide) {
    Emitter.call(this);
    this.session = session; this.battle = battle; this.mySide = mySide; this.step = 0;
    this.myAction = null; this.peerChoices = {}; this.state = 'choose'; this.deadline = 0; this.timer = null; this.rewarded = false;
  }
  LiveBattle.prototype = Object.create(Emitter.prototype);
  link.LiveBattle = LiveBattle;
  var L = LiveBattle.prototype;
  L.mineTeam = function () { return this.battle.sides[this.mySide].team; };
  L.theirTeam = function () { return this.battle.sides[1 - this.mySide].team; };
  L.mine = function () { return this.battle.active(this.mySide); };
  L.theirs = function () { return this.battle.active(1 - this.mySide); };
  L.view = function (e) {
    var me = this.mySide, c = {};
    for (var k in e) c[k] = e[k];
    if (me === 1) {
      if (typeof c.side === 'number' && c.side >= 0) c.side = 1 - c.side;
      if (typeof c.target === 'number') c.target = 1 - c.target;
      if (typeof c.forfeitSide === 'number' && c.forfeitSide >= 0) c.forfeitSide = 1 - c.forfeitSide;
      if (c.t === 'end') c.result = c.result === 'win' ? 'lose' : c.result === 'lose' ? 'win' : c.result;
    }
    if (c.t === 'end' && c.xpBySide) c.xp = c.xpBySide[me];
    return c;
  };
  L.options = function () {
    var o = this.battle.options(this.mySide);
    o.waiting = this.state === 'waiting'; o.deadline = this.deadline; o.canItem = false; o.canCapture = false; o.runIsForfeit = true;
    return o;
  };
  L.needsMe = function () { return this.battle.state === 'choose' || (this.battle.state === 'needSwitch' && this.battle.need[this.mySide]); };
  L.begin = function () { this.emit('events', this.battle.intro.map(this.view, this)); this.nextStep(); };
  L.nextStep = function () {
    clearTimeout(this.timer);
    if (this.battle.state === 'over') return;
    if (!this.needsMe()) { this.lock({ none: true }); return; }
    this.state = 'choose';
    var self = this, ms = link.config.turnMs;
    this.deadline = Date.now() + ms;
    this.timer = setTimeout(function () { self.autoPick(); }, ms);
  };
  L.autoPick = function () {
    if (this.state !== 'choose' || this.battle.state === 'over') return;
    var o = this.battle.options(this.mySide), a;
    if (this.battle.state === 'needSwitch') a = { switch: o.canSwitch[0] };
    else { var r = o.moves.filter(function (m) { return m.ready; }); a = { move: r.length ? r[0].i : 0 }; }
    this.emit('timeout', { action: a });
    this.choose(a);
  };
  L.choose = function (a) {
    if (this.battle.state === 'over') return { ok: false, error: { why: 'over', text: 'the battle is over' } };
    if (this.state !== 'choose') return { ok: false, error: { why: 'locked', text: 'waiting for your friend' } };
    a = a || {};
    var clean = a.run ? { run: true } : a.switch != null ? { switch: a.switch | 0 } : a.move != null ? { move: a.move | 0 } : a;
    var e = this.battle.validateLive(clean, this.mySide);
    if (e) return { ok: false, error: e };
    this.lock(clean);
    return { ok: true, waiting: this.state === 'waiting' };
  };
  L.forfeit = function () { if (this.state === 'choose') return this.choose({ run: true }); this.pendingForfeit = true; return { ok: true }; };
  L.lock = function (a) {
    clearTimeout(this.timer);
    this.myAction = a; this.state = 'waiting';
    this.session.send('battle.choice', { step: this.step, action: a, hash: this.battle.stateHash() });
    this.emit('waiting', {});
    this.resolve();
  };
  L.onMsg = function (msg) { if (msg.t === 'battle.choice') { this.peerChoices[msg.step] = msg; this.resolve(); } };
  L.resolve = function () {
    var p = this.peerChoices[this.step];
    if (!this.myAction || !p || this.battle.state === 'over') return;
    delete this.peerChoices[this.step];
    if (p.hash !== this.battle.stateHash()) { this.desync(); return; }
    var acts = this.mySide === 0 ? [this.myAction, p.action] : [p.action, this.myAction];
    var ev = this.battle.chooseLive(acts[0], acts[1]);
    if (ev.length && ev[0].t === 'error') { this.desync(); return; }
    this.myAction = null; this.step++;
    this.emit('events', ev.map(this.view, this));
    if (this.battle.state === 'over') { this.finish(); return; }
    if (this.pendingForfeit && this.needsMe()) { this.pendingForfeit = false; this.state = 'choose'; this.choose({ run: true }); return; }
    this.nextStep();
  };
  L.desync = function () {
    clearTimeout(this.timer);
    this.emit('desync', { text: 'signal corrupted' });
    var ev = []; this.battle.state = 'over'; this.battle.finishLive('draw', ev, { desync: true });
    ev[0].text = 'signal corrupted. the battle ends in a draw.';
    this.emit('events', ev.map(this.view, this));
    this.finish();
  };
  function endLocally(lb, loserSide, text) {   // forfeit decided locally (the peer can't take part any more)
    var b = lb.battle, ev = [{ t: 'run', ok: true, forfeit: true, side: loserSide, text: text }];
    clearTimeout(lb.timer);
    b.need = [false, false]; b.state = 'over';
    b.finishLive(loserSide === 0 ? 'lose' : 'win', ev, { forfeit: true, forfeitSide: loserSide, disconnect: true });
    ev[ev.length - 1].text = text;
    b.flush(ev);
    lb.emit('events', ev.map(lb.view, lb));
    lb.finish();
  }
  L.peerGone = function () { if (this.battle.state !== 'over') endLocally(this, 1 - this.mySide, 'your friend dropped off the link. you win by forfeit.'); };
  L.forfeitLocal = function () { if (this.battle.state !== 'over') endLocally(this, this.mySide, 'you left the link. forfeit.'); };
  L.finish = function () {
    clearTimeout(this.timer);
    this.state = 'over';
    this.emit('end', this.view(this.battle.result));
  };
  L.reward = function () {
    if (this.rewarded || !this.battle.result || !CB.state) return [];
    this.rewarded = true;
    var r = this.view(this.battle.result), out = [], st = CB.state, self = this;
    var scrap = r.result === 'win' ? 30 : r.result === 'draw' ? 15 : 10;
    st.player.scrap += scrap;
    out.push({ t: 'scrap', n: scrap, text: '+' + scrap + ' scrap data' });
    var xp = r.xp || 0;
    if (r.result === 'lose') xp = Math.floor(xp / 2);
    this.mineTeam().forEach(function (c) {
      if (!self.battle.seen[c.uid] || xp <= 0) return;
      var real = CB.game && CB.game.find(c.origUid);
      if (!real) return;
      out.push({ t: 'xp', uid: real.mon.uid, n: xp, text: CB.mon.name(real.mon).toLowerCase() + ' absorbs ' + xp + ' xp' });
      out.push.apply(out, CB.mon.gainXp(real.mon, xp));
    });
    if (r.result === 'win') st.stats.wins++; else if (r.result === 'lose') st.stats.losses++;
    save();
    return out;
  };

  // ================================================================================================
  // TRADE (session.trade). States: 'idle' → 'offered' (mine) / 'theirOffer' → 'ready' (both offered) → 'confirmed' (me)
  //   → 'swapping' → 'done' (trade.received = new beast, trade.gave = the one that left; trade.partial = true if the link
  //   dropped mid-swap and you ended up keeping BOTH) | 'cancelled' | 'failed' (trade.error)
  //   trade.offer(m) · withdraw() · confirm() · cancel()   fields: mine, theirs (Monster preview), myConfirm, theirConfirm
  // Swap protocol (never loses a beast; a dropped link can only duplicate one):
  //   1. with both confirmations, each side ADDS the partner's beast (from the offer code it already holds), journals
  //      {txid, giveUid, phase:'received'} in one save, and sends 'trade.got'
  //   2. only when the partner's 'trade.got' arrives (proof they hold our beast) does a side REMOVE its own beast, clear the
  //      journal and save. A side that never sees 'got' keeps both.
  // ================================================================================================
  function Trade(session) { Emitter.call(this); this.session = session; this.reset(); }
  Trade.prototype = Object.create(Emitter.prototype);
  link.Trade = Trade;
  var T = Trade.prototype;
  T.reset = function () {
    this.state = 'idle'; this.mine = null; this.mineCode = null; this.theirs = null; this.theirCode = null;
    this.myConfirm = false; this.theirConfirm = false; this.txid = null; this.received = null; this.gave = null;
    this.theirGotTx = null; this.error = null; this.partial = false;
  };
  T.changed = function () {
    if (['swapping', 'done', 'cancelled', 'failed'].indexOf(this.state) < 0)
      this.state = this.mine && this.theirs ? (this.myConfirm ? 'confirmed' : 'ready') : this.mine ? 'offered' : this.theirs ? 'theirOffer' : 'idle';
    this.session.emit('trade', this);
  };
  function tradeCode(m) {
    var tr = link.trainer();
    return encode('gift', function (w) { for (var i = 0; i < 6; i++) w.put(0, 8); w.str(tr.name, 10, true); w.str(tr.tag, 4, true); packMon(w, m, otOf(m, tr)); });
  }
  function reopen(t) {
    if (t.state === 'cancelled' || t.state === 'failed' || t.state === 'done') {
      var keep = t.state === 'done' ? [null, null, null, null] : [t.mine, t.mineCode, t.theirs, t.theirCode];
      t.reset(); t.mine = keep[0]; t.mineCode = keep[1]; t.theirs = keep[2]; t.theirCode = keep[3];
    }
  }
  T.offer = function (m) {
    if (this.state === 'swapping') return err('busy');
    var st = CB.state, f = m && CB.game.find(m);
    if (!f) return err('noBeast');
    if (f.where === 'team' && st.team.length === 1) return err('lastBeast');
    reopen(this);
    this.mine = f.mon; this.mineCode = tradeCode(f.mon); this.myConfirm = false; this.theirConfirm = false;
    this.session.send('trade.offer', { code: this.mineCode });
    this.changed();
    return { ok: true };
  };
  T.withdraw = function () {
    if (this.state === 'swapping') return err('busy');
    this.mine = null; this.mineCode = null; this.myConfirm = false; this.theirConfirm = false;
    this.session.send('trade.withdraw', {});
    this.changed();
    return { ok: true };
  };
  T.confirm = function () {
    if (!this.mine || !this.theirs || this.state === 'swapping') return err('notReady');
    this.myConfirm = true;
    this.session.send('trade.confirm', { mine: CB.rng.hash(this.mineCode), theirs: CB.rng.hash(this.theirCode) });
    this.changed();
    this.maybeSwap();
    return { ok: true };
  };
  T.cancel = function () {
    if (this.state === 'swapping') return err('busy');
    this.session.send('trade.cancel', {});
    this.reset(); this.state = 'cancelled'; this.changed();
    return { ok: true };
  };
  T.onMsg = function (msg) {
    var t = msg.t;
    if (t === 'trade.offer') {
      if (this.state === 'swapping') return;
      var p = link.parse(msg.code);
      if (!p.ok || p.kind !== 'gift') { this.session.send('trade.cancel', { why: 'damaged' }); return; }
      reopen(this);
      this.theirs = p.mon; this.theirCode = msg.code; this.myConfirm = false; this.theirConfirm = false;
      this.changed(); return;
    }
    if (t === 'trade.withdraw') { if (this.state === 'swapping') return; this.theirs = null; this.theirCode = null; this.myConfirm = false; this.theirConfirm = false; this.changed(); return; }
    if (t === 'trade.cancel') { if (this.state === 'swapping') return; this.reset(); this.state = 'cancelled'; this.changed(); return; }
    if (t === 'trade.confirm') {   // must be about exactly these two offers (no bait-and-switch)
      if (!this.mineCode || !this.theirCode || msg.mine !== CB.rng.hash(this.theirCode) || msg.theirs !== CB.rng.hash(this.mineCode)) return;
      this.theirConfirm = true; this.changed(); this.maybeSwap(); return;
    }
    if (t === 'trade.got') { this.theirGotTx = msg.txid; this.release(); }
  };
  T.maybeSwap = function () {
    if (!this.myConfirm || !this.theirConfirm || this.state === 'swapping') return;
    this.state = 'swapping';
    this.txid = 'tx' + CB.rng.hash([this.mineCode, this.theirCode].sort().join('|')).toString(36);   // same on both sides
    var got = link.parse(this.theirCode).mon;
    if (CB.game.find(got.uid)) got.uid = CB.mon.newUid();
    var k = CB.game.keep(got);
    if (!k.ok) CB.state.box.push(got);   // never drop the incoming beast, even over the box limit
    this.received = got;
    link.state().pendingTrade = { txid: this.txid, giveUid: this.mine.uid, gotUid: got.uid, phase: 'received', at: Date.now() };
    save();
    this.session.send('trade.got', { txid: this.txid });
    this.session.emit('trade', this);
    this.release();
  };
  T.release = function () {   // the partner holds our beast: now ours may leave
    if (this.state !== 'swapping' || this.theirGotTx !== this.txid) return;
    var st = CB.state, f = CB.game.find(this.mine.uid);
    if (f) st[f.where].splice(f.i, 1);
    if (st.team.length === 0 && st.box.length) st.team.push(st.box.shift());
    var l = link.state();
    if (l.pendingTrade && l.pendingTrade.txid === this.txid) l.pendingTrade = null;
    save();
    var got = this.received, gave = this.mine;
    this.reset(); this.state = 'done'; this.received = got; this.gave = gave;
    this.session.send('trade.done', {});
    this.session.emit('trade', this);
  };
  T.peerGone = function () {
    if (this.state !== 'swapping') return;
    var l = link.state(); l.pendingTrade = null; save();   // we keep what we have: theirs (received) AND ours
    var got = this.received, gave = this.mine;
    this.reset(); this.state = 'done'; this.partial = true; this.received = got; this.gave = null; this.kept = gave;
    this.error = err('peerLeft');
    this.session.emit('trade', this);
  };
  // after loading a save: a trade interrupted between 'received' and 'released' keeps both beasts (nothing is ever lost)
  link.recover = function () {
    var l = link.state(), p = l.pendingTrade, out = [];
    if (p) {
      out.push({ t: 'tradeInterrupted', text: 'a trade was interrupted. you kept your beast and got theirs' });
      l.pendingTrade = null;
      save();
    }
    return out;
  };

  // ================================================================================================
  // PeerJS transport. host(): pick a 5-letter LINK CODE, register it on the broker; join(code): connect to it.
  // ================================================================================================
  var CODE_ABC = 'ABCDEFGHJKMNPQRSTVWXYZ';   // no I L O U: easy to read aloud and pick on a wheel
  link.CODE_ALPHABET = CODE_ABC;
  link.newLinkCode = function () { var s = ''; for (var i = 0; i < 5; i++) s += CODE_ABC[Math.floor(Math.random() * CODE_ABC.length)]; return s; };
  link.normaliseCode = function (c) { return String(c || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 5); };
  function peerOpts() {
    var c = link.config;
    return { host: c.host, port: c.port, path: c.path, secure: c.secure, key: c.key, debug: c.debug, config: { iceServers: c.iceServers } };
  }
  function brokerWhy(e) {
    var t = e && e.type;
    if (t === 'peer-unavailable') return 'noSuchCode';
    if (t === 'unavailable-id') return 'busy';
    if (t === 'browser-incompatible') return 'unsupported';
    if (t === 'webrtc') return 'blocked';
    return 'broker';
  }
  function wire(session, conn) {
    conn.on('data', function (d) { try { session.receive(typeof d === 'string' ? JSON.parse(d) : d); } catch (e) { } });
    conn.on('close', function () { session.transportClosed(); });
    conn.on('error', function () { session.transportClosed(); });
    var pc = conn.peerConnection;
    if (pc && pc.addEventListener) pc.addEventListener('iceconnectionstatechange', function () {
      if (pc.iceConnectionState === 'failed') { if (session.state !== 'connected') session.fail('blocked'); else session.transportClosed(); }
    });
    session.attach({ send: function (o) { conn.send(o); }, close: function () { try { conn.close(); } catch (e) { } } });
  }
  link.available = function () { return typeof root.Peer === 'function' && typeof root.RTCPeerConnection !== 'undefined'; };
  link.host = function (opts) {
    opts = opts || {};
    var s = new Session('host', opts);
    if (!link.available()) { setTimeout(function () { s.fail('unsupported'); }, 0); return s; }
    var tries = 0;
    function attempt() {
      var code = opts.code || link.newLinkCode();
      s.code = code;
      var peer = new root.Peer(link.config.prefix + code.toLowerCase(), peerOpts());
      s.peerjs = peer;
      peer.on('open', function () { if (s.state === 'connecting') { s.state = 'waiting'; s.emit('ready', { code: code }); } });
      peer.on('connection', function (conn) {
        if (s.conn || s.state === 'connected' || s.state === 'closed') {
          conn.on('open', function () { conn.send({ v: link.PROTO, t: 'bye', why: 'busy' }); setTimeout(function () { conn.close(); }, 300); });
          return;
        }
        conn.on('open', function () { wire(s, conn); });
      });
      peer.on('disconnected', function () { if (s.state === 'waiting') { try { peer.reconnect(); } catch (e) { } } });
      peer.on('error', function (e) {
        var why = brokerWhy(e);
        if (why === 'busy' && !opts.code && tries++ < 3) { try { peer.destroy(); } catch (x) { } attempt(); return; }
        if (s.state === 'connected') return;   // late broker hiccups don't matter once linked
        s.fail(why);
      });
    }
    attempt();
    return s;
  };
  link.join = function (code, opts) {
    opts = opts || {};
    var s = new Session('guest', opts);
    code = link.normaliseCode(code);
    s.code = code;
    if (!link.available()) { setTimeout(function () { s.fail('unsupported'); }, 0); return s; }
    if (code.length !== 5) { setTimeout(function () { s.fail('noSuchCode'); }, 0); return s; }
    var peer = new root.Peer(link.config.prefix + 'g' + Math.random().toString(36).slice(2, 10), peerOpts());
    s.peerjs = peer;
    var timeout = setTimeout(function () { if (s.state !== 'connected' && s.state !== 'closed') s.fail('noAnswer'); }, link.config.joinTimeoutMs);
    s.timers.push(timeout);
    peer.on('open', function () {
      var conn = peer.connect(link.config.prefix + code.toLowerCase(), { reliable: true, serialization: 'json' });
      conn.on('open', function () { clearTimeout(timeout); wire(s, conn); });
    });
    peer.on('error', function (e) { if (s.state === 'connected') return; clearTimeout(timeout); s.fail(brokerWhy(e)); });
    return s;
  };

  // in-memory pair of sessions (tests / demos): messages go through JSON like the real thing, asynchronously
  link.pair = function (sendA, sendB) {
    var a = new Session('host'), b = new Session('guest');
    var deliver = function (to) { return function (o) { var j = JSON.stringify(o); setTimeout(function () { to.receive(JSON.parse(j)); }, 0); }; };
    a.attach({ send: sendA || deliver(b), close: function () { setTimeout(function () { b.transportClosed(); }, 0); } });
    b.attach({ send: sendB || deliver(a), close: function () { setTimeout(function () { a.transportClosed(); }, 0); } });
    return [a, b];
  };
})(typeof window !== 'undefined' ? window : globalThis);

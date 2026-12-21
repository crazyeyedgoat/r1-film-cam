/* DATAVORE — ui/link.js (owner: GUI)
 * CB.ui.LK: the only place the LINK screens touch CODE's CB.link / CB.qr (DESIGN §9). Every call is guarded; where CODE's module
 * isn't there, ghost/gift codes fall back to a tiny local codec and live link reports "link offline".
 */
(function () {
  'use strict';
  var CB = window.CB = window.CB || {};
  var U = CB.ui = CB.ui || {};
  var LK = U.LK = {};
  function L() { return CB.link || null; }
  function has(fn) { return !!(L() && typeof L()[fn] === 'function'); }
  LK.ready = function () { return !!L(); };
  LK.liveReady = function () { return has('host') && has('join'); };

  // ---------- identity ----------
  LK.me = function () {
    if (has('trainer')) try { var m = L().trainer(); if (m) return m; } catch (e) { }
    var st = U.G.state(), p = st.player;
    if (!p.tag) { var A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', t = ''; for (var i = 0; i < 4; i++) t += A[Math.floor(Math.random() * A.length)]; p.tag = t; U.G.save(); }
    return { name: p.name || 'GOAT', tag: p.tag };
  };
  LK.meText = function () { var m = LK.me(); return (m.name || 'goat').toLowerCase() + ' #' + m.tag; };

  // ---------- QR ----------
  // returns {size, get(x, y)} or null
  LK.qr = function (text) {
    if (!CB.qr) return null;
    try {
      var q = CB.qr.encode ? CB.qr.encode(text) : CB.qr.matrix ? CB.qr.matrix(text) : null;
      if (!q) return null;
      if (q.get) return q;
      var mods = q.modules || q.matrix || q;
      return { size: q.size || mods.length, get: function (x, y) { return !!(mods[y] && mods[y][x]); } };
    } catch (e) { console.warn('[qr]', e.message); return null; }
  };
  // draws the QR in a crisp bone square: integer module size in game px, 4-module quiet zone
  LK.drawQR = function (g, text, cx, y, maxW, o) {
    o = o || {};
    if (CB.art && CB.art.drawQR && CB.qr && CB.qr.encode) {        // ART's framed QR: integer modules, quiet zone, holo frame for gifts
      try {
        if (!LK._qc || LK._qc.text !== text) LK._qc = { text: text, q: CB.qr.encode(text) };
        var box = CB.art.drawQR(g, LK._qc.q, Math.round(cx - maxW / 2), y, maxW, { holo: !!o.holo, t: U.now });
        return box ? box.h : maxW;
      } catch (e) { console.warn('[qr]', e.message); }
    }
    var q = LK.qr(text), C = U.C;
    if (!q) { U.panel(g, cx - maxW / 2, y, maxW, maxW, { border: C.red }); U.text(g, 'qr offline', cx, y + maxW / 2 - 8, { size: 15, align: 'center', color: C.red2 }); return maxW; }
    var n = q.size + 8, m = Math.max(1, Math.floor(maxW / n)), w = n * m, x0 = Math.round(cx - w / 2);
    g.fillStyle = '#e8e2d0'; g.fillRect(x0, y, w, w);
    g.fillStyle = '#030504';
    for (var yy = 0; yy < q.size; yy++) for (var xx = 0; xx < q.size; xx++) if (q.get(xx, yy)) g.fillRect(x0 + (xx + 4) * m, y + (yy + 4) * m, m, m);
    return w;
  };

  // ---------- codes ----------
  function b64(s) { return btoa(unescape(encodeURIComponent(s))).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_'); }
  function unb64(s) { s = s.replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; return decodeURIComponent(escape(atob(s))); }
  function sum(s) { var h = 0; for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return (h % 1296).toString(36).toUpperCase(); }
  function packMon(m) { return [m.sp, m.variant === 'holo' ? 2 : m.variant === 'special' ? 1 : 0, m.lvl, m.nick || '', m.moves]; }
  function unpackMon(a) { var m = CB.mon.create(a[0], { variant: ['normal', 'special', 'holo'][a[1]] || 'normal', level: a[2] }); if (a[3]) m.nick = a[3]; if (a[4] && a[4].length) m.moves = a[4].slice(0, 4); return m; }
  LK.isCode = function (t) { if (has('isLinkCode')) return L().isLinkCode(t); return /^DV1-/i.test(String(t || '').trim()); };
  LK.teamCode = function () {
    if (has('teamCode')) return L().teamCode();
    var me = LK.me(), body = b64(JSON.stringify({ n: me.name, t: me.tag, m: U.G.state().team.map(packMon) }));
    return 'DV1-T' + body + '.' + sum(body);
  };
  LK.giftCode = function (m) {
    if (has('makeGift')) { var r = L().makeGift(m); if (r && !r.ok && !r.why) r.why = r.msg; if (r && !r.ok && r.msg) r.why = r.msg; return r; }
    var cd = U.G.canDissolve(m); if (!cd.ok) return { ok: false, why: cd.why };
    var f = CB.game.find(m); if (f) U.G.state()[f.where].splice(f.i, 1);
    U.G.save();
    var me = LK.me(), body = b64(JSON.stringify({ n: me.name, t: me.tag, id: Date.now().toString(36), m: packMon(m) }));
    return { ok: true, code: 'DV1-G' + body + '.' + sum(body) };
  };
  LK.parse = function (text) {
    text = String(text || '').trim();
    if (has('parse')) {
      try {
        var r = L().parse(text);
        if (r.ok && r.trainer) { r.name = r.trainer.name; r.tag = r.trainer.tag; }
        if (!r.ok) r.why = r.msg || r.why;
        return r;
      } catch (e) { return { ok: false, why: e.message }; }
    }
    var m = /^DV1-([TG])([A-Za-z0-9_-]+)\.([A-Z0-9]+)$/.exec(text);
    if (!m) return { ok: false, why: 'not a datavore code' };
    if (sum(m[2]) !== m[3]) return { ok: false, why: 'checksum failed. typo?' };
    try { var d = JSON.parse(unb64(m[2])); d.ok = true; d.kind = m[1] === 'T' ? 'team' : 'gift'; d.code = text; d.name = d.n; d.tag = d.t; return d; }
    catch (e) { return { ok: false, why: 'damaged code' }; }
  };
  LK.ghostTeam = function (p) {
    if (p.team) return p.team;
    return (p.m || []).map(function (a) { var x = unpackMon(a); x.hp = x.stats.hp; return x; });
  };
  LK.ghosts = function () {
    if (has('ghosts')) return (L().ghosts() || []).map(function (g) { return { name: g.name, tag: g.tag, code: g.code, lvl: (g.lvls || []).reduce(function (a, b) { return Math.max(a, b); }, 0) }; });
    return (U.G.state().flags.ghosts || []);
  };
  LK.saveGhost = function (p) {
    if (has('ghostBattle')) return;            // CODE remembers ghosts when you fight them
    var st = U.G.state(), list = st.flags.ghosts = st.flags.ghosts || [];
    var lvl = (p.m || []).reduce(function (a, x) { return Math.max(a, x[2] || 0); }, 0);
    for (var i = list.length - 1; i >= 0; i--) if (list[i].code === p.code) list.splice(i, 1);
    list.unshift({ name: p.name, tag: p.tag, code: p.code, lvl: lvl, at: Date.now() }); if (list.length > 10) list.length = 10;
    U.G.save();
  };
  LK.redeem = function (p) {
    if (has('redeemGift')) { var r = L().redeemGift(p); if (!r.ok) r.why = r.msg || r.why; return r; }
    var st = U.G.state(), used = st.flags.redeemed = st.flags.redeemed || [];
    var key = (p.t || p.tag) + ':' + p.id;
    if (used.indexOf(key) >= 0) return { ok: false, why: 'already redeemed' };
    used.push(key); U.G.save();
    var mon = unpackMon(p.m); mon.ot = p.name; return { ok: true, mon: mon };
  };
  LK.share = function (text) {
    try { if (CB.platform && CB.platform.share) return Promise.resolve(CB.platform.share(text)); } catch (e) { }
    return Promise.resolve(false);
  };
  LK.canShare = function () { return U.mode() !== 'g1'; };

  // a ghost battle (CODE builds it: arena AI, no capture, remembers the ghost); else a plain battle from the team
  LK.ghostBattle = function (p) { if (has('ghostBattle')) return L().ghostBattle(p); return null; };
  LK.available = function () { return has('available') ? L().available() : false; };

  // ---------- live ----------
  LK.host = function () { return has('host') ? L().host() : null; };
  LK.join = function (code) { return has('join') ? L().join(code) : null; };
  LK.ALPHABET = function () { return (L() && L().CODE_ALPHABET) || 'ABCDEFGHJKMNPQRSTVWXYZ'; };
  // human text for an error object/string from the link layer
  LK.errText = function (e) {
    var k = e && (e.kind || e.type || e.code) || '', t = (e && (e.text || e.message)) || String(e || 'link failed');
    if (/network|ice|nat|peer-unavailable|unavailable|failed/i.test(k + ' ' + t)) return { text: t, hint: true };
    return { text: t, hint: /timeout/i.test(k + t) };
  };
  LK.NET_HINT = 'your network may block direct links. try a ghost battle';
})();

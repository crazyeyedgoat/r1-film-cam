/* CODEBEASTZ — ui/game.js (owner: GUI)
 * CB.ui.G: the only place screens touch the engine (CB.data / CB.mon / CB.scan / CB.game / CB.battle ...).
 * Every call is guarded so a missing or half-built module degrades instead of crashing the UI.
 */
(function () {
  'use strict';
  var CB = window.CB = window.CB || {};
  var U = CB.ui = CB.ui || {};
  var G = U.G = {};
  var OPT_KEY = 'codebeastz:opts';
  function D() { return CB.data || {}; }

  // ---------- state / save ----------
  G.state = function () {
    if (!CB.state) CB.state = (CB.game && CB.game.fresh) ? CB.game.fresh() : { player: { name: 'GOAT', scrap: 0, bag: {}, scannedToday: {} }, team: [], box: [], dex: {}, eggs: [], flags: {}, stats: {} };
    var s = CB.state; s.team = s.team || []; s.box = s.box || []; s.eggs = s.eggs || []; s.flags = s.flags || {}; s.player = s.player || { scrap: 0, bag: {} }; s.player.bag = s.player.bag || {};
    return s;
  };
  G.hasSave = function () {
    try { if (CB.save && CB.save.exists) return CB.save.exists(); return !!localStorage.getItem('codebeastz:save'); } catch (e) { return false; }
  };
  G.load = function () {
    try { if (CB.game && CB.game.load) CB.game.load(); else if (CB.save) CB.state = CB.save.load() || CB.state; } catch (e) { console.error(e); }
    return G.state();
  };
  G.save = function () {
    try { if (CB.game && CB.game.save) return CB.game.save(); if (CB.save) return CB.save.save(CB.state); } catch (e) { console.error(e); }
    return false;
  };
  G.newGame = function () {
    if (CB.game && CB.game.newGame) CB.game.newGame('GOAT'); else CB.state = null;
    G.state(); G.save();
  };
  G.reset = function () { try { CB.save && CB.save.reset(); } catch (e) { } CB.state = null; if (CB.game && CB.game.fresh) CB.state = CB.game.fresh(); };
  G.opts = function () { try { return JSON.parse(localStorage.getItem(OPT_KEY) || '{}'); } catch (e) { return {}; } };
  G.setOpt = function (k, v) { var o = G.opts(); o[k] = v; try { localStorage.setItem(OPT_KEY, JSON.stringify(o)); } catch (e) { } };

  // ---------- data lookups ----------
  G.speciesCount = function () { return (D().SPECIES && D().SPECIES.length) || 100; };
  G.dexSize = function () { return D().DEX_SIZE || G.speciesCount(); };

  // ---------- roster: evolution chains read from CB.data.SPECIES (never from id arithmetic) ----------
  var rosterCache = null;
  function megaTo(s) { var m = s && s.mega; if (m == null || m === false) return null; return typeof m === 'number' ? m : (m.to != null ? m.to : null); }
  function roster() {
    var S = D().SPECIES || [];
    if (rosterCache && rosterCache.n === S.length && rosterCache.S === S) return rosterCache;
    var prev = {}, megaBase = {};
    S.forEach(function (s) {
      if (!s) return;
      if (s.evolve && s.evolve.to != null) prev[s.evolve.to] = s.id;
      var mt = megaTo(s); if (mt != null && mt !== s.id) megaBase[mt] = s.id;
      if (s.megaOf != null) megaBase[s.id] = s.megaOf;
    });
    rosterCache = { S: S, n: S.length, prev: prev, megaBase: megaBase };
    return rosterCache;
  }
  G.isMega = function (id) { var s = G.sp(id); return !!(s.isMega || s.megaOf != null || roster().megaBase[id] != null || s.kind === 'mega'); };
  G.megaBaseOf = function (id) { var r = roster(); return r.megaBase[id] != null ? r.megaBase[id] : (G.sp(id).megaOf != null ? G.sp(id).megaOf : null); };
  G.megaOf = function (id) { var t = megaTo(G.sp(id)); return t != null && t !== id ? t : null; };
  G.isSecret = function (id) { var s = G.sp(id); return !!s.secret || G.isMega(id); };
  // the whole line of a species: {stages:[base..final], mega: id|null}
  G.chain = function (id) {
    var r = roster(), start = G.isMega(id) ? G.megaBaseOf(id) : id, guard = 0;
    if (start == null) start = id;
    while (r.prev[start] != null && guard++ < 6) start = r.prev[start];
    var stages = [start], cur = start; guard = 0;
    while (G.sp(cur).evolve && G.sp(cur).evolve.to != null && guard++ < 6) { cur = G.sp(cur).evolve.to; stages.push(cur); }
    var mega = null;
    for (var i = stages.length - 1; i >= 0 && mega == null; i--) mega = G.megaOf(stages[i]);
    return { stages: stages, mega: mega };
  };
  G.isSingle = function (id) { var s = G.sp(id); if (s.stages != null) return s.stages === 1 && !G.isMega(id); var c = G.chain(id); return c.stages.length === 1 && !G.isMega(id); };
  // what the beast screens say about evolving: {text, color, ready, kind:'ready'|'later'|'final'|'never'|'mega'}
  G.evoStatus = function (m) {
    var C = U.C, sp = G.sp(m.sp);
    if (G.isMega(m.sp)) return { kind: 'mega', text: 'mega form', color: C.red2 };
    var e = G.evolveInfo(m);
    if (e) {
      if (e.ready) return { kind: 'ready', ready: true, text: e.item ? 'needs ' + G.item(e.item).name.toLowerCase() : 'evolve ready', color: C.yellow };
      return { kind: 'later', text: e.at ? 'evolves at lv' + e.at : 'evolves with ' + G.item(e.item).name.toLowerCase(), color: C.g3 };
    }
    if (G.isSingle(m.sp)) return { kind: 'never', text: 'can\'t evolve', color: C.dim };
    return { kind: 'final', text: 'final form', color: C.g3 };
  };
  G.paradeIds = function () {
    var out = []; (D().SPECIES || []).forEach(function (s) { if (s && !G.isSecret(s.id)) out.push(s.id); });
    return out.length ? out : [0];
  };
  // ---------- mega (secret) ----------
  G.MEGA_ITEM = 'mega_shard';
  G.isMegaItem = function (id) { var it = D().ITEMS && D().ITEMS[id]; return id === G.MEGA_ITEM || !!(it && (it.kind === 'mega' || it.mega)); };
  G.canMega = function (m) {
    if (!m) return { ok: false, why: 'pick a beast' };
    if (CB.mon && CB.mon.canMega) {
      var r = CB.mon.canMega(m);
      if (typeof r === 'boolean') r = { ok: r };
      r = r || { ok: false };
      if (!r.ok && !r.why) r.why = G.megaOf(m.sp) == null ? 'nothing happens' : 'not ready';
      return r;
    }
    var to = G.megaOf(m.sp);
    if (to == null) return { ok: false, why: 'nothing happens' };
    var mg = G.sp(m.sp).mega || {};
    if (m.lvl < (mg.at || 45)) return { ok: false, why: 'needs lv' + (mg.at || 45) };
    if ((m.mood || 0) < (mg.mood || 80)) return { ok: false, why: 'its mood is too low' };
    return { ok: true, to: to };
  };
  // perform the mega (uses the shard from the bag) → {ok, from, to, events, why}
  G.doMega = function (m) {
    var r;
    try {
      if (CB.game && CB.game.mega) r = CB.game.mega(m);
      else if (CB.mon && CB.mon.mega) {
        r = CB.mon.mega(m);                       // consumes the MEGA SHARD from CB.state's bag and marks the dex itself
      } else r = { ok: false, why: 'mega offline' };
    } catch (e) { console.error(e); r = { ok: false, why: 'mega failed' }; }
    G.save();
    return r || { ok: false };
  };
  G.sp = function (id) {
    var s = D().SPECIES && D().SPECIES[id];
    if (s) return s;
    return { id: id, name: 'BEAST-' + id, tribe: 0, stage: 0, stages: 1, cls: 'power', rarity: 1, base: { hp: 40, atk: 40, def: 40, spd: 40 }, blurb: 'no data yet.' };
  };
  G.move = function (id) { return (D().MOVES && D().MOVES[id]) || { id: id, name: 'MOVE ' + id, cls: 'power', power: 40, acc: 100, cool: 0 }; };
  G.ability = function (id) { return (D().ABILITIES && D().ABILITIES[id]) || null; };
  G.item = function (id) { return (D().ITEMS && D().ITEMS[id]) || { id: id, name: String(id).toUpperCase(), kind: 'key', desc: '' }; };
  G.tribeName = function (t) { return ['rust', 'rot', 'void'][t] || '?'; };
  G.rarityName = function (r) { return (D().RARITY_NAMES || ['', 'common', 'uncommon', 'rare', 'epic', 'mythic'])[r] || ''; };
  G.mname = function (m) { if (!m) return '???'; return (CB.mon && CB.mon.name) ? CB.mon.name(m) : (m.nick || G.sp(m.sp).name); };
  G.classMult = function (a, d) { return D().classMult ? D().classMult(a, d) : 1; };
  G.iconOr = function (name, fallback) { var L = CB.art && CB.art.ICON_NAMES; return !L || L.indexOf(name) >= 0 ? name : fallback; };
  G.itemIcon = function (it) {
    if (it && G.isMegaItem(it.id)) return G.iconOr('mega', 'glitch');
    if (!it) return 'chip';
    return { food: 'food', potion: 'potion', chip: 'chip', shackle: 'shackle', catalyst: 'breed', key: 'star' }[it.kind] || 'chip';
  };

  // ---------- monsters ----------
  G.asleep = function () { return CB.mon && CB.mon.isAsleep ? CB.mon.isAsleep(Date.now()) : (function () { var h = new Date().getHours(); return h >= 22 || h < 7; })(); };
  G.moodText = function (m) { return CB.mon && CB.mon.moodText ? CB.mon.moodText(m) : 'content'; };
  G.tickAll = function () { try { CB.game && CB.game.tickAll && CB.game.tickAll(); } catch (e) { } };
  G.pet = function (m) {
    var now = Date.now();
    if (!m._petAt || now - m._petAt > 60000) { m.mood = Math.min(100, (m.mood == null ? 50 : m.mood) + 2); m._petAt = now; G.save(); }
  };
  G.xpNext = function (m) { return CB.mon && CB.mon.xpNext ? CB.mon.xpNext(m) : { frac: 0 }; };
  G.evolveInfo = function (m) { return CB.mon && CB.mon.evolveInfo ? CB.mon.evolveInfo(m) : null; };
  G.scrapValue = function (m) { return CB.mon && CB.mon.scrapValue ? CB.mon.scrapValue(m) : 10; };
  G.hatch = function (egg) {
    var m = null;
    try { if (CB.game && CB.game.hatch) m = CB.game.hatch(egg, { force: true }); } catch (e) { console.error(e); }
    if (!m && CB.mon && CB.mon.hatch) m = CB.mon.hatch(egg);
    if (!m && CB.mon && CB.mon.create) m = CB.mon.create(egg.sp, { variant: egg.variant, level: 1, genes: egg.genes });
    G.save();
    return m;
  };
  G.stashEgg = function (egg) {
    var st = G.state();
    if (st.eggs.indexOf(egg) < 0 && !(CB.game && CB.game.findEgg && CB.game.findEgg(egg) >= 0)) st.eggs.push(egg);
    G.save();
  };
  G.readyEggs = function () { return G.state().eggs.filter(function (e) { return !(e.steps > 0); }); };
  G.keep = function (m) { var r = CB.game && CB.game.keep ? CB.game.keep(m) : (G.state().team.push(m), { ok: true, where: 'team' }); G.save(); return r; };
  G.canDissolve = function (m) { return CB.game && CB.game.canDissolve ? CB.game.canDissolve(m) : { ok: true }; };
  G.dissolve = function (m) { var v = CB.game && CB.game.dissolve ? CB.game.dissolve(m) : 0; G.save(); return v; };
  G.dexMark = function (sp, v, kind) { try { CB.dex && CB.dex.mark(sp, v, kind); } catch (e) { } };
  G.dexEntry = function (sp) { return CB.dex && CB.dex.get ? CB.dex.get(sp) : { seen: [0, 0, 0], caught: [0, 0, 0] }; };
  G.dexCounts = function () { var c = CB.dex && CB.dex.count ? CB.dex.count() : { seen: 0, caught: 0 }; if (!c.total) c.total = G.dexSize(); return c; };
  G.all = function () { var s = G.state(); return s.team.concat(s.box); };
  G.breedReady = function () {
    var n = G.all().filter(function (m) { return m.lvl >= 10; }).length;
    return n >= 2;
  };

  // ---------- scanning ----------
  G.checkCode = function (digits, format) {
    if (CB.scan && CB.scan.validate) { var v = CB.scan.validate(digits, format); return { ok: v.ok, why: v.why }; }
    return { ok: true };
  };
  G.scanCode = function (digits, first, format) {
    if (!CB.scan || !CB.scan.decode) return { kind: 'item', item: { id: 'patch_kit', n: 1 }, text: 'engine offline: have a patch kit' };
    return CB.scan.decode(digits, { first: !!first, format: format || undefined });
  };
  // apply a decoded result to the state; returns what the reveal screen shows
  G.applyScan = function (res) {
    var info = { lines: [], enemy: null, egg: null, icon: null };
    var evs = [];
    try { evs = CB.scan && CB.scan.apply ? CB.scan.apply(res) : []; } catch (e) { console.error(e); }
    if (res.cooldown) {
      info.icon = 'glitch'; info.lines = ['code exhausted.', 'it regenerates tomorrow.', 'try another barcode'];
      return info;
    }
    if (res.kind === 'invalid') { info.icon = 'glitch'; info.lines = [res.text || 'unreadable code']; return info; }
    info.lines.push(res.text || '');
    if (res.enemy && res.enemy.length) {
      info.enemy = res.enemy;
      var e = res.enemy[0], sp = G.sp(e.sp);
      info.lines.push('lv' + e.lvl + ' ' + sp.cls + ' / ' + G.tribeName(sp.tribe) + (e.variant !== 'normal' ? ' / ' + e.variant : ''));
      info.canCapture = res.glitch !== 'scrapwire' || true;
      info.battleKind = res.glitch === 'grudge' ? 'grudge' : (res.glitch === 'scrapwire' || sp.mythic || sp.secret) ? 'boss' : res.glitch === 'holo' ? 'holo' : 'wild';
    }
    if (res.egg) {
      info.egg = res.egg;
      info.hatchNow = !(res.egg.steps > 0);
      if (!info.hatchNow) info.lines.push('needs ' + res.egg.steps + ' scans or battles of warmth');
    }
    if (res.item) {
      var it = G.item(res.item.id); info.icon = G.itemIcon(it); info.lines.push(it.desc || '');
      if (G.isMegaItem(res.item.id)) { info.mega = true; info.icon = G.iconOr('mega', 'glitch'); }
    }
    if (res.kind === 'heal') { info.icon = 'heal'; info.lines.push('all hp restored'); }
    if (res.scrap) info.icon = 'scrap';
    if (res.glitch === 'locked') info.icon = 'glitch';
    evs.forEach(function (ev) {
      if (ev.t === 'eggReady') info.lines.push(ev.text);
      if (ev.t === 'scrap' && !res.scrap) info.lines.push(ev.text);
      if (ev.t === 'egg' && ev.egg) info.egg = ev.egg;
    });
    if (res.egg && !evs.some(function (e) { return e.t === 'egg'; }) && !res.first) { info.egg = null; info.icon = 'scrap'; info.hatchNow = false; }
    if (!info.icon && !info.enemy && !info.egg) info.icon = 'glitch';
    G.save();
    return info;
  };

  // ---------- battle helpers ----------
  G.arenaRanks = function () { return (CB.battle && CB.battle.ARENA && CB.battle.ARENA.length) || 10; };
  G.arenaTeam = function (rank) {
    try { if (CB.battle && CB.battle.arenaTeam) return CB.battle.arenaTeam(rank); } catch (e) { console.error(e); }
    if (!CB.mon || !CB.mon.create) return [];
    var lv = 3 + rank * 4, out = [];
    var ids = G.paradeIds();
    for (var i = 0; i < Math.min(3, 1 + (rank >> 1)); i++) out.push(CB.mon.create(ids[(rank * 31 + i * 17) % ids.length], { level: lv }));
    return out;
  };
  G.healCost = function () { var t = G.state().team, c = 0; t.forEach(function (m) { if (m.hp < m.stats.hp) c += 5 + Math.ceil((1 - m.hp / m.stats.hp) * m.lvl * 2); }); return c; };
  G.healTeamPaid = function () {
    var c = G.healCost(), p = G.state().player;
    if (c === 0 || p.scrap < c) return false;
    p.scrap -= c; if (CB.game && CB.game.healTeam) CB.game.healTeam(); else G.state().team.forEach(function (m) { m.hp = m.stats.hp; });
    G.save(); return true;
  };
  G.bag = function (kind) {
    if (CB.game && CB.game.bagList) return CB.game.bagList(kind);
    var b = G.state().player.bag, out = []; for (var k in b) if (b[k] > 0) out.push({ id: k, n: b[k], item: G.item(k) }); return out;
  };
  G.moveDesc = function (mv) {
    var e = mv.effect || {}, out = [];
    if (e.corrode) out.push(Math.round(e.corrode * 100) + '% corrode');
    if (e.stun) out.push(Math.round(e.stun * 100) + '% stun');
    if (e.shield) out.push('shield ' + e.shield + 't');
    if (e.drain) out.push('drains ' + Math.round(e.drain * 100) + '%');
    if (e.heal) out.push('heals ' + Math.round(e.heal * 100) + '%');
    if (e.cleanse) out.push('cleanses');
    if (e.buff) out.push(e.buff.stat + ' +' + e.buff.n);
    if (e.debuff) out.push('foe ' + e.debuff.stat + ' -' + e.debuff.n);
    if (e.hits) out.push('hits ' + e.hits[0] + '-' + e.hits[1] + 'x');
    if (e.first) out.push('strikes first');
    if (e.crit) out.push('high crit');
    if (e.recoil) out.push('recoil');
    return out.length ? out.join(', ') : (mv.power ? 'a plain hit' : 'status move');
  };
  // toast level-up / learn / evolve-ready events from gainXp etc. (outside battle)
  G.levelEvents = function (evs, m) {
    var msgs = [];
    (evs || []).forEach(function (e) {
      if (e.t === 'levelUp') msgs.push('level up! lv' + e.lvl);
      else if (e.t === 'learn') msgs.push((e.full ? 'can learn ' : 'learned ') + G.move(e.move).name.toLowerCase());
      else if (e.t === 'canEvolve') msgs.push('ready to evolve!');
      else if (e.t === 'statUp') msgs.push(e.stat + ' +' + (e.n || 1));
    });
    if (msgs.length) { U.snd.sfx(evs.some(function (e) { return e.t === 'levelUp'; }) ? 'levelUp' : 'statUp'); U.toast(msgs.join(' · '), 2200, C_Y()); }
  };
  function C_Y() { return U.C.yellow; }
  G.useItem = function (id, m) {
    var r = CB.items && CB.items.use ? CB.items.use(id, m) : { ok: false, msg: 'items offline' };
    if (r.ok) G.save();
    return r;
  };
})();

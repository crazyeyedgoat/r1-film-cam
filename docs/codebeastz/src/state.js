/* CODEBEASTZ — src/state.js (owner: CODE)
 * CB.state  — the live game state (plain JSON, saved by CB.save)
 * CB.game   — actions on it (new game, hatch, keep/dissolve, team/box, battle aftermath, shop, evolve, breed, eggs)
 * CB.dex    — dex marks per species/variant
 * CB.items  — use an item outside battle
 * Needs CB.data + CB.mon; uses CB.scan / CB.breed / CB.battle / CB.save when present. No DOM.
 *
 * CB.state = {v, player:{name, scrap, bag:{itemId:n}, scannedToday:{code:'YYYY-MM-DD'}, arenaRank, scans, created},
 *             team:[Monster ≤3], box:[Monster ≤60], dex:{[sp]:{seen:[n,s,h], caught:[n,s,h]}}, eggs:[Egg],
 *             flags:{started, champion, graveyard:[{sp,variant,lvl}]}, stats:{wins,losses,captures,hatched,dissolved,bred}}
 */
(function (root) {
  var CB = root.CB = root.CB || {};
  var game = CB.game = CB.game || {};
  var dex = CB.dex = CB.dex || {};
  var items = CB.items = CB.items || {};
  var D = function () { return CB.data; };
  var VI = { normal: 0, special: 1, holo: 2 };

  game.STATE_VERSION = 3;
  game.START_BAG = { rust_shackle: 3, patch_kit: 2, scrap_snack: 2 };

  game.fresh = function (name) {
    var bag = {}; for (var k in game.START_BAG) bag[k] = game.START_BAG[k];
    return {
      v: game.STATE_VERSION,
      player: { name: name || 'GOAT', scrap: 50, bag: bag, scannedToday: {}, arenaRank: 0, scans: 0, created: Date.now() },
      team: [], box: [], dex: {}, eggs: [],
      flags: { started: false, champion: false, graveyard: [] },
      stats: { wins: 0, losses: 0, captures: 0, hatched: 0, dissolved: 0, bred: 0 },
      link: { tag: '', ghosts: [], redeemed: {}, sent: [], pendingTrade: null }   // LINK (src/link.js fills the tag)
    };
  };
  game.newGame = function (name) { CB.state = game.fresh(name); return CB.state; };
  // load from save (or start fresh); returns the live state
  game.load = function () {
    var s = CB.save && CB.save.load();
    CB.state = s || game.fresh();
    return CB.state;
  };
  game.save = function () { return CB.save ? CB.save.save(CB.state) : false; };
  if (!CB.state) CB.state = game.fresh();

  // ---------------- dex ----------------
  dex.get = function (sp, st) {
    st = st || CB.state;
    return st.dex[sp] || { seen: [0, 0, 0], caught: [0, 0, 0] };
  };
  dex.mark = function (sp, variant, kind, st) {
    st = st || CB.state;
    var e = st.dex[sp] || (st.dex[sp] = { seen: [0, 0, 0], caught: [0, 0, 0] });
    var i = VI[variant] || 0;
    e.seen[i] = 1;
    if (kind === 'caught') e.caught[i] = 1;
    return e;
  };
  dex.isSeen = function (sp) { var e = dex.get(sp); return !!(e.seen[0] || e.seen[1] || e.seen[2]); };
  dex.isCaught = function (sp) { var e = dex.get(sp); return !!(e.caught[0] || e.caught[1] || e.caught[2]); };
  // megas are secret: shown as ??? until you have owned one (any variant)
  dex.isHidden = function (sp) { var S = D().SPECIES[sp]; return !!(S && S.isMega && !dex.isCaught(sp)); };
  dex.count = function () {
    var s = 0, c = 0, n = D().DEX_SIZE, hidden = 0;
    for (var i = 0; i < n; i++) { if (dex.isSeen(i)) s++; if (dex.isCaught(i)) c++; if (dex.isHidden(i)) hidden++; }
    return { seen: s, caught: c, total: n, hidden: hidden };
  };

  // ---------------- finding monsters ----------------
  game.find = function (uidOrMon) {
    var uid = uidOrMon && uidOrMon.uid ? uidOrMon.uid : uidOrMon, st = CB.state, i;
    for (i = 0; i < st.team.length; i++) if (st.team[i].uid === uid) return { where: 'team', i: i, mon: st.team[i] };
    for (i = 0; i < st.box.length; i++) if (st.box[i].uid === uid) return { where: 'box', i: i, mon: st.box[i] };
    return null;
  };
  game.all = function () { return CB.state.team.concat(CB.state.box); };
  game.lead = function () { return CB.state.team[0] || null; };

  // ---------------- first scan / eggs / hatch ----------------
  game.firstScan = function (code) {
    var res = CB.scan.decode(code, { first: true });
    if (res.kind === 'invalid') return res;
    res.events = CB.scan.apply(res);
    return res;
  };
  game.findEgg = function (eggOrUid) {
    var uid = eggOrUid && eggOrUid.uid ? eggOrUid.uid : eggOrUid;
    var eggs = CB.state.eggs || [];
    for (var i = 0; i < eggs.length; i++) if (eggs[i].uid === uid) return i;
    return -1;
  };
  // warm every carried egg by n steps → [{t:'eggReady', uid}]
  game.stepEggs = function (n) {
    var out = [];
    (CB.state.eggs || []).forEach(function (e) {
      if (e.steps > 0) { e.steps = Math.max(0, e.steps - (n || 1)); if (e.steps === 0) out.push({ t: 'eggReady', uid: e.uid, egg: e, text: 'an egg is twitching. it\'s ready to hatch' }); }
    });
    return out;
  };
  game.readyEggs = function () { return (CB.state.eggs || []).filter(function (e) { return e.steps <= 0; }); };
  // hatch(egg|uid, {nick, force}) → Monster (NOT yet kept: call keep() or dissolve()), or null if not ready
  game.hatch = function (eggOrUid, opts) {
    opts = opts || {};
    var i = game.findEgg(eggOrUid), egg;
    if (i < 0) { if (eggOrUid && eggOrUid.sp != null) egg = eggOrUid; else return null; }
    else egg = CB.state.eggs[i];
    if (egg.steps > 0 && !opts.force) return null;
    if (i >= 0) CB.state.eggs.splice(i, 1);
    var m = CB.mon.hatch(egg, opts);
    dex.mark(m.sp, m.variant, 'seen');
    CB.state.stats.hatched++;
    return m;
  };

  // ---------------- keep / dissolve / team / box ----------------
  // keep(m) → {ok, where:'team'|'box', why}. Team if < 3 else box. Marks the dex as caught.
  game.keep = function (m) {
    var st = CB.state, d = D();
    if (game.find(m)) return { ok: true, where: game.find(m).where };
    delete m.wild; delete m.grudge;
    if (st.team.length < d.TEAM_MAX) { st.team.push(m); dex.mark(m.sp, m.variant, 'caught'); return { ok: true, where: 'team' }; }
    if (st.box.length < d.BOX_MAX) { st.box.push(m); dex.mark(m.sp, m.variant, 'caught'); return { ok: true, where: 'box' }; }
    return { ok: false, why: 'box full' };
  };
  game.canDissolve = function (m) {
    var f = game.find(m), st = CB.state;
    if (f && f.where === 'team' && st.team.length === 1 && st.box.length === 0) return { ok: false, why: 'it\'s your last beast' };
    return { ok: true };
  };
  // dissolve(m) → scrap gained (0 if refused). Removes it from team/box if it's there.
  game.dissolve = function (m) {
    var st = CB.state;
    if (!game.canDissolve(m).ok) return 0;
    var f = game.find(m);
    if (f) {
      st[f.where].splice(f.i, 1);
      if (f.where === 'team' && st.team.length === 0 && st.box.length) st.team.push(st.box.shift());
    }
    var v = CB.mon.scrapValue(m);
    st.player.scrap += v;
    st.stats.dissolved++;
    dex.mark(m.sp, m.variant, 'caught');   // you had it, even briefly
    var g = st.flags.graveyard = st.flags.graveyard || [];
    g.push({ sp: m.sp, variant: m.variant, lvl: m.lvl });
    if (g.length > 20) g.shift();
    return v;
  };
  game.toBox = function (m) {
    var st = CB.state, f = game.find(m);
    if (!f || f.where !== 'team') return { ok: false, why: 'not in team' };
    if (st.team.length <= 1) return { ok: false, why: 'team needs one beast' };
    if (st.box.length >= D().BOX_MAX) return { ok: false, why: 'box full' };
    st.box.push(st.team.splice(f.i, 1)[0]);
    return { ok: true };
  };
  game.toTeam = function (m, swapWithIndex) {   // from box into team (swaps out team[swapWithIndex] if full)
    var st = CB.state, f = game.find(m);
    if (!f || f.where !== 'box') return { ok: false, why: 'not in box' };
    if (st.team.length < D().TEAM_MAX) { st.team.push(st.box.splice(f.i, 1)[0]); return { ok: true }; }
    var j = swapWithIndex == null ? st.team.length - 1 : swapWithIndex;
    var out = st.team[j]; st.team[j] = st.box[f.i]; st.box[f.i] = out;
    return { ok: true, swapped: out };
  };
  game.swapTeam = function (i, j) {
    var t = CB.state.team; if (!t[i] || !t[j]) return false;
    var x = t[i]; t[i] = t[j]; t[j] = x; return true;
  };
  game.setLead = function (i) { return game.swapTeam(0, i); };
  game.healTeam = function () { CB.state.team.forEach(function (m) { CB.mon.heal(m); }); };
  game.tickAll = function (now) { game.all().forEach(function (m) { CB.mon.tick(m, now); }); };

  // ---------------- bag ----------------
  game.addItem = function (id, n) { var b = CB.state.player.bag; b[id] = (b[id] || 0) + (n == null ? 1 : n); if (b[id] <= 0) delete b[id]; return b[id] || 0; };
  game.hasItem = function (id) { return (CB.state.player.bag[id] || 0) > 0; };
  game.takeItem = function (id) { if (!game.hasItem(id)) return false; game.addItem(id, -1); return true; };
  game.bagList = function (kind) {   // [{id, n, item}] sorted by kind then name
    var b = CB.state.player.bag, order = ['potion', 'food', 'shackle', 'chip', 'catalyst', 'key'], out = [];
    for (var id in b) { var it = D().ITEMS[id]; if (it && b[id] > 0 && (!kind || it.kind === kind)) out.push({ id: id, n: b[id], item: it }); }
    out.sort(function (a, c) { return order.indexOf(a.item.kind) - order.indexOf(c.item.kind) || (a.item.name < c.item.name ? -1 : 1); });
    return out;
  };
  game.buy = function (id) {
    var it = D().ITEMS[id], p = CB.state.player;
    if (!it || !it.price) return { ok: false, why: 'not for sale' };
    if (p.scrap < it.price) return { ok: false, why: 'need ' + it.price + ' scrap' };
    p.scrap -= it.price; game.addItem(id, 1);
    return { ok: true, scrap: p.scrap };
  };

  // ---------------- evolve / breed wrappers (handle the bag + dex) ----------------
  game.mega = function (m) { return CB.mon.mega(m); };   // = CB.mon.mega (consumes the shard from the bag)
  game.evolve = function (m) {
    var e = CB.mon.evolveInfo(m);
    if (!e) return { ok: false, why: 'final form' };
    if (e.item && !game.hasItem(e.item)) return { ok: false, why: 'needs ' + D().ITEMS[e.item].name.toLowerCase(), item: e.item };
    var r = CB.mon.evolve(m, e.item || undefined);
    if (r.ok) { if (e.item) game.takeItem(e.item); dex.mark(m.sp, m.variant, 'caught'); }
    return r;
  };
  // breed(a, b, catalystId?) → {ok, why, egg, cost}
  game.breed = function (a, b, catalyst) {
    if (!CB.breed) return { ok: false, why: 'no breeding module' };
    var c = CB.breed.canBreed(a, b, catalyst);
    if (!c.ok) return c;
    if (catalyst && !game.hasItem(catalyst)) return { ok: false, why: 'no ' + catalyst };
    var egg = CB.breed.make(a, b, { catalyst: catalyst });
    CB.state.player.scrap -= c.cost;
    if (catalyst) game.takeItem(catalyst);
    CB.state.eggs.push(egg);
    CB.state.stats.bred++;
    a.lastBred = b.lastBred = Date.now();
    return { ok: true, egg: egg, cost: c.cost };
  };

  // ---------------- battle aftermath ----------------
  // afterBattle(battle) → events. Applies xp to the player's participants, loot, arena rank, mood, egg steps, stats.
  // If the battle ended 'captured', the event {t:'captured', mon} carries the monster: call keep() or dissolve() next.
  game.afterBattle = function (b) {
    var st = CB.state, out = [], end = b.result;
    if (!end || b.applied) return out;
    b.applied = true;
    var res = end.result;
    if (res === 'win' || res === 'captured') {
      st.stats.wins++;
      var share = b.participants ? b.participants() : st.team;
      share.forEach(function (m) {
        if (m.hp <= 0) return;
        out.push({ t: 'xp', uid: m.uid, n: end.xp, text: CB.mon.name(m).toLowerCase() + ' absorbs ' + end.xp + ' xp' });
        out.push.apply(out, CB.mon.gainXp(m, end.xp));
        m.mood = Math.min(100, (m.mood || 50) + 6);
        m.wins = (m.wins || 0) + 1;
      });
      // benched teammates get a third
      st.team.forEach(function (m) {
        if (share.indexOf(m) < 0 && m.hp > 0) out.push.apply(out, CB.mon.gainXp(m, Math.floor(end.xp / 3)));
      });
      if (end.loot) {
        if (end.loot.scrap) { st.player.scrap += end.loot.scrap; out.push({ t: 'scrap', n: end.loot.scrap, text: '+' + end.loot.scrap + ' scrap data' }); }
        for (var id in (end.loot.items || {})) { game.addItem(id, end.loot.items[id]); out.push({ t: 'item', id: id, n: end.loot.items[id], text: 'looted ' + D().ITEMS[id].name.toLowerCase() }); }
      }
      if (b.opts.arena != null && b.opts.arena === st.player.arenaRank) {
        st.player.arenaRank++;
        out.push({ t: 'rank', rank: st.player.arenaRank, text: 'arena rank up: ' + st.player.arenaRank });
        if (CB.battle && st.player.arenaRank >= CB.battle.ARENA.length && !st.flags.champion) {
          st.flags.champion = true;
          out.push({ t: 'champion', text: 'you are the arena champion. goat_os has noticed you.' });
        }
      }
      if (res === 'captured' && b.captured) {
        st.stats.captures++;
        dex.mark(b.captured.sp, b.captured.variant, 'seen');
        out.push({ t: 'captured', mon: b.captured, text: CB.mon.name(b.captured).toLowerCase() + ' is shackled' });
      }
    } else if (res === 'lose') {
      st.stats.losses++;
      st.team.forEach(function (m) { m.mood = Math.max(0, (m.mood || 50) - 8); });
      var lost = Math.min(st.player.scrap, Math.floor(st.player.scrap * 0.1));
      if (lost) { st.player.scrap -= lost; out.push({ t: 'scrap', n: -lost, text: 'you drop ' + lost + ' scrap fleeing' }); }
      // knocked out teams limp home with 1 hp each so the game never soft-locks
      st.team.forEach(function (m) { if (m.hp <= 0) m.hp = 1; });
    }
    out.push.apply(out, game.stepEggs(1));
    return out;
  };

  // ---------------- items outside battle ----------------
  // CB.items.use(itemId, monster?) → {ok, msg, events}. Consumes the item on success.
  items.use = function (id, m) {
    var it = D().ITEMS[id], st = CB.state;
    if (!it) return { ok: false, msg: 'unknown item' };
    if (!game.hasItem(id)) return { ok: false, msg: 'you have none' };
    var name = m ? CB.mon.name(m).toLowerCase() : '';
    var r;
    if (it.kind === 'food') {
      if (!m) return { ok: false, msg: 'pick a beast' };
      r = CB.mon.feed(m, id);
    } else if (it.kind === 'potion') {
      if (it.team) {
        var any = false;
        st.team.forEach(function (x) { if (x.hp > 0 && x.hp < x.stats.hp) { CB.mon.heal(x, it.heal); any = true; } });
        r = any ? { ok: true, msg: 'the team is patched up', events: [{ t: 'heal', team: true }] } : { ok: false, msg: 'nobody needs it' };
      } else {
        if (!m) return { ok: false, msg: 'pick a beast' };
        if (it.revive) {
          if (m.hp > 0) return { ok: false, msg: name + ' is still running' };
          m.hp = Math.max(1, Math.round(m.stats.hp * it.revive));
          r = { ok: true, msg: name + ' reboots', events: [{ t: 'heal', uid: m.uid, revive: true }] };
        } else {
          if (m.hp <= 0) return { ok: false, msg: name + ' is offline. needs a revive shard' };
          if (m.hp >= m.stats.hp) return { ok: false, msg: name + ' is at full hp' };
          var n = CB.mon.heal(m, it.heal);
          r = { ok: true, msg: name + ' recovers ' + n + ' hp', events: [{ t: 'heal', uid: m.uid, amount: n }] };
        }
      }
    } else if (it.kind === 'chip') {
      if (!m) return { ok: false, msg: 'pick a beast' };
      if (it.xp) {
        if (m.lvl >= D().MAX_LEVEL) return { ok: false, msg: name + ' is maxed out' };
        r = { ok: true, msg: name + ' absorbs ' + it.xp + ' xp', events: CB.mon.gainXp(m, it.xp) };
      } else {
        var cap = CB.mon.TRAIN_CAP;
        if ((m.train[it.stat] || 0) >= cap) return { ok: false, msg: name + '\'s ' + it.stat + ' is maxed' };
        var before = m.train[it.stat] || 0;
        m.train[it.stat] = Math.min(cap, before + it.pts);
        CB.mon.calc(m);
        r = { ok: true, msg: name + ' ' + it.stat + ' up', events: [{ t: 'statUp', uid: m.uid, stat: it.stat, n: m.train[it.stat] - before }] };
      }
    } else if (it.kind === 'key' && it.mega) {
      if (!m) return { ok: false, msg: 'pick a beast' };
      var mg = CB.mon.mega(m);   // consumes the shard itself
      return { ok: mg.ok, msg: mg.ok ? name + ' breaks its limits!' : mg.why, events: mg.events || [], mega: mg.ok ? mg : null };
    } else if (it.kind === 'key') {
      if (!m) return { ok: false, msg: 'pick a beast' };
      var e = CB.mon.evolveInfo(m);
      if (!e || e.item !== id) return { ok: false, msg: 'nothing happens' };
      if (!e.ready) return { ok: false, msg: name + ' needs lv ' + e.at };
      var ev = CB.mon.evolve(m, id);
      if (ev.ok) dex.mark(m.sp, m.variant, 'caught');
      r = { ok: ev.ok, msg: ev.ok ? name + ' is evolving!' : ev.why, events: ev.events || [] };
    } else if (it.kind === 'shackle') {
      return { ok: false, msg: 'use it in battle on a weakened wild beast' };
    } else if (it.kind === 'catalyst') {
      return { ok: false, msg: 'use it when breeding' };
    }
    if (r && r.ok) game.takeItem(id);
    r = r || { ok: false, msg: 'nothing happens' };
    r.events = r.events || [];
    return r;
  };
})(typeof window !== 'undefined' ? window : globalThis);

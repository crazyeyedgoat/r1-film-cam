/* CODEBEASTZ — src/mon.js (owner: CODE)
 * Monster instances: create, stats, XP/levels, learnsets, evolution, healing, hunger/mood, hatching.
 * Needs CB.data (+ CB.rng for random genes/uids). Pure logic, no DOM.
 *
 * Monster = {uid, sp, variant:'normal'|'special'|'holo', nick, lvl, xp, hp, stats:{hp,atk,def,spd}, genes:{hp,atk,def,spd 0..15},
 *            moves:[moveId ≤4], known:[moveId...], ability:abilityId, abilities:[abilityId...active], mood 0..100, hunger 0..100
 *            (0 = full), train:{hp,atk,def,spd 0..40}, born:ms, from:string, wins, lastTick:ms}
 */
(function (root) {
  var CB = root.CB = root.CB || {};
  var mon = CB.mon = CB.mon || {};
  var D = function () { return CB.data; };

  var uidCounter = 0;
  function newUid() {
    uidCounter = (uidCounter + 1) % 1e6;
    return 'm' + Date.now().toString(36) + Math.floor(Math.random() * 1e9).toString(36) + uidCounter.toString(36);
  }
  mon.newUid = newUid;
  mon.TRAIN_CAP = 40;

  // total XP needed to *reach* level L (L=1 → 0)
  mon.xpFor = function (L) { return L <= 1 ? 0 : Math.floor(0.8 * Math.pow(L, 2.5)); };
  mon.xpNext = function (m) {   // {have, need, frac} progress within the current level
    if (m.lvl >= D().MAX_LEVEL) return { have: 0, need: 0, frac: 1 };
    var a = mon.xpFor(m.lvl), b = mon.xpFor(m.lvl + 1);
    return { have: m.xp - a, need: b - a, frac: Math.max(0, Math.min(1, (m.xp - a) / (b - a))) };
  };
  // how "grown" a form is for rewards: its stage, singles count as 1, megas as 3
  function growth(s) { return s.isMega ? 3 : s.stages === 1 ? Math.max(1, s.rarity - 2) : s.stage; }
  // XP a defeated monster yields
  mon.xpYield = function (m) {
    var s = D().SPECIES[m.sp];
    var y = (15 + 10 * growth(s) + 4 * s.rarity) * m.lvl / 4;
    if (m.variant === 'special') y *= 1.2;
    if (m.variant === 'holo') y *= 1.5;
    return Math.max(1, Math.floor(y));
  };

  mon.calc = function (m) {   // recompute m.stats from base + genes + level + training + variant; keeps damage taken
    var s = D().SPECIES[m.sp], mult = D().VARIANT_MULT[m.variant] || 1, L = m.lvl, g = m.genes, t = m.train || {};
    var old = m.stats ? m.stats.hp : null, oldHp = m.hp;
    var st = {
      hp: Math.floor(((s.base.hp * 2 + g.hp) * L / 50 + L + 10) * mult) + (t.hp || 0) * 2,
      atk: Math.floor(((s.base.atk * 2 + g.atk) * L / 50 + 5) * mult) + (t.atk || 0),
      def: Math.floor(((s.base.def * 2 + g.def) * L / 50 + 5) * mult) + (t.def || 0),
      spd: Math.floor(((s.base.spd * 2 + g.spd) * L / 50 + 5) * mult) + (t.spd || 0)
    };
    m.stats = st;
    if (old == null || oldHp == null) m.hp = st.hp;
    else if (oldHp > 0) m.hp = Math.max(1, Math.min(st.hp, oldHp + (st.hp - old)));
    else m.hp = 0;
    return st;
  };

  function activeAbilities(sp, variant) {
    var S = D().SPECIES[sp], a = S.abilities;
    if (S.isMega) {   // megas: the mega ability always; special adds the base form's signature, holo adds its normal one too
      var base = D().SPECIES[S.megaOf].abilities, out = [a[0]];
      if (variant !== 'normal' && out.indexOf(base[1]) < 0) out.push(base[1]);
      if (variant === 'holo' && out.indexOf(base[0]) < 0) out.push(base[0]);
      return out;
    }
    if (variant === 'holo') return [a[1], a[0]];
    if (variant === 'special') return [a[1]];
    return [a[0]];
  }
  mon.activeAbilities = activeAbilities;

  // moves learnable by level L for species sp, in learn order
  mon.learnableAt = function (sp, L) {
    return D().SPECIES[sp].learn.filter(function (e) { return e[0] <= L; }).map(function (e) { return e[1]; });
  };
  function pickMoves(known) {   // last 4 learned, but guarantee one zero-cooldown attack
    var mv = known.slice(-4);
    var hasBasic = mv.some(function (id) { var x = D().MOVES[id]; return x.cool === 0 && x.power > 0; });
    if (!hasBasic) {
      for (var i = known.length - 1; i >= 0; i--) {
        var x = D().MOVES[known[i]];
        if (x.cool === 0 && x.power > 0 && mv.indexOf(known[i]) < 0) { mv[0] = known[i]; break; }
      }
    }
    return mv;
  }

  mon.randomGenes = function (r) {
    r = r || (CB.rng ? CB.rng() : Math.random);
    var f = function () { return Math.floor(r() * 16); };
    return { hp: f(), atk: f(), def: f(), spd: f() };
  };

  // CB.mon.create(speciesId, {variant, level, genes, from, nick, moves})
  mon.create = function (sp, opts) {
    opts = opts || {};
    var d = D();
    if (!d.SPECIES[sp]) throw new Error('bad species ' + sp);
    var lvl = Math.max(1, Math.min(d.MAX_LEVEL, opts.level | 0 || 1));
    var variant = d.VARIANTS.indexOf(opts.variant) >= 0 ? opts.variant : 'normal';
    var known = mon.learnableAt(sp, lvl);
    if (opts.extraMove != null && known.indexOf(opts.extraMove) < 0) known.push(opts.extraMove);
    var abil = activeAbilities(sp, variant);
    var m = {
      uid: opts.uid || newUid(), sp: sp, variant: variant, nick: opts.nick || '', lvl: lvl, xp: mon.xpFor(lvl),
      hp: null, stats: null, genes: opts.genes || mon.randomGenes(), moves: opts.moves ? opts.moves.slice(0, 4) : pickMoves(known),
      known: known, ability: abil[0], abilities: abil, mood: 70, hunger: 20, train: { hp: 0, atk: 0, def: 0, spd: 0 },
      born: opts.born || Date.now(), from: opts.from || '', wins: 0, lastTick: opts.born || Date.now()
    };
    if (opts.extraMove != null && m.moves.indexOf(opts.extraMove) < 0) {
      if (m.moves.length < 4) m.moves.push(opts.extraMove); else m.moves[m.moves.length - 1] = opts.extraMove;
    }
    mon.calc(m);
    return m;
  };

  mon.species = function (m) { return D().SPECIES[m.sp]; };
  mon.name = function (m) { return (m && (m.nick || (D().SPECIES[m.sp] || {}).name)) || '???'; };
  mon.isFainted = function (m) { return m.hp <= 0; };

  // can it evolve now? → {to, item?, ready:boolean} or null
  mon.evolveInfo = function (m) {
    var e = D().SPECIES[m.sp].evolve;
    if (!e) return null;
    return { to: e.to, at: e.at, item: e.item || null, ready: m.lvl >= e.at };
  };
  mon.canEvolve = function (m, itemId) {
    var e = mon.evolveInfo(m);
    if (!e || !e.ready) return false;
    if (e.item && itemId !== e.item) return false;
    return true;
  };

  // gain XP → events [{t:'levelUp', lvl}, {t:'learn', move, full?}, {t:'canEvolve', to, item?}]
  mon.gainXp = function (m, n) {
    var d = D(), ev = [];
    if (m.lvl >= d.MAX_LEVEL || n <= 0) return ev;
    m.xp += Math.floor(n);
    var evoBefore = mon.evolveInfo(m), wasReady = evoBefore && evoBefore.ready;
    while (m.lvl < d.MAX_LEVEL && m.xp >= mon.xpFor(m.lvl + 1)) {
      m.lvl++;
      mon.calc(m);
      ev.push({ t: 'levelUp', lvl: m.lvl, uid: m.uid });
      d.SPECIES[m.sp].learn.forEach(function (e) {
        if (e[0] === m.lvl) ev.push.apply(ev, learnEvents(m, e[1]));
      });
    }
    if (m.lvl >= d.MAX_LEVEL) m.xp = mon.xpFor(d.MAX_LEVEL);
    var evo = mon.evolveInfo(m);
    if (evo && evo.ready && !wasReady) ev.push({ t: 'canEvolve', to: evo.to, item: evo.item, uid: m.uid });
    return ev;
  };
  function learnEvents(m, moveId) {
    if (m.known.indexOf(moveId) < 0) m.known.push(moveId);
    if (m.moves.indexOf(moveId) >= 0) return [];
    if (m.moves.length < 4) { m.moves.push(moveId); return [{ t: 'learn', move: moveId, uid: m.uid }]; }
    return [{ t: 'learn', move: moveId, full: true, uid: m.uid }];   // UI may call CB.mon.equip(m, moveId, slot)
  }
  // equip a known move into slot 0..3 (or append if <4 moves)
  mon.equip = function (m, moveId, slot) {
    if (m.known.indexOf(moveId) < 0) return false;
    var cur = m.moves.indexOf(moveId);
    if (cur >= 0) { if (slot != null && slot < m.moves.length) { m.moves[cur] = m.moves[slot]; m.moves[slot] = moveId; } return true; }
    if (m.moves.length < 4 && (slot == null || slot >= m.moves.length)) m.moves.push(moveId);
    else m.moves[Math.max(0, Math.min(3, slot | 0))] = moveId;
    return true;
  };
  mon.learn = mon.equip;

  // evolve(m, itemId?) → {ok, from, to, events} ; consumes nothing itself (state.evolve handles the bag)
  mon.evolve = function (m, itemId) {
    var e = mon.evolveInfo(m);
    if (!e) return { ok: false, why: 'final form' };
    if (!e.ready) return { ok: false, why: 'needs lv ' + e.at };
    if (e.item && itemId !== e.item) return { ok: false, why: 'needs ' + (D().ITEMS[e.item] || {}).name, item: e.item };
    var from = m.sp;
    m.sp = e.to;
    var abil = activeAbilities(m.sp, m.variant);
    m.ability = abil[0]; m.abilities = abil;
    mon.calc(m);
    m.hp = m.stats.hp;
    var ev = [{ t: 'evolve', from: from, to: m.sp, uid: m.uid }];
    // learn anything the new form has at or below current level that we never learned
    D().SPECIES[m.sp].learn.forEach(function (le) {
      if (le[0] <= m.lvl && m.known.indexOf(le[1]) < 0) ev.push.apply(ev, learnEvents(m, le[1]));
    });
    return { ok: true, from: from, to: m.sp, events: ev };
  };

  // ---- secret MEGA evolution ----
  // canMega(m, {noItem}) → {ok, why, to}. Needs a mega form, Lv45+, mood ≥ 70 and a MEGA SHARD in CB.state's bag.
  mon.canMega = function (m, opts) {
    opts = opts || {};
    var d = D(), s = m && d.SPECIES[m.sp];
    if (!s) return { ok: false, why: 'no beast' };
    if (s.isMega) return { ok: false, why: 'already beyond its limits' };
    if (s.mega == null) return { ok: false, why: 'nothing happens' };
    if (m.lvl < d.MEGA_LEVEL) return { ok: false, why: 'needs lv ' + d.MEGA_LEVEL, to: s.mega };
    if ((m.mood || 0) < d.MEGA_MOOD) return { ok: false, why: mon.name(m).toLowerCase() + ' doesn\'t trust you enough yet', to: s.mega };
    var bag = CB.state && CB.state.player && CB.state.player.bag;
    if (!opts.noItem && bag && !(bag.mega_shard > 0)) return { ok: false, why: 'needs a mega shard', to: s.mega };
    return { ok: true, to: s.mega };
  };
  // mega(m, {noItem}) → {ok, why?, from, to, events}. Permanent. Consumes a MEGA SHARD from CB.state's bag (if a state exists),
  // keeps the variant, learns + equips the signature move, marks the dex.
  mon.mega = function (m, opts) {
    opts = opts || {};
    var c = mon.canMega(m, opts);
    if (!c.ok) return { ok: false, why: c.why };
    var d = D(), from = m.sp, bag = CB.state && CB.state.player && CB.state.player.bag;
    if (!opts.noItem && bag) { bag.mega_shard--; if (!bag.mega_shard) delete bag.mega_shard; }
    m.sp = c.to;
    var abil = activeAbilities(m.sp, m.variant);
    m.ability = abil[0]; m.abilities = abil;
    mon.calc(m);
    m.hp = m.stats.hp;
    var sig = d.SPECIES[m.sp].signature, ev = [{ t: 'mega', from: from, to: m.sp, uid: m.uid, text: mon.name(m).toLowerCase() + ' breaks its limits', sfx: 'evolve' }];
    if (sig != null && m.known.indexOf(sig) < 0) {
      m.known.push(sig);
      if (m.moves.length < 4) m.moves.push(sig); else m.moves[3] = sig;
      ev.push({ t: 'learn', move: sig, uid: m.uid, signature: true });
    }
    if (CB.dex && CB.state) CB.dex.mark(m.sp, m.variant, 'caught');
    return { ok: true, from: from, to: m.sp, events: ev };
  };

  mon.heal = function (m, frac) {   // frac omitted = full heal (also revives)
    if (frac == null) { m.hp = m.stats.hp; return m.hp; }
    if (m.hp <= 0) return 0;
    var before = m.hp;
    m.hp = Math.min(m.stats.hp, m.hp + Math.max(1, Math.round(m.stats.hp * frac)));
    return m.hp - before;
  };

  // ---- hunger-lite / mood / sleep ----
  mon.HUNGER_PER_HOUR = 4;
  mon.tick = function (m, now) {   // lazily advance hunger/mood by real time
    now = now || Date.now();
    var hrs = Math.max(0, (now - (m.lastTick || now)) / 3600000);
    if (hrs < 0.05) return m;
    m.hunger = Math.min(100, m.hunger + hrs * mon.HUNGER_PER_HOUR);
    if (m.hunger > 70) m.mood = Math.max(0, m.mood - hrs * 3);
    else if (m.hunger < 40) m.mood = Math.min(100, m.mood + hrs * 0.5);
    m.hunger = Math.round(m.hunger * 10) / 10; m.mood = Math.round(m.mood * 10) / 10;
    m.lastTick = now;
    return m;
  };
  mon.feed = function (m, itemId) {
    var it = D().ITEMS[itemId];
    if (!it || it.kind !== 'food') return { ok: false, msg: 'not food' };
    if (m.hunger <= 0 && it.food > 0 && !it.mood) return { ok: false, msg: mon.name(m).toLowerCase() + ' is full' };
    m.hunger = Math.max(0, m.hunger - (it.food || 0));
    m.mood = Math.min(100, m.mood + (it.mood || 0));
    return { ok: true, msg: mon.name(m).toLowerCase() + ' devours the ' + it.name.toLowerCase(), events: [{ t: 'feed', uid: m.uid, item: itemId }] };
  };
  mon.moodText = function (m) {
    if (m.hp <= 0) return 'offline';
    if (m.hunger >= 85) return 'starving';
    if (m.hunger >= 60) return 'hungry';
    if (m.mood >= 80) return 'feral joy';
    if (m.mood >= 55) return 'content';
    if (m.mood >= 30) return 'restless';
    return 'sulking';
  };
  mon.isAsleep = function (now) {   // device-clock night: 22:00-07:00
    var h = new Date(now || Date.now()).getHours();
    return h >= 22 || h < 7;
  };
  // mood modifies battle a touch: 0.95 .. 1.05 damage
  mon.moodMult = function (m) { return 0.95 + 0.1 * Math.max(0, Math.min(100, m.mood == null ? 50 : m.mood)) / 100; };

  // ---- eggs ----
  // Egg = {uid, style:{tribe, pattern 0..7, hue 0..1}, sp, variant, genes, steps, from, extraMove?}
  mon.hatch = function (egg, opts) {
    opts = opts || {};
    var m = mon.create(egg.sp, { variant: egg.variant, level: egg.level || 1, genes: egg.genes, from: egg.from || 'egg', extraMove: egg.extraMove, nick: opts.nick });
    m.mood = 85; m.hunger = 30;
    (egg.extraMoves || []).forEach(function (id) {
      if (id == null || m.known.indexOf(id) >= 0) return;
      m.known.push(id);
      if (m.moves.length < 4) m.moves.push(id);
    });
    return m;
  };
  // a value in scrap data when dissolved
  mon.scrapValue = function (m) {
    var s = D().SPECIES[m.sp];
    var v = 8 + s.rarity * 6 + growth(s) * 8 + Math.floor(m.lvl * 1.5);
    if (m.variant === 'special') v *= 3;
    if (m.variant === 'holo') v *= 8;
    return Math.round(v);
  };
})(typeof window !== 'undefined' ? window : globalThis);

/* CODEBEASTZ — src/battle.js (owner: CODE)
 * Turn-based team-of-3 battles, 1 v 1 active with switching. Engine never touches the DOM: it returns events.
 * Needs CB.data, CB.mon, CB.rng.
 *
 *   var b = CB.battle.start(team, enemyTeam, {wild:true, canCapture:true, arena?:rank, ai?:0..2, seed?, bag?})
 *   b.intro                  → events for the opening (entry abilities etc.)
 *   b.choose(action)         → events[]   action: {move:i} | {switch:i} | {item:id, target?:i} | {capture:true, item?:shackleId} | {run:true}
 *   b.state                  → 'choose' | 'needSwitch' (player must send {switch:i}) | 'over'
 *   b.options()              → what the player can do right now (for menus)
 *   b.active(side)           → active Monster of side 0 (player) / 1 (enemy)
 *   b.result                 → the {t:'end'} event once over; b.captured → Monster when result 'captured'
 *   b.participants()         → player Monsters that were sent out (xp share; see CB.game.afterBattle)
 *   CB.battle.captureChance(target, shackleId?) → 0..1
 *   CB.battle.ARENA, CB.battle.arenaInfo(rank), CB.battle.arenaTeam(rank), CB.battle.startArena(team, rank)
 *
 * Events (every event also carries `text`, a lowercase log line, and often `sfx`, a CB.sfx name):
 *   {t:'turn', n}
 *   {t:'move', side, move, dmg, eff, crit, miss, hits?, phased?, status?, target, hp, maxHp, user}
 *   {t:'status', side, status:'corrode'|'stun'|'shield'|'buff'|'debuff'|'cleanse'|'corrodeTick'|'stunSkip'|'shieldEnd'|'corrodeEnd'|'immune'|'fail'|'decay'|'leech', stat?, n?, dmg?, hp?, maxHp?}
 *   {t:'heal', side, amount, hp, maxHp}      {t:'recoil', side, dmg, hp, maxHp}      {t:'ability', side, ability}
 *   {t:'faint', side, uid}                   {t:'switch', side, i, uid}             {t:'needSwitch', side:0}
 *   {t:'item', side, item, target}           {t:'captureTry', shakes, ok, chance, item}   {t:'run', ok}
 *   {t:'end', result:'win'|'lose'|'run'|'captured', xp, loot:{scrap, items:{id:n}}, forfeit?}
 *   {t:'error', why}                         (invalid action; no turn is used)
 */
(function (root) {
  var CB = root.CB = root.CB || {};
  var battle = CB.battle = CB.battle || {};
  var D = function () { return CB.data; };

  function abilKey(m) { return (m.abilities || [m.ability]).map(function (id) { return (D().ABILITIES[id] || {}).key; }); }
  function has(m, key) { return abilKey(m).indexOf(key) >= 0; }
  battle.has = has;
  function sp(m) { return D().SPECIES[m.sp]; }
  function nm(m) { return CB.mon.name(m).toLowerCase(); }
  function stageMult(n) { return n >= 0 ? 1 + 0.25 * n : 1 / (1 + 0.25 * -n); }
  battle.stageMult = stageMult;

  battle.DECAY_TURN = 25;   // from this turn on both actives take growing damage each turn (no endless stalls)
  battle.CAPTURE_BASE = [0, 0.50, 0.38, 0.27, 0.16, 0.07];
  battle.captureChance = function (target, shackleId, extra) {
    extra = extra || {};
    var s = sp(target), it = shackleId ? D().ITEMS[shackleId] : null;
    if (it && it.mult >= 999) return 1;
    var max = target.stats.hp, hp = Math.max(0, target.hp);
    var hpF = (3 * max - 2 * hp) / (3 * max);
    var p = battle.CAPTURE_BASE[s.rarity] * hpF * (it ? it.mult : 1);
    if (extra.status) p *= 1.3;
    if (target.variant === 'special') p /= 1.3;
    if (target.variant === 'holo') p /= 1.8;
    if (extra.leadLvl != null && target.lvl > extra.leadLvl + 5) p *= 0.8;
    return Math.max(0.02, Math.min(0.97, p));
  };

  // ------------------------------------------------------------------------------------------------
  battle.start = function (team, enemyTeam, opts) {
    opts = opts || {};
    if (opts.wild == null) opts.wild = opts.arena == null;
    if (opts.canCapture == null) opts.canCapture = !!opts.wild;
    var b = new Battle(team, enemyTeam, opts);
    return b;
  };

  function Battle(team, enemyTeam, opts) {
    this.opts = opts;
    this.rng = CB.rng(opts.seed != null ? opts.seed : undefined);
    this.sides = [
      { team: team, active: firstAlive(team), cpu: false },
      { team: enemyTeam, active: firstAlive(enemyTeam), cpu: true }
    ];
    this.turn = 0;
    this.vol = {};
    this.state = 'choose';
    this.result = null;
    this.captured = null;
    this.log = [];
    this.runTries = 0;
    this.lastCpuSwitch = -9;
    this.seen = {};
    var ai = opts.ai;
    if (ai == null) ai = opts.arena != null ? (opts.arena < 3 ? 0 : opts.arena < 7 ? 1 : 2) : 1;
    this.ai = ai;
    var ev = [];
    if (this.sides[0].active < 0) { this.intro = this.finish('lose', ev); return; }
    if (this.sides[1].active < 0) { this.intro = this.finish('win', ev); return; }
    var e0 = this.active(1);
    this.need = [false, false];
    if (opts.live) {
      var nmz = opts.names || ['host', 'guest'];
      ev.push({ t: 'intro', text: nmz[0].toLowerCase() + ' and ' + nmz[1].toLowerCase() + ' link up. battle!', sfx: 'encounter' });
    } else ev.push(opts.wild ? { t: 'intro', text: 'a wild ' + (e0.variant !== 'normal' ? e0.variant + ' ' : '') + nm(e0) + ' blocks the signal', sfx: e0.variant === 'holo' ? 'holoShine' : 'encounter' }
      : { t: 'intro', text: (opts.trainer || 'the challenger') + ' sends out ' + nm(e0), sfx: 'encounter' });
    this.seen[this.active(0).uid] = this.active(0);
    this.enter(0, ev); this.enter(1, ev);
    this.intro = ev;
    this.log.push.apply(this.log, ev);
  }
  function firstAlive(team) { for (var i = 0; i < team.length; i++) if (team[i].hp > 0) return i; return -1; }

  var P = Battle.prototype;
  P.active = function (side) { var s = this.sides[side]; return s.team[s.active]; };
  P.participants = function () { var s = this.seen; return this.sides[0].team.filter(function (m) { return !!s[m.uid]; }); };
  P.v = function (m) {
    return this.vol[m.uid] || (this.vol[m.uid] = { stg: { atk: 0, def: 0, spd: 0 }, corrode: 0, corrodeX: 1, stun: false, shield: 0, cd: {}, fresh: true, attacked: false, sturdy: false });
  };
  P.stat = function (m, s) {
    var v = this.v(m), x = m.stats[s] * stageMult(v.stg[s] || 0);
    if (s === 'spd' && has(m, 'overclocked')) x *= 1.15;
    return Math.max(1, x);
  };
  P.alive = function (side) { return this.sides[side].team.filter(function (m) { return m.hp > 0; }).length; };

  // entry effects for the side's active
  P.enter = function (side, ev) {
    var m = this.active(side), foe = this.active(1 - side), v = this.v(m);
    v.fresh = true; v.stg = { atk: 0, def: 0, spd: 0 };
    if (has(m, 'goat_protocol')) {
      v.stg = { atk: 1, def: 1, spd: 1 };
      ev.push({ t: 'ability', side: side, ability: D().ABIL.goat_protocol, text: nm(m) + ' boots GOAT PROTOCOL. every stat rises', sfx: 'statUp' });
    }
    if (has(m, 'root_access')) {
      v.stg = { atk: 2, def: 2, spd: 2 };
      ev.push({ t: 'ability', side: side, ability: D().ABIL.root_access, text: nm(m) + ' has ROOT ACCESS. every stat surges', sfx: 'statUp' });
    }
    if (foe && foe.hp > 0 && has(m, 'kernel_panic')) {
      ev.push({ t: 'ability', side: side, ability: D().ABIL.kernel_panic, text: nm(m) + ' triggers a KERNEL PANIC', sfx: 'statDown' });
      this.lower(1 - side, 'atk', 1, ev); this.lower(1 - side, 'def', 1, ev); this.lower(1 - side, 'spd', 1, ev);
    }
    if (foe && foe.hp > 0 && has(m, 'intimidate')) {
      ev.push({ t: 'ability', side: side, ability: D().ABIL.intimidate, text: nm(m) + ' snarls. INTIMIDATE', sfx: 'statDown' });
      this.lower(1 - side, 'atk', 1, ev);
    }
  };
  P.lower = function (side, stat, n, ev) {
    var m = this.active(side), v = this.v(m);
    if (has(m, 'nullfield')) { ev.push({ t: 'status', side: side, status: 'immune', text: nm(m) + '\'s NULLFIELD blocks it' }); return; }
    if (v.stg[stat] <= -3) { ev.push({ t: 'status', side: side, status: 'fail', text: nm(m) + '\'s ' + stat + ' can\'t go lower' }); return; }
    v.stg[stat] = Math.max(-3, v.stg[stat] - n);
    ev.push({ t: 'status', side: side, status: 'debuff', stat: stat, n: -n, text: nm(m) + '\'s ' + stat + ' fell', sfx: 'statDown' });
  };
  P.raise = function (side, stat, n, ev) {
    var m = this.active(side), v = this.v(m);
    if (v.stg[stat] >= 3) { ev.push({ t: 'status', side: side, status: 'fail', text: nm(m) + '\'s ' + stat + ' won\'t go higher' }); return; }
    v.stg[stat] = Math.min(3, v.stg[stat] + n);
    ev.push({ t: 'status', side: side, status: 'buff', stat: stat, n: n, text: nm(m) + '\'s ' + stat + ' rose', sfx: 'statUp' });
  };
  P.corrode = function (side, srcM, ev) {
    var m = this.active(side), v = this.v(m);
    if (m.hp <= 0 || v.corrode > 0) return;
    if (has(m, 'rustproof') || has(m, 'goat_protocol') || has(m, 'root_access')) { ev.push({ t: 'status', side: side, status: 'immune', text: nm(m) + ' shrugs off the corrosion' }); return; }
    v.corrode = 4; v.corrodeX = srcM && has(srcM, 'corrosive') ? 2 : 1;
    ev.push({ t: 'status', side: side, status: 'corrode', text: nm(m) + ' is corroding', sfx: 'statDown' });
  };
  P.stun = function (side, ev) {
    var m = this.active(side), v = this.v(m);
    if (m.hp <= 0 || v.stun) return;
    if (has(m, 'iron_will') || has(m, 'goat_protocol') || has(m, 'root_access') || has(m, 'kernel_panic')) { ev.push({ t: 'status', side: side, status: 'immune', text: nm(m) + ' won\'t be stunned' }); return; }
    v.stun = true;
    ev.push({ t: 'status', side: side, status: 'stun', text: nm(m) + ' is stunned', sfx: 'hitTech' });
  };

  // ---------------- options for the UI ----------------
  P.readyMoves = function (m) {
    var v = this.v(m);
    return m.moves.filter(function (id) { return !(v.cd[id] > 0); });
  };
  P.options = function (side) {
    side = side || 0;
    var self = this, me = this.active(side), foe = this.active(1 - side);
    if (this.state === 'over') return { state: 'over' };
    var v = me ? this.v(me) : { cd: {} };
    var moves = (me ? me.moves : []).map(function (id, i) {
      var mv = D().MOVES[id];
      return { i: i, id: id, name: mv.name, cls: mv.cls, power: mv.power, acc: mv.acc, cool: mv.cool, cdLeft: v.cd[id] || 0,
        ready: !(v.cd[id] > 0), eff: mv.power > 0 && foe ? D().classMult(mv.cls, sp(foe).cls) : 1 };
    });
    var sw = [];
    this.sides[side].team.forEach(function (m, i) { if (i !== self.sides[side].active && m.hp > 0) sw.push(i); });
    var cap = !this.opts.live && side === 0 && this.opts.wild && this.opts.canCapture && this.sides[1].team.length === 1;
    return {
      state: this.state, need: this.opts.live ? !!this.need[side] : this.state === 'needSwitch', moves: moves, flail: moves.length > 0 && !moves.some(function (x) { return x.ready; }),
      canSwitch: sw, canCapture: cap && foe && foe.hp < foe.stats.hp, captureLocked: cap && foe && foe.hp >= foe.stats.hp,
      captureChance: cap && foe ? battle.captureChance(foe, null, { status: this.v(foe).stun || this.v(foe).corrode > 0 }) : 0,
      canRun: true, runIsForfeit: !this.opts.wild, canItem: !this.opts.live
    };
  };

  // ---------------- main entry ----------------
  P.choose = function (a, foe) {
    if (this.opts.live) return this.chooseLive(a, foe);
    a = a || {};
    if (a.item != null && !a.capture && D().ITEMS[a.item] && D().ITEMS[a.item].kind === 'shackle') a = { capture: true, item: a.item };
    var ev = [];
    if (this.state === 'over') return [{ t: 'error', why: 'over', text: 'the battle is over' }];
    if (this.state === 'needSwitch') {
      if (a.switch == null) return [{ t: 'error', why: 'needSwitch', text: 'choose your next beast' }];
      var e = this.validSwitch(a.switch);
      if (e) return [e];
      this.doSwitch(0, a.switch, ev);
      this.state = 'choose';
      this.log.push.apply(this.log, ev);
      return ev;
    }
    var err = this.validate(a);
    if (err) return [err];

    this.turn++;
    ev.push({ t: 'turn', n: this.turn, text: '-- turn ' + this.turn + ' --' });
    var me = this.active(0);
    var cpu = this.cpuChoose();
    var acts = [];

    // 1. player non-move actions
    if (a.run) {
      if (!this.opts.wild) { ev.push({ t: 'run', ok: true, forfeit: true, text: 'you pull the plug. forfeit.' }); this.finish('lose', ev, { forfeit: true }); return this.flush(ev); }
      this.runTries++;
      var p = Math.min(0.95, 0.35 + 0.4 * this.stat(me, 'spd') / this.stat(this.active(1), 'spd') + 0.15 * (this.runTries - 1));
      if (this.rng() < p) { ev.push({ t: 'run', ok: true, text: 'you yank the cable and escape', sfx: 'run' }); this.finish('run', ev); return this.flush(ev); }
      ev.push({ t: 'run', ok: false, text: 'can\'t escape! the signal holds you', sfx: 'error' });
    } else if (a.switch != null) {
      this.doSwitch(0, a.switch, ev);
    } else if (a.item != null) {
      this.useItem(0, a.item, a.target, ev);
    } else if (a.capture) {
      if (this.tryCapture(a.item, ev)) return this.flush(ev);
    } else {
      acts.push({ side: 0, move: this.resolveMove(me, a.move) });
    }

    // 2. cpu
    if (cpu.switch != null) this.doSwitch(1, cpu.switch, ev);
    else acts.push({ side: 1, move: cpu.move });

    // 3. moves in order
    var self = this;
    acts.forEach(function (x) {
      var m = self.active(x.side);
      x.m = m;
      var mv = D().MOVES[x.move];
      x.pri = (mv.effect && mv.effect.first ? 2 : 0) + ((self.v(m).fresh && has(m, 'quickboot')) || has(m, 'nine_lives') ? 1 : 0);
      x.spd = self.stat(m, 'spd') * (0.95 + self.rng() * 0.1);
    });
    acts.sort(function (p1, p2) { return (p2.pri - p1.pri) || (p2.spd - p1.spd); });
    for (var i = 0; i < acts.length; i++) {
      var x = acts[i];
      if (this.state === 'over') break;
      if (x.m !== this.active(x.side) || x.m.hp <= 0) continue;   // fainted / replaced
      if (this.active(1 - x.side).hp <= 0) continue;
      this.useMove(x.side, x.move, ev);
      if (this.checkFaints(ev)) break;
    }
    // 4. end of turn
    if (this.state !== 'over') this.endOfTurn(ev);
    return this.flush(ev);
  };
  P.flush = function (ev) { this.log.push.apply(this.log, ev); return ev; };

  P.validSwitch = function (i, side) {
    side = side || 0;
    var t = this.sides[side].team;
    if (!t[i]) return { t: 'error', why: 'noSuchBeast', text: 'no beast in that slot' };
    if (t[i].hp <= 0) return { t: 'error', why: 'fainted', text: nm(t[i]) + ' is offline' };
    if (i === this.sides[side].active) return { t: 'error', why: 'alreadyActive', text: nm(t[i]) + ' is already out' };
    return null;
  };
  P.validate = function (a) {
    var me = this.active(0), foe = this.active(1);
    if (a.move != null) {
      if (me.moves[a.move] == null && a.move !== -1) return { t: 'error', why: 'noSuchMove', text: 'no move in that slot' };
      if (a.move !== -1) {
        var cd = this.v(me).cd[me.moves[a.move]] || 0;
        if (cd > 0 && this.readyMoves(me).length) return { t: 'error', why: 'cooldown', text: D().MOVES[me.moves[a.move]].name.toLowerCase() + ' is overheated (' + cd + ')' };
      }
      return null;
    }
    if (a.switch != null) return this.validSwitch(a.switch);
    if (a.capture) {
      if (!this.opts.wild || !this.opts.canCapture) return { t: 'error', why: 'noCapture', text: 'you can\'t shackle a trainer\'s beast' };
      if (foe.hp >= foe.stats.hp) return { t: 'error', why: 'weakenFirst', text: 'it\'s too strong. weaken it first' };
      if (a.item != null) {
        var it = D().ITEMS[a.item];
        if (!it || it.kind !== 'shackle') return { t: 'error', why: 'notShackle', text: 'that\'s not a shackle' };
        if (!this.bagHas(a.item)) return { t: 'error', why: 'noItem', text: 'you have no ' + it.name.toLowerCase() };
      }
      return null;
    }
    if (a.item != null) {
      var it2 = D().ITEMS[a.item];
      if (!it2) return { t: 'error', why: 'noItem', text: 'unknown item' };
      if (!this.bagHas(a.item)) return { t: 'error', why: 'noItem', text: 'you have no ' + it2.name.toLowerCase() };
      if (it2.kind === 'shackle') return null;   // treated as capture below
      if (it2.kind !== 'potion') return { t: 'error', why: 'notUsable', text: 'can\'t use that in battle' };
      var tgt = this.sides[0].team[a.target == null ? this.sides[0].active : a.target];
      if (!tgt) return { t: 'error', why: 'noTarget', text: 'no target' };
      if (it2.revive && tgt.hp > 0) return { t: 'error', why: 'notFainted', text: nm(tgt) + ' is still running' };
      if (!it2.revive && !it2.team && tgt.hp <= 0) return { t: 'error', why: 'fainted', text: nm(tgt) + ' is offline' };
      if (!it2.revive && !it2.team && tgt.hp >= tgt.stats.hp) return { t: 'error', why: 'fullHp', text: nm(tgt) + ' is at full hp' };
      return null;
    }
    if (a.run) return null;
    return { t: 'error', why: 'badAction', text: 'do something' };
  };
  P.bag = function () { return this.opts.bag || (CB.state && CB.state.player && CB.state.player.bag) || {}; };
  P.bagHas = function (id) { return (this.bag()[id] || 0) > 0; };
  P.bagTake = function (id) { var b = this.bag(); if (b[id] > 0) { b[id]--; if (!b[id]) delete b[id]; } };

  P.resolveMove = function (m, slot) {
    var ready = this.readyMoves(m);
    if (!ready.length) return D().FLAIL;
    var id = m.moves[slot];
    if (id == null || this.v(m).cd[id] > 0) return ready[0];
    return id;
  };

  P.doSwitch = function (side, i, ev) {
    var s = this.sides[side], out = this.active(side);
    if (out && out.hp > 0 && has(out, 'regrowth') && out.hp < out.stats.hp) {
      var h = CB.mon.heal(out, 1 / 3);
      ev.push({ t: 'heal', side: side, amount: h, hp: out.hp, maxHp: out.stats.hp, uid: out.uid, benched: true, text: nm(out) + ' regrows ' + h + ' hp on the bench', sfx: 'heal' });
    }
    if (out) { var vo = this.v(out); vo.stg = { atk: 0, def: 0, spd: 0 }; vo.shield = 0; }
    s.active = i;
    var m = this.active(side);
    if (side === 0 || this.opts.live) this.seen[m.uid] = m;
    var swText = this.opts.live ? (this.opts.names || ['host', 'guest'])[side].toLowerCase() + ' sends out ' + nm(m) : side === 0 ? 'go, ' + nm(m) + '!' : 'the foe sends out ' + nm(m);
    ev.push({ t: 'switch', side: side, i: i, uid: m.uid, text: swText, sfx: 'swap' });
    this.enter(side, ev);
    if (side === 1) this.lastCpuSwitch = this.turn;
  };

  P.useItem = function (side, id, target, ev) {
    var it = D().ITEMS[id];
    if (it.kind === 'shackle') return this.tryCapture(id, ev);
    this.bagTake(id);
    var team = this.sides[side].team;
    if (it.team) {
      team.forEach(function (m) { if (m.hp > 0) CB.mon.heal(m, it.heal); });
      ev.push({ t: 'item', side: side, item: id, text: 'you use ' + it.name.toLowerCase() + '. the team is patched up', sfx: 'heal' });
      return;
    }
    var i = target == null ? this.sides[side].active : target, m = team[i];
    ev.push({ t: 'item', side: side, item: id, target: i, text: 'you use ' + it.name.toLowerCase() + ' on ' + nm(m), sfx: 'item' });
    var before = m.hp;
    if (it.revive) { m.hp = Math.max(1, Math.round(m.stats.hp * it.revive)); this.v(m).fainted = false; }
    else CB.mon.heal(m, it.heal);
    if (it.cleanse) { var v = this.v(m); v.corrode = 0; v.stun = false; }
    ev.push({ t: 'heal', side: side, amount: m.hp - before, hp: m.hp, maxHp: m.stats.hp, uid: m.uid, target: i, text: nm(m) + ' recovers ' + (m.hp - before) + ' hp', sfx: 'heal' });
  };

  P.tryCapture = function (shackleId, ev) {
    var foe = this.active(1), me = this.active(0), vf = this.v(foe);
    if (shackleId) this.bagTake(shackleId);
    var p = battle.captureChance(foe, shackleId, { status: vf.stun || vf.corrode > 0, leadLvl: me.lvl });
    var q = Math.pow(p, 0.25), shakes = 0, ok = true;
    for (var k = 0; k < 4; k++) { if (this.rng() < q) { if (k < 3) shakes++; } else { ok = false; break; } }
    var itName = shackleId ? D().ITEMS[shackleId].name.toLowerCase() : 'your bare code-grab';
    ev.push({ t: 'captureTry', shakes: shakes, ok: ok, chance: Math.round(p * 1000) / 1000, item: shackleId || null,
      text: ok ? nm(foe) + ' is locked in the ' + itName + '!' : nm(foe) + ' breaks free of ' + itName + (shakes >= 2 ? '. so close!' : ''),
      sfx: ok ? 'capture' : 'captureFail' });
    if (ok) {
      this.captured = foe;
      foe.wild = false;
      this.finish('captured', ev);
      return true;
    }
    return false;
  };

  // ---------------- damage ----------------
  P.calcDamage = function (att, def, mv, opt) {
    opt = opt || {};
    var L = att.lvl, A = this.stat(att, 'atk'), Df = this.stat(def, 'def');
    var base = ((2 * L / 5 + 2) * mv.power * A / Df) / 40 + 2;
    var eff = D().classMult(mv.cls, sp(def).cls);
    if (eff < 1 && has(att, 'adaptive')) eff = 0.85;
    var m = eff;
    if (mv.cls === sp(att).cls) m *= 1.2;
    if (has(att, 'amp_' + mv.cls)) m *= 1.2;
    if (has(att, 'glass_cannon')) m *= 1.25;
    if (has(att, 'bear_trap')) m *= 1.2;
    if (has(def, 'glass_cannon')) m *= 1.15;
    if (has(def, 'thick_plate')) m *= 0.85;
    if (has(def, mv.cls + '_ward')) m *= 0.75;
    if (has(att, 'feral') && att.hp < att.stats.hp / 3) m *= 1.5;
    if (has(att, 'cold_boot') && !this.v(att).attacked) m *= 1.5;
    var side = this.sides[0].team.indexOf(att) >= 0 ? 0 : 1;
    if (has(att, 'last_stand') && this.alive(side) === 1) m *= 1.3;
    if (this.v(def).shield > 0) m *= 0.5;
    if (side === 0 || this.opts.live) m *= CB.mon.moodMult(att);
    var rnd = opt.avg ? 0.925 : 0.85 + this.rng() * 0.15;
    var crit = !!opt.crit;
    return { dmg: Math.max(1, Math.floor(base * m * rnd * (crit ? 1.5 : 1))), eff: eff };
  };

  P.useMove = function (side, moveId, ev) {
    var att = this.active(side), def = this.active(1 - side), va = this.v(att), vd = this.v(def);
    var mv = D().MOVES[moveId], fx = mv.effect || {}, self = this;
    va.fresh = false;
    if (va.stun) {
      va.stun = false;
      ev.push({ t: 'status', side: side, status: 'stunSkip', text: nm(att) + ' is stunned and can\'t move' });
      return;
    }
    if (mv.cool > 0) va.cd[moveId] = mv.cool + 1;
    var base = { t: 'move', side: side, user: att.uid, move: moveId, moveName: mv.name, target: 1 - side, dmg: 0, eff: 1, crit: false, miss: false };
    var targetsFoe = mv.power > 0 || fx.corrode || fx.stun || fx.debuff;
    // accuracy
    if (targetsFoe && !has(att, 'bear_trap') && this.rng() * 100 >= mv.acc) {
      base.miss = true; base.hp = def.hp; base.maxHp = def.stats.hp;
      base.text = nm(att) + ' uses ' + mv.name.toLowerCase() + '... it misses'; base.sfx = 'miss';
      ev.push(base); return;
    }
    if (mv.power > 0 && (has(def, 'ghost_step') || has(def, 'nine_lives')) && this.rng() < (has(def, 'nine_lives') ? 0.25 : 0.12)) {
      base.miss = true; base.phased = true; base.hp = def.hp; base.maxHp = def.stats.hp;
      base.text = nm(att) + ' uses ' + mv.name.toLowerCase() + '. ' + nm(def) + ' phases through it'; base.sfx = 'miss';
      ev.push(base); return;
    }
    var dealt = 0;
    if (mv.power > 0) {
      va.attacked = true;
      var hits = 1;
      if (fx.hits) hits = has(att, 'swarm') ? fx.hits[1] : this.rng.range(fx.hits[0], fx.hits[1]);
      var critP = (1 / 16 + (fx.crit || 0)) * (has(att, 'crit_eye') ? 2 : 1);
      var anyCrit = false, eff = 1, n = 0;
      for (var h = 0; h < hits && def.hp > 0; h++) {
        var crit = this.rng() < critP;
        var r = this.calcDamage(att, def, mv, { crit: crit });
        eff = r.eff; anyCrit = anyCrit || crit;
        var d = r.dmg;
        if (d >= def.hp && def.hp === def.stats.hp && has(def, 'sturdy_core') && !vd.sturdy) {
          d = def.hp - 1; vd.sturdy = true;
          ev.push({ t: 'ability', side: 1 - side, ability: D().ABIL.sturdy_core, text: nm(def) + '\'s STURDY CORE holds at 1 hp' });
        }
        if (d >= def.hp && has(def, 'reanimate') && !vd.reanimated) {
          vd.reanimated = true; dealt += d; n++;
          def.hp = Math.max(1, Math.ceil(def.stats.hp * 0.5));
          ev.push({ t: 'ability', side: 1 - side, ability: D().ABIL.reanimate, text: nm(def) + ' REANIMATES at half hp', sfx: 'heal' });
          break;
        }
        d = Math.min(d, def.hp);
        def.hp -= d; dealt += d; n++;
      }
      base.dmg = dealt; base.eff = eff; base.crit = anyCrit; base.hp = def.hp; base.maxHp = def.stats.hp;
      if (hits > 1) base.hits = n;
      var effTxt = eff > 1 ? ' it\'s brutal!' : eff < 1 ? ' it barely scratches.' : '';
      base.text = nm(att) + ' uses ' + mv.name.toLowerCase() + (n > 1 ? ' x' + n : '') + ' for ' + dealt + (anyCrit ? '. CRITICAL!' : '.') + effTxt;
      base.sfx = anyCrit ? 'crit' : ('hit' + mv.cls.charAt(0).toUpperCase() + mv.cls.slice(1));
      ev.push(base);
      // drain / vampiric
      var drain = (fx.drain || 0) * (has(att, 'vampiric') ? 2 : 1) + (has(att, 'vampiric') && !fx.drain ? 0.15 : 0);
      if (drain > 0 && att.hp > 0 && att.hp < att.stats.hp) {
        var hd = Math.max(1, Math.round(dealt * drain)), before = att.hp;
        att.hp = Math.min(att.stats.hp, att.hp + hd);
        ev.push({ t: 'heal', side: side, amount: att.hp - before, hp: att.hp, maxHp: att.stats.hp, uid: att.uid, text: nm(att) + ' drains ' + (att.hp - before) + ' hp', sfx: 'heal' });
      }
      if (fx.recoil && att.hp > 0) {
        var rc = Math.max(1, Math.round(dealt * fx.recoil));
        att.hp = Math.max(0, att.hp - rc);
        ev.push({ t: 'recoil', side: side, dmg: rc, hp: att.hp, maxHp: att.stats.hp, uid: att.uid, text: nm(att) + ' takes ' + rc + ' recoil' });
      }
      // defender on-hit abilities
      if (def.hp > 0 && att.hp > 0) {
        if (has(def, 'static_skin') && this.rng() < 0.2) { ev.push({ t: 'ability', side: 1 - side, ability: D().ABIL.static_skin, text: nm(def) + '\'s STATIC SKIN arcs' }); this.stun(side, ev); }
        if (has(def, 'toxic_blood') && this.rng() < 0.25) { ev.push({ t: 'ability', side: 1 - side, ability: D().ABIL.toxic_blood, text: nm(def) + '\'s TOXIC BLOOD splashes' }); this.corrode(side, def, ev); }
        if (has(def, 'berserk') && this.rng() < 0.3 && vd.stg.atk < 3) { ev.push({ t: 'ability', side: 1 - side, ability: D().ABIL.berserk, text: nm(def) + ' goes BERSERK' }); this.raise(1 - side, 'atk', 1, ev); }
      }
      if (def.hp <= 0 && att.hp > 0 && has(att, 'scavenger')) {
        var sh = CB.mon.heal(att, 0.25);
        if (sh > 0) ev.push({ t: 'heal', side: side, amount: sh, hp: att.hp, maxHp: att.stats.hp, uid: att.uid, ability: D().ABIL.scavenger, text: nm(att) + ' SCAVENGES ' + sh + ' hp', sfx: 'heal' });
      }
    } else {
      base.status = true; base.hp = def.hp; base.maxHp = def.stats.hp;
      base.text = nm(att) + ' uses ' + mv.name.toLowerCase();
      base.sfx = 'select';
      ev.push(base);
    }
    // secondary effects (only on a living target for foe-effects)
    if (def.hp > 0) {
      if (fx.corrode && this.rng() < fx.corrode) this.corrode(1 - side, att, ev);
      if (fx.stun && this.rng() < fx.stun) this.stun(1 - side, ev);
      if (fx.debuff && (fx.debuff.chance == null || this.rng() < fx.debuff.chance)) this.lower(1 - side, fx.debuff.stat, fx.debuff.n, ev);
    }
    if (att.hp > 0) {
      if (fx.buff) this.raise(side, fx.buff.stat, fx.buff.n, ev);
      if (fx.shield) { va.shield = fx.shield; ev.push({ t: 'status', side: side, status: 'shield', n: fx.shield, text: nm(att) + ' raises a shield', sfx: 'select' }); }
      if (fx.heal) {
        var hb = att.hp; CB.mon.heal(att, fx.heal);
        ev.push({ t: 'heal', side: side, amount: att.hp - hb, hp: att.hp, maxHp: att.stats.hp, uid: att.uid, text: nm(att) + ' restores ' + (att.hp - hb) + ' hp', sfx: 'heal' });
      }
      if (fx.cleanse) {
        va.corrode = 0; va.stun = false;
        ['atk', 'def', 'spd'].forEach(function (s) { if (va.stg[s] < 0) va.stg[s] = 0; });
        ev.push({ t: 'status', side: side, status: 'cleanse', text: nm(att) + ' purges its errors' });
      }
    }
    void self;
  };

  // returns true if the battle ended
  P.checkFaints = function (ev) {
    for (var side = 0; side < 2; side++) {
      var m = this.active(side);
      if (m.hp <= 0 && !this.v(m).fainted) {
        this.v(m).fainted = true;
        ev.push({ t: 'faint', side: side, uid: m.uid, text: nm(m) + (side === 0 ? ' goes offline' : ' dissolves into static'), sfx: 'faint' });
      }
    }
    if (this.opts.live && this.alive(0) === 0 && this.alive(1) === 0) { this.finish('draw', ev); return true; }
    if (this.alive(0) === 0) { this.finish('lose', ev); return true; }
    if (this.alive(1) === 0) { this.finish('win', ev); return true; }
    return false;
  };

  P.endOfTurn = function (ev) {
    var self = this;
    [0, 1].forEach(function (side) {
      var m = self.active(side), v = self.v(m);
      if (m.hp <= 0) return;
      if (v.corrode > 0) {
        var d = Math.min(m.hp, Math.max(1, Math.floor(m.stats.hp / 10) * v.corrodeX));
        m.hp -= d; v.corrode--;
        ev.push({ t: 'status', side: side, status: 'corrodeTick', dmg: d, hp: m.hp, maxHp: m.stats.hp, text: nm(m) + ' corrodes for ' + d, sfx: 'hitPower' });
        if (v.corrode === 0 && m.hp > 0) ev.push({ t: 'status', side: side, status: 'corrodeEnd', text: nm(m) + ' is no longer corroding' });
      }
      var foeM = self.active(1 - side);
      if (m.hp > 0 && has(m, 'root_access') && foeM && foeM.hp > 0) {
        var lk = Math.min(foeM.hp, Math.max(1, Math.floor(foeM.stats.hp / 16)));
        foeM.hp -= lk;
        var hb2 = m.hp; m.hp = Math.min(m.stats.hp, m.hp + lk);
        ev.push({ t: 'status', side: 1 - side, status: 'leech', dmg: lk, hp: foeM.hp, maxHp: foeM.stats.hp, text: nm(m) + ' leeches ' + lk + ' through root access', sfx: 'hitMagic' });
        if (m.hp > hb2) ev.push({ t: 'heal', side: side, amount: m.hp - hb2, hp: m.hp, maxHp: m.stats.hp, uid: m.uid, text: nm(m) + ' absorbs it' });
      }
      if (m.hp > 0 && has(m, 'leech_spores') && m.hp < m.stats.hp) {
        var h = CB.mon.heal(m, 1 / 16);
        ev.push({ t: 'heal', side: side, amount: h, hp: m.hp, maxHp: m.stats.hp, uid: m.uid, text: nm(m) + '\'s spores knit ' + h + ' hp', sfx: 'heal' });
      }
      if (self.turn >= battle.DECAY_TURN && m.hp > 0) {   // anti-stall sudden death: escalating chip damage
        var dd = Math.min(m.hp, Math.max(1, Math.floor(m.stats.hp * (self.turn - battle.DECAY_TURN + 1) / 24)));
        m.hp -= dd;
        ev.push({ t: 'status', side: side, status: 'decay', dmg: dd, hp: m.hp, maxHp: m.stats.hp, text: 'the signal decays. ' + nm(m) + ' loses ' + dd, sfx: 'lowHp' });
      }
      if (v.shield > 0) { v.shield--; if (!v.shield) ev.push({ t: 'status', side: side, status: 'shieldEnd', text: nm(m) + '\'s shield fades' }); }
      v.fresh = false;
    });
    // cooldowns tick for every monster that has any
    for (var uid in this.vol) { var cd = this.vol[uid].cd; for (var k in cd) if (cd[k] > 0) cd[k]--; }
    if (this.checkFaints(ev)) return;
    // replacements
    if (this.opts.live) {   // both sides are people: each picks its own replacement
      var self2 = this;
      [0, 1].forEach(function (sd) {
        if (self2.active(sd).hp <= 0) { self2.need[sd] = true; ev.push({ t: 'needSwitch', side: sd, text: 'choose the next beast' }); }
      });
      if (this.need[0] || this.need[1]) this.state = 'needSwitch';
      return;
    }
    if (this.active(1).hp <= 0) {
      var nxt = this.cpuReplacement();
      this.doSwitch(1, nxt, ev);
    }
    if (this.active(0).hp <= 0) {
      this.state = 'needSwitch';
      ev.push({ t: 'needSwitch', side: 0, text: 'choose your next beast' });
    }
  };

  P.finish = function (result, ev, extra) {
    this.state = 'over';
    if (this.opts.live) return this.finishLive(result, ev, extra);
    var xp = 0, loot = { scrap: 0, items: {} };
    var enemies = this.sides[1].team;
    if (result === 'win' || result === 'captured') {
      enemies.forEach(function (m) { if (m.hp <= 0 || result === 'captured') xp += CB.mon.xpYield(m); });
      if (result === 'captured') xp = Math.floor(xp * 0.8);
      if (this.opts.arena != null) {
        var info = battle.arenaInfo(this.opts.arena);
        var firstClear = !(CB.state && CB.state.player && CB.state.player.arenaRank > this.opts.arena);
        loot.scrap = firstClear ? info.reward.scrap : Math.floor(info.reward.scrap / 3);
        if (firstClear) loot.items[info.reward.item] = 1;
        xp = Math.floor(xp * 1.5);
      } else if (result === 'win' && this.opts.ghost) {
        var lv = 0; enemies.forEach(function (m) { lv += m.lvl; });
        loot.scrap = 10 + Math.floor(lv / enemies.length);   // ghost battles: xp + scrap only
      } else if (result === 'win') {
        var e0 = enemies[0];
        loot.scrap = 4 + Math.floor(e0.lvl / 2);
        if (this.rng() < 0.35 && CB.scan && CB.scan.pickItem) { var it = CB.scan.pickItem(this.rng); loot.items[it.id] = it.n; }
      }
    }
    var end = { t: 'end', result: result, xp: xp, loot: loot,
      text: result === 'win' ? 'victory. ' + xp + ' xp' : result === 'captured' ? 'captured! ' + xp + ' xp' : result === 'run' ? 'you got away' : 'your team is offline. defeat.',
      sfx: result === 'lose' ? 'defeat' : result === 'run' ? 'run' : 'victory' };
    if (extra) for (var k in extra) end[k] = extra[k];
    this.result = end;
    ev.push(end);
    return ev;
  };

  // ---------------- LIVE (two people, lockstep) ----------------
  // Both peers build the same battle: start(hostTeam, guestTeam, {live:true, seed, names:[host, guest]}), then call
  // chooseLive(hostAction, guestAction) with the same pair of actions each step. Actions: {move:i} | {switch:i} | {run:true}
  // (run = forfeit) | {none:true} (in needSwitch, the side that doesn't need to switch). Items/capture are not allowed.
  P.validateLive = function (a, side) {
    a = a || {};
    if (this.state === 'needSwitch') {
      if (!this.need[side]) return null;                          // anything goes; ignored
      if (a.run) return null;
      if (a.switch == null) return { t: 'error', why: 'needSwitch', side: side, text: 'choose the next beast' };
      return this.validSwitch(a.switch, side);
    }
    if (a.run) return null;
    if (a.switch != null) { var e = this.validSwitch(a.switch, side); if (e) e.side = side; return e; }
    if (a.move != null) {
      var me = this.active(side);
      if (me.moves[a.move] == null && a.move !== -1) return { t: 'error', why: 'noSuchMove', side: side, text: 'no move in that slot' };
      if (a.move !== -1 && (this.v(me).cd[me.moves[a.move]] || 0) > 0 && this.readyMoves(me).length) return { t: 'error', why: 'cooldown', side: side, text: 'that move is overheated' };
      return null;
    }
    if (a.item != null || a.capture) return { t: 'error', why: 'noItemsInLink', side: side, text: 'no items or shackles in a link battle' };
    return { t: 'error', why: 'badAction', side: side, text: 'do something' };
  };
  P.chooseLive = function (a0, a1) {
    a0 = a0 || {}; a1 = a1 || {};
    if (this.state === 'over') return [{ t: 'error', why: 'over', text: 'the battle is over' }];
    var e0 = this.validateLive(a0, 0); if (e0) return [e0];
    var e1 = this.validateLive(a1, 1); if (e1) return [e1];
    var ev = [], names = this.opts.names || ['host', 'guest'];
    if (a0.run || a1.run) {   // forfeit (also how a disconnect / give-up ends a link battle)
      var res = a0.run && a1.run ? 'draw' : a0.run ? 'lose' : 'win';
      ev.push({ t: 'run', ok: true, forfeit: true, side: a0.run ? 0 : 1, text: (a0.run && a1.run ? 'both trainers' : names[a0.run ? 0 : 1].toLowerCase()) + ' pulled the plug. forfeit.' });
      this.finish(res, ev, { forfeit: true, forfeitSide: a0.run && a1.run ? -1 : a0.run ? 0 : 1 });
      return this.flush(ev);
    }
    if (this.state === 'needSwitch') {
      var acts0 = [a0, a1];
      for (var sd = 0; sd < 2; sd++) if (this.need[sd]) { this.doSwitch(sd, acts0[sd].switch, ev); this.need[sd] = false; }
      this.state = 'choose';
      return this.flush(ev);
    }
    this.turn++;
    ev.push({ t: 'turn', n: this.turn, text: '-- turn ' + this.turn + ' --' });
    var acts = [], pair = [a0, a1], self = this;
    for (var s2 = 0; s2 < 2; s2++) {
      if (pair[s2].switch != null) this.doSwitch(s2, pair[s2].switch, ev);
      else acts.push({ side: s2, move: this.resolveMove(this.active(s2), pair[s2].move) });
    }
    acts.forEach(function (x) {
      var m = self.active(x.side);
      x.m = m;
      var mv = D().MOVES[x.move];
      x.pri = (mv.effect && mv.effect.first ? 2 : 0) + ((self.v(m).fresh && has(m, 'quickboot')) || has(m, 'nine_lives') ? 1 : 0);
      x.spd = self.stat(m, 'spd') * (0.95 + self.rng() * 0.1);
    });
    acts.sort(function (p1, p2) { return (p2.pri - p1.pri) || (p2.spd - p1.spd) || (p1.side - p2.side); });
    for (var i = 0; i < acts.length; i++) {
      var x = acts[i];
      if (this.state === 'over') break;
      if (x.m !== this.active(x.side) || x.m.hp <= 0) continue;
      if (this.active(1 - x.side).hp <= 0) continue;
      this.useMove(x.side, x.move, ev);
      if (this.checkFaints(ev)) break;
    }
    if (this.state !== 'over') this.endOfTurn(ev);
    return this.flush(ev);
  };
  // result is from side 0's (the host's) point of view: 'win' | 'lose' | 'draw'
  P.finishLive = function (result, ev, extra) {
    var self = this, xpBySide = [0, 0];
    [0, 1].forEach(function (sd) {
      self.sides[1 - sd].team.forEach(function (m) { if (m.hp <= 0) xpBySide[sd] += CB.mon.xpYield(m); });
    });
    var end = { t: 'end', live: true, result: result, xp: xpBySide[0], xpBySide: xpBySide, loot: { scrap: 0, items: {} },
      text: result === 'draw' ? 'the link goes quiet. a draw.' : (this.opts.names || ['host', 'guest'])[result === 'win' ? 0 : 1].toLowerCase() + ' wins the link battle',
      sfx: result === 'draw' ? 'back' : 'victory' };
    if (extra) for (var k in extra) end[k] = extra[k];
    this.result = end;
    ev.push(end);
    return ev;
  };
  // a hash of everything that matters, for lockstep desync checks
  P.stateHash = function () {
    var vol = this.vol, keys = Object.keys(vol).sort();
    var snap = [this.turn, this.state, this.rng.state(), this.need,
      this.sides.map(function (sd) { return [sd.active, sd.team.map(function (m) { return [m.uid, m.hp]; })]; }),
      keys.map(function (k) { var v = vol[k]; return [k, v.stg, v.corrode, v.stun, v.shield, v.cd]; })];
    return CB.rng.hash(JSON.stringify(snap));
  };

  // ---------------- CPU AI ----------------
  P.estimate = function (att, def, mv) {
    if (mv.power <= 0) return 0;
    var r = this.calcDamage(att, def, mv, { avg: true });
    var fx = mv.effect || {}, hits = fx.hits ? (has(att, 'swarm') ? fx.hits[1] : (fx.hits[0] + fx.hits[1]) / 2) : 1;
    return r.dmg * hits;
  };
  P.scoreMove = function (side, id) {
    var me = this.active(side), foe = this.active(1 - side), mv = D().MOVES[id], fx = mv.effect || {};
    var vm = this.v(me), vf = this.v(foe), hpF = me.hp / me.stats.hp;
    var s = 0;
    if (mv.power > 0) {
      var exp = this.estimate(me, foe, mv);
      var hitP = mv.acc / 100;
      if (exp >= foe.hp) s = 1000 + mv.acc + (fx.first ? 60 : 0) - mv.cool * 5;
      else s = (exp * hitP) / foe.stats.hp * 100;
      if (fx.corrode && !vf.corrode && !has(foe, 'rustproof')) s += fx.corrode * 15;
      if (fx.stun && !has(foe, 'iron_will')) s += fx.stun * 20;
      if (fx.drain && hpF < 0.7) s += fx.drain * 20;
      if (fx.recoil && hpF < 0.35) s -= 25;
      if (fx.first && foe.hp <= exp * 1.2) s += 30;
    } else {
      if (fx.heal) s = hpF < 0.45 ? 70 : hpF < 0.7 ? 15 : -10;
      if (fx.shield) s = vm.shield ? -10 : hpF < 0.6 ? 35 : 8;
      if (fx.buff) s = vm.stg[fx.buff.stat] >= 2 ? -10 : (hpF > 0.6 ? 32 - vm.stg[fx.buff.stat] * 12 : 6);
      if (fx.buff && fx.buff.stat === 'spd' && this.stat(me, 'spd') > this.stat(foe, 'spd')) s -= 20;
      if (fx.debuff) s = (vf.stg[fx.debuff.stat] <= -2 || has(foe, 'nullfield')) ? -10 : 22 - this.turn;
      if (fx.corrode) s = (vf.corrode || has(foe, 'rustproof') || has(foe, 'goat_protocol')) ? -10 : 38;
      if (fx.cleanse && (vm.corrode || vm.stg.atk < 0 || vm.stg.def < 0)) s += 40;
    }
    return s;
  };
  P.cpuChoose = function () {
    var me = this.active(1), foe = this.active(0), self = this;
    var ready = this.readyMoves(me);
    if (!ready.length) return { move: D().FLAIL };
    var scored = ready.map(function (id) { return { id: id, s: self.scoreMove(1, id) }; });
    scored.sort(function (a, b) { return b.s - a.s; });
    var best = scored[0];
    // trainer switching (not wild): bad matchup and a better bench option
    if (!this.opts.wild && this.ai >= 1 && best.s < 1000 && this.turn - this.lastCpuSwitch >= 3) {
      var foeCls = sp(foe).cls, myCls = sp(me).cls;
      if (D().classMult(foeCls, myCls) > 1) {
        var team = this.sides[1].team, pick = -1;
        for (var i = 0; i < team.length; i++) {
          if (i === this.sides[1].active || team[i].hp <= team[i].stats.hp * 0.4) continue;
          var c = sp(team[i]).cls;
          if (D().classMult(c, foeCls) > 1 || D().classMult(foeCls, c) < 1) { pick = i; break; }
        }
        if (pick >= 0 && this.rng() < (this.ai >= 2 ? 0.8 : 0.45)) return { switch: pick };
      }
    }
    if (best.s >= 1000 || this.ai >= 2) return { move: best.id };
    if (this.ai === 1 && this.rng() < 0.75) return { move: best.id };
    // weighted among positive options
    var pos = scored.filter(function (x) { return x.s > 0; });
    if (!pos.length) return { move: best.id };
    return { move: this.rng.weighted(pos, function (x) { return x.s; }).id };
  };
  P.cpuReplacement = function () {
    var team = this.sides[1].team, foe = this.active(0), best = -1, bs = -1e9, self = this;
    team.forEach(function (m, i) {
      if (m.hp <= 0) return;
      var s = m.hp / m.stats.hp * 10 + (self.ai >= 1 ? 10 * (D().classMult(sp(m).cls, sp(foe).cls) - D().classMult(sp(foe).cls, sp(m).cls)) : 0);
      if (s > bs) { bs = s; best = i; }
    });
    return best;
  };

  // ------------------------------------------------------------------------------------------------
  // ARENA ladder
  // ------------------------------------------------------------------------------------------------
  battle.ARENA = [
    { name: 'GUTTER KID', title: 'sleeps under the overpass', lvl: 4, size: 1, tribe: null, item: 'patch_kit' },
    { name: 'RUST MONK', title: 'prays to dead engines', lvl: 7, size: 2, tribe: 0, item: 'rust_shackle' },
    { name: 'SPORE WITCH', title: 'grows things in the dark', lvl: 10, size: 2, tribe: 1, item: 'synth_meat' },
    { name: 'NULL CHOIR', title: 'sings in dead air', lvl: 14, size: 2, tribe: 2, item: 'chrome_shackle' },
    { name: 'CHROME JACKAL', title: 'street racer, no brakes', lvl: 18, size: 3, tribe: null, item: 'med_injector' },
    { name: 'BILE BARON', title: 'owns the sewers', lvl: 22, size: 3, tribe: 1, item: 'atk_chip' },
    { name: 'STATIC NUN', title: 'her prayers are white noise', lvl: 26, size: 3, tribe: 2, item: 'xp_chip' },
    { name: 'SCRAPYARD KING', title: 'crowned in hubcaps', lvl: 31, size: 3, tribe: 0, item: 'full_reboot' },
    { name: 'THE SURGEON', title: 'stitches beasts together', lvl: 37, size: 3, tribe: null, item: 'black_ice_shackle' },
    { name: 'SYSADMIN', title: 'root of the arena. the final boss', lvl: 44, size: 3, tribe: null, item: 'prism_catalyst', boss: true }
  ];
  battle.arenaInfo = function (rank) {
    var a = battle.ARENA[Math.max(0, Math.min(battle.ARENA.length - 1, rank))];
    return { rank: rank, name: a.name, title: a.title, lvl: a.lvl, size: a.size, boss: !!a.boss, tribe: a.tribe,
      reward: { scrap: 20 + 15 * rank, item: a.item } };
  };
  battle.arenaTeam = function (rank) {
    var a = battle.ARENA[Math.max(0, Math.min(battle.ARENA.length - 1, rank))];
    var r = CB.rng('arena:' + rank), d = D(), out = [], usedCls = {};
    // the forms a beast of each line would have at this level (no megas / secret / mythic in the arena)
    var pool = d.scanPool().filter(function (s) {
      if (a.tribe != null && s.tribe !== a.tribe) return false;
      if (!d.allowedAt(s.id, a.lvl)) return false;
      return !s.evolve || s.evolve.item || s.evolve.at > a.lvl + 2;
    });
    for (var i = 0; i < a.size; i++) {
      var s = r.weighted(pool, function (x) {
        var w = 1 + Math.max(0, x.rarity - 1) * rank * 0.25;     // later trainers favour rarer beasts
        if (usedCls[x.cls]) w *= 0.3;                             // mixed classes
        if (out.some(function (m) { return d.SPECIES[m.sp].lineId === x.lineId; })) w = 0;
        return w;
      });
      usedCls[s.cls] = 1;
      var lvl = Math.min(d.MAX_LEVEL, a.lvl + (i === a.size - 1 ? 2 : 0) + r.range(-1, 1));
      var variant = a.boss && i === a.size - 1 ? 'holo' : (rank >= 6 && i === 0 ? 'special' : 'normal');
      var g = { hp: r.range(4, 15), atk: r.range(4, 15), def: r.range(4, 15), spd: r.range(4, 15) };
      var m = CB.mon.create(s.id, { level: lvl, variant: variant, genes: g, from: 'arena:' + rank });
      m.train = { hp: rank * 2, atk: rank * 2, def: rank * 2, spd: rank * 2 };
      CB.mon.calc(m); m.hp = m.stats.hp;
      out.push(m);
    }
    return out;
  };
  battle.startArena = function (team, rank, opts) {
    opts = opts || {};
    opts.wild = false; opts.canCapture = false; opts.arena = rank; opts.trainer = battle.arenaInfo(rank).name.toLowerCase();
    return battle.start(team, battle.arenaTeam(rank), opts);
  };
  battle.startWild = function (team, enemy, opts) {
    opts = opts || {};
    opts.wild = true; if (opts.canCapture == null) opts.canCapture = true;
    return battle.start(team, Array.isArray(enemy) ? enemy : [enemy], opts);
  };
})(typeof window !== 'undefined' ? window : globalThis);

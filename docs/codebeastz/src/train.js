/* CODEBEASTZ — src/train.js (owner: CODE)
 * Training mini-games. The engine describes the game (spec) and scores the input; the UI renders and times it.
 *
 *   CB.train.run(stat, monster?) → spec   stat: 'atk'|'def'|'spd'|'hp'
 *   CB.train.score(spec, input)  → 0..1   (helper so every screen scores the same way; see per-type input below)
 *   CB.train.canTrain(m)         → {ok, why}
 *   CB.train.apply(m, stat, score 0..1 (or 0..100)) → {ok, why?, gain, perfect, xp, events:[{t:'statUp',stat,n,uid}, {t:'trainPerfect'}, levelUp/learn...]}
 *
 * Spec types (all times in ms; positions are 0..1 across the bar):
 *  'timing' (atk "STRIKE"): a cursor sweeps back and forth across a bar, one full sweep (0→1) per `period`. Press when it is
 *      inside the zone. `rounds` presses, round k uses zones[k] = {c (centre), w (width)}.  input: [cursorPosAtPress, ...]
 *  'hold'   (def "BRACE"): hold the button; a meter fills 0→1 over `fill`. Release inside [lo, hi] = zones[k]. Overfill (=1) = fail.
 *      input: [meterAtRelease, ...]
 *  'mash'   (spd "RUSH"): spin the wheel / press as fast as you can for `duration`. target = count for a perfect score.
 *      input: count
 *  'track'  (hp "ENDURE"): a zone drifts along the bar (position = zoneAt(spec, t)); keep the cursor (moved by the wheel,
 *      `step` per wheel tick) inside it for `duration`.  input: fraction of time inside (0..1)
 */
(function (root) {
  var CB = root.CB = root.CB || {};
  var train = CB.train = CB.train || {};
  var D = function () { return CB.data; };
  train.HUNGER_COST = 12;

  train.run = function (stat, m) {
    var lvl = m ? m.lvl : 5;
    var diff = Math.max(0, Math.min(1, (lvl - 1) / 49));          // 0 at lv1 → 1 at lv50
    var r = CB.rng();
    var base = { stat: stat, difficulty: Math.round(diff * 100) / 100, seed: r.state() };
    if (stat === 'atk') {
      var zones = [];
      for (var i = 0; i < 5; i++) zones.push({ c: Math.round((0.2 + r() * 0.6) * 100) / 100, w: Math.round((0.2 - diff * 0.08 - i * 0.012) * 1000) / 1000 });
      return extend(base, { type: 'timing', title: 'STRIKE', desc: 'press when the cursor is in the red zone', rounds: 5, period: Math.round(1100 - diff * 450), zones: zones, duration: 15000 });
    }
    if (stat === 'def') {
      var hz = [];
      for (var j = 0; j < 3; j++) { var lo = 0.55 + r() * 0.25, w = 0.16 - diff * 0.06; hz.push({ lo: Math.round(lo * 100) / 100, hi: Math.round(Math.min(0.97, lo + w) * 100) / 100 }); }
      return extend(base, { type: 'hold', title: 'BRACE', desc: 'hold, and let go inside the band', rounds: 3, fill: Math.round(1700 - diff * 600), zones: hz, duration: 12000 });
    }
    if (stat === 'spd') {
      return extend(base, { type: 'mash', title: 'RUSH', desc: 'spin the wheel as fast as you can', duration: 5000, target: Math.round(36 + diff * 20) });
    }
    if (stat === 'hp') {
      return extend(base, { type: 'track', title: 'ENDURE', desc: 'keep the cursor inside the zone', duration: 7000, width: Math.round((0.28 - diff * 0.1) * 100) / 100,
        speed: Math.round((0.18 + diff * 0.17) * 100) / 100, step: 0.05, wobble: [r() * 6.28, r() * 6.28] });
    }
    throw new Error('unknown stat ' + stat);
  };
  function extend(a, b) { for (var k in b) a[k] = b[k]; return a; }

  // where the 'track' zone centre is at time t (ms)
  train.zoneAt = function (spec, t) {
    var s = t / 1000 * spec.speed * 6.28;
    var c = 0.5 + 0.3 * Math.sin(s + spec.wobble[0]) + 0.1 * Math.sin(s * 2.3 + spec.wobble[1]);
    return Math.max(spec.width / 2, Math.min(1 - spec.width / 2, c));
  };
  // cursor position on a 'timing' bar at time t (ping-pong)
  train.cursorAt = function (spec, t) {
    var p = (t % (spec.period * 2)) / spec.period;
    return p <= 1 ? p : 2 - p;
  };

  train.score = function (spec, input) {
    var s = 0;
    if (spec.type === 'timing') {
      var arr = input || [];
      spec.zones.forEach(function (z, k) {
        var x = arr[k]; if (x == null) return;
        var d = Math.abs(x - z.c), half = z.w / 2;
        if (d <= half) s += 1 - 0.4 * (d / half);              // inside: 0.6..1 (dead centre = 1)
        else if (d <= half * 1.6) s += 0.25;                    // near miss
      });
      return clamp(s / spec.zones.length);
    }
    if (spec.type === 'hold') {
      var a2 = input || [];
      spec.zones.forEach(function (z, k) {
        var x = a2[k]; if (x == null || x >= 1) return;
        if (x >= z.lo && x <= z.hi) s += 1;
        else if (x >= z.lo - 0.06 && x <= z.hi + 0.06) s += 0.4;
      });
      return clamp(s / spec.zones.length);
    }
    if (spec.type === 'mash') return clamp((+input || 0) / spec.target);
    if (spec.type === 'track') return clamp(Math.pow(clamp(+input || 0), 1.2));
    return 0;
  };
  function clamp(x) { return Math.max(0, Math.min(1, x)); }

  train.canTrain = function (m) {
    if (!m) return { ok: false, why: 'pick a beast' };
    if (m.hp <= 0) return { ok: false, why: CB.mon.name(m).toLowerCase() + ' is offline' };
    if (m.hunger >= 90) return { ok: false, why: CB.mon.name(m).toLowerCase() + ' is too hungry to train' };
    var t = m.train || {}, cap = CB.mon.TRAIN_CAP;
    if (D().STATS.every(function (s) { return (t[s] || 0) >= cap; })) return { ok: false, why: 'fully trained' };
    return { ok: true };
  };

  train.apply = function (m, stat, score) {
    var c = train.canTrain(m);
    if (!c.ok) return { ok: false, why: c.why, gain: 0, events: [] };
    if (D().STATS.indexOf(stat) < 0) return { ok: false, why: 'unknown stat', gain: 0, events: [] };
    score = +score || 0;
    if (score > 1) score = score / 100;
    score = clamp(score);
    m.train = m.train || { hp: 0, atk: 0, def: 0, spd: 0 };
    var cap = CB.mon.TRAIN_CAP, before = m.train[stat] || 0;
    var gain = score >= 0.9 ? 3 : score >= 0.6 ? 2 : score >= 0.3 ? 1 : 0;
    gain = Math.min(gain, cap - before);
    m.train[stat] = before + gain;
    var oldStat = m.stats[stat];
    CB.mon.calc(m);
    m.hunger = Math.min(100, (m.hunger || 0) + train.HUNGER_COST);
    m.mood = Math.max(0, Math.min(100, (m.mood || 50) + (gain > 0 ? 4 : -3)));
    var ev = [];
    if (gain > 0) ev.push({ t: 'statUp', uid: m.uid, stat: stat, n: m.stats[stat] - oldStat, pts: gain, text: CB.mon.name(m).toLowerCase() + ' ' + stat + ' +' + (m.stats[stat] - oldStat), sfx: 'statUp' });
    else ev.push({ t: 'statFail', uid: m.uid, stat: stat, text: before >= cap ? stat + ' is maxed out' : 'no gain. try again', sfx: 'error' });
    var perfect = score >= 0.9;
    if (perfect) ev.push({ t: 'trainPerfect', uid: m.uid, text: 'PERFECT', sfx: 'trainPerfect' });
    var xp = Math.floor(4 + score * 12 * Math.max(1, m.lvl) / 4);
    ev.push.apply(ev, CB.mon.gainXp(m, xp));
    return { ok: true, gain: gain, perfect: perfect, xp: xp, score: score, events: ev };
  };
})(typeof window !== 'undefined' ? window : globalThis);

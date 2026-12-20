/* CODEBEASTZ — src/breed.js (owner: CODE)
 * Breeding: two monsters (Lv 10+) + scrap data → an egg. The child is the BASE form of one parent's line
 * (CB.data.SPECIES[sp].baseForm): singles breed true, megas give their line's first form. SCRAPWIRE/#145 refuse.
 *   CB.breed.canBreed(a, b, catalystId?) → {ok, why, cost}
 *   CB.breed.cost(a, b, catalystId?)     → scrap
 *   CB.breed.make(a, b, {catalyst, seed}) → Egg {uid, style:{tribe,pattern,hue,holo}, sp, variant, genes, steps, stepsTotal,
 *                                                from, parents:[spA, spB], extraMove?, extraMoves?}
 *   (make is pure: it doesn't pay scrap or store the egg. CB.game.breed(a, b, catalyst) does both.)
 *   CB.breed.odds(a, b, catalystId?)     → {special, holo, lines:[{sp, p}]}  for the UI preview
 */
(function (root) {
  var CB = root.CB = root.CB || {};
  var breed = CB.breed = CB.breed || {};
  var D = function () { return CB.data; };
  breed.MIN_LEVEL = 10;
  breed.MUTATION = 0.03;

  function day(t) { var d = new Date(t || 0); return d.getFullYear() + '-' + d.getMonth() + '-' + d.getDate(); }

  breed.cost = function (a, b, catalyst) {
    var c = 40 + 15 * (D().SPECIES[a.sp].rarity + D().SPECIES[b.sp].rarity);
    if (catalyst === 'splice_gel') c = Math.ceil(c / 2);
    return c;
  };
  breed.canBreed = function (a, b, catalyst) {
    if (!a || !b) return { ok: false, why: 'pick two beasts' };
    if (a === b || a.uid === b.uid) return { ok: false, why: 'it needs a partner' };
    var SA = D().SPECIES[a.sp], SB = D().SPECIES[b.sp];
    if (SA.secret || SB.secret || SA.mythic || SB.mythic) return { ok: false, why: (SA.secret || SA.mythic ? SA : SB).name.toLowerCase() + ' refuses. it is one of a kind' };
    if (a.lvl < breed.MIN_LEVEL || b.lvl < breed.MIN_LEVEL) return { ok: false, why: 'both need lv ' + breed.MIN_LEVEL + '+' };
    if (a.hp <= 0 || b.hp <= 0) return { ok: false, why: 'one of them is offline' };
    var today = day(Date.now());
    if ((a.lastBred && day(a.lastBred) === today) || (b.lastBred && day(b.lastBred) === today)) return { ok: false, why: 'one of them needs to rest until tomorrow' };
    if (catalyst) { var it = D().ITEMS[catalyst]; if (!it || it.kind !== 'catalyst') return { ok: false, why: 'not a catalyst' }; }
    var cost = breed.cost(a, b, catalyst);
    if (CB.state && CB.state.player && CB.state.player.scrap < cost) return { ok: false, why: 'need ' + cost + ' scrap', cost: cost };
    if (CB.state && CB.state.eggs && CB.scan && CB.state.eggs.length >= (CB.scan.EGG_MAX || 6)) return { ok: false, why: 'egg rack full', cost: cost };
    return { ok: true, cost: cost };
  };

  function variantOdds(a, b, catalyst) {
    var sp = 0, ho = 0;
    [a, b].forEach(function (m) { if (m.variant === 'special') sp++; if (m.variant === 'holo') ho++; });
    var special = (1 / 12) * (1 + sp + ho * 2);
    var holo = (1 / 64) * (1 + sp + ho * 3);
    if (catalyst === 'prism_catalyst') { special *= 3; holo *= 3; }
    return { special: Math.min(0.6, special), holo: Math.min(0.35, holo) };
  }
  function lineOptions(a, b, catalyst) {
    var d = D(), out = {};
    var add = function (sp, p) { out[sp] = (out[sp] || 0) + p; };
    var baseA = d.lineBase(a.sp), baseB = d.lineBase(b.sp);
    if (catalyst === 'mutagen') {
      var tribes = [d.SPECIES[a.sp].tribe, d.SPECIES[b.sp].tribe];
      var pool = d.eggPool().filter(function (s) { return tribes.indexOf(s.tribe) >= 0; });
      pool.forEach(function (s) { add(s.id, 1 / pool.length); });
    } else {
      add(baseA, (1 - breed.MUTATION) / 2); add(baseB, (1 - breed.MUTATION) / 2);
      var all = d.eggPool();
      all.forEach(function (s) { add(s.id, breed.MUTATION / all.length); });
    }
    return Object.keys(out).map(function (k) { return { sp: +k, p: out[k] }; }).sort(function (x, y) { return y.p - x.p; });
  }
  breed.odds = function (a, b, catalyst) {
    var v = variantOdds(a, b, catalyst);
    return { special: v.special, holo: v.holo, lines: lineOptions(a, b, catalyst) };
  };

  breed.make = function (a, b, opts) {
    opts = opts || {};
    var d = D(), r = CB.rng(opts.seed != null ? opts.seed : undefined), catalyst = opts.catalyst || null;
    var lines = lineOptions(a, b, catalyst);
    var sp = r.weighted(lines, function (x) { return x.p; }).sp;
    var vo = variantOdds(a, b, catalyst), x = r(), variant = x < vo.holo ? 'holo' : x < vo.holo + vo.special ? 'special' : 'normal';
    var genes = {};
    d.STATS.forEach(function (s) {
      if (r() < 0.7) { var p = r() < 0.5 ? a : b; genes[s] = Math.max(0, Math.min(15, p.genes[s] + r.range(-1, 2))); }
      else genes[s] = r.int(16);
    });
    // inherited moves: from the parents' known moves, not already in the child's level-1 set
    var start = CB.mon.learnableAt(sp, 1);
    var pool = [];
    [a, b].forEach(function (m) { (m.known || m.moves).forEach(function (id) { if (start.indexOf(id) < 0 && pool.indexOf(id) < 0 && id < d.FLAIL) pool.push(id); }); });
    var extra = [];
    if (pool.length) {
      if (catalyst === 'twin_catalyst') {
        var fromA = (a.known || a.moves).filter(function (id) { return pool.indexOf(id) >= 0; });
        var fromB = (b.known || b.moves).filter(function (id) { return pool.indexOf(id) >= 0 && fromA.indexOf(id) < 0; });
        if (fromA.length) extra.push(r.pick(fromA));
        if (fromB.length) extra.push(r.pick(fromB));
      } else extra.push(r.pick(pool));
    }
    var s = d.SPECIES[sp], steps = 4 + s.rarity * 2;
    return {
      uid: CB.mon.newUid(), sp: sp, variant: variant, genes: genes, level: 1,
      style: { tribe: s.tribe, pattern: r.int(8), hue: Math.round(r() * 1000) / 1000, holo: variant === 'holo' },
      steps: steps, stepsTotal: steps, from: 'breed', parents: [a.sp, b.sp],
      extraMove: extra[0], extraMoves: extra
    };
  };
})(typeof window !== 'undefined' ? window : globalThis);

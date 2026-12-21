#!/usr/bin/env node
/* CODEBEASTZ engine tests (owner: CODE). No dependencies: `node tests/engine.test.js`
 * Loads vendor/ZXing + src/*.js into a vm context (like a browser page with no DOM) and exercises:
 * check digits, scan determinism + distribution, demo codes, mon/xp/evolution, battles (thousands, random play),
 * class triangle, capture odds, breeding, training, items, arena, save/load + migration, and the barcode decoder
 * against barcodes rendered by an independent EAN/UPC encoder (with blur, noise, scaling and rotation).
 */
'use strict';
var fs = require('fs'), path = require('path'), vm = require('vm');
var ROOT = path.resolve(__dirname, '..');
var SRC = ['rng', 'data', 'mon', 'scan', 'battle', 'breed', 'train', 'save', 'state', 'reader', 'platform', 'qr', 'link'];

function makeContext(files) {
  var ctx = vm.createContext({ console: console, setTimeout: setTimeout, clearTimeout: clearTimeout, setInterval: setInterval, clearInterval: clearInterval, Buffer: Buffer });
  vm.runInContext('this.window = this; this.self = this;', ctx);   // browser-like globals (ZXing looks for window.BigInt)
  files.forEach(function (f) { vm.runInContext(fs.readFileSync(f, 'utf8'), ctx, { filename: f }); });
  return ctx;
}
var files = [path.join(ROOT, 'vendor/zxing-library-0.21.3.min.js')].concat(SRC.map(function (s) { return path.join(ROOT, 'src', s + '.js'); }));
var ctx = makeContext(files);
var CB = ctx.CB, D = CB.data;

// ---------------- tiny test harness ----------------
var passed = 0, failed = 0, current = '';
var queue = [];
function test(name, fn) { queue.push([name, fn]); }
function runOne(name, fn) {
  current = name;
  var t0 = Date.now();
  function ok() { passed++; console.log('  ok   ' + name + ' (' + (Date.now() - t0) + 'ms)'); }
  function bad(e) { failed++; console.log('  FAIL ' + name + '\n       ' + (e && e.stack ? e.stack.split('\n').slice(0, 3).join('\n       ') : e)); }
  try { var r = fn(); if (r && typeof r.then === 'function') return r.then(ok, bad); ok(); } catch (e) { bad(e); }
  return Promise.resolve();
}
function assert(c, msg) { if (!c) throw new Error('assert: ' + (msg || '')); }
function eq(a, b, msg) { if (a !== b) throw new Error((msg || 'eq') + ': got ' + JSON.stringify(a) + ' want ' + JSON.stringify(b)); }
function near(a, b, tol, msg) { if (Math.abs(a - b) > tol) throw new Error((msg || 'near') + ': got ' + a + ' want ' + b + ' ±' + tol); }

var R = CB.rng('tests');
function randomEAN13(r) { var b = ''; for (var i = 0; i < 12; i++) b += r.int(10); return b + CB.scan.checkDigit(b); }
function fresh() { CB.game.newGame('TEST'); return CB.state; }

console.log('CODEBEASTZ engine tests');

// =============================================================================================
test('module load: every src file loads standalone (no other modules present)', function () {
  SRC.forEach(function (s) {
    var c = makeContext([path.join(ROOT, 'src', s + '.js')]);
    assert(c.CB, s + ' did not create CB');
  });
});

test('data: 150 species with explicit tribe/line/stage/stages/evolve/mega; frozen 0-99; stats grow along lines', function () {
  eq(D.SPECIES.length, 150); eq(D.DEX_SIZE, 150);
  var names = {};
  D.SPECIES.forEach(function (s, id) {
    eq(s.id, id, 'id');
    assert(s.name && /^[A-Z0-9_. ]+$/.test(s.name), 'name ' + s.name);
    assert(!names[s.name], 'duplicate name ' + s.name); names[s.name] = 1;
    ['tribe', 'line', 'lineId', 'stage', 'stages', 'baseForm', 'evolve', 'mega'].forEach(function (k) { assert(k in s, id + ' has ' + k); });
    assert(s.tribe >= 0 && s.tribe <= 2 && s.stage >= 0 && s.stage < s.stages && s.stages >= 1 && s.stages <= 3, 'ranges ' + id);
    assert(['magic', 'tech', 'power'].indexOf(s.cls) >= 0, 'cls');
    assert(s.rarity >= 1 && s.rarity <= 5, 'rarity');
    assert(s.blurb && s.blurb.length > 10, 'blurb ' + id);
    assert(s.abilities.length === 2 && D.ABILITIES[s.abilities[0]] && D.ABILITIES[s.abilities[1]], 'abilities ' + id);
    assert(s.learn.length >= 4 && s.learn.length <= 11, 'learn count ' + id);
    s.learn.forEach(function (l) { assert(D.MOVES[l[1]], 'move ' + l[1]); });
    assert(D.MOVES[s.learn[0][1]].cool === 0 && D.MOVES[s.learn[0][1]].power > 0, 'first move is a 0-cooldown attack: ' + s.name);
    if (s.evolve) {
      var to = D.SPECIES[s.evolve.to];
      assert(to, 'evolve target exists ' + id); eq(to.prev, id, 'prev link ' + to.id); eq(to.stage, s.stage + 1); eq(to.baseForm, s.baseForm); eq(to.tribe, s.tribe);
      assert(!s.evolve.item || D.ITEMS[s.evolve.item], 'evolve item exists');
    } else if (!s.isMega) eq(s.stage, s.stages - 1, 'only final forms have no evolve ' + id);
    if (s.mega != null) { var mg = D.SPECIES[s.mega]; assert(mg && mg.isMega && mg.megaOf === id, 'mega link ' + id); }
    if (s.isMega) assert(typeof s.megaOf === 'number', 'mega carries megaOf');
    eq(D.lineOf(id).indexOf(id) >= 0, true, 'lineOf contains self');
    eq(D.SPECIES[s.baseForm].prev, null, 'baseForm is a first form');
  });
  eq(D.SPECIES[0].name, 'BOLTPUP'); eq(D.SPECIES[66].name, 'GLITCHKIT'); eq(D.SPECIES[99].name, 'SCRAPWIRE'); eq(D.SPECIES[98].name, 'DAEMONROOT');
  for (var i = 0; i < 99; i++) { eq(D.SPECIES[i].stages, 3); eq(D.SPECIES[i].stage, i % 3, 'frozen stage ' + i); eq(D.SPECIES[i].tribe, Math.floor(i / 33), 'frozen tribe ' + i); }
  for (var k = 100; k <= 123; k++) eq(D.SPECIES[k].stages, 2, 'two-stage ' + k);
  for (k = 100; k <= 123; k += 2) { eq(D.SPECIES[k].evolve.to, k + 1); eq(D.SPECIES[k].evolve.at, 22); }
  assert(D.SPECIES.filter(function (x) { return x.evolve && x.stages === 2 && x.evolve.item; }).length >= 2, 'a couple of two-stage lines need an item');
  for (k = 124; k <= 145; k++) { eq(D.SPECIES[k].stages, 1, 'single ' + k); eq(D.SPECIES[k].evolve, null); }
  eq(D.SPECIES[145].mythic, true); eq(D.SPECIES[145].rarity, 5);
  [[146, 2], [147, 53], [148, 68], [149, 99]].forEach(function (p) {
    var m = D.SPECIES[p[0]], f = D.SPECIES[p[1]];
    eq(m.isMega, true); eq(m.megaOf, p[1]); eq(f.mega, p[0]); eq(m.tribe, f.tribe); eq(m.cls, f.cls);
    D.STATS.forEach(function (st) { near(m.base[st] / f.base[st], 1.25, 0.02, 'mega +25% ' + st); });
    assert(m.signature != null && D.MOVES[m.signature].signature, 'signature move');
    assert(['bear_trap', 'reanimate', 'nine_lives', 'root_access'].indexOf(D.ABILITIES[m.abilities[0]].key) >= 0, 'mega ability');
  });
  eq(JSON.stringify(D.lineOf(0)), '[0,1,2,146]'); eq(JSON.stringify(D.lineOf(101)), '[100,101]'); eq(JSON.stringify(D.lineOf(130)), '[130]');
  var tot = function (x) { return x.base.hp + x.base.atk + x.base.def + x.base.spd; };
  D.SPECIES.forEach(function (x) { if (x.evolve) assert(tot(D.SPECIES[x.evolve.to]) > tot(x), 'stats rise ' + x.id); });
  for (k = 124; k <= 144; k++) { var sg = D.SPECIES[k]; assert(tot(sg) > tot(D.SPECIES[0]), 'single > stage1 ' + sg.name); if (sg.rarity >= 4) assert(tot(sg) >= 430, 'rare single ' + sg.name); }
  var cls = { magic: 0, tech: 0, power: 0 };
  D.SPECIES.forEach(function (x) { cls[x.cls]++; });
  ['magic', 'tech', 'power'].forEach(function (c) { assert(cls[c] >= 42 && cls[c] <= 58, 'class balance ' + JSON.stringify(cls)); });
  [0, 1, 2].forEach(function (t) { ['magic', 'tech', 'power'].forEach(function (c) { assert(D.SPECIES.some(function (x) { return x.tribe === t && x.cls === c; }), 'tribe ' + t + ' has ' + c); }); });
  assert(D.MOVES.length >= 70 && D.ABILITIES.length >= 35, 'move/ability counts');
  ['food', 'potion', 'chip', 'shackle', 'catalyst', 'key'].forEach(function (k2) {
    assert(Object.keys(D.ITEMS).some(function (id) { return D.ITEMS[id].kind === k2; }), 'item kind ' + k2);
  });
  eq(D.ITEMS.mega_shard.price, 0, 'shard never sold'); eq(D.ITEMS.mega_shard.drop, 0, 'shard never a normal drop');
  D.MOVES.forEach(function (m) { assert(m.cool >= 0 && m.cool <= 2 && m.acc > 0 && m.acc <= 100, 'move ' + m.name); });
});

test('no id arithmetic left in src/ (tribe/stage/line come from species fields)', function () {
  var bad = /\b(sp|id|spId|gsp|s\.id|m\.sp|a\.sp|b\.sp)\s*(\/|%)\s*(3|33|11)\b|\b(sp|id|gsp|s\.id|m\.sp)\s*[-+]\s*1\b|\bgsp--|\*\s*33\b|tribe\s*\*\s*33/;
  fs.readdirSync(path.join(ROOT, 'src')).filter(function (f) { return /\.js$/.test(f) && f !== 'blurean.js' && f !== 'reader.js' && f !== 'reader.worker.js'; }).forEach(function (f) {
    fs.readFileSync(path.join(ROOT, 'src', f), 'utf8').split('\n').forEach(function (line, i) {
      if (/^\s*(\/\/|\*)/.test(line)) return;
      assert(!bad.test(line), f + ':' + (i + 1) + ' id arithmetic: ' + line.trim());
    });
  });
});

test('rng: deterministic, uniform-ish, hash stable', function () {
  var a = CB.rng('x'), b = CB.rng('x');
  for (var i = 0; i < 100; i++) eq(a(), b());
  eq(CB.rng.hash('codebeastz'), CB.rng.hash('codebeastz'));
  assert(CB.rng.hash('a') !== CB.rng.hash('b'));
  var r = CB.rng(1), buckets = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  for (var j = 0; j < 100000; j++) buckets[r.int(10)]++;
  buckets.forEach(function (n) { near(n, 10000, 500, 'bucket'); });
});

// =============================================================================================
test('scan: check digits (EAN-13, UPC-A, EAN-8, UPC-E) and code-128 text', function () {
  var S = CB.scan;
  ['4006381333931', '9310072000817', '5901234123457'].forEach(function (c) { eq(S.validate(c).format, 'ean13', c); });
  eq(S.validate('4006381333932').ok, false, 'bad ean13');
  eq(S.validate('036000291452').format, 'upca');
  eq(S.validate('036000291453').ok, false, 'bad upca');
  eq(S.validate('96385074').format, 'ean8');
  eq(S.validate('96385075').ok, false, 'bad ean8');
  eq(S.expandUPCE('04252614'), '042100005264');
  eq(S.validate('04252614').format, 'upce');
  eq(S.validate('04252614').key, S.validate('042100005264').key, 'upc-e == its upc-a');
  eq(S.validate('036000291452').key, S.validate('0036000291452').key, 'upc-a == ean-13 with leading 0');
  eq(S.validate('HELLO-123').format, 'code128');
  eq(S.validate('12').ok, false);
  eq(S.validate('').ok, false);
  eq(S.validate('4006381333932', 'code_128').ok, true, 'format hint code128 skips GS1 check');
  eq(S.decode('4006381333932').kind, 'invalid');
  // every random valid code validates, single-digit corruption is caught
  for (var i = 0; i < 2000; i++) {
    var c = randomEAN13(R);
    assert(S.validEAN13(c), c);
    var pos = R.int(13), d = (+c[pos] + 1 + R.int(9)) % 10;
    var bad = c.slice(0, pos) + d + c.slice(pos + 1);
    assert(!S.validEAN13(bad), 'corruption caught ' + bad);
  }
});

test('scan: deterministic per code (kind, species, variant, genes, level)', function () {
  fresh();
  for (var i = 0; i < 500; i++) {
    var c = randomEAN13(R);
    var a = CB.scan.decode(c, { teamLevel: 12 }), b = CB.scan.decode(c, { teamLevel: 12 });
    eq(a.kind, b.kind, 'kind');
    if (a.enemy) { eq(a.mon.sp, b.mon.sp); eq(a.mon.variant, b.mon.variant); eq(JSON.stringify(a.mon.genes), JSON.stringify(b.mon.genes)); eq(a.mon.lvl, b.mon.lvl); }
    if (a.egg) { eq(a.egg.sp, b.egg.sp); eq(a.egg.variant, b.egg.variant); eq(JSON.stringify(a.egg.style), JSON.stringify(b.egg.style)); }
    if (a.item) { eq(a.item.id, b.item.id); eq(a.item.n, b.item.n); }
    var f1 = CB.scan.decode(c, { first: true }), f2 = CB.scan.decode(c, { first: true });
    eq(f1.kind, 'egg'); eq(f1.egg.sp, f2.egg.sp); eq(f1.egg.steps, 0);
  }
});

test('scan: distribution over 10k random valid codes ≈ 55/15/20/5/5, variants ≈ 1/12 & 1/64', function () {
  fresh();
  var n = 10000, k = { encounter: 0, egg: 0, item: 0, heal: 0, glitch: 0 }, enc = 0, sp = 0, holo = 0, eggStages = {}, rar = [0, 0, 0, 0, 0, 0];
  for (var i = 0; i < n; i++) {
    var r = CB.scan.decode(randomEAN13(R), { teamLevel: 40 });
    k[r.kind]++;
    if (r.kind === 'encounter') { enc++; if (r.mon.variant === 'special') sp++; if (r.mon.variant === 'holo') holo++; rar[D.SPECIES[r.mon.sp].rarity]++; }
    if (r.kind === 'egg') eggStages[D.SPECIES[r.egg.sp].stage] = 1;
  }
  near(k.encounter / n, 0.55, 0.02, 'encounter'); near(k.egg / n, 0.15, 0.015, 'egg'); near(k.item / n, 0.20, 0.015, 'item');
  near(k.heal / n, 0.05, 0.01, 'heal'); near(k.glitch / n, 0.05, 0.01, 'glitch');
  near(sp / enc, 1 / 12, 0.015, 'special rate'); near(holo / enc, 1 / 64, 0.008, 'holo rate');
  eq(JSON.stringify(Object.keys(eggStages)), '["0"]', 'eggs hatch stage-1 forms only');
  assert(rar[1] > rar[2] && rar[2] > rar[3] && rar[3] > rar[4] && rar[4] > rar[5] && rar[5] > 0, 'rarity weighting ' + rar);
  console.log('       kinds ' + JSON.stringify(k) + ' special ' + (sp / enc).toFixed(3) + ' holo ' + (holo / enc).toFixed(4) + ' rarity ' + rar.slice(1));
});

test('scan: level scaling + stage clamped to level', function () {
  for (var i = 0; i < 2000; i++) {
    var c = randomEAN13(R);
    var lo = CB.scan.decode(c, { teamLevel: 5 }), hi = CB.scan.decode(c, { teamLevel: 45 });
    if (lo.kind !== 'encounter') continue;
    assert(lo.mon.lvl <= 7 && lo.mon.lvl >= 3, 'low lvl ' + lo.mon.lvl);
    eq(D.SPECIES[lo.mon.sp].stage, 0, 'young codes give first forms');
    assert(hi.mon.lvl >= 43 && hi.mon.lvl <= 47, 'high lvl ' + hi.mon.lvl);
    eq(D.SPECIES[lo.mon.sp].lineId, D.SPECIES[hi.mon.sp].lineId, 'same line regardless of level');
    assert(D.allowedAt(lo.mon.sp, lo.mon.lvl) && D.allowedAt(hi.mon.sp, hi.mon.lvl), 'form fits its level');
  }
});

test('scan: DEMO_CODES are valid and cover every outcome incl. holo', function () {
  fresh();
  var demo = CB.scan.DEMO_CODES, kinds = {}, holoEnc = false, holoEgg = false, glitch = {};
  assert(demo.length >= 20, 'count');
  demo.forEach(function (d) {
    var r = CB.scan.decode(d.code, { teamLevel: 8 });
    assert(r.kind !== 'invalid', d.code + ' invalid');
    eq(r.kind, d.kind, 'demo kind ' + d.code + ' (' + d.label + ')');
    kinds[r.kind] = 1;
    if (r.mon && r.mon.variant === 'holo') holoEnc = true;
    if (r.egg && r.egg.variant === 'holo') holoEgg = true;
    if (r.glitch) glitch[r.glitch] = 1;
    if (/HOLO/.test(d.label)) assert((r.mon && r.mon.variant === 'holo') || (r.egg && r.egg.variant === 'holo'), 'holo label ' + d.code);
  });
  ['encounter', 'egg', 'item', 'heal', 'glitch'].forEach(function (k) { assert(kinds[k], 'covers ' + k); });
  assert(holoEnc && holoEgg, 'holo encounter + holo egg');
  ['holo', 'grudge', 'storm', 'cache', 'mythic', 'shard'].forEach(function (g) { assert(glitch[g], 'glitch ' + g); });
});

test('scan: apply mutates state, once-per-day cooldown, secret code locked until champion', function () {
  var st = fresh(), now = new Date(2026, 11, 19, 12).getTime();
  var heal = CB.scan.DEMO_CODES.filter(function (d) { return d.kind === 'heal'; })[0].code;
  var item = CB.scan.DEMO_CODES.filter(function (d) { return d.kind === 'item'; })[0].code;
  var r = CB.scan.decode(item, { now: now });
  var before = JSON.stringify(st.player.bag);
  var ev = CB.scan.apply(r, { now: now });
  assert(ev.some(function (e) { return e.t === 'item'; }), 'item event');
  assert(JSON.stringify(st.player.bag) !== before, 'bag changed');
  var again = CB.scan.decode(item, { now: now + 3600e3 });
  eq(again.cooldown, true, 'cooldown same day');
  eq(CB.scan.apply(again, { now: now })[0].t, 'cooldown');
  var tomorrow = CB.scan.decode(item, { now: now + 24 * 3600e3 });
  eq(tomorrow.cooldown, false, 'fresh next day');
  // heal
  var m = CB.mon.create(0, { level: 10 }); CB.game.keep(m); m.hp = 1;
  CB.scan.apply(CB.scan.decode(heal, { now: now }), { now: now });
  eq(m.hp, m.stats.hp, 'healed');
  // secret
  var s = CB.scan.decode('GOAT_OS', { now: now });
  eq(s.glitch, 'locked');
  st.flags.champion = true;
  s = CB.scan.decode('GOAT_OS', { now: now });
  eq(s.glitch, 'scrapwire'); eq(s.mon.sp, 99);
});

// =============================================================================================
test('mon: create, stats scale with level/genes/variant (+8% / +15%)', function () {
  var g = { hp: 8, atk: 8, def: 8, spd: 8 };
  var n = CB.mon.create(10, { level: 30, genes: g }), s = CB.mon.create(10, { level: 30, genes: g, variant: 'special' }), h = CB.mon.create(10, { level: 30, genes: g, variant: 'holo' });
  near(s.stats.atk / n.stats.atk, 1.08, 0.03, 'special'); near(h.stats.atk / n.stats.atk, 1.15, 0.03, 'holo');
  eq(h.abilities.length, 2, 'holo gets both abilities'); eq(s.abilities[0], D.SPECIES[10].abilities[1], 'special gets signature');
  eq(n.abilities[0], D.SPECIES[10].abilities[0]);
  var lo = CB.mon.create(10, { level: 5, genes: g }); assert(lo.stats.hp < n.stats.hp);
  var hiG = CB.mon.create(10, { level: 30, genes: { hp: 15, atk: 15, def: 15, spd: 15 } }); assert(hiG.stats.atk > n.stats.atk);
  assert(n.moves.length >= 1 && n.moves.length <= 4); eq(n.hp, n.stats.hp);
  for (var sp = 0; sp < 100; sp++) {
    var m = CB.mon.create(sp, { level: 50 });
    assert(m.stats.hp > 50 && m.stats.hp < 460 && m.stats.atk < 400, 'lv50 sane ' + D.SPECIES[sp].name + ' ' + JSON.stringify(m.stats));
  }
});

test('mon: xp curve to lv50, learnsets, evolution at 16/34 and key-gated lines', function () {
  eq(CB.mon.xpFor(1), 0); assert(CB.mon.xpFor(50) > CB.mon.xpFor(49));
  var m = CB.mon.create(0, { level: 1 });
  var ev = CB.mon.gainXp(m, CB.mon.xpFor(16));
  eq(m.lvl, 16);
  assert(ev.filter(function (e) { return e.t === 'levelUp'; }).length === 15, 'level ups');
  assert(ev.some(function (e) { return e.t === 'learn'; }), 'learned moves');
  assert(ev.some(function (e) { return e.t === 'canEvolve' && e.to === 1; }), 'canEvolve');
  var hpBefore = m.stats.hp, r = CB.mon.evolve(m);
  eq(r.ok, true); eq(m.sp, 1); assert(m.stats.hp > hpBefore, 'evolved stats');
  eq(CB.mon.evolve(m).ok, false, 'needs lv34');
  CB.mon.gainXp(m, 1e9); eq(m.lvl, 50); eq(CB.mon.gainXp(m, 100).length, 0, 'no xp past 50');
  eq(CB.mon.evolve(m).ok, true); eq(m.sp, 2);
  // key-gated (rarity-3 line: TINKLING 18 → 19 → 20 needs rust_key)
  var t = CB.mon.create(19, { level: 40 });
  eq(D.SPECIES[19].evolve.item, 'rust_key');
  eq(CB.mon.evolve(t).ok, false); eq(CB.mon.evolve(t, 'rust_key').ok, true); eq(t.sp, 20);
  // via game + bag
  fresh(); var k = CB.mon.create(64, { level: 36 }); CB.game.keep(k);
  eq(CB.game.evolve(k).ok, false); CB.game.addItem('rot_key', 1); eq(CB.game.evolve(k).ok, true); eq(CB.game.hasItem('rot_key'), false);
});

test('mon: hunger/mood tick, feeding, sleep, scrap value', function () {
  var m = CB.mon.create(5, { level: 5 }), t0 = Date.now();
  m.lastTick = t0; m.hunger = 10;
  CB.mon.tick(m, t0 + 5 * 3600e3);
  near(m.hunger, 30, 0.5, 'hunger +4/h');
  eq(CB.mon.feed(m, 'synth_meat').ok, true); eq(m.hunger, 0);
  eq(CB.mon.feed(m, 'patch_kit').ok, false);
  assert(typeof CB.mon.moodText(m) === 'string');
  eq(CB.mon.isAsleep(new Date(2026, 0, 1, 23).getTime()), true); eq(CB.mon.isAsleep(new Date(2026, 0, 1, 12).getTime()), false);
  var h = CB.mon.create(5, { level: 5, variant: 'holo' });
  assert(CB.mon.scrapValue(h) > CB.mon.scrapValue(m) * 5, 'holo dissolves for more');
});

// =============================================================================================
test('battle: class triangle MAGIC>POWER>TECH>MAGIC (×1.5 / ×0.67) and damage follows it', function () {
  eq(D.classMult('magic', 'power'), 1.5); eq(D.classMult('power', 'tech'), 1.5); eq(D.classMult('tech', 'magic'), 1.5);
  eq(D.classMult('power', 'magic'), 0.67); eq(D.classMult('tech', 'power'), 0.67); eq(D.classMult('magic', 'tech'), 0.67);
  eq(D.classMult('magic', 'magic'), 1);
  // same attacker, same move, defenders of each class with identical stats
  var att = CB.mon.create(33, { level: 30, genes: { hp: 8, atk: 8, def: 8, spd: 8 } });   // SPORELET magic
  function defOf(cls) {
    var sp = D.SPECIES.filter(function (s) { return s.cls === cls && s.stage === 0; })[0].id;
    var d = CB.mon.create(sp, { level: 30 }); d.stats = { hp: 999, atk: 50, def: 60, spd: 50 }; d.hp = 999; d.abilities = []; d.ability = null;
    return d;
  }
  att.abilities = []; att.ability = null;
  var b = CB.battle.start([att], [defOf('power')], { seed: 1 }), mv = D.MOVES[D.MOVE.hex_ping];
  var vsP = b.calcDamage(att, b.active(1), mv, { avg: true }).dmg;
  b = CB.battle.start([att], [defOf('tech')], { seed: 1 });
  var vsT = b.calcDamage(att, b.active(1), mv, { avg: true }).dmg;
  b = CB.battle.start([att], [defOf('magic')], { seed: 1 });
  var vsM = b.calcDamage(att, b.active(1), mv, { avg: true }).dmg;
  assert(vsP > vsM && vsM > vsT, 'magic hits power hardest, tech least: ' + [vsP, vsM, vsT]);
  near(vsP / vsM, 1.5, 0.15); near(vsT / vsM, 0.67, 0.1);
});

function randomTeam(r, n, lvl) {
  var t = [];
  for (var i = 0; i < n; i++) {
    var sp = r.int(150), v = r() < 0.1 ? 'holo' : r() < 0.2 ? 'special' : 'normal';
    t.push(CB.mon.create(sp, { level: Math.max(1, Math.min(50, lvl + r.range(-3, 3))), variant: v }));
  }
  return t;
}
function randomAction(b, r) {
  var o = b.options();
  if (b.state === 'needSwitch') return { switch: o.canSwitch[r.int(o.canSwitch.length)] };
  var x = r();
  if (x < 0.06 && o.canSwitch.length) return { switch: r.pick(o.canSwitch) };
  if (x < 0.09) return { item: 'patch_kit' };
  if (x < 0.14 && o.canCapture) return { capture: true, item: r() < 0.5 ? 'rust_shackle' : undefined };
  if (x < 0.16) return { run: true };
  if (x < 0.18) return { move: r.int(4) };   // may be invalid/cooling → error event, must not break
  var ready = o.moves.filter(function (m) { return m.ready; });
  return { move: ready.length ? r.pick(ready).i : 0 };
}
test('battle: 3000 random battles (wild + trainer, 1-3 v 1-3) run to completion without errors', function () {
  var st = fresh(), r = CB.rng('battles'), results = { win: 0, lose: 0, run: 0, captured: 0 }, turns = 0, evCount = 0;
  var KNOWN = ['intro', 'turn', 'move', 'status', 'heal', 'recoil', 'ability', 'faint', 'switch', 'needSwitch', 'item', 'captureTry', 'run', 'end', 'error'];
  for (var g = 0; g < 3000; g++) {
    st.player.bag = { patch_kit: 3, rust_shackle: 3, revive_shard: 1 };
    var lvl = r.range(1, 50), wild = r() < 0.6;
    var mine = randomTeam(r, r.range(1, 3), lvl), foes = randomTeam(r, wild ? 1 : r.range(1, 3), lvl);
    var b = CB.battle.start(mine, foes, { wild: wild, seed: g, ai: r.int(3) });
    var safety = 0;
    b.intro.forEach(function (e) { assert(KNOWN.indexOf(e.t) >= 0, 'event type ' + e.t); });
    while (b.state !== 'over') {
      var ev = b.choose(randomAction(b, r));
      ev.forEach(function (e) {
        evCount++;
        assert(KNOWN.indexOf(e.t) >= 0, 'event type ' + e.t);
        assert(typeof e.text === 'string' && e.text.length, 'event text ' + e.t);
        if (e.t === 'move') { assert('side' in e && 'move' in e && 'dmg' in e && 'eff' in e && 'crit' in e && 'miss' in e, 'move event shape'); assert(e.dmg >= 0); }
        if (e.t === 'captureTry') assert(e.shakes >= 0 && e.shakes <= 3 && typeof e.ok === 'boolean');
      });
      mine.concat(foes).forEach(function (m) { assert(m.hp >= 0 && m.hp <= m.stats.hp, 'hp in range'); });
      if (++safety > 200) throw new Error('battle did not end (game ' + g + ')');
    }
    turns += b.turn;
    var end = b.result;
    assert(end && end.t === 'end', 'end event');
    results[end.result]++;
    if (end.result === 'captured') { assert(wild, 'capture only in wild'); assert(b.captured === foes[0]); }
    if (end.result === 'win') assert(foes.every(function (m) { return m.hp <= 0; }), 'all foes down');
    if (end.result === 'lose' && !end.forfeit) assert(mine.every(function (m) { return m.hp <= 0; }), 'all mine down');
    eq(b.choose({ move: 0 })[0].t, 'error', 'no actions after end');
  }
  console.log('       ' + JSON.stringify(results) + ' avg turns ' + (turns / 3000).toFixed(1) + ', ' + evCount + ' events');
  assert(results.win > 100 && results.lose > 100 && results.captured > 50 && results.run > 20, 'all outcomes happen');
});

test('battle: rules — capture only vs weakened wild, run forfeits trainer fights, cooldowns, needSwitch flow', function () {
  fresh();
  var mine = [CB.mon.create(0, { level: 20 }), CB.mon.create(33, { level: 20 })];
  var wild = CB.mon.create(36, { level: 20 });
  var b = CB.battle.start(mine, [wild], { wild: true, seed: 3 });
  eq(b.options().captureLocked, true);
  var e = b.choose({ capture: true });
  eq(e[0].t, 'error'); eq(e[0].why, 'weakenFirst', 'must fight first');
  var t = CB.battle.start(mine, [CB.mon.create(36, { level: 20 })], { wild: false, arena: 0, seed: 3 });
  t.active(1).hp -= 5;
  eq(t.choose({ capture: true })[0].why, 'noCapture');
  var f = t.choose({ run: true });
  eq(t.result.result, 'lose'); eq(t.result.forfeit, true);
  // cooldown: find a cool-2 move, use it, it's unavailable for 2 turns
  var m = CB.mon.create(2, { level: 50 }), foe = CB.mon.create(5, { level: 50 });
  foe.stats.hp = foe.hp = 99999;
  var slot = m.moves.findIndex(function (id) { return D.MOVES[id].cool === 2; });
  assert(slot >= 0, 'has a cool-2 move');
  var bb = CB.battle.start([m], [foe], { wild: true, seed: 9 });
  bb.choose({ move: slot });
  eq(bb.options().moves[slot].ready, false); eq(bb.options().moves[slot].cdLeft, 2);
  eq(bb.choose({ move: slot })[0].why, 'cooldown');
  var basic = m.moves.findIndex(function (id) { return D.MOVES[id].cool === 0; });
  bb.choose({ move: basic }); eq(bb.options().moves[slot].cdLeft, 1);
  bb.choose({ move: basic }); eq(bb.options().moves[slot].ready, true);
  // needSwitch: player's lead faints, must pick a replacement
  var weak = CB.mon.create(0, { level: 2 }), back = CB.mon.create(3, { level: 30 }), brute = CB.mon.create(2, { level: 50 });
  var nb = CB.battle.start([weak, back], [brute], { wild: true, seed: 5 });
  var guard = 0;
  while (nb.state === 'choose' && guard++ < 20) nb.choose({ move: 0 });
  eq(nb.state, 'needSwitch');
  eq(nb.choose({ move: 0 })[0].why, 'needSwitch');
  eq(nb.choose({ switch: 0 })[0].t, 'error', 'cannot send fainted');
  var sw = nb.choose({ switch: 1 });
  eq(sw[0].t, 'switch'); eq(nb.state, 'choose');
  void f;
});

test('battle: capture odds sane (hp, rarity, variant, shackle) and match empirical rate', function () {
  var c = CB.mon.create(0, { level: 10 }), cc = CB.battle.captureChance;
  c.hp = c.stats.hp - 1; var high = cc(c);
  c.hp = Math.ceil(c.stats.hp * 0.5); var mid = cc(c);
  c.hp = 1; var low = cc(c);
  assert(high < mid && mid < low, 'lower hp → easier: ' + [high, mid, low]);
  assert(cc(c, 'rust_shackle') > low && cc(c, 'chrome_shackle') > cc(c, 'rust_shackle') && cc(c, 'black_ice_shackle') >= cc(c, 'chrome_shackle'), 'shackles');
  eq(cc(c, 'null_shackle'), 1);
  var rare = CB.mon.create(2, { level: 40 }); rare.hp = 1;   // rarity 3 stage
  var myth = CB.mon.create(20, { level: 40 }); myth.hp = 1;  // rarity 5
  assert(cc(myth) < cc(rare) && cc(rare) < low, 'rarity');
  var holo = CB.mon.create(0, { level: 10, variant: 'holo' }); holo.hp = 1;
  assert(cc(holo) < low, 'holo harder');
  for (var sp = 0; sp < 100; sp++) { var x = CB.mon.create(sp, { level: 20 }); x.hp = 1; var p = cc(x); assert(p >= 0.02 && p <= 0.97, 'range'); }
  // empirical: 4000 throws at a 50% hp common with a rust shackle
  fresh(); var ok = 0, N = 4000, expect = 0;
  for (var i = 0; i < N; i++) {
    CB.state.player.bag = { rust_shackle: 1 };
    var me = CB.mon.create(0, { level: 10 }), w = CB.mon.create(3, { level: 10, variant: 'normal' });
    w.hp = Math.ceil(w.stats.hp / 2);
    var b = CB.battle.start([me], [w], { wild: true, seed: 1000 + i });
    expect = CB.battle.captureChance(w, 'rust_shackle', { leadLvl: me.lvl });
    var ev = b.choose({ capture: true, item: 'rust_shackle' });
    if (ev.some(function (e) { return e.t === 'captureTry' && e.ok; })) ok++;
  }
  near(ok / N, expect, 0.03, 'empirical capture rate');
  console.log('       50% hp common + rust shackle: expected ' + expect.toFixed(3) + ' got ' + (ok / N).toFixed(3));
});

test('battle: CPU AI is not dumb (beats a random player most of the time at equal strength)', function () {
  var r = CB.rng('ai'), cpuWins = 0, N = 300;
  for (var g = 0; g < N; g++) {
    var lvl = r.range(10, 40);
    var seedTeam = randomTeam(r, 3, lvl);
    var mine = seedTeam.map(function (m) { return CB.mon.create(m.sp, { level: m.lvl, genes: m.genes }); });
    var foes = seedTeam.map(function (m) { return CB.mon.create(m.sp, { level: m.lvl, genes: m.genes }); });
    var b = CB.battle.start(mine, foes, { wild: false, arena: 9, seed: g, ai: 2 });
    var safety = 0;
    while (b.state !== 'over' && safety++ < 400) {
      var o = b.options();
      if (b.state === 'needSwitch') { b.choose({ switch: o.canSwitch[0] }); continue; }
      var ready = o.moves.filter(function (m) { return m.ready; });
      b.choose({ move: ready.length ? r.pick(ready).i : 0 });
    }
    if (b.result.result === 'lose') cpuWins++;
  }
  console.log('       smart CPU beat a random-move mirror team ' + cpuWins + '/' + N);
  assert(cpuWins / N > 0.6, 'cpu win rate ' + cpuWins / N);
});

test('battle: arena ladder escalates, teams deterministic, afterBattle grants xp/loot/rank/champion', function () {
  var A = CB.battle.ARENA;
  assert(A.length >= 8);
  for (var i = 1; i < A.length; i++) assert(A[i].lvl > A[i - 1].lvl, 'escalating');
  var t1 = CB.battle.arenaTeam(5), t2 = CB.battle.arenaTeam(5);
  eq(t1.map(function (m) { return m.sp; }).join(), t2.map(function (m) { return m.sp; }).join(), 'deterministic');
  eq(CB.battle.arenaTeam(0).length, 1); eq(CB.battle.arenaTeam(9).length, 3);
  assert(CB.battle.arenaTeam(9).some(function (m) { return m.variant === 'holo'; }), 'boss has a holo');
  var st = fresh();
  var hero = CB.mon.create(8, { level: 50 }); CB.game.keep(hero);
  for (var rank = 0; rank < A.length; rank++) {
    var b = CB.battle.startArena(st.team, rank, { seed: rank });
    b.sides[1].team.forEach(function (m) { m.hp = 1; });
    var guard = 0;
    while (b.state !== 'over' && guard++ < 50) { CB.mon.heal(hero); b.choose({ move: hero.moves.findIndex(function (id) { return D.MOVES[id].power > 0 && D.MOVES[id].cool === 0; }) }); }
    eq(b.result.result, 'win', 'rank ' + rank);
    var ev = CB.game.afterBattle(b);
    assert(ev.some(function (e) { return e.t === 'rank'; }), 'rank up');
    eq(CB.game.afterBattle(b).length, 0, 'afterBattle is idempotent');
  }
  eq(st.player.arenaRank, A.length); eq(st.flags.champion, true);
  assert(st.player.scrap > 50, 'scrap loot');
  assert(CB.game.hasItem('prism_catalyst'), 'boss item');
});

test('game: full loop — first scan egg → hatch → keep → wild fight → capture → keep/dissolve → save', function () {
  var st = fresh();
  var r = CB.game.firstScan('9300601483402');
  eq(r.kind, 'egg'); eq(st.eggs.length, 1); eq(st.flags.started, true);
  var m = CB.game.hatch(r.egg, { nick: 'KURO' });
  eq(st.eggs.length, 0); eq(m.nick, 'KURO'); eq(CB.mon.name(m), 'KURO');
  eq(CB.game.keep(m).where, 'team');
  eq(CB.game.dissolve(m), 0, 'cannot dissolve last beast');
  CB.mon.gainXp(m, CB.mon.xpFor(12));
  var w = CB.mon.create(3, { level: 8 }); w.wild = true;
  var b = CB.battle.startWild(st.team, w, { seed: 4 });
  var guard = 0;
  while (b.state !== 'over' && guard++ < 60) {
    if (w.hp < w.stats.hp * 0.6) b.choose({ capture: true, item: 'null_shackle' in st.player.bag ? 'null_shackle' : undefined });
    else b.choose({ move: 0 });
    if (w.hp < w.stats.hp && !st.player.bag.null_shackle) st.player.bag.null_shackle = 1;
  }
  var ev = CB.game.afterBattle(b);
  if (b.result.result === 'captured') {
    var cap = ev.filter(function (e) { return e.t === 'captured'; })[0];
    assert(cap && cap.mon === w);
    eq(CB.game.keep(w).where, 'team'); eq(st.team.length, 2);
    assert(CB.dex.isCaught(3));
    var scrap = st.player.scrap, got = CB.game.dissolve(w);
    assert(got > 0 && st.player.scrap === scrap + got && st.team.length === 1, 'dissolve');
    eq(st.flags.graveyard.length, 1);
  } else assert(b.result.result === 'win' || b.result.result === 'lose');
  assert(CB.dex.count().seen >= 1);
  // box overflow
  for (var i = 0; i < 70; i++) CB.game.keep(CB.mon.create(i % 99, { level: 3 }));
  eq(st.team.length, 3); eq(st.box.length, 60);
  eq(CB.game.keep(CB.mon.create(1, { level: 3 })).ok, false, 'box full');
  eq(CB.game.toBox(st.team[1]).ok, false, 'box full so cannot move');
  eq(CB.game.toTeam(st.box[0], 2).ok, true, 'swap box ↔ team');
});

// =============================================================================================
test('breed: rules, cost, child from parent lines, variant odds rise with special/holo parents, move inheritance', function () {
  var st = fresh(); st.player.scrap = 99999;
  var a = CB.mon.create(1, { level: 20 }), b = CB.mon.create(40, { level: 20 }), kid = CB.mon.create(0, { level: 5 });
  eq(CB.breed.canBreed(a, kid).ok, false, 'lv10+');
  eq(CB.breed.canBreed(a, a).ok, false, 'partner');
  eq(CB.breed.canBreed(a, CB.mon.create(99, { level: 30 })).ok, false, 'scrapwire refuses');
  var c = CB.breed.canBreed(a, b); eq(c.ok, true); assert(c.cost > 0);
  eq(CB.breed.cost(a, b, 'splice_gel'), Math.ceil(c.cost / 2));
  var lines = {}, N = 3000, sp = 0, ho = 0, inherited = 0;
  for (var i = 0; i < N; i++) {
    var e = CB.breed.make(a, b, { seed: i });
    lines[e.sp] = (lines[e.sp] || 0) + 1;
    eq(D.SPECIES[e.sp].stage, 0, 'eggs are stage 1');
    if (e.variant === 'special') sp++; if (e.variant === 'holo') ho++;
    if (e.extraMove != null) inherited++;
    D.STATS.forEach(function (s) { assert(e.genes[s] >= 0 && e.genes[s] <= 15); });
    assert(e.steps > 0 && e.style && e.style.tribe === D.SPECIES[e.sp].tribe);
  }
  var parentShare = ((lines[0] || 0) + (lines[39] || 0)) / N;
  assert(parentShare > 0.93, 'child from parent lines ' + parentShare);
  near(sp / N, 1 / 12, 0.02, 'base special'); near(ho / N, 1 / 64, 0.01, 'base holo');
  assert(inherited / N > 0.9, 'inherits a move');
  var hs = CB.mon.create(1, { level: 20, variant: 'holo' }), hb = CB.mon.create(40, { level: 20, variant: 'holo' });
  var o1 = CB.breed.odds(a, b), o2 = CB.breed.odds(hs, hb), o3 = CB.breed.odds(hs, hb, 'prism_catalyst');
  assert(o2.holo > o1.holo * 3 && o3.holo > o2.holo && o2.special > o1.special, 'variant odds rise');
  // mutagen spreads across the parents' tribes
  var mut = {}; for (var j = 0; j < 500; j++) mut[CB.breed.make(a, b, { seed: j, catalyst: 'mutagen' }).sp] = 1;
  assert(Object.keys(mut).length > 8, 'mutagen variety');
  // twin catalyst → two inherited moves
  var tw = CB.breed.make(a, b, { seed: 7, catalyst: 'twin_catalyst' });
  assert(tw.extraMoves.length === 2, 'twin');
  var baby = CB.mon.hatch(tw);
  tw.extraMoves.forEach(function (id) { assert(baby.known.indexOf(id) >= 0, 'hatched with inherited move'); });
  // via game: pays scrap, adds egg, rest until tomorrow
  CB.game.keep(a); CB.game.keep(b);
  var before = st.player.scrap, g = CB.game.breed(a, b);
  eq(g.ok, true); eq(st.player.scrap, before - g.cost); eq(st.eggs.length, 1);
  eq(CB.game.breed(a, b).ok, false, 'resting');
  eq(CB.game.hatch(g.egg), null, 'egg needs steps');
  for (var s = 0; s < 20; s++) CB.game.stepEggs(1);
  var hatched = CB.game.hatch(g.egg); assert(hatched && hatched.lvl === 1);
});

test('train: specs for all 4 stats, scoring, apply raises stats, caps, hunger', function () {
  var m = CB.mon.create(9, { level: 20 });
  ['atk', 'def', 'spd', 'hp'].forEach(function (stat) {
    var spec = CB.train.run(stat, m);
    assert(['timing', 'hold', 'mash', 'track'].indexOf(spec.type) >= 0 && spec.duration > 0, stat);
    var perfect = spec.type === 'timing' ? spec.zones.map(function (z) { return z.c; }) : spec.type === 'hold' ? spec.zones.map(function (z) { return (z.lo + z.hi) / 2; }) : spec.type === 'mash' ? spec.target : 1;
    var bad = spec.type === 'timing' ? spec.zones.map(function (z) { return z.c > 0.5 ? 0 : 1; }) : spec.type === 'hold' ? [1, 1, 1] : 0;
    eq(CB.train.score(spec, perfect), 1, stat + ' perfect'); eq(CB.train.score(spec, bad), 0, stat + ' bad');
    m.hunger = 0;
    var before = m.stats[stat], r = CB.train.apply(m, stat, 1);
    eq(r.ok, true); eq(r.gain, 3); eq(r.perfect, true); assert(m.stats[stat] > before, stat + ' raised');
    assert(r.events.some(function (e) { return e.t === 'statUp'; }));
  });
  var spec = CB.train.run('atk', m); for (var t = 0; t < 3000; t += 250) { var c = CB.train.cursorAt(spec, t); assert(c >= 0 && c <= 1); }
  var hs = CB.train.run('hp', m); for (var u = 0; u < 7000; u += 300) { var z = CB.train.zoneAt(hs, u); assert(z >= 0 && z <= 1); }
  m.hunger = 95; eq(CB.train.apply(m, 'atk', 1).ok, false, 'too hungry');
  m.hunger = 0; m.train.atk = CB.mon.TRAIN_CAP; eq(CB.train.apply(m, 'atk', 1).gain, 0, 'capped');
  eq(CB.train.apply(m, 'def', 75).gain, 2, 'accepts 0..100 scores');
});

test('items: use outside battle (food, potion, revive, chip, xp chip, key; shackle refused)', function () {
  var st = fresh(), m = CB.mon.create(0, { level: 15 }); CB.game.keep(m);
  st.player.bag = { patch_kit: 1, revive_shard: 1, atk_chip: 1, xp_chip: 1, scrap_snack: 1, rust_shackle: 1, team_flush: 1 };
  eq(CB.items.use('patch_kit', m).ok, false, 'full hp');
  m.hp = 1; eq(CB.items.use('patch_kit', m).ok, true); assert(m.hp > 1); eq(st.player.bag.patch_kit, undefined, 'consumed');
  m.hp = 0; eq(CB.items.use('revive_shard', m).ok, true); assert(m.hp > 0);
  var atk = m.stats.atk; eq(CB.items.use('atk_chip', m).ok, true); assert(m.stats.atk > atk);
  var lv = m.lvl; CB.items.use('xp_chip', m); assert(m.lvl >= lv);
  m.hunger = 50; eq(CB.items.use('scrap_snack', m).ok, true); eq(m.hunger, 20);
  eq(CB.items.use('rust_shackle', m).ok, false); eq(st.player.bag.rust_shackle, 1, 'not consumed');
  m.hp = 3; eq(CB.items.use('team_flush').ok, true);
  eq(CB.items.use('patch_kit', m).ok, false, 'none left');
  st.player.scrap = 100; eq(CB.game.buy('patch_kit').ok, true); eq(st.player.scrap, 100 - D.ITEMS.patch_kit.price);
  eq(CB.game.buy('null_shackle').ok, false, 'not sold');
});

test('battle: items inside battle (potion on active / benched, revive, shackle via item)', function () {
  var st = fresh(); st.player.bag = { patch_kit: 2, revive_shard: 1 };
  var a = CB.mon.create(0, { level: 20 }), c = CB.mon.create(3, { level: 20 });
  var foe = CB.mon.create(6, { level: 5 });
  var b = CB.battle.start([a, c], [foe], { wild: true, seed: 2 });
  eq(b.choose({ item: 'patch_kit' })[0].why, 'fullHp');
  a.hp = 5; var ev = b.choose({ item: 'patch_kit' });
  assert(ev.some(function (e) { return e.t === 'item'; }) && a.hp > 5, 'potion used');
  c.hp = 0; ev = b.choose({ item: 'revive_shard', target: 1 });
  assert(c.hp > 0, 'revived benched');
  eq(b.choose({ item: 'revive_shard', target: 1 })[0].t, 'error', 'none left');
});

// =============================================================================================
test('save: versioned round trip, migration from unversioned, corrupt save → null, reset', function () {
  var st = fresh(); CB.save.reset();
  eq(CB.save.load(), null);
  var m = CB.mon.create(12, { level: 22, variant: 'special', nick: 'OMEN' }); CB.game.keep(m);
  CB.dex.mark(12, 'special', 'caught'); st.player.scrap = 777; st.eggs.push(CB.breed.make(m, CB.mon.create(1, { level: 20 }), { seed: 1 }));
  assert(CB.save.save(st));
  var back = CB.save.load();
  eq(JSON.stringify(back), JSON.stringify(st), 'round trip identical');
  CB.game.load(); eq(CB.state.player.scrap, 777); eq(CB.state.team[0].nick, 'OMEN');
  var exp = CB.save.exportString(); eq(JSON.stringify(CB.save.importString(exp)), JSON.stringify(CB.state), 'export/import');
  // unversioned legacy blob
  var legacy = { player: { name: 'OLD', scrap: 5 }, team: [{ uid: 'x1', sp: 0, variant: 'normal', lvl: 3, xp: 12, hp: 10, stats: { hp: 20, atk: 9, def: 9, spd: 9 }, genes: { hp: 1, atk: 1, def: 1, spd: 1 }, moves: [40] }] };
  CB.save._store().setItem(CB.save.KEY, JSON.stringify(legacy));
  var mig = CB.save.load();
  eq(mig.v, CB.save.VERSION); eq(mig.player.name, 'OLD'); assert(mig.player.bag && mig.box && mig.dex && mig.flags.graveyard, 'filled');
  assert(mig.team[0].train && mig.team[0].known && mig.team[0].abilities, 'monster fields filled');
  CB.save._store().setItem(CB.save.KEY, '{not json');
  eq(CB.save.load(), null, 'corrupt');
  CB.save.reset(); eq(CB.save.exists(), false);
});

// =============================================================================================
test('roster150: megas, SCRAPWIRE and #145 never come from scans/eggs (only #145 via the mythic glitch); new commons ≈ old', function () {
  fresh();
  var seen = {}, oldC = 0, newC = 0, mythicGlitch = 0, N = 30000, eggNew = 0;
  for (var i = 0; i < N; i++) {
    var r = CB.scan.decode(randomEAN13(R), { teamLevel: 50 });
    (r.enemy || []).forEach(function (m) {
      var S = D.SPECIES[m.sp];
      assert(!S.isMega, 'mega from scan ' + m.sp); assert(!S.secret, 'secret from scan');
      if (S.mythic) { eq(r.glitch, 'mythic', '#145 only via the mythic glitch'); mythicGlitch++; }
      if (r.kind === 'encounter') { var b = D.SPECIES[S.baseForm]; if (b.rarity === 1) { if (b.id < 100) oldC++; else newC++; } }
      seen[m.sp] = 1;
    });
    if (r.egg) { var E = D.SPECIES[r.egg.sp]; assert(E.scan && E.prev == null && !E.isMega && !E.mythic && !E.secret, 'egg species'); if (r.egg.sp >= 100) eggNew++; }
    if (r.item) assert(r.item.id !== 'mega_shard' || r.glitch === 'shard', 'shard only from the shard glitch');
  }
  var oldCommons = D.SPECIES.filter(function (x) { return x.id < 100 && x.prev == null && x.rarity === 1 && x.scan; }).length;
  var newCommons = D.SPECIES.filter(function (x) { return x.id >= 100 && x.prev == null && x.rarity === 1 && x.scan; }).length;
  var perOld = oldC / oldCommons, perNew = newC / newCommons;
  console.log('       per-species common encounter rate old ' + perOld.toFixed(1) + ' new ' + perNew.toFixed(1) + ', mythic glitches ' + mythicGlitch + ', new-species eggs ' + eggNew);
  assert(perNew / perOld > 0.6 && perNew / perOld < 1.6, 'new commons about as common as old');
  assert(Object.keys(seen).some(function (k) { return +k >= 100; }), 'new species appear');
  assert(mythicGlitch > 0, 'mythic glitch happens');
});

test('roster150: two-stage lines evolve at Lv22 (some need a SIGNAL KEY), singles never evolve, forms follow level', function () {
  var m = CB.mon.create(100, { level: 1 });
  var ev = CB.mon.gainXp(m, CB.mon.xpFor(22));
  assert(ev.some(function (e) { return e.t === 'canEvolve' && e.to === 101; }), 'canEvolve at 22');
  eq(CB.mon.evolve(m).ok, true); eq(m.sp, 101); eq(CB.mon.evolveInfo(m), null, 'final');
  var keyed = D.SPECIES.filter(function (x) { return x.stages === 2 && x.evolve && x.evolve.item; })[0];
  var k = CB.mon.create(keyed.id, { level: 30 });
  eq(CB.mon.evolve(k).ok, false); eq(CB.mon.evolve(k, keyed.evolve.item).ok, true);
  var s = CB.mon.create(128, { level: 50 }); eq(CB.mon.evolve(s).ok, false); eq(CB.mon.gainXp(s, 1).filter(function (e) { return e.t === 'canEvolve'; }).length, 0);
  eq(D.formAt(101, 10), 100); eq(D.formAt(101, 22), 101); eq(D.formAt(2, 20), 1); eq(D.formAt(146, 40), 2); eq(D.formAt(146, 45), 146);
  eq(D.allowedAt(130, 1), true);
  // arena teams: no megas / secret / mythic, forms fit levels
  for (var rank = 0; rank < CB.battle.ARENA.length; rank++) CB.battle.arenaTeam(rank).forEach(function (x) {
    var S = D.SPECIES[x.sp]; assert(!S.isMega && !S.secret && !S.mythic, 'arena species'); assert(D.allowedAt(x.sp, x.lvl), 'arena form fits ' + S.name + ' lv' + x.lvl);
  });
});

test('roster150: MEGA flow — Lv45, mood, MEGA SHARD from the bag, +25% stats, keeps variant, signature move, permanent, dex hidden until owned', function () {
  var st = fresh();
  var m = CB.mon.create(68, { level: 44, variant: 'holo' }); CB.game.keep(m); m.mood = 90;
  eq(CB.dex.isHidden(148), true, 'hidden before'); eq(CB.dex.count().total, 150);
  eq(CB.mon.canMega(m).ok, false); assert(/lv 45/.test(CB.mon.canMega(m).why));
  CB.mon.gainXp(m, CB.mon.xpFor(45) - m.xp);
  eq(m.lvl, 45);
  assert(/shard/.test(CB.mon.canMega(m).why), 'needs shard');
  CB.game.addItem('mega_shard', 1);
  m.mood = 40; assert(/trust/.test(CB.mon.canMega(m).why), 'needs mood'); m.mood = 90;
  eq(CB.mon.canMega(m).ok, true); eq(CB.mon.canMega(m).to, 148);
  eq(CB.mon.canMega(CB.mon.create(5, { level: 50 })).ok, false, 'no mega form');
  var before = JSON.parse(JSON.stringify(m.stats));
  var r = CB.items.use('mega_shard', m);
  eq(r.ok, true); eq(m.sp, 148); eq(m.variant, 'holo', 'keeps variant');
  eq(CB.game.hasItem('mega_shard'), false, 'shard consumed');
  D.STATS.forEach(function (s) { near(m.stats[s] / before[s], 1.25, 0.08, 'stat ' + s); });
  assert(m.known.indexOf(D.SPECIES[148].signature) >= 0 && m.moves.indexOf(D.SPECIES[148].signature) >= 0, 'signature equipped');
  eq(D.ABILITIES[m.abilities[0]].key, 'nine_lives'); assert(m.abilities.length === 3, 'holo mega keeps both base abilities too');
  eq(CB.dex.isHidden(148), false, 'revealed'); eq(CB.mon.canMega(m).ok, false, 'already mega');
  eq(CB.mon.evolveInfo(m), null, 'mega is final');
  // permanence through save/load
  CB.save.save(); var back = CB.save.load(); eq(back.team[0].sp, 148);
  // SCRAPWIRE mega via CB.mon.mega directly
  CB.game.addItem('mega_shard', 1);
  var sw = CB.mon.create(99, { level: 50 }); sw.mood = 100;
  eq(CB.mon.mega(sw).ok, true); eq(sw.sp, 149);
});

test('roster150: new abilities work in battle (bear trap never misses, reanimate, root access leech, kernel panic, nine lives)', function () {
  fresh();
  var omega = CB.mon.create(146, { level: 50 }), dummy = CB.mon.create(130, { level: 50 });
  dummy.stats.hp = dummy.hp = 99999; dummy.abilities = []; dummy.ability = null;
  var b = CB.battle.start([omega], [dummy], { wild: true, seed: 11 }), misses = 0;
  for (var i = 0; i < 40 && b.state === 'choose'; i++) {
    var o = b.options(), ready = o.moves.filter(function (m) { return m.ready && m.power > 0; });
    b.choose({ move: ready.length ? ready[0].i : 0 }).forEach(function (e) { if (e.t === 'move' && e.side === 0 && e.miss) misses++; });
    CB.mon.heal(omega);
  }
  eq(misses, 0, 'bear trap never misses');
  var kong = CB.mon.create(147, { level: 50 }), brute = CB.mon.create(146, { level: 50 });
  var b2 = CB.battle.start([kong], [brute], { wild: true, seed: 3 }), rean = 0;
  for (var j = 0; j < 30 && b2.state === 'choose'; j++) b2.choose({ move: 0 }).forEach(function (e) { if (e.t === 'ability' && /REANIMATES/.test(e.text)) rean++; });
  assert(rean <= 1, 'reanimate at most once');
  var god = CB.mon.create(149, { level: 50 }), foe = CB.mon.create(36, { level: 50 });
  var b3 = CB.battle.start([god], [foe], { wild: true, seed: 2 });
  assert(b3.intro.some(function (e) { return /ROOT ACCESS/.test(e.text); }), 'root access on entry');
  var ev3 = b3.choose({ move: 0 });
  assert(ev3.some(function (e) { return e.status === 'leech'; }) || b3.state === 'over', 'leech each turn');
  var kern = CB.mon.create(145, { level: 50 });
  var b4 = CB.battle.start([CB.mon.create(0, { level: 50 })], [kern], { wild: true, seed: 2 });
  assert(b4.intro.some(function (e) { return /KERNEL PANIC/.test(e.text); }), 'kernel panic on entry');
  eq(b4.v(b4.active(0)).stg.def, -1);
});

test('roster150: breeding takes the base form of a parent line; singles breed true; megas give their line base; mythic/secret refuse', function () {
  var st = fresh(); st.player.scrap = 1e6;
  var single = CB.mon.create(126, { level: 20 }), twoEvo = CB.mon.create(109, { level: 30 });
  var lines = {};
  for (var i = 0; i < 500; i++) lines[CB.breed.make(single, twoEvo, { seed: i }).sp] = (lines[CB.breed.make(single, twoEvo, { seed: i }).sp] || 0) + 1;
  assert((lines[126] || 0) + (lines[108] || 0) > 470, 'child is a parent line base: ' + JSON.stringify(lines));
  var mega = CB.mon.create(146, { level: 50 }), plain = CB.mon.create(126, { level: 20 });
  var got = {}; for (var j = 0; j < 300; j++) got[CB.breed.make(mega, plain, { seed: j }).sp] = 1;
  assert(got[0] && !got[146] && !got[2], 'mega parent → BOLTPUP, never the mega itself');
  eq(CB.breed.canBreed(CB.mon.create(145, { level: 50 }), plain).ok, false, 'mythic refuses');
  eq(CB.breed.canBreed(CB.mon.create(149, { level: 50 }), plain).ok, false, 'scrapwire mega refuses');
  for (var k = 0; k < 300; k++) { var e = CB.breed.make(plain, twoEvo, { seed: k, catalyst: 'mutagen' }); var E = D.SPECIES[e.sp]; assert(E.prev == null && E.scan, 'mutagen eggs are base forms'); }
});

test('save: an old v1 save with a 100-species dex migrates forward and keeps working', function () {
  CB.save.reset();
  var old = {
    v: 1, savedAt: 1, state: {
      v: 1, player: { name: 'OLDIE', scrap: 42, bag: { patch_kit: 1 }, scannedToday: {}, arenaRank: 3, scans: 9, created: 1 },
      team: [{ uid: 'u1', sp: 67, variant: 'special', nick: '', lvl: 20, xp: CB.mon.xpFor(20), hp: 50, stats: { hp: 60, atk: 40, def: 30, spd: 50 }, genes: { hp: 5, atk: 5, def: 5, spd: 5 }, moves: [21], known: [21], ability: 0, mood: 80, hunger: 10, train: { hp: 0, atk: 0, def: 0, spd: 0 }, born: 1, from: 'x' }],
      box: [], eggs: [], flags: { started: true, champion: false, graveyard: [] }, stats: { wins: 1, losses: 0, captures: 0, hatched: 1, dissolved: 0, bred: 0 },
      dex: { 0: { seen: [1, 0, 0], caught: [1, 0, 0] }, 67: { seen: [0, 1], caught: [0, 1] }, 99: { seen: [1, 0, 0], caught: [0, 0, 0] }, 777: { seen: [1] } }
    }
  };
  CB.save._store().setItem(CB.save.KEY, JSON.stringify(old));
  var s = CB.save.load();
  eq(s.v, CB.save.VERSION); eq(s.player.name, 'OLDIE'); assert(s.link && s.link.ghosts, 'link section added'); eq(s.team[0].sp, 67);
  eq(JSON.stringify(s.dex[67].seen), '[0,1,0]', 'dex arrays normalised to 3 variants'); eq(s.dex[777], undefined, 'bad entry dropped');
  CB.game.load(); eq(CB.dex.count().total, 150); eq(CB.dex.isCaught(67), true);
  eq(CB.mon.evolve(CB.state.team[0]).ok, false, 'still a normal GLITCHCAT (needs lv34)');
  CB.save.reset();
});

// =============================================================================================
test('platform: g1 / app / web detection, native scan (fake ML Kit), haptics, no service worker or head tags on the G1', function () {
  function fakeDoc() {
    var head = { kids: [], appendChild: function (e) { this.kids.push(e); }, querySelector: function () { return null; } };
    return { readyState: 'complete', head: head, documentElement: { attrs: {}, setAttribute: function (k, v) { this.attrs[k] = v; } },
      createElement: function (n) { return { tag: n, attrs: {}, setAttribute: function (k, v) { this.attrs[k] = v; } }; } };
  }
  function load(globals) {
    var c = vm.createContext(Object.assign({ console: console, setTimeout: setTimeout, Promise: Promise }, globals));
    vm.runInContext('this.window = this;', c);
    vm.runInContext(fs.readFileSync(path.join(ROOT, 'src/platform.js'), 'utf8'), c);
    return c;
  }
  var swCalls = [];
  var sw = { register: function (u) { swCalls.push(u); return Promise.resolve({}); } };
  // G1: goat_os bridge present → 'g1', nothing touched
  var g1doc = fakeDoc();
  var g = load({ GoatNative: { isNative: true }, document: g1doc, navigator: { userAgent: 'Mozilla/5.0 (Linux; Android 13) wv', serviceWorker: sw },
    location: { search: '', protocol: 'https:', hostname: 'crazyeyedgoat.github.io' } });
  eq(g.CB.platform.kind, 'g1'); eq(g.CB.TITLE, 'DATAVORE'); eq(g.CB.platform.scanNative, null); eq(g.CB.platform.vibrateSupported, false);
  eq(g.CB.platform.haptic('hit'), false); eq(swCalls.length, 0, 'no service worker on the G1'); eq(g1doc.head.kids.length, 0, 'no head tags on the G1');
  // web phone: SW registered, manifest + iOS tags added, scanNative null
  var wdoc = fakeDoc(), buzz = [];
  var w = load({ document: wdoc, navigator: { userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel) Mobile', serviceWorker: sw, vibrate: function (p) { buzz.push(p); return true; } },
    location: { search: '', protocol: 'https:', hostname: 'crazyeyedgoat.github.io' } });
  eq(w.CB.platform.kind, 'web'); eq(w.CB.platform.isPhone, true); eq(w.CB.platform.scanNative, null);
  eq(swCalls.length, 1, 'service worker registered on web'); eq(swCalls[0], 'sw.js');
  assert(wdoc.head.kids.some(function (e) { return e.attrs.rel === 'manifest'; }) && wdoc.head.kids.some(function (e) { return e.attrs.name === 'apple-mobile-web-app-capable'; }), 'web head tags');
  eq(w.CB.platform.haptic('crit'), true); assert(buzz.length === 1, 'vibrate called');
  var ios = load({ navigator: { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', vibrate: function () { return true; } }, location: { search: '', protocol: 'https:', hostname: 'x' } });
  eq(ios.CB.platform.isIOS, true); eq(ios.CB.platform.vibrateSupported, false, 'no vibration on iOS'); eq(ios.CB.platform.installHint().ios, true);
  // override
  eq(load({ location: { search: '?platform=g1', protocol: 'https:', hostname: 'x' } }).CB.platform.kind, 'g1');
  // app: fake Capacitor + plugins
  var hapt = [], scanMode = 'ok', installed = 0;
  var Plugins = {
    Haptics: { impact: function (o) { hapt.push(o.style); }, notification: function (o) { hapt.push(o.type); }, vibrate: function (o) { hapt.push(o.duration); } },
    BarcodeScanner: {
      isSupported: function () { return Promise.resolve({ supported: true }); },
      isGoogleBarcodeScannerModuleAvailable: function () { return Promise.resolve({ available: scanMode !== 'nomodule' }); },
      installGoogleBarcodeScannerModule: function () { installed++; return Promise.resolve(); },
      scan: function (o) {
        if (scanMode === 'cancel') return Promise.reject(new Error('scan canceled.'));
        return Promise.resolve({ barcodes: [{ rawValue: '9300601483402', format: 'EAN_13' }] });
      }
    }
  };
  var a = load({ Capacitor: { isNativePlatform: function () { return true; }, Plugins: Plugins }, navigator: { userAgent: 'Android' }, location: { search: '', protocol: 'https:', hostname: 'localhost' } });
  eq(a.CB.platform.kind, 'app'); eq(a.CB.platform.vibrateSupported, true); eq(a.CB.platform.scanNative, null); eq(typeof a.CB.platform.scanNativeAny, 'function');   // Google scanner off by owner's choice; still testable
  a.CB.platform.haptic('hit'); a.CB.platform.haptic('levelUp'); a.CB.platform.haptic(40);
  eq(JSON.stringify(hapt), '["MEDIUM","SUCCESS",40]');
  var P = a.CB.platform, results = [];
  return P.scanNativeAny().then(function (r) {
    results.push(r); scanMode = 'cancel'; return P.scanNativeAny();
  }).then(function (r) {
    results.push([r, P.lastScanError]); scanMode = 'nomodule'; return P.scanNativeAny();
  }).then(function (r) {
    results.push([r, P.lastScanError, installed]);
    eq(results[0].text, '9300601483402'); eq(results[0].format, 'ean_13');
    eq(CB.scan.decode(results[0].text, { format: results[0].format }).kind !== 'invalid', true, 'native result feeds the scanner');
    eq(results[1][0], null); eq(results[1][1], 'cancelled');
    eq(results[2][0], null); eq(results[2][1], 'installing'); eq(results[2][2], 1, 'module download started');
  });
});

// =============================================================================================
// LINK (DESIGN §9)
function linkCtx(name, sps) {
  var c = makeContext(SRC.filter(function (s) { return s !== 'reader'; }).map(function (s) { return path.join(ROOT, 'src', s + '.js'); }));
  c.CB.game.newGame(name);
  c.CB.save.reset();
  (sps || [2, 53, 68]).forEach(function (sp, i) { c.CB.game.keep(c.CB.mon.create(sp, { level: 30 + i, nick: i === 0 ? 'FIRSTBEAST' : '' })); });
  c.CB.game.keep(c.CB.mon.create(124, { level: 12 }));   // one in the box
  return c;
}
function wirePair(a, b, opts) {   // two sessions in two separate games, JSON over an async "network"
  opts = opts || {};
  var A = new a.CB.link.Session('host'), B = new b.CB.link.Session('guest');
  var net = { down: false, dropAtoB: opts.dropAtoB || null, dropBtoA: opts.dropBtoA || null };
  function deliver(to, filter) { return function (o) { if (net.down) return; if (filter && filter(o)) return; var j = JSON.stringify(o); setTimeout(function () { if (!net.down) to.receive(JSON.parse(j)); }, 1); }; }
  A.attach({ send: deliver(B, function (o) { return net.dropAtoB && net.dropAtoB(o); }), close: function () { } });
  B.attach({ send: deliver(A, function (o) { return net.dropBtoA && net.dropBtoA(o); }), close: function () { } });
  return { A: A, B: B, net: net, close: function () { A.close('test'); B.close('test'); } };
}
function waitFor(fn, ms) {
  return new Promise(function (resolve, reject) {
    var t0 = Date.now();
    (function poll() { if (fn()) return resolve(); if (Date.now() - t0 > (ms || 5000)) return reject(new Error('timeout waiting')); setTimeout(poll, 5); })();
  });
}

test('link codes: team code round-trips (case-insensitive), compact, typo/version/junk errors', function () {
  var c = linkCtx('ALICE'), L = c.CB.link;
  var team = c.CB.state.team;
  team[0].nick = 'ABCDEFGHIJKL'; team[1].nick = 'MNOPQRSTUVWX'; team[2].nick = 'KURO NUBTAIL';   // max-length nicknames
  team[1].train = { hp: 40, atk: 40, def: 40, spd: 40 }; team[1].variant = 'holo';
  var code = L.teamCode();
  assert(/^DV1-T-[0-9A-Z]+$/.test(code), 'alphanumeric code ' + code);
  var p = L.parse(code.toLowerCase());
  eq(p.ok, true); eq(p.kind, 'team'); eq(p.trainer.name, 'ALICE'); eq(p.trainer.tag, L.trainer().tag);
  p.team.forEach(function (m, i) {
    var o = team[i];
    eq(m.sp, o.sp); eq(m.lvl, o.lvl); eq(m.variant, o.variant); eq(m.nick, o.nick);
    eq(JSON.stringify(m.genes), JSON.stringify(o.genes)); eq(JSON.stringify(m.moves), JSON.stringify(o.moves)); eq(JSON.stringify(m.train), JSON.stringify(o.train));
    eq(m.stats.atk, c.CB.mon.calc(JSON.parse(JSON.stringify(o))).atk, 'same stats');
  });
  eq(L.parse('DV1-T-' + code.slice(6).replace(/O/g, '0')).ok, true);
  // a single changed character is caught (crc16)
  var caught = 0, N = 400, r = CB.rng('typo'), A32 = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  for (var i = 0; i < N; i++) {
    var pos = 6 + r.int(code.length - 6), ch = code[pos], nc = ch;
    while (nc === ch) nc = A32[r.int(32)];
    var bad = code.slice(0, pos) + nc + code.slice(pos + 1), q = L.parse(bad);
    if (!q.ok) { caught++; eq(q.why, 'damaged'); }
  }
  assert(caught >= N - 1, 'typos caught ' + caught + '/' + N);
  eq(L.parse('9300601483402').why, 'notDatavore'); eq(L.parse('hello').why, 'notDatavore');
  eq(L.parse('DV2-T-ABCDEFGH').why, 'newer'); eq(L.parse('DV1-T-ABC').why, 'damaged');
  assert(L.parse('DV1-T-ABC').msg.length > 5, 'friendly message');
});

test('link QR: a 3-beast team with max nicknames stays ≤ v12 (alphanumeric) and round-trips through CB.qr → render → zxing', function () {
  var c = linkCtx('MAXNAMETRNR', [148, 146, 149]), L = c.CB.link;
  c.CB.state.team.forEach(function (m, i) { m.nick = ['ABCDEFGHIJKL', 'MNOPQRSTUVWX', 'YZABCDEFGHIJ'][i]; m.ot = { name: 'LONGTRAINER', tag: 'ABCD' }; });
  var code = L.teamCode(), q = CB.qr.encode(code);
  console.log('       max team code: ' + code.length + ' chars → QR v' + q.version + ' (' + q.mode + ')');
  eq(q.mode, 'alnum'); assert(q.version <= 12, 'version ' + q.version);
  var ZX = ctx.ZXing, hints = new Map(); hints.set(ZX.DecodeHintType.POSSIBLE_FORMATS, [ZX.BarcodeFormat.QR_CODE]);
  var rd = new ZX.MultiFormatReader(); rd.setHints(hints);
  [3, 4].forEach(function (cell) {
    var n = q.size + 8, W = n * cell, lum = new Uint8ClampedArray(W * W).fill(235);
    for (var y = 0; y < q.size; y++) for (var x = 0; x < q.size; x++) if (q.modules[y][x])
      for (var dy = 0; dy < cell; dy++) for (var dx = 0; dx < cell; dx++) lum[((y + 4) * cell + dy) * W + (x + 4) * cell + dx] = 20;
    var res = rd.decodeWithState(new ZX.BinaryBitmap(new ZX.HybridBinarizer(new ZX.RGBLuminanceSource(lum, W, W))));
    eq(res.getText(), code, 'zxing reads it back at cell ' + cell);
    // and the game's reader (QR now in its hints) routes it to LINK
    var rr = CB.reader.decodeLuminance(lum, W, W, { rotate: false });
    assert(rr && rr.text === code && rr.format === 'qr_code', 'CB.reader reads the QR: ' + JSON.stringify(rr && rr.format));
    var sres = CB.scan.decode(rr.text, { format: rr.format });
    eq(sres.kind, 'link'); eq(sres.link.ok, true);
  });
  // gift codes are tiny
  var g = L.makeGift(c.CB.state.team[2]);
  assert(g.ok && CB.qr.encode(g.code).version <= 6, 'gift QR v' + CB.qr.encode(g.code).version);
  // QR encoder sanity over byte + alnum modes and many versions
  var ZXok = 0, lens = [1, 17, 60, 200, 400];
  lens.forEach(function (len) {
    var s = ''; for (var i = 0; i < len; i++) s += 'datavore-' [i % 9];
    var qq = CB.qr.encode(s), cell = 3, nn = qq.size + 8, WW = nn * cell, lu = new Uint8ClampedArray(WW * WW).fill(255);
    for (var y2 = 0; y2 < qq.size; y2++) for (var x2 = 0; x2 < qq.size; x2++) if (qq.modules[y2][x2]) for (var a = 0; a < cell; a++) for (var b2 = 0; b2 < cell; b2++) lu[((y2 + 4) * cell + a) * WW + (x2 + 4) * cell + b2] = 0;
    try { if (rd.decodeWithState(new ZX.BinaryBitmap(new ZX.HybridBinarizer(new ZX.RGBLuminanceSource(lu, WW, WW)))).getText() === s) ZXok++; } catch (e) { }
  });
  eq(ZXok, lens.length, 'byte-mode QRs decode');
});

test('link scan routing: DV1 codes never become product barcodes (no cooldown, no encounter)', function () {
  var c = linkCtx('ALICE'), code = c.CB.link.teamCode();
  fresh();
  var r = CB.scan.decode(code);
  eq(r.kind, 'link'); eq(r.linkKind, 'team');
  var before = JSON.stringify(CB.state);
  var ev = CB.scan.apply(r);
  eq(ev[0].t, 'link'); eq(JSON.stringify(CB.state), before, 'save untouched');
  eq(CB.scan.decode('DV1-G-ZZZZ').kind, 'link'); eq(CB.scan.decode('DV1-G-ZZZZ').link.ok, false);
});

test('link gifts: the beast leaves when the code is made; redeem once; last beast and box-full refused', function () {
  var a = linkCtx('ALICE'), b = linkCtx('BOB');
  var gift = a.CB.state.team[1], sp = gift.sp, nTeam = a.CB.state.team.length;
  var g = a.CB.link.makeGift(gift);
  eq(g.ok, true); eq(a.CB.state.team.length, nTeam - 1, 'left the team'); eq(a.CB.game.find(gift.uid), null);
  var r = b.CB.link.redeemGift(g.code);
  eq(r.ok, true); eq(r.mon.sp, sp); eq(r.mon.ot.name, 'ALICE'); eq(r.from.name, 'ALICE');
  eq(b.CB.link.redeemGift(g.code).why, 'redeemed', 'only once');
  // survives a save/load (redeemed ids are saved)
  b.CB.game.save(); b.CB.game.load(); eq(b.CB.link.redeemGift(g.code).why, 'redeemed');
  var solo = linkCtx('SOLO', [5]); solo.CB.state.team.length = 1; solo.CB.state.box = [];
  eq(solo.CB.link.makeGift(solo.CB.state.team[0]).why, 'lastBeast');
  var full = linkCtx('FULL'); while (full.CB.state.box.length < 60) full.CB.state.box.push(full.CB.mon.create(1, { level: 3 }));
  var g2 = a.CB.link.makeGift(a.CB.state.box[0]);
  eq(full.CB.link.redeemGift(g2.code).why, 'boxFull');
  eq(full.CB.link.redeemGift(g2.code).why, 'boxFull', 'a failed redeem doesn\'t burn the gift');
});

test('link ghosts: team code → arena-AI battle (no capture, xp + scrap), saved ghosts list (max 10)', function () {
  var a = linkCtx('ALICE'), b = linkCtx('BOB');
  var code = a.CB.link.teamCode(), C = b.CB;
  var bt = C.link.ghostBattle(code, null, { seed: 7 });
  eq(bt.opts.ghost, true); eq(bt.ai, 2); assert(/ghost of alice/.test(bt.intro[0].text));
  C.state.team.forEach(function (m) { m.lvl = 50; C.mon.calc(m); C.mon.heal(m); });
  var o = bt.options(); eq(o.canCapture, false);
  var guard = 0;
  while (bt.state !== 'over' && guard++ < 200) {
    if (bt.state === 'needSwitch') { bt.choose({ switch: bt.options().canSwitch[0] }); continue; }
    var ready = bt.options().moves.filter(function (m) { return m.ready; });
    bt.choose({ move: ready.length ? ready[0].i : 0 });
  }
  assert(bt.result && (bt.result.result === 'win' || bt.result.result === 'lose'), 'ended');
  if (bt.result.result === 'win') { assert(bt.result.loot.scrap > 0, 'scrap'); eq(Object.keys(bt.result.loot.items).length, 0, 'no items from ghosts'); }
  var ev = C.game.afterBattle(bt);
  assert(Array.isArray(ev));
  eq(C.link.ghosts().length, 1); eq(C.link.ghosts()[0].name, 'ALICE');
  for (var i = 0; i < 12; i++) { var x = linkCtx('G' + i); C.link.ghostBattle(x.CB.link.teamCode()); }
  eq(C.link.ghosts().length, 10, 'last 10');
  eq(a.CB.state.team[0].hp, a.CB.state.team[0].stats.hp, 'the ghost\'s owner is untouched');
});

function playLive(pair, a, b, opts) {
  opts = opts || {};
  var lbs = {}, ends = {}, rr = CB.rng('live' + (opts.seed || 0)), events = { A: [], B: [] };
  return new Promise(function (resolve, reject) {
    function drive(name, lb) {
      function act() {
        if (lb.state !== 'choose' || lb.battle.state === 'over') return;
        if (opts.idle === name) return;   // let the turn timer pick
        var o = lb.options(), r;
        if (lb.battle.state === 'needSwitch') r = lb.choose({ switch: o.canSwitch[rr.int(o.canSwitch.length)] });
        else if (o.canSwitch.length && rr() < 0.1) r = lb.choose({ switch: rr.pick(o.canSwitch) });
        else { var ready = o.moves.filter(function (m) { return m.ready; }); r = lb.choose({ move: ready.length ? rr.pick(ready).i : 0 }); }
        if (!r.ok) reject(new Error(name + ' choose failed: ' + JSON.stringify(r.error)));
      }
      lb.on('events', function (ev) { events[name].push.apply(events[name], ev); if (opts.onEvents) opts.onEvents(name, lb, ev); setTimeout(act, 1); });
      lb.on('end', function (e) { ends[name] = e; if (ends.A && ends.B) resolve({ lbs: lbs, ends: ends, events: events }); });
      setTimeout(act, 1);
    }
    pair.A.on('battle', function (lb) { lbs.A = lb; drive('A', lb); });
    pair.B.on('battle', function (lb) { lbs.B = lb; drive('B', lb); });
    pair.B.on('battleInvite', function () { pair.B.acceptBattle(); });
    pair.A.inviteBattle();
    setTimeout(function () { reject(new Error('live battle timeout')); }, opts.timeout || 20000);
  });
}

test('link live battle (lockstep, two games): both sides see the same battle, mirrored results, rewards to real beasts', function () {
  var a = linkCtx('ALICE'), b = linkCtx('BOB', [33, 36, 66]), p = wirePair(a, b);
  var aHp = a.CB.state.team.map(function (m) { return m.hp; }), bScrap = b.CB.state.player.scrap;
  return waitFor(function () { return p.A.state === 'connected' && p.B.state === 'connected'; }).then(function () {
    eq(p.A.peer.name, 'BOB'); eq(p.B.peer.name, 'ALICE');
    return playLive(p, a, b, { seed: 1 });
  }).then(function (r) {
    var A = r.lbs.A, B = r.lbs.B;
    eq(A.mySide, 0); eq(B.mySide, 1);
    eq(A.battle.stateHash(), B.battle.stateHash(), 'identical final state');
    eq(A.battle.turn, B.battle.turn);
    var ra = r.ends.A.result, rb = r.ends.B.result;
    assert((ra === 'win' && rb === 'lose') || (ra === 'lose' && rb === 'win') || (ra === 'draw' && rb === 'draw'), 'mirrored ' + ra + '/' + rb);
    // my-perspective events: my own switch events are side 0 on both screens
    var mySwitchA = r.events.A.filter(function (e) { return e.t === 'switch' && /alice/.test(e.text); });
    var mySwitchB = r.events.B.filter(function (e) { return e.t === 'switch' && /bob/.test(e.text); });
    assert(mySwitchA.every(function (e) { return e.side === 0; }) && mySwitchB.every(function (e) { return e.side === 0; }), 'perspective');
    eq(JSON.stringify(a.CB.state.team.map(function (m) { return m.hp; })), JSON.stringify(aHp), 'link battles never touch saved hp');
    var ev = B.reward();
    assert(b.CB.state.player.scrap > bScrap, 'scrap reward'); eq(B.reward().length, 0, 'reward once');
    assert(ev.some(function (e) { return e.t === 'xp'; }) || r.ends.B.xp === 0, 'xp to real beasts');
    console.log('       live battle: ' + A.battle.turn + ' turns, alice ' + ra + ', bob ' + rb);
    p.close();
  });
});

test('link live battle: desync → "signal corrupted" draw on both; idle turn → auto-pick; disconnect → forfeit win', function () {
  var a = linkCtx('ALICE'), b = linkCtx('BOB'), p = wirePair(a, b);
  var corrupted = false;
  return waitFor(function () { return p.A.state === 'connected'; }).then(function () {
    return playLive(p, a, b, { seed: 2, onEvents: function (name, lb, ev) {
      if (name === 'A' && !corrupted && lb.battle.turn === 2) { corrupted = true; lb.battle.active(1).hp = Math.max(1, lb.battle.active(1).hp - 1); }
    } });
  }).then(function (r) {
    eq(r.ends.A.result, 'draw'); eq(r.ends.B.result, 'draw'); eq(r.ends.A.desync, true);
    p.close();
    // turn timer: B never chooses, its own timer picks for it
    var a2 = linkCtx('ALICE'), b2 = linkCtx('BOB'), p2 = wirePair(a2, b2), timeouts = 0;
    b2.CB.link.config.turnMs = 30;
    p2.B.on('battle', function (lb) { lb.on('timeout', function () { timeouts++; }); });
    return waitFor(function () { return p2.A.state === 'connected'; }).then(function () { return playLive(p2, a2, b2, { seed: 3, idle: 'B' }); })
      .then(function (r2) { assert(timeouts > 0, 'auto-picked ' + timeouts); assert(r2.ends.A.result !== undefined); p2.close(); });
  }).then(function () {
    // disconnect: the link goes dark mid-battle; after dropMs the one who stayed wins by forfeit
    var a3 = linkCtx('ALICE'), b3 = linkCtx('BOB'), endA = null, endB = null;
    a3.CB.link.config.dropMs = 300; a3.CB.link.config.unstableMs = 100; a3.CB.link.config.heartbeatMs = 50;
    b3.CB.link.config.dropMs = 300; b3.CB.link.config.unstableMs = 100; b3.CB.link.config.heartbeatMs = 50;
    var p3 = wirePair(a3, b3);
    var unstable = 0;
    p3.A.on('unstable', function () { unstable++; });
    p3.A.on('battle', function (lb) { lb.on('end', function (e) { endA = e; }); lb.on('events', function () { if (lb.battle.turn >= 1) p3.net.down = true; else if (lb.state === 'choose') lb.choose({ move: 0 }); }); });
    p3.B.on('battle', function (lb) { lb.on('end', function (e) { endB = e; }); lb.on('events', function () { if (lb.state === 'choose' && !p3.net.down) lb.choose({ move: 0 }); }); });
    p3.B.on('battleInvite', function () { p3.B.acceptBattle(); });
    return waitFor(function () { return p3.A.state === 'connected'; }).then(function () {
      p3.A.inviteBattle();
      return waitFor(function () { return endA && endB; }, 5000);
    }).then(function () {
      eq(endA.result, 'win'); eq(endB.result, 'win', 'each side sees the other as gone'); eq(endA.disconnect, true);
      assert(unstable > 0, 'unstable event before the drop');
      eq(p3.A.state, 'closed');
    });
  });
});

function count(st, sp) { return st.team.concat(st.box).filter(function (m) { return m.sp === sp; }).length; }
test('link trade: offer → confirm → atomic swap; original trainer kept; withdraw/cancel; last-beast refused', function () {
  var a = linkCtx('ALICE', [2, 53, 68]), b = linkCtx('BOB', [33, 36, 66]), p = wirePair(a, b);
  var trA = [], trB = [];
  p.A.on('trade', function (t) { trA.push(t.state); }); p.B.on('trade', function (t) { trB.push(t.state); });
  return waitFor(function () { return p.A.state === 'connected' && p.B.state === 'connected'; }).then(function () {
    eq(p.A.trade.offer(a.CB.state.team[0]).ok, true);
    eq(p.A.trade.confirm().why, 'notReady');
    return waitFor(function () { return p.B.trade.theirs; });
  }).then(function () {
    eq(p.B.trade.theirs.sp, 2);
    p.B.trade.offer(b.CB.state.box[0]);   // TRASHCANNY... actually #124 from the box
    return waitFor(function () { return p.A.trade.theirs && p.A.trade.state === 'ready'; });
  }).then(function () {
    p.A.trade.confirm();
    return waitFor(function () { return p.B.trade.theirConfirm; });
  }).then(function () {
    p.B.trade.confirm();
    return waitFor(function () { return p.A.trade.state === 'done' && p.B.trade.state === 'done'; });
  }).then(function () {
    var A = a.CB.state, B = b.CB.state;
    eq(count(A, 2), 0, 'alice gave ironmaw'); eq(count(B, 2), 1, 'bob got ironmaw'); eq(count(A, 124), 2, 'alice got bob\'s #124 (she had one)');
    var got = B.team.concat(B.box).filter(function (m) { return m.sp === 2; })[0];
    eq(got.ot.name, 'ALICE', 'original trainer'); eq(got.nick, 'FIRSTBEAST');
    eq(A.link.pendingTrade, null); eq(B.link.pendingTrade, null);
    eq(p.A.trade.received.sp, 124); eq(p.A.trade.gave.sp, 2);
    assert(trA.indexOf('swapping') >= 0 && trA[trA.length - 1] === 'done');
    // the saved game has the result (committed to storage)
    eq(count(a.CB.save.load(), 124), 2); eq(count(b.CB.save.load(), 2), 1);
    // cancel / withdraw
    p.A.trade.offer(A.team[0]);
    return waitFor(function () { return p.B.trade.theirs; }).then(function () { p.A.trade.withdraw(); return waitFor(function () { return !p.B.trade.theirs; }); })
      .then(function () { p.B.trade.offer(B.team[0]); p.B.trade.cancel(); return waitFor(function () { return p.A.trade.state === 'cancelled'; }); })
      .then(function () {
        var solo = linkCtx('SOLO', [5]), sb = linkCtx('X'); solo.CB.state.team.length = 1; solo.CB.state.box = [];
        var p2 = wirePair(solo, sb);
        eq(p2.A.trade.offer(solo.CB.state.team[0]).why, 'lastBeast'); p2.close(); p.close();
      });
  });
});

test('link trade: a link that drops mid-swap never loses a beast (at worst one is duplicated); crash journal recovers', function () {
  // drop every 'trade.got' from A to B: A gets B's 'got' and releases; B never sees A's 'got' → B keeps both
  var a = linkCtx('ALICE', [2, 53, 68]), b = linkCtx('BOB', [33, 36, 66]);
  b.CB.link.config.dropMs = 200; b.CB.link.config.heartbeatMs = 40; b.CB.link.config.unstableMs = 80;
  var p = wirePair(a, b, { dropAtoB: function (o) { return o.t === 'trade.got'; } });
  return waitFor(function () { return p.A.state === 'connected'; }).then(function () {
    p.A.trade.offer(a.CB.state.team[1]); p.B.trade.offer(b.CB.state.team[1]);
    return waitFor(function () { return p.A.trade.state === 'ready' && p.B.trade.state === 'ready'; });
  }).then(function () {
    p.A.trade.confirm(); p.B.trade.confirm();
    return waitFor(function () { return p.A.trade.state === 'done' && p.B.trade.state === 'swapping'; });
  }).then(function () {
    var A = a.CB.state, B = b.CB.state;
    eq(count(A, 53), 0); eq(count(A, 36), 1, 'alice traded 53 for 36');
    eq(count(B, 53), 1, 'bob holds alice\'s beast'); eq(count(B, 36), 1, 'bob still holds his own (never got proof)');
    eq(B.link.pendingTrade.phase, 'received', 'journal saved');
    // crash + reload on bob's side: nothing lost
    var saved = b.CB.save.load(); eq(count(saved, 53) + count(saved, 36), 2);
    b.CB.game.load(); eq(b.CB.link.recover()[0].t, 'tradeInterrupted'); eq(b.CB.state.link.pendingTrade, null);
    eq(count(b.CB.state, 53), 1); eq(count(b.CB.state, 36), 1);
    p.net.down = true;
    p.close();
  }).then(function () {
    // the other order: B never receives A's offer confirmation → neither side swaps, both keep their beasts
    var a2 = linkCtx('ALICE', [2, 53, 68]), b2 = linkCtx('BOB', [33, 36, 66]);
    b2.CB.link.config.dropMs = 150; b2.CB.link.config.heartbeatMs = 40; a2.CB.link.config.dropMs = 150; a2.CB.link.config.heartbeatMs = 40;
    var p2 = wirePair(a2, b2, { dropAtoB: function (o) { return o.t === 'trade.confirm'; } });
    return waitFor(function () { return p2.A.state === 'connected'; }).then(function () {
      p2.A.trade.offer(a2.CB.state.team[1]); p2.B.trade.offer(b2.CB.state.team[1]);
      return waitFor(function () { return p2.A.trade.state === 'ready' && p2.B.trade.state === 'ready'; });
    }).then(function () {
      p2.A.trade.confirm(); p2.B.trade.confirm();
      return waitFor(function () { return p2.A.trade.state === 'swapping'; });
    }).then(function () {
      p2.net.down = true;   // link dies
      return waitFor(function () { return p2.A.state === 'closed' && p2.B.state === 'closed'; }, 3000);
    }).then(function () {
      var A = a2.CB.state, B = b2.CB.state;
      eq(count(A, 53), 1, 'alice kept hers'); eq(count(A, 36), 1, 'alice got bob\'s (bob proved nothing)');
      eq(count(B, 36), 1, 'bob kept his'); eq(count(B, 53), 0, 'bob never got alice\'s');
      eq(p2.A.trade.partial, true);
    });
  });
});

test('save: v2 save migrates to v3 with an empty LINK section; trainer tag is stable', function () {
  CB.save.reset();
  fresh();
  var s = JSON.parse(JSON.stringify(CB.state)); delete s.link; s.v = 2;
  CB.save._store().setItem(CB.save.KEY, JSON.stringify({ v: 2, savedAt: 1, state: s }));
  var m = CB.save.load();
  eq(m.v, 3); eq(JSON.stringify(m.link.ghosts), '[]'); eq(m.link.pendingTrade, null);
  CB.game.load();
  var t1 = CB.link.trainer().tag; assert(/^[A-Z0-9]{4}$/.test(t1)); CB.game.save(); CB.game.load(); eq(CB.link.trainer().tag, t1);
  CB.save.reset();
});

// =============================================================================================
// Barcode rendering (independent encoder, NOT zxing's writer) → decode with the vendored zxing via CB.reader
var L_CODES = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'];
var G_CODES = L_CODES.map(function (c) { return c.split('').reverse().map(function (b) { return b === '1' ? '0' : '1'; }).join('').split('').map(function (b) { return b === '1' ? '0' : '1'; }).join(''); });
// G = reverse of R; R = complement of L
var R_CODES = L_CODES.map(function (c) { return c.split('').map(function (b) { return b === '1' ? '0' : '1'; }).join(''); });
G_CODES = R_CODES.map(function (c) { return c.split('').reverse().join(''); });
var PARITY = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];
function ean13Modules(code) {
  var p = PARITY[+code[0]], s = '101';
  for (var i = 1; i <= 6; i++) s += (p[i - 1] === 'L' ? L_CODES : G_CODES)[+code[i]];
  s += '01010';
  for (var j = 7; j <= 12; j++) s += R_CODES[+code[j]];
  return s + '101';
}
function ean8Modules(code) {
  var s = '101';
  for (var i = 0; i < 4; i++) s += L_CODES[+code[i]];
  s += '01010';
  for (var j = 4; j < 8; j++) s += R_CODES[+code[j]];
  return s + '101';
}
// Code-128 set B: bar/space widths for values 0..106 (106 = stop)
var C128 = ('212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 221312 231212 112232 122132 122231 113222 ' +
  '123122 123221 223211 221132 221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 212123 212321 232121 ' +
  '111323 131123 131321 112313 132113 132311 211313 231113 231311 112133 112331 132131 113123 113321 133121 313121 211331 ' +
  '231131 213113 213311 213131 311123 311321 331121 312113 312311 332111 314111 221411 431111 111224 111422 121124 121421 ' +
  '141122 141221 112214 112412 122114 122411 142112 142211 241211 221114 413111 241112 134111 111242 121142 121241 114212 ' +
  '124112 124211 411212 421112 421211 212141 214121 412121 111143 111341 131141 114113 114311 411113 411311 113141 114131 ' +
  '311141 411131 211412 211214 211232 2331112').split(' ');
function code128Modules(txt) {
  var vals = [104], sum = 104;
  for (var i = 0; i < txt.length; i++) { var v = txt.charCodeAt(i) - 32; vals.push(v); sum += v * (i + 1); }
  vals.push(sum % 103); vals.push(106);
  var s = '';
  vals.forEach(function (v) { var w = C128[v]; for (var k = 0; k < w.length; k++) s += (k % 2 ? '0' : '1').repeat(+w[k]); });
  return s;
}
// render modules → luminance image with quiet zone, optional blur/noise/contrast/rotation
function render(mods, o) {
  o = o || {};
  var mw = o.module || 3, quiet = 12 * mw, bw = mods.length * mw;
  var w = o.width || (bw + quiet * 2 + 40), h = o.height || 160;
  var x0 = Math.floor((w - bw) / 2), y0 = Math.floor(h * 0.15), y1 = Math.floor(h * 0.85);
  var lum = new Uint8ClampedArray(w * h), white = o.white || 225, black = o.black || 30, rr = CB.rng('img' + mods.length + (o.seed || 0));
  for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) {
    var on = false;
    if (y >= y0 && y < y1 && x >= x0 && x < x0 + bw) on = mods[Math.floor((x - x0) / mw)] === '1';
    lum[y * w + x] = on ? black : white;
  }
  if (o.blur) {   // box blur horizontally
    var out = new Uint8ClampedArray(w * h);
    for (var yy = 0; yy < h; yy++) for (var xx = 0; xx < w; xx++) {
      var s = 0, n = 0;
      for (var k = -o.blur; k <= o.blur; k++) { var xk = Math.max(0, Math.min(w - 1, xx + k)); s += lum[yy * w + xk]; n++; }
      out[yy * w + xx] = s / n;
    }
    lum = out;
  }
  if (o.noise) for (var q = 0; q < lum.length; q++) lum[q] = Math.max(0, Math.min(255, lum[q] + (rr() - 0.5) * 2 * o.noise));
  if (o.gradient) for (var g = 0; g < lum.length; g++) lum[g] = Math.max(0, lum[g] - Math.floor((g % w) / w * o.gradient));
  if (o.rotate) {   // 90° → barcode held vertically
    var rot = new Uint8ClampedArray(w * h);
    for (var ry = 0; ry < h; ry++) for (var rx = 0; rx < w; rx++) rot[rx * h + (h - 1 - ry)] = lum[ry * w + rx];
    return { lum: rot, w: h, h: w };
  }
  return { lum: lum, w: w, h: h };
}

test('reader: vendored ZXing decodes rendered EAN-13 / UPC-A / EAN-8 / Code-128 (clean, blurred, noisy, small, rotated)', function () {
  assert(CB.reader.available(), 'ZXing loaded');
  var r = CB.rng('codes'), ok = 0, total = 0, fails = [];
  function check(img, expect, label, scanKey) {
    total++;
    var res = CB.reader.decodeLuminance(img.lum, img.w, img.h);
    var got = res && res.text;
    var good = got === expect || (scanKey && res && CB.scan.validate(got, res.format).key === CB.scan.validate(expect).key);
    if (good) ok++; else fails.push(label + ' want ' + expect + ' got ' + JSON.stringify(res));
    return res;
  }
  for (var i = 0; i < 40; i++) {
    var code = randomEAN13(r);
    if (code[0] === '0') continue;
    var mods = ean13Modules(code);
    check(render(mods, { module: 3 }), code, 'clean');
    check(render(mods, { module: 2, blur: 1, noise: 30, seed: i }), code, 'blur+noise');
    check(render(mods, { module: 3, blur: 1, noise: 45, seed: i }), code, 'heavy noise');
    check(render(mods, { module: 2, gradient: 90, white: 200, black: 60, seed: i }), code, 'low contrast + shadow');
    check(render(mods, { module: 3, rotate: true }), code, 'rotated 90');
  }
  // mirrored webcam image (modules reversed left↔right) and very low contrast (TRY_HARDER stage)
  var hardOk = 0, hardN = 0;
  for (var mI = 0; mI < 15; mI++) {
    var mc = randomEAN13(r); if (mc[0] === '0') continue;
    check(render(ean13Modules(mc).split('').reverse().join(''), { module: 3, noise: 15, seed: mI }), mc, 'mirrored');
    var low = render(ean13Modules(mc), { module: 3, white: 160, black: 100, noise: 15, blur: 1, seed: mI });
    hardN++;
    var hr = CB.reader.decodeLuminance(low.lum, low.w, low.h, { hard: true });
    if (hr && hr.text === mc) hardOk++;
  }
  console.log('       very low contrast with hard pass: ' + hardOk + '/' + hardN);
  assert(hardOk / hardN >= 0.8, 'low contrast ' + hardOk + '/' + hardN);
  // UPC-A = EAN-13 with a leading 0 (zxing reports 12 digits as upc_a; the scan key must match)
  for (var u = 0; u < 10; u++) {
    var b = '0'; for (var d = 0; d < 11; d++) b += r.int(10);
    var upc13 = b + CB.scan.checkDigit(b), res = check(render(ean13Modules(upc13), { module: 3 }), upc13, 'upc-a', true);
    if (res) eq(CB.scan.decode(res.text, { format: res.format }).kind !== 'invalid', true);
  }
  for (var e = 0; e < 10; e++) {
    var b8 = ''; for (var d8 = 0; d8 < 7; d8++) b8 += r.int(10);
    var c8 = b8 + CB.scan.checkDigit(b8);
    var r8 = check(render(ean8Modules(c8), { module: 3, blur: 1 }), c8, 'ean-8');
    if (r8) eq(r8.format, 'ean_8');
  }
  // Code-128 (set B) via our own encoder
  ['CODEBEASTZ-01', 'GOAT_OS', 'r1-film-cam'].forEach(function (txt) {
    var res2 = check(render(code128Modules(txt), { module: 2, noise: 20 }), txt, 'code128 ' + txt);
    if (res2) eq(res2.format, 'code_128');
  });
  // a blank frame decodes to nothing, quickly
  var blank = render('', { width: 640, height: 480, noise: 40 }), t0 = Date.now();
  eq(CB.reader.decodeLuminance(blank.lum, blank.w, blank.h), null);
  var dt = Date.now() - t0;
  assert(dt < 400, 'empty frame must be cheap (G1 is ~6x slower): ' + dt + 'ms');
  console.log('       decoded ' + ok + '/' + total + ' rendered barcodes; empty 640x480 frame in ' + dt + 'ms');
  if (fails.length) console.log('       misses: ' + fails.slice(0, 5).join(' | '));
  assert(ok / total >= 0.95, 'decode rate ' + ok + '/' + total);
});

test('reader: decoded camera text flows into CB.scan.decode with the format hint', function () {
  var res = CB.reader.decodeLuminance(render(ean13Modules('9300601483402'), { module: 3 }).lum, render(ean13Modules('9300601483402'), { module: 3 }).w, 160);
  assert(res, 'decoded'); eq(res.text, '9300601483402'); eq(res.format, 'ean_13');
  var s = CB.scan.decode(res.text, { format: res.format, teamLevel: 5 });
  eq(s.kind, CB.scan.decode('9300601483402', { teamLevel: 5 }).kind);
});

queue.reduce(function (p, t) { return p.then(function () { return runOne(t[0], t[1]); }); }, Promise.resolve()).then(function () {
  console.log('\n' + passed + ' passed, ' + failed + ' failed');
  process.exit(failed ? 1 : 0);
});

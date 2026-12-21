/* CODEBEASTZ — tests/e2e.js (owner: GUI)
 * Plays a real session at the G1's 384x512 / DPR 1.25, driving the game ONLY through window.goat.input
 * (wheel / press / holdStart / holdEnd) like goat_os does. State is seeded via page.evaluate only where the
 * session would otherwise take hours (levels for breeding/evolving). Screenshots → tests/shots/.
 *   NODE_PATH=$(npm root -g) node tests/e2e.js
 */
const { open } = require('./lib');
let T, step = 0, fails = [];
const log = (...a) => console.log('  ', ...a);
function check(cond, msg) { if (!cond) { fails.push(msg); console.log('  FAIL:', msg); } else log('ok:', msg); }
async function shot(name) { step++; const n = String(step).padStart(2, '0') + '-' + name; await T.shot(n); log('shot', n); }
async function homeTo(idx) {
  await T.waitScreen('home');
  const cur = await T.eval(() => CB.ui.screens.home.sel);
  const n = await T.eval(() => CB.ui.HOME_MENU.length); let d = idx - cur; if (d > n / 2) d -= n; if (d < -n / 2) d += n;
  await T.wheel(d, 90); await T.wait(200); await T.press();
}
async function demoCode(kind, nth = 0) {
  // in the demo list, wheel to the nth code of a kind and press
  const idx = await T.eval(([k, n]) => { let c = 0; return CB.scan.DEMO_CODES.findIndex((d) => d.kind === k && !d.label.includes('SPECIAL') && !d.label.includes('HOLO') && (c++ === n)); }, [kind, nth]);
  await T.wheel(idx, 50); await T.press();
  return idx;
}
async function fightToCapture(capture) {
  // battle loop: weaken with moves, then capture (or just win)
  for (let guard = 0; guard < 80; guard++) {
    const s = await T.eval(() => { const b = CB.ui.screens.battle; return { scr: CB.ui.curName(), mode: b.mode, efrac: b.b && b.b.active(1) ? b.b.active(1).hp / b.b.active(1).stats.hp : 0, over: b.b && b.b.state === 'over' }; });
    if (s.scr !== 'battle') { await T.page.waitForFunction(() => !CB.ui.busy()); await T.wait(150); return T.screen(); }
    if (s.mode === 'anim') { await T.press(150); continue; }
    if (s.mode === 'after') { await T.press(250); continue; }
    if (s.mode === 'needSwitch') { await T.wheel(1); await T.press(300); continue; }
    if (s.mode === 'menu') {
      const sel = await T.eval(() => CB.ui.screens.battle.sel);
      if (capture && s.efrac < 1) {
        await T.wheel(3 - sel); await T.wait(150);
        if (!T._capShot) { T._capShot = 1; await shot('battle-menu-capture'); }
        await T.press(200);
        await shot('battle-capture-list');
        // pick the best shackle (last in list)
        const n = await T.eval(() => { const L = CB.ui.screens.battle.capList(); let bi = 0; L.forEach((o, i) => { if (parseInt(o.right) > parseInt(L[bi].right)) bi = i; }); return bi; });
        await T.wheel(n); await T.press(300);
        await T.wait(1200); await shot('battle-capture-anim');
        continue;
      }
      await T.wheel(-sel); await T.press(200);
      if (!T._moveShot) { T._moveShot = 1; await shot('battle-moves'); }
      // first ready damaging move
      const mi = await T.eval(() => { const o = CB.ui.screens.battle.b.options(); let i = o.moves.findIndex((m) => m.ready && m.power > 0); return i < 0 ? o.moves.findIndex((m) => m.ready) : i; });
      await T.wheel(Math.max(0, mi)); await T.press(300);
      if (!T._hitShot) { T._hitShot = 1; await T.wait(250); await shot('battle-hit'); }
      continue;
    }
    if (s.mode === 'moves' || s.mode === 'bag' || s.mode === 'capture' || s.mode === 'swap') { await T.hold(); continue; }
    await T.wait(200);
  }
  return 'timeout';
}

(async () => {
  T = await open();
  const t0 = Date.now();
  try {
    // ---- title → new game → intro ----
    await T.wait(700); await shot('title');
    await T.press(); await T.wait(200); await shot('title-menu');
    await T.press(); await T.waitScreen('intro'); await T.wait(2600); await shot('intro');
    await T.press(); await T.waitScreen('scan'); await T.wait(1800); await shot('scan-first-fakecam');
    check(await T.eval(() => CB.ui.cam.ready), 'fake camera stream is live on the scan screen');

    // ---- manual digit entry path (first scan): type 4006381333931 ----
    await T.press(); await T.waitScreen('digits');
    const code = '4006381333931';
    let pos = 0;
    for (const ch of code) { const d = +ch; let delta = d - pos; if (delta > 6) delta -= 12; if (delta < -6) delta += 12; await T.wheel(delta, 40); pos = d; await T.press(60); }
    await shot('digits-typed');
    // wheel to ok (index 11)
    { const sel = await T.eval(() => CB.ui.screens.digits.sel); let delta = 11 - sel; if (delta > 6) delta -= 12; await T.wheel(delta, 40); }
    await T.press(); await T.waitScreen('reveal'); await T.wait(1500); await shot('reveal-first-egg');
    check(await T.eval(() => CB.ui.screens.reveal.kind === 'egg'), 'first scan gives an egg');

    // ---- hatch ----
    await T.press(); await T.waitScreen('hatch');
    await T.press(); await T.wait(200); await shot('hatch-cold');
    for (let c = 0; c < 4; c++) { await T.wheel(9, 40); if (c === 1) await shot('hatch-warm'); await T.press(250); }
    await T.wait(300); await shot('hatch-burst');
    await T.wait(1200); await shot('hatch-reveal');
    await T.press(); await T.waitScreen('name');
    // name: z e d  (carousel starts on 'ok' = index 38; letters 0..25)
    for (const ch of 'zed') { const sel = await T.eval(() => CB.ui.screens.name.sel); let target = ch.charCodeAt(0) - 97, delta = target - sel; if (delta > 19) delta -= 39; if (delta < -19) delta += 39; await T.wheel(delta, 30); await T.press(80); }
    await shot('name');
    { const sel = await T.eval(() => CB.ui.screens.name.sel); let delta = 38 - sel; if (delta > 19) delta -= 39; if (delta < -19) delta += 39; await T.wheel(delta, 30); }
    await T.press(); await T.waitScreen('home'); await T.wait(600); await shot('home');
    check(await T.eval(() => CB.state.team.length === 1 && CB.state.team[0].nick === 'ZED'), 'starter kept and named ZED');
    check(await T.eval(() => !!localStorage.getItem('codebeastz:save')), 'game saved to localStorage');

    // give the starter a few levels so the first fights are fair, and a null shackle for a sure capture
    await T.eval(() => { CB.mon.gainXp(CB.state.team[0], 600); CB.mon.heal(CB.state.team[0]); CB.state.player.bag.null_shackle = 2; CB.game.save(); });

    // ---- scan → encounter → battle → capture → keep ----
    await homeTo(0); await T.waitScreen('scan'); await T.wheel(1); await T.press(); await T.waitScreen('demo'); await shot('demo-codes');
    await demoCode('encounter', 0); await T.waitScreen('reveal'); await T.wait(900); await shot('reveal-encounter-sting'); await T.wait(700); await shot('reveal-encounter');
    await T.press(); await T.waitScreen('battle'); await T.wait(1500); await shot('battle-start');
    let r = await fightToCapture(true);
    await T.wait(300);
    check(r === 'keep', 'battle ended with a capture → keep screen (got ' + r + ')');
    await shot('keep-captured');
    if (r === 'keep') { await T.press(); await T.waitScreen('home'); }
    check(await T.eval(() => CB.state.team.length === 2), 'captured beast joined the team');

    // ---- second encounter → capture → dissolve ----
    await homeTo(0); await T.waitScreen('scan'); await T.wheel(1); await T.press(); await T.waitScreen('demo');
    await demoCode('encounter', 1); await T.waitScreen('reveal'); await T.wait(1600);
    await T.press(); await T.waitScreen('battle'); await T.wait(1200);
    T._capShot = 1; T._moveShot = 1; T._hitShot = 1;
    r = await fightToCapture(true);
    for (let k = 2; r === 'home' && k <= 4; k++) {   // knocked it out before the shackle (a crit can do that): try another encounter code
      await homeTo(0); await T.waitScreen('scan'); await T.wheel(1); await T.press(); await T.waitScreen('demo');
      await demoCode('encounter', k); await T.waitScreen('reveal'); await T.wait(1600);
      await T.press(); await T.waitScreen('battle'); await T.wait(1200);
      r = await fightToCapture(true);
    }
    if (r === 'keep') {
      const scrap0 = await T.eval(() => CB.state.player.scrap);
      await T.wheel(1); await T.press(); await T.wait(400); await shot('dissolve-confirm');
      await T.wheel(1); await T.press(); await T.wait(700); await shot('dissolving');
      await T.wait(900); await T.press(); await T.waitScreen('home');
      check(await T.eval((s) => CB.state.player.scrap > s, scrap0), 'dissolve paid scrap');
    } else check(false, 'second capture reached keep (got ' + r + ')');

    // ---- item / heal / glitch reveals ----
    for (const k of ['item', 'heal', 'glitch']) {
      await homeTo(0); await T.waitScreen('scan'); await T.wheel(1); await T.press(); await T.waitScreen('demo');
      await demoCode(k, k === 'glitch' ? 2 : 0); await T.waitScreen('reveal'); await T.wait(1700); await shot('reveal-' + k);
      await T.press(); await T.wait(500);
    }
    // egg (goes to the rack)
    await homeTo(0); await T.waitScreen('scan'); await T.wheel(1); await T.press(); await T.waitScreen('demo');
    await demoCode('egg', 0); await T.waitScreen('reveal'); await T.wait(1700); await shot('reveal-egg-rack');
    await T.press(); await T.waitScreen('home');

    // ---- team / mon / box / bag ----
    await homeTo(1); await T.waitScreen('team'); await shot('team');
    await T.press(); await T.waitScreen('mon'); await shot('mon-detail');
    { const mi = await T.eval(() => CB.ui.screens.mon.actions().findIndex((a) => a.id === 'moves')); await T.wheel(mi); await T.press(); await T.wait(300); }    // moves
    if (await T.screen() === 'moves') { await shot('moves'); await T.hold(); }
    await T.hold(); await T.waitScreen('team');
    await T.wheel(-2); await T.press(); await T.waitScreen('box'); await shot('box-empty'); await T.hold(); await T.waitScreen('team'); await T.hold();
    await homeTo(6); await T.waitScreen('bag'); await shot('bag');
    // use a patch kit on someone (wheel to it)
    const pk = await T.eval(() => CB.ui.screens.bag.rows().findIndex((r) => r.id === 'scrap_snack'));
    if (pk >= 0) { await T.wheel(pk); await T.press(); await T.wait(300); await shot('bag-pick'); await T.press(); await T.wait(300); await shot('bag-used'); }
    await T.hold(); await T.waitScreen('home');

    // ---- train: strike (timing) + rush (mash) ----
    await homeTo(3); await T.waitScreen('train'); await shot('train');
    await T.press(); await T.waitScreen('trainGame'); await shot('train-ready');
    await T.press();
    for (let i = 0; i < 5; i++) {
      // press when the cursor is in the zone (poll the spec like a player watching the bar)
      for (let k = 0; k < 60; k++) { const ok = await T.eval(() => { const s = CB.ui.screens.trainGame, z = s.spec.zones[s.round]; return z && Math.abs(CB.train.cursorAt(s.spec, s.pt) - z.c) < z.w / 3; }); if (ok) break; await T.wait(15); }
      await T.press(60); if (i === 2) await shot('train-timing');
    }
    await T.wait(1400); await shot('train-result');
    check(await T.eval(() => CB.ui.screens.trainGame.res && CB.ui.screens.trainGame.res.ok), 'training applied');
    await T.hold(); await T.waitScreen('train');
    await T.wheel(2); await T.press(); await T.waitScreen('trainGame'); await T.press();
    for (let i = 0; i < 40; i++) await T.input('wheel', 1, 40);
    await shot('train-mash'); await T.wait(5200); await shot('train-mash-result');
    await T.hold(); await T.waitScreen('train'); await T.hold();

    // ---- breed (seed: two beasts at lv12 + scrap) ----
    await T.eval(() => { CB.state.team.forEach((m) => { if (m.lvl < 12) CB.mon.gainXp(m, CB.mon.xpFor(12) - m.xp); CB.mon.heal(m); }); CB.state.player.scrap += 300; CB.game.save(); });
    await homeTo(4); await T.waitScreen('breed'); await shot('breed-empty');
    await T.press(); await T.wait(200); await shot('breed-pick'); await T.press(); await T.wait(200);
    await T.wheel(1); await T.press(); await T.wait(200); await T.wheel(1); await T.press(); await T.wait(300);
    await shot('breed-ready');
    await T.wheel(2); await T.press(); await T.wait(900); await shot('breed-splicing'); await T.wait(1800); await shot('breed-egg');
    check(await T.eval(() => CB.state.eggs.length >= 2), 'bred egg in the rack');
    await T.press(); await T.waitScreen('home');

    // ---- hatch a rack egg (warm it by seeding steps = 0) ----
    await T.eval(() => { CB.state.eggs.forEach((e) => e.steps = 0); });
    await homeTo(6); await T.waitScreen('bag'); await T.press(); await T.waitScreen('hatch');
    for (let c = 0; c < 4; c++) { await T.wheel(9, 30); await T.press(200); }
    await T.wait(1500); await T.press(); await T.waitScreen('name'); await T.hold(); await T.waitScreen('keep'); await shot('keep-hatched');
    await T.press(); await T.wait(400);

    // ---- evolve: lead to lv16 ----
    await T.eval(() => { const m = CB.state.team[0]; const e = CB.mon.evolveInfo(m); if (e) CB.mon.gainXp(m, CB.mon.xpFor(Math.max(e.at, m.lvl)) - m.xp + 1); CB.game.save(); });
    await T.waitScreen('home'); await homeTo(1); await T.waitScreen('team'); await T.press(); await T.waitScreen('mon'); await shot('mon-evolve-ready');
    const ei = await T.eval(() => CB.ui.screens.mon.actions().findIndex((a) => a.id === 'evolve'));
    check(ei >= 0, 'evolve action offered at lv16');
    if (ei >= 0) {
      await T.wheel(ei); await T.press(); await T.waitScreen('evolve'); await T.wait(1500); await shot('evolve-morph'); await T.wait(2600); await shot('evolve-done');
      check(await T.eval(() => CB.ui.screens.evolve.phase === 'done'), 'evolution completed');
      await T.press(); await T.waitScreen('mon'); await T.hold(); await T.waitScreen('team'); await T.hold();
    }

    // ---- ROSTER 150: 2-stage evolve, a single that can't evolve, a final form ----
    await T.eval(() => {
      const st = CB.state, two = CB.mon.create(100, { level: 22 }), one = CB.mon.create(124, { level: 40 });
      two.mood = one.mood = 80; st.box.push(...st.team.slice(1)); st.team = [st.team[0], two, one]; CB.game.save();
      CB.dex.mark(100, 'normal', 'caught'); CB.dex.mark(124, 'normal', 'caught');
    });
    await T.waitScreen('home'); await homeTo(1); await T.waitScreen('team');
    await T.wheel(1); await T.press(); await T.waitScreen('mon'); await shot('mon-2stage-ready');
    check(await T.eval(() => CB.ui.G.evoStatus(CB.ui.screens.mon.m).text === 'evolve ready'), '2-stage base at lv22 says "evolve ready"');
    { const i2 = await T.eval(() => CB.ui.screens.mon.actions().findIndex((a) => a.id === 'evolve'));
      await T.wheel(i2); await T.press(); await T.waitScreen('evolve'); await T.wait(4300); await shot('evolve-2stage-done');
      check(await T.eval(() => CB.state.team[1].sp === 101), '2-stage line evolved 100 → 101 (' + await T.eval(() => CB.data.SPECIES[101].name) + ')');
      await T.press(); await T.waitScreen('mon'); await shot('mon-2stage-final');
      check(await T.eval(() => CB.ui.G.evoStatus(CB.state.team[1]).text === 'final form'), 'evolved 2-stage form says "final form"');
      await T.hold(); await T.waitScreen('team'); }
    await T.wheel(1); await T.press(); await T.waitScreen('mon'); await shot('mon-single-cant-evolve');
    check(await T.eval(() => CB.ui.G.evoStatus(CB.ui.screens.mon.m).text === "can't evolve" && CB.ui.screens.mon.actions().every((a) => a.id !== 'evolve')), 'single at lv40 says "can\'t evolve" and offers no evolve');
    await T.hold(); await T.waitScreen('team'); await T.hold(); await T.waitScreen('home');

    // ---- dex: mega hidden as ??? ----
    await homeTo(5); await T.waitScreen('dex');
    await T.wheel(-4); await T.wait(200); await shot('dex-mega-hidden');
    check(await T.eval(() => CB.ui.screens.dex.sel === 146 && CB.ui.G.isMega(146)), 'dex has 150 entries and #146 is a mega');
    await T.wheel(-44); await T.wait(150); await T.wheel(-1); await T.press(); await T.wait(300); await shot('dex-chain-2stage');
    await T.hold(); await T.hold(); await T.waitScreen('home');

    // ---- MEGA SHARD pickup reveal (glitch cache result injected) ----
    await T.eval(() => { const G = CB.ui.G; G._sc = G.scanCode; G.scanCode = () => ({ kind: 'glitch', glitch: 'cache', code: 'test-mega', format: 'ean13', item: { id: 'mega_shard', n: 1 }, text: 'GLITCH: a hidden cache! mega shard', cooldown: false }); });
    await homeTo(0); await T.waitScreen('scan'); await T.wheel(1); await T.press(); await T.waitScreen('demo'); await T.press();
    await T.waitScreen('reveal'); await T.wait(1700); await shot('reveal-mega-shard');
    check(await T.eval(() => CB.ui.screens.reveal.info.mega && CB.state.player.bag.mega_shard >= 1), 'mega shard pickup reveal, shard in the bag');
    await T.eval(() => { CB.ui.G.scanCode = CB.ui.G._sc; });
    await T.press(); await T.waitScreen('home');

    // ---- MEGA: not ready on the wrong beast, then IRONMAW lv46 → MEGA IRONMAW ----
    await T.eval(() => { const im = CB.mon.create(2, { level: 46 }); im.mood = 90; CB.state.box.push(CB.state.team[2]); CB.state.team[2] = im; CB.dex.mark(2, 'normal', 'caught'); CB.game.save(); });
    await homeTo(6); await T.waitScreen('bag');
    { const si = await T.eval(() => CB.ui.screens.bag.rows().findIndex((r) => r.id === 'mega_shard')); await T.wheel(si); }
    await T.press(); await T.wait(300); await shot('mega-pick');
    await T.press(); await T.wait(250); await shot('mega-not-ready');
    check(await T.eval(() => CB.ui.curName() === 'bag'), 'shard on an ineligible beast → "not ready", nothing used');
    { const si = await T.eval(() => CB.ui.screens.bag.rows().findIndex((r) => r.id === 'mega_shard')); await T.wheel(si - await T.eval(() => CB.ui.screens.bag.sel)); }
    await T.press(); await T.wait(300); await T.wheel(2); await T.press(); await T.wait(300); await shot('mega-confirm');
    const shards0 = await T.eval(() => CB.state.player.bag.mega_shard || 0);
    await T.wheel(1); await T.press(); await T.waitScreen('mega');
    await T.wait(700); await shot("mega-charge"); await T.wait(1000); await shot("mega-tear"); await T.wait(1900); await shot("mega-reveal");
    check(await T.eval((n) => CB.state.team[2].sp === 146 && (CB.state.player.bag.mega_shard || 0) === n - 1, shards0), 'IRONMAW became its MEGA (#146) and one shard was used');
    await T.wait(800); await T.press(); await T.waitScreen('mon'); await shot('mon-mega');
    check(await T.eval(() => CB.ui.G.evoStatus(CB.state.team[2]).text === 'mega form'), 'beast screen says "mega form"');
    await T.hold(); await T.waitScreen('team'); await T.hold(); await T.waitScreen('home');
    await homeTo(5); await T.waitScreen('dex'); await T.wheel(-4); await T.press(); await T.wait(400); await shot('dex-mega-detail');
    await T.hold(); await T.hold(); await T.waitScreen('home');

    // ---- arena ----
    await homeTo(2); await T.waitScreen('arena'); await shot('arena');
    await T.press(); await T.waitScreen('battle'); await T.wait(1500); await shot('arena-battle');
    T._capShot = 1; T._moveShot = 1; T._hitShot = 1;
    r = await fightToCapture(false); await T.wait(300); await shot('after-arena');
    check(r === 'arena' || r === 'evolve' || r === 'home', 'arena battle finished (back on ' + r + ')');
    if (r !== 'home') { await T.hold(); }

    // ---- dex ----
    await T.eval(() => { CB.ui.go('home', {}, { instant: true }); });
    await homeTo(5); await T.waitScreen('dex'); await shot('dex');
    const first = await T.eval(() => { for (let i = 0; i < 100; i++) if (CB.dex.isCaught(i)) return i; return 0; });
    await T.wheel(first); await T.press(); await T.wait(300); await shot('dex-detail');
    await T.hold(); await T.hold(); await T.waitScreen('home');

    // ---- options ----
    await homeTo(7); await T.waitScreen('options'); await shot('options');
    await T.press(); await T.wait(150); check(await T.eval(() => CB.ui.snd.level() === 'quiet'), 'sound level cycles to quiet');
    await T.wheel(2); await T.press(); await T.wait(300); await shot('options-reset-confirm');
    await T.hold(); await T.wait(200);   // cancel
    check(await T.eval(() => CB.state.team.length > 0), 'reset cancelled keeps the save');
    await T.hold(); await T.waitScreen('home');

    // ---- night: lead sleeps ----
    await T.eval(() => { CB.ui.G._asleep = CB.ui.G.asleep; CB.ui.G.asleep = () => true; });
    await T.wait(400); await shot('home-night');
    await T.eval(() => { CB.ui.G.asleep = CB.ui.G._asleep; });

    // ---- performance: 4x CPU throttle ----
    const cdp = await T.page.context().newCDPSession(T.page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    await T.eval(() => { CB.ui.frameTimes.length = 0; });
    await T.wait(2500);
    const homeFt = await T.eval(() => CB.ui.avgFrame());
    await homeTo(0); await T.waitScreen('scan'); await T.wait(1500);
    const scanFt = await T.eval(() => { CB.ui.frameTimes.length = 0; return 0; }); await T.wait(2000);
    const scanFt2 = await T.eval(() => CB.ui.avgFrame());
    const tIn = Date.now(); await T.press(); await T.waitScreen('digits', 3000); const lat = Date.now() - tIn;
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    log(`4x throttle: home frame ${homeFt.toFixed(1)} ms, scan frame ${scanFt2.toFixed(1)} ms, press→screen ${lat} ms`);
    check(homeFt < 33 && scanFt2 < 33, 'frames stay under the 33 ms budget at 4x CPU throttle');
    T.perf = { homeFt, scanFt: scanFt2, lat };
  } catch (e) {
    fails.push('exception: ' + e.message); console.error(e);
    await T.shot('zz-crash').catch(() => { });
  }
  check(T.errors.length === 0, 'no console errors' + (T.errors.length ? ': ' + T.errors.slice(0, 5).join(' | ') : ''));
  console.log(`\n${fails.length ? 'FAILED' : 'PASSED'}  ${step} screenshots, ${((Date.now() - t0) / 1000).toFixed(1)}s` + (fails.length ? '\n - ' + fails.join('\n - ') : ''));
  require('fs').writeFileSync(require('path').join(__dirname, 'shots', 'e2e-result.json'), JSON.stringify({ fails, errors: T.errors, perf: T.perf, at: new Date().toISOString() }, null, 1));
  await T.close();
  process.exit(fails.length ? 1 : 0);
})();

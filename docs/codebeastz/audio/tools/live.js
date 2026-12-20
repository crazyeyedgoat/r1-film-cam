// Live smoke test: real AudioContext in headless Chromium (autoplay allowed). Plays everything, switches tracks, checks
// the scheduler state and that no errors are thrown. usage: NODE_PATH=$(npm root -g) node audio/tools/live.js
const { chromium } = require('playwright'); const path = require('path');
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const p = await b.newPage(); const errs = [];
  p.on('pageerror', e => errs.push(String(e))); p.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.text()); });
  await p.goto('file://' + path.join(__dirname, '../preview.html'));
  const r = await p.evaluate(async () => {
    const sleep = ms => new Promise(r => setTimeout(r, ms)); const log = [];
    CB.sfx.unlock(); await sleep(200);
    log.push('ctx ' + CB._audio.peek().ctx.state);
    for (const n of CB.sfx.names) { CB.sfx.play(n, { p: 0.5, n: 2 }); await sleep(15); }
    for (const v of ['normal', 'special', 'holo', 0, 1, 2]) { CB.sfx.cry(66, v); CB.sfx.cry(99, v); }
    let d = []; for (let id = 0; id < 150; id += 11) d.push(CB.sfx.cry(id, 'holo').toFixed(2));
    log.push('cry durations ' + d.join(','));
    for (const id of [145, 146, 147, 148, 149]) for (const v of ['normal', 'holo']) CB.sfx.cry(id, v);
    log.push('mega ' + CB.sfx.play('mega') + ' megaShard ' + CB.sfx.play('megaShard'));
    // data path: fake CB.data with the DESIGN §7 fields
    const had = window.CB.data; window.CB.data = { SPECIES: [] };
    CB.data.SPECIES[120] = { tribe: 1, line: 30, stage: 1, stages: 2 }; CB.data.SPECIES[130] = { tribe: 0, stage: 0, stages: 1, rarity: 5 };
    CB.data.SPECIES[147] = { tribe: 1, stage: 0, stages: 1, megaOf: 53 };
    const dd = [120, 130, 147].map(i => JSON.stringify(CB.sfx._describe(i))); dd.forEach(x => log.push('describe ' + x));
    CB.sfx.cry(120, 'special'); CB.sfx.cry(130, 0); CB.sfx.cry(147, 'holo'); window.CB.data = had;
    CB.music.play('title'); await sleep(400); const t0 = CB._audio.peek().ctx.currentTime;
    CB.music.play('title'); log.push('same track keeps: ' + (CB.music.current() === 'title'));
    for (const t of CB.music.tracks) { CB.music.play(t, { fade: 0.2 }); await sleep(350); }
    log.push('current ' + CB.music.current());
    CB.music.setLevel('off'); await sleep(100); log.push('off -> current ' + CB.music.current());
    CB.music.setLevel('on'); await sleep(100); log.push('on -> current ' + CB.music.current());
    CB.sfx.setLevel('quiet'); log.push('play while quiet ' + CB.sfx.play('select')); CB.sfx.setLevel('off'); log.push('play while off ' + CB.sfx.play('select')); CB.sfx.setLevel('on');
    CB.sfx.loop('lowHp', 0.3); await sleep(700); CB.sfx.stopLoop('lowHp');
    CB.music.stop({ fade: 0.1 }); await sleep(1000); log.push('after stop ' + CB.music.current());
    log.push('ctx time advanced ' + (CB._audio.peek().ctx.currentTime - t0).toFixed(2) + 's');
    return log;
  });
  // boot with autoplay BLOCKED: it must wait silently, then join at the visual position on the first tap
  const b2 = await chromium.launch({ args: ['--autoplay-policy=document-user-activation-required'] });
  const p2 = await b2.newPage(); p2.on('pageerror', e => errs.push(String(e)));
  await p2.goto('file://' + path.join(__dirname, '../preview.html'));
  await p2.evaluate(async () => {   // simulate a phone: the context stays suspended and resume() refuses until a real tap
    const ch = CB._audio.get(); await ch.ctx.suspend(); const real = ch.ctx.resume.bind(ch.ctx); let tapped = false;
    addEventListener('pointerdown', () => { tapped = true; }, { capture: true, once: true });
    ch.ctx.resume = () => tapped ? real() : Promise.reject(new Error('not allowed'));
    window._boot = CB.sfx.boot({ short: false }); window._t0 = performance.now();
  });
  await p2.waitForTimeout(1500);
  const before = await p2.evaluate(() => ({ started: _boot.started, ctx: CB._audio.peek() ? CB._audio.peek().ctx.state : 'none' }));
  await p2.mouse.click(200, 300); await p2.waitForTimeout(300);
  const after = await p2.evaluate(() => ({ started: _boot.started, ctx: CB._audio.peek().ctx.state, joinedAtMs: Math.round(performance.now() - _t0) }));
  await p2.evaluate(() => _boot.skip()); await p2.waitForTimeout(200);
  const short = await p2.evaluate(() => { const c = CB.sfx.boot({ short: true }); return { started: c.started, dur: c.duration }; });
  r.push('boot locked: before tap ' + JSON.stringify(before) + ' / after tap ' + JSON.stringify(after) + ' / short boot (unlocked now) ' + JSON.stringify(short));
  await b2.close();
  console.log(r.join('\n')); console.log('errors:', errs.length ? errs : 'none'); await b.close();
})();

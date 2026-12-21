/* DATAVORE — tests/phone.js (owner: GUI)
 * PHONE EDITION e2e (DESIGN §8), 'web' mode with touch emulation, at 390x844 (iPhone UA, DPR 3) and 412x915 (Android UA, DPR 2.625).
 * Drives the handheld shell (dial swipe, A, B tap, B long-press, SCAN trigger) with real touch events, plus direct taps on screen rows.
 * Covers: first-launch boot (long) + tap-to-skip → loading → title, a short boot on relaunch, install hint, new game → first scan → hatch → home,
 * SCAN trigger, row taps, a wild battle (fight + run), B as back, long-press B as hold, landscape guard, tablet centring.
 *   NODE_PATH=$(npm root -g) node tests/phone.js
 */
const { open } = require('./lib');
let fails = [], shots = 0;
const check = (c, m) => { console.log((c ? '   ok: ' : '   FAIL: ') + m); if (!c) fails.push(m); };
const UA = {
  ios: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
  android: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36'
};

async function run(dev) {
  console.log(`\n== ${dev.name} ${dev.w}x${dev.h} ==`);
  const T = await open({ g1: false, boot: true, w: dev.w, h: dev.h, dpr: dev.dpr, noWait: true, ctx: { isMobile: true, hasTouch: true, userAgent: dev.ua } });
  global.__T = T;
  const P = T.page, cdp = await P.context().newCDPSession(P);
  const shot = async (n) => { shots++; await P.screenshot({ path: `${__dirname}/shots/p-${dev.name}-${n}.png` }); };
  const touch = async (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  const tapAt = async (x, y, hold = 60) => { await touch('touchStart', x, y); await T.wait(hold); await touch('touchEnd'); await T.wait(140); };
  const L = () => T.eval(() => CB.ui.shellLayout());
  const btn = async (name, hold) => {
    const { box, L: l } = await L(), c = l[name];
    const x = box.x + (c.w != null ? c.x + c.w / 2 : c.x), y = box.y + (c.h != null ? c.y + c.h / 2 : c.y);
    await tapAt(x, y, hold);
  };
  const dial = async (steps) => {   // swipe the roller: + = down
    const { box, L: l } = await L(), d = l.dial, x = box.x + d.x + d.w / 2, y0 = box.y + d.y + d.h / 2 - (steps > 0 ? 40 : -40);
    await touch('touchStart', x, y0);
    for (let i = 1; i <= Math.abs(steps); i++) { await touch('touchMove', x, y0 + Math.sign(steps) * i * 24); await T.wait(40); }
    await touch('touchEnd'); await T.wait(160);
  };
  const tapScreen = async (lx, ly) => {   // tap a point of the 240x320 game screen
    const r = await P.locator('#stage').boundingBox(); await tapAt(r.x + lx / 240 * r.width, r.y + ly / 320 * r.height);
  };
  const scr = () => T.screen();

  // ---- boot (first launch: long) ----
  await P.waitForFunction(() => window.CB && CB.ui && CB.ui.bootInfo, null, { timeout: 8000 });
  await T.wait(1000); await shot('01-boot-goat');
  await T.wait(1800); await shot('02-boot-identity');
  const b1 = await T.eval(() => CB.ui.bootInfo());
  check(b1.first && b1.len >= 5000, 'first launch plays the long boot (' + b1.len + ' ms)');
  check(await T.eval(() => CB.platform.kind === 'web' && CB.ui.isPhone() && document.documentElement.classList.contains('phone')), "platform 'web' → phone layout");
  await tapAt(dev.w / 2, dev.h / 2); await T.wait(250);
  if ((await T.eval(() => CB.ui.bootInfo().phase)) === 'boot') { await tapAt(dev.w / 2, dev.h / 2); }   // first tap may only unlock sound
  await T.wait(250); await shot('03-loading');
  await P.waitForFunction(() => CB.ui.curName() === 'title' && !document.getElementById('bootcv'), null, { timeout: 8000 });
  check(true, 'tap skips the boot → loading → title');
  await T.wait(1600);
  const hint = await T.eval(() => CB.ui.curName() === 'msg');
  await shot('04-title' + (hint ? '-installhint' : ''));
  check(hint, 'one-time install hint shows (' + dev.name + ')');
  if (hint) await btn('a');
  check(await T.eval(() => /DATAVORE/.test(CB.TITLE) && document.title === CB.TITLE.toLowerCase()), 'title from CB.TITLE (' + await T.eval(() => CB.TITLE) + ')');

  // ---- geometry ----
  const geo = await T.eval(() => { const r = document.getElementById('stage').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, vw: innerWidth, sy: scrollY, sw: document.documentElement.scrollWidth }; });
  check(geo.w >= dev.w * 0.8 && Math.abs(geo.h / geo.w - 4 / 3) < 0.02, `game screen ${Math.round(geo.w)}x${Math.round(geo.h)} fills the width at 3:4`);
  check(geo.sw <= geo.vw && geo.sy === 0, 'no horizontal overflow / page scroll');

  // ---- new game via the shell ----
  await btn('a'); await btn('a'); await T.waitScreen('intro');
  check(true, 'A = press (title → new game → intro)');
  await btn('scan'); await T.waitScreen('scan'); await T.wait(1200); await shot('05-scan-first');
  check(await T.eval(() => CB.ui.cam.ready), 'camera view live on the scan screen (JS reader path)');
  await dial(1);
  check(await T.eval(() => CB.ui.screens.scan.sel === 1), 'dial swipe down = wheel +1');
  await btn('a'); await T.waitScreen('demo'); await btn('a'); await T.waitScreen('reveal'); await T.wait(1500); await btn('a');
  await T.waitScreen('hatch'); await btn('a');
  // phone egg-warming: A taps only (no swiping); count taps per crack
  let taps = 0;
  for (let c = 0; c < 4; c++) { for (let k = 0; k < 6 && (await T.eval(() => CB.ui.screens.hatch.crack)) <= c && (await scr()) === 'hatch' && (await T.eval(() => CB.ui.screens.hatch.phase)) === 'warm'; k++) { await btn('a'); taps++; } }
  check(taps <= 12, `egg hatched with ${taps} A taps and no swiping`);
  await T.wait(1400); await shot('06-hatched'); await btn('a'); await T.waitScreen('name');
  await btn('b'); await T.waitScreen('home'); await T.wait(500); await shot('07-home');
  check(await T.eval(() => CB.state.team.length === 1), 'B (back) skipped naming → starter on the team, home');

  // ---- SCAN trigger from home, direct row taps, battle ----
  await btn('scan'); await T.waitScreen('scan');
  check(true, 'SCAN trigger jumps from home to the scanner');
  await tapScreen(80, 228 + 17 * 1 + 8); await T.waitScreen('demo');
  check(true, 'tapping a menu row on the screen works');
  await tapScreen(80, 48 + 17 + 8); await T.waitScreen('reveal'); await T.wait(1600); await shot('08-reveal');
  await btn('a'); await T.waitScreen('battle'); await T.wait(1500); await shot('09-battle');
  // fight once: A (fight) → A (first move)
  await btn('a'); await btn('a'); await T.wait(300); await shot('10-battle-hit');
  for (let i = 0; i < 30 && (await T.eval(() => CB.ui.screens.battle.mode)) === 'anim'; i++) await btn('a');
  // long-press B in the move menu is a hold (back) too
  await btn('a'); await btn('b', 600);
  check(await T.eval(() => CB.ui.screens.battle.mode === 'menu'), 'long-press B = hold (moves → menu)');
  await dial(4); await btn('a');   // run
  for (let i = 0; i < 40 && (await T.eval(() => CB.ui.curName() === 'battle' && !CB.ui.busy() && CB.ui.screens.battle.mode !== 'done')); i++) { await btn('a'); await T.wait(120); }
  await T.waitScreen('home');
  check(true, 'ran from the wild battle back home');

  // ---- B = back from a menu screen ----
  await dial(5); await btn('a'); await T.waitScreen('dex'); await shot('11-dex');
  await btn('b'); await T.waitScreen('home');
  check(true, 'B = back (dex → home)');

  // ---- relaunch: short boot ----
  await P.reload(); await P.waitForFunction(() => window.CB && CB.ui && CB.ui.bootInfo, null, { timeout: 8000 }); await T.wait(700);
  const b2 = await T.eval(() => CB.ui.bootInfo()); await shot('12-boot-short');
  check(!b2.first && b2.len <= 6000 && b2.len < 9000, 'relaunch plays the short boot (' + b2.len + ' ms)');
  await P.waitForFunction(() => CB.ui.curName() === 'title', null, { timeout: 10000 });

  check(T.errors.length === 0, 'no console errors' + (T.errors.length ? ': ' + T.errors.slice(0, 4).join(' | ') : ''));
  await T.close();
}

async function quick(name, w, h, extra) {
  const T = await open({ g1: false, w, h, dpr: 2, ctx: { isMobile: !extra, hasTouch: true }, query: '?boot=0' });
  await T.wait(900); await T.page.screenshot({ path: `${__dirname}/shots/p-${name}.png` }); shots++;
  const r = await T.eval(() => { const s = document.getElementById('stage').getBoundingClientRect(); return { cx: s.x + s.width / 2, vw: innerWidth, rot: getComputedStyle(document.getElementById('rotate')).display }; });
  await T.close();
  return { r, errors: T.errors };
}

(async () => {
  for (const d of [{ name: '390', w: 390, h: 844, dpr: 3, ua: UA.ios }, { name: '412', w: 412, h: 915, dpr: 2.625, ua: UA.android }]) {
    try { await run(d); } catch (e) { fails.push(d.name + ' exception: ' + e.message.split('\n')[0] + ' @ ' + (e.stack.split('\n').find((l) => l.includes('phone.js')) || '').trim()); console.log(e.message.split('\n')[0]); if (global.__T) { console.log('screen:', await global.__T.screen().catch(() => '?')); await global.__T.page.screenshot({ path: __dirname + '/shots/p-zz-' + d.name + '.png' }).catch(() => { }); await global.__T.close().catch(() => { }); } }
  }
  console.log('\n== extra layouts ==');
  let q = await quick('360x640', 360, 640); check(q.errors.length === 0, '360x640 renders, no errors');
  q = await quick('tablet-820x1180', 820, 1180, true); check(Math.abs(q.r.cx - q.r.vw / 2) < 2, 'tablet: shell centred');
  q = await quick('landscape-844x390', 844, 390); check(q.r.rot === 'flex', 'landscape phone → "turn it upright"');
  console.log(`\n${fails.length ? 'FAILED' : 'PASSED'}  ${shots} screenshots` + (fails.length ? '\n - ' + fails.join('\n - ') : ''));
  process.exit(fails.length ? 1 : 0);
})();

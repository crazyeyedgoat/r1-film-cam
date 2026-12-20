/* CODEBEASTZ — tests/input.js (owner: GUI)
 * Input router checks at 384x512 / DPR 1.25:
 *  1. goat_os fires BOTH goat.input(...) and the rabbit window event for every wheel/press (see MainActivity.kt):
 *     the game must act once, not twice.
 *  2. the rabbit window events alone (no goat bridge) still work (r1 creations path).
 *  3. hold = back; double/triple are ignored (goat_os owns them).
 *  4. touch: tap a list row, drag = wheel.
 *  5. camera blocked (no fake device, permission denied) → scan screen shows "camera blocked", manual entry still works.
 */
const { open } = require('./lib');
const { chromium } = require('playwright');
let fails = [];
const check = (c, m) => { console.log((c ? '   ok: ' : '   FAIL: ') + m); if (!c) fails.push(m); };
(async () => {
  // --- 1-3: goat_os style double dispatch ---
  let T = await open();
  await T.wait(500);
  await T.press(); await T.wait(200);                                 // title: start → menu
  const goatBoth = (js) => T.page.evaluate(js);
  // the exact strings MainActivity.kt evaluates
  await goatBoth("window.goat && goat.input && goat.input('wheel', 1); window.dispatchEvent(new Event('scrollDown'))"); await T.wait(150);
  check(await T.eval(() => CB.ui.screens.title.sel) === 1, 'wheel via goat.input + scrollDown moves ONE step');
  await goatBoth("window.goat && goat.input && goat.input('wheel', -1); window.dispatchEvent(new Event('scrollUp'))"); await T.wait(150);
  check(await T.eval(() => CB.ui.screens.title.sel) === 0, 'wheel back up one step');
  await goatBoth("window.goat && goat.input && goat.input('double', 0)"); await T.wait(150);
  check(await T.screen() === 'title', 'double press is ignored by the game');
  await goatBoth("window.goat && goat.input && goat.input('press', 0); window.dispatchEvent(new Event('sideClick'))"); await T.wait(500);
  check(await T.screen() === 'intro', 'press via goat.input + sideClick acts once (new game → intro)');
  await goatBoth("window.goat && goat.input && goat.input('holdStart', 0)"); await goatBoth("window.dispatchEvent(new Event('longPressStart'))");
  await T.wait(200); await goatBoth("window.goat && goat.input && goat.input('holdEnd', 0)"); await goatBoth("window.dispatchEvent(new Event('longPressEnd'))");
  await T.wait(500);
  check(await T.screen() === 'title', 'hold = back (intro → title), once');
  check(T.errors.length === 0, 'no console errors (goat path)' + (T.errors.length ? ': ' + T.errors.join(' | ') : ''));
  await T.close();

  // --- 2: rabbit events only ---
  T = await open();
  await T.wait(500);
  await T.eval(() => window.dispatchEvent(new Event('sideClick'))); await T.wait(200);
  await T.eval(() => window.dispatchEvent(new Event('scrollDown'))); await T.wait(150);
  check(await T.eval(() => CB.ui.screens.title.started && CB.ui.screens.title.sel === 1), 'rabbit-only events (sideClick/scrollDown) drive the game');
  // --- 4: touch ---
  await T.eval(() => window.dispatchEvent(new Event('scrollUp'))); await T.wait(150);
  const box = await T.page.locator('#stage').boundingBox();
  const L = (x, y) => [box.x + x / 240 * box.width, box.y + y / 320 * box.height];
  const [tx, ty] = L(100, 236 + 8);   // first menu row ('new game')
  await T.page.mouse.click(tx, ty); await T.wait(500);
  check(await T.screen() === 'intro', 'tap on a menu row picks it');
  await T.close();

  // --- 5: camera blocked ---
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 384, height: 512 }, deviceScaleFactor: 1.25 });
  const { serve } = require('./lib'); const { srv, url } = await serve();
  const p = await ctx.newPage(); const errs = [];
  await p.addInitScript(() => { window.GoatNative = { isNative: () => true }; });
  p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  await p.goto(url + '?screen=scan&boot=0'); await p.waitForTimeout(2500);
  const st = await p.evaluate(() => ({ s: CB.ui.curName(), err: CB.ui.cam.err, ready: CB.ui.cam.ready }));
  await p.screenshot({ path: __dirname + '/shots/x-scan-camera-blocked.png' });
  check(st.s === 'scan' && !st.ready && !!st.err, 'no camera → scan screen stays up with "' + st.err + '"');
  await p.evaluate(() => goat.input('press', 0)); await p.waitForTimeout(500);
  check(await p.evaluate(() => CB.ui.curName()) === 'digits', 'manual entry reachable without a camera');
  check(errs.length === 0, 'no console errors (camera blocked)' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close(); srv.close();
  console.log(fails.length ? '\nFAILED\n - ' + fails.join('\n - ') : '\nPASSED');
  process.exit(fails.length ? 1 : 0);
})();

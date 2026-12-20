/* DATAVORE — tests/pocket.js (owner: GUI)
 * POCKET version (the G1, platform 'g1') at 384x512 / DPR 1.25 with a fake window.GoatNative that records calls:
 *  - the DATAVORE intro: long on first launch, short after, side-button press skips, drawn at device pixels (480x640),
 *    boot haptics handed to GoatNative.vibrate as one JSON pattern, then loading → title
 *  - goat_os's native scanner: scanStart(rect) on the scan screen, onPocketScan → onCode → reveal, scanKeepFocus on a read,
 *    scanStop on every way out (result, back, page hide), flip = restart with front, onPocketScanError → web camera fallback
 *  - in-game haptics through GoatNative.vibrate
 *   NODE_PATH=$(npm root -g) node tests/pocket.js
 */
const { open } = require('./lib');
let fails = [], shots = 0;
const check = (c, m) => { console.log((c ? '   ok: ' : '   FAIL: ') + m); if (!c) fails.push(m); };
const FAKE = () => {
  const calls = window.__gn = [];
  const rec = (n) => (...a) => { calls.push([n, ...a]); };
  window.GoatNative = {
    isNative: () => true, scanAvailable: () => true,
    scanStart: rec('scanStart'), scanStop: rec('scanStop'), scanKeepFocus: rec('scanKeepFocus'), vibrate: rec('vibrate'),
    scanInfo: () => JSON.stringify({ running: true, frames: 42, ms: 18, focus: 0.31, size: '1280x960' })
  };
};
(async () => {
  const T = await open({ boot: true, noWait: true, init: FAKE });
  const P = T.page, shot = async (n) => { shots++; await P.screenshot({ path: `${__dirname}/shots/k-${n}.png` }); };
  const calls = (n) => T.eval((n) => window.__gn.filter((c) => c[0] === n), n);
  try {
    // ---- intro (first launch) ----
    await P.waitForFunction(() => window.CB && CB.ui && CB.ui.bootInfo, null, { timeout: 8000 });
    await T.wait(1500); await shot('01-boot-goat');
    await T.wait(5000); await shot('02-boot-mid');
    const b1 = await T.eval(() => Object.assign(CB.ui.bootInfo(), { cw: document.getElementById('bootcv').width, ch: document.getElementById('bootcv').height, kind: CB.platform.kind }));
    check(b1.kind === 'g1' && b1.first && b1.len >= 12000, `pocket plays the long intro on first launch (${b1.len} ms)`);
    check(b1.cw === 480 && b1.ch === 640, `intro drawn at device pixels (${b1.cw}x${b1.ch})`);
    const vib = await calls('vibrate');
    check(vib.length >= 1 && Array.isArray(JSON.parse(vib[0][1])) && JSON.parse(vib[0][1]).length > 3, 'boot haptics sent to GoatNative.vibrate as one JSON pattern (' + (vib.length ? JSON.parse(vib[0][1]).length : 0) + ' pulses)');
    await T.input('wheel', 1); await T.input('holdStart'); await T.input('holdEnd');
    check((await T.eval(() => CB.ui.bootInfo().phase)) === 'boot', 'wheel/hold do nothing during the intro');
    await T.press(); await T.wait(300);
    if ((await T.eval(() => CB.ui.bootInfo().phase)) === 'boot') await T.press();
    await T.wait(250); await shot('03-loading');
    await P.waitForFunction(() => CB.ui.curName() === 'title' && !document.getElementById('bootcv'), null, { timeout: 8000 });
    await T.wait(500); await shot('04-title');
    check(true, 'side-button press skips → loading → title');
    check(await T.eval(() => /DATAVORE/.test(document.title.toUpperCase())), 'pocket title is DATAVORE');

    // ---- native scanner, first scan ----
    await T.press(); await T.press(); await T.waitScreen('intro'); await T.press(); await T.waitScreen('scan'); await T.wait(600);
    await shot('05-scan-native');
    let st = await calls('scanStart');
    const sr = await T.eval(() => document.getElementById('stage').getBoundingClientRect().toJSON());
    check(st.length === 1, 'scanStart called once on entering the scan screen');
    if (st.length) {
      const [, x, y, w, h, front] = st[0];
      check(x > sr.x && y > sr.y && x + w < sr.x + sr.width && y + h < sr.y + sr.height * 0.62 && w > 250 && front === false, `native preview rect inside the viewfinder (${x},${y} ${w}x${h}, front=${front})`);
    }
    check(await T.eval(() => !CB.ui.cam.stream && document.getElementById('cam').style.display === 'none'), 'no getUserMedia / <video> while the native scanner runs');
    await T.eval(() => window.onPocketScan('4006381333931', 'ean_13'));
    await T.wait(200);
    check((await calls('scanKeepFocus')).length === 1 && (await calls('scanStop')).length >= 1, 'a read → scanKeepFocus + scanStop');
    await T.waitScreen('reveal'); await T.wait(1500); await shot('06-reveal');
    check(await T.eval(() => CB.ui.screens.reveal.kind === 'egg' && CB.ui.screens.reveal.a.format === 'ean_13'), 'onPocketScan → onCode → first egg (format passed on)');
    // hatch + home (a few in-game haptics on the way)
    await T.press(); await T.waitScreen('hatch'); await T.press();
    for (let c = 0; c < 4; c++) { await T.wheel(10, 30); await T.press(200); }
    await T.wait(1500); await T.press(); await T.waitScreen('name'); await T.hold(); await T.waitScreen('home');
    const vib2 = await calls('vibrate');
    check(vib2.length > 2, 'in-game haptics (crack/hatch) go to GoatNative.vibrate (' + (vib2.length - 1) + ' calls)');

    // ---- every way out stops the preview ----
    await T.eval(() => { window.__gn.length = 0; });
    await T.press(); await T.waitScreen('scan');            // home menu starts on scan
    check(await T.eval(() => CB.ui.pocketScan.on), 'scan from home: native preview on');
    await T.hold(); await T.wait(30);
    check(await T.eval(() => !CB.ui.pocketScan.on && window.__gn.some((c) => c[0] === 'scanStop')), 'hold (back) stops the preview at once');
    await T.waitScreen('home');
    await T.press(); await T.waitScreen('scan');
    await T.wheel(2); await T.press(); await T.wait(200);   // flip
    st = await calls('scanStart');
    check(st.length >= 2 && st[st.length - 1][5] === true && st[st.length - 2][5] === false, 'flip restarts the preview with the front camera');
    await T.eval(() => window.dispatchEvent(new Event('pagehide')));
    check(await T.eval(() => !CB.ui.pocketScan.on), 'page hide (double-press exit) stops the preview');
    await T.wheel(-2); await T.press(); await T.waitScreen('digits');
    check(await T.eval(() => !CB.ui.pocketScan.on), 'manual digits still there; preview off');
    await T.hold(); await T.waitScreen('scan'); await T.wait(200);
    check(await T.eval(() => CB.ui.pocketScan.on), 'back on the scan screen: preview on again');
    // scanner error → web camera fallback
    await T.eval(() => window.onPocketScanError('camera busy'));
    await T.wait(1500); await shot('07-scan-fallback');
    check(await T.eval(() => !CB.ui.pocketScan.on && !CB.ui.screens.scan.pocket && CB.ui.cam.ready), 'onPocketScanError → the web camera + JS reader take over');
    await T.hold(); await T.waitScreen('home');

    // ---- relaunch: short intro ----
    await P.reload(); await P.waitForFunction(() => window.CB && CB.ui && CB.ui.bootInfo, null, { timeout: 8000 }); await T.wait(600);
    const b2 = await T.eval(() => CB.ui.bootInfo()); await shot('08-boot-short');
    check(!b2.first && b2.len <= 6000, `relaunch plays the short intro (${b2.len} ms)`);
    await P.waitForFunction(() => CB.ui.curName() === 'title', null, { timeout: 12000 });
  } catch (e) { fails.push('exception: ' + e.message.split('\n')[0]); console.log(e); await shot('zz-crash').catch(() => { }); }
  check(T.errors.length === 0, 'no console errors' + (T.errors.length ? ': ' + T.errors.slice(0, 4).join(' | ') : ''));
  console.log(`\n${fails.length ? 'FAILED' : 'PASSED'}  ${shots} screenshots` + (fails.length ? '\n - ' + fails.join('\n - ') : ''));
  await T.close(); process.exit(fails.length ? 1 : 0);
})();

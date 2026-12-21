/* DATAVORE — tests/link.js (owner: GUI)
 * LINK (DESIGN §9), two devices:
 *  - offline codes: share my team (QR + text) → the other device scans the QR off the first one's screen through the
 *    real scan screen (fake camera fed with a frame of the QR) → ghost battle; gift code made → redeemed → keep
 *  - live link: two pages joined by a real CB.link Session pair whose messages travel page → node → page as JSON
 *    (the same JSON path PeerJS's data channel takes; real WebRTC through a local broker is CODE's tests/link.browser.js)
 *    → lobby → battle invite/accept → lockstep live battle to the end → trade (offer, confirm, swap) → disconnect.
 *  Pocket (384x512, goat.input only) on one side, phone web (390x844, touch) on the other.
 *   NODE_PATH=$(npm root -g) node tests/link.js
 */
const { open } = require('./lib');
const fs = require('fs'), path = require('path');
let fails = [], shots = 0;
const check = (c, m) => { console.log((c ? '   ok: ' : '   FAIL: ') + m); if (!c) fails.push(m); };
const SEED = (name, sps) => `(() => { if (sessionStorage.getItem('seeded')) return; sessionStorage.setItem('seeded', '1');
  window.__seed = { name: '${name}', sps: ${JSON.stringify(sps)} }; })()`;
async function seed(T) {
  await T.eval(() => {
    const s = window.__seed; CB.game.newGame(s.name);
    s.sps.forEach((sp, i) => { const m = CB.mon.create(sp, { level: 14 + i }); CB.game.keep(m); });
    CB.state.flags.started = true; CB.game.save(); CB.ui.go('home', {}, { instant: true });
  });
  await T.wait(400);
}
(async () => {
  const A = await open({ init: SEED('ALICE', [9, 30, 64]) });                              // pocket
  const B = await open({ g1: false, w: 390, h: 844, dpr: 3, ctx: { isMobile: true, hasTouch: true }, init: SEED('BOB', [3, 40, 75]) });   // phone web
  const shot = async (T, n) => { shots++; await T.page.screenshot({ path: path.join(__dirname, 'shots', 'l-' + n + '.png') }); };
  try {
    await seed(A); await seed(B);
    // ---- A: home → LINK (wheel up from scan) → share my team ----
    await A.wheel(-1); await A.press(); await A.waitScreen('link'); await shot(A, '01-pocket-link-menu');
    await A.press(); await A.waitScreen('linkShare'); await A.wait(300); await shot(A, '02-pocket-team-qr');
    const teamCode = await A.eval(() => CB.ui.screens.linkShare.a.code);
    check(/^DV1-T-/.test(teamCode), 'team code made: ' + teamCode.slice(0, 18) + '… (' + teamCode.length + ' chars)');
    // grab the QR off A's screen and feed it to B's camera
    const qrPng = await A.page.locator('#stage').screenshot();
    fs.writeFileSync('/tmp/dv-qr.png', qrPng);
    const decoded = await B.eval(async (b64) => {
      const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
      const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; c.getContext('2d').drawImage(img, 0, 0);
      const Z = window.ZXing, h = new Map(); h.set(Z.DecodeHintType.POSSIBLE_FORMATS, [Z.BarcodeFormat.QR_CODE]); h.set(Z.DecodeHintType.TRY_HARDER, true);
      const r = new Z.MultiFormatReader(); r.setHints(h);
      try { return r.decode(new Z.BinaryBitmap(new Z.HybridBinarizer(new Z.HTMLCanvasElementLuminanceSource(c)))).getText(); } catch (e) { return 'ERR ' + e; }
    }, qrPng.toString('base64'));
    check(decoded === teamCode, 'the on-screen QR decodes back to the team code (ZXing, from a screenshot)');
    // B: scan screen → the read goes through scan.onCode (the path every scanner uses) → ghost
    await B.eval(() => CB.ui.go('scan', {}, { instant: true })); await B.waitScreen('scan');
    await B.eval((c) => CB.ui.screens.scan.onCode(c, 'camera', 'qr_code'), decoded);
    await B.waitScreen('linkCode'); await B.wait(400); await shot(B, '03-phone-ghost-found');
    check(await B.eval(() => CB.ui.screens.linkCode.p.ok && CB.ui.screens.linkCode.p.kind === 'team' && CB.ui.screens.linkCode.p.name === 'ALICE'), 'scanner routes a DV1-T code → ghost of ALICE');
    await B.eval(() => CB.ui.input('press', 0)); await B.waitScreen('battle'); await B.wait(1500); await shot(B, '04-phone-ghost-battle');
    check(await B.eval(() => CB.ui.screens.battle.b.opts && CB.ui.screens.battle.b.opts.ghost && !CB.ui.screens.battle.b.options().canCapture), 'ghost battle: arena AI, no capture');
    for (let i = 0; i < 1500 && (await B.screen()) === 'battle'; i++) {
      const m = await B.eval(() => CB.ui.screens.battle.mode);
      if (m === 'menu') await B.eval(() => { const s = CB.ui.screens.battle; s.mode = 'moves'; const o = s.b.options(); s.sub = Math.max(0, o.moves.findIndex((x) => x.ready)); CB.ui.input('press', 0); });
      else if (m === 'moves') await B.eval(() => CB.ui.input('holdStart', 0));
      else if (m === 'needSwitch') { await B.eval(() => { const s = CB.ui.screens.battle, L = s.swapList(); s.sub = L.findIndex((x) => x.ok); CB.ui.input('press', 0); }); }
      else await B.eval(() => CB.ui.input('press', 0));
      await B.wait(120);
    }
    { const scr = await B.screen(), n = await B.eval(() => CB.link.ghosts().length);
      check(scr === "ghosts" && n === 1, `ghost battle ends → ghosts list (screen ${scr}, saved ${n}, mode ${await B.eval(() => CB.ui.screens.battle.mode + "|" + CB.ui.screens.battle.b.state + "|" + CB.ui.screens.battle.msg)})`); }
    await shot(B, '05-phone-ghosts');

    // ---- gift: A makes one, B redeems it (once) ----
    await A.hold(); await A.waitScreen('link'); await A.wheel(4); await A.press(); await A.wait(400);
    await A.wheel(1); await A.press(); await A.wait(300); await shot(A, '06-pocket-gift-confirm');
    await A.wheel(1); await A.press(); await A.waitScreen('linkShare'); await A.wait(300); await shot(A, '07-pocket-gift-qr');
    const giftCode = await A.eval(() => CB.ui.screens.linkShare.a.code);
    check(/^DV1-G-/.test(giftCode) && (await A.eval(() => CB.state.team.length + CB.state.box.length)) === 2, 'gift code made, the beast left ALICE');
    await B.eval(() => CB.ui.go('scan', {}, { instant: true })); await B.waitScreen('scan');
    await B.eval((c) => CB.ui.screens.scan.onCode(c, 'camera', 'qr_code'), giftCode);
    await B.waitScreen('linkCode'); await B.wait(300); await shot(B, '08-phone-gift');
    await B.eval(() => CB.ui.input('press', 0)); await B.waitScreen('keep'); await B.wait(300); await shot(B, '09-phone-gift-keep');
    check(await B.eval(() => CB.state.team.length + CB.state.box.length) === 4, 'gift redeemed into BOB\'s collection');
    await B.eval(() => CB.ui.input('press', 0)); await B.waitScreen('link');
    await B.eval((c) => CB.ui.go('linkCode', { text: c }), giftCode); await B.waitScreen('linkCode');
    await B.eval(() => CB.ui.input('press', 0)); await B.wait(300);
    check(await B.eval(() => CB.ui.curName() === 'linkCode'), 'a gift redeems only once ("already redeemed")');
    await B.eval(() => CB.ui.go('home', {}, { instant: true }));

    // ---- live link: a Session pair, each page drives its own UI ----
    await A.page.exposeFunction('__toB', (m) => B.page.evaluate((x) => window.__in && window.__in(x), m));
    await B.page.exposeFunction('__toA', (m) => A.page.evaluate((x) => window.__in && window.__in(x), m));
    const wireUp = (T, role, out) => T.eval(([role, out]) => {
      const s = new CB.link.Session(role); s.code = 'TESTX';
      window.__in = (m) => s.receive(m);
      CB.ui.go(role === 'host' ? 'linkHost' : 'linkJoin', { session: s }, { instant: true });
      setTimeout(() => { if (role === 'host') { s.state = 'waiting'; s.emit('ready', { code: 'TESTX' }); } }, 200);
      setTimeout(() => { s.attach({ send: (m) => window[out](JSON.parse(JSON.stringify(m))), close: () => { } }); }, 1200);
    }, [role, out]);
    await A.hold(); await A.waitScreen('link');
    await wireUp(A, 'host', '__toB'); await wireUp(B, 'guest', '__toA');
    await A.wait(700); await shot(A, '09b-pocket-host-code'); await shot(B, '09c-phone-joining');
    await A.waitScreen('linkLobby'); await B.waitScreen('linkLobby'); await A.wait(300);
    await shot(A, '10-pocket-lobby'); await shot(B, '11-phone-lobby');
    check(await A.eval(() => CB.ui.linkLive.s.peer.name) === 'BOB' && await B.eval(() => CB.ui.linkLive.s.peer.name) === 'ALICE', 'linked: both see each other\'s trainer name');
    // battle: A invites, B accepts
    await A.press(); await B.waitScreen('confirm'); await shot(B, '12-phone-invite');
    await B.eval(() => { CB.ui.screens.confirm.sel = 1; CB.ui.input('press', 0); });
    await A.waitScreen('battle', 10000); await B.waitScreen('battle', 10000); await A.wait(1500);
    await shot(A, '13-pocket-live-battle'); await shot(B, '14-phone-live-battle');
    let sawWait = false;
    for (let i = 0; i < 400; i++) {
      const [sa, sb] = [await A.screen(), await B.screen()];
      if (sa !== 'battle' && sb !== 'battle') break;
      for (const T of [A, B]) {
        if ((await T.screen()) !== 'battle') continue;
        const m = await T.eval(() => CB.ui.screens.battle.mode);
        if (m === 'wait') { sawWait = true; if (!T._waitShot) { T._waitShot = 1; await shot(T, T === A ? '15-pocket-waiting' : '15-phone-waiting'); } }
        else if (m === 'menu') await T.eval(() => { const s = CB.ui.screens.battle; s.mode = 'moves'; const o = s.b.options(); s.sub = Math.max(0, o.moves.findIndex((x) => x.ready)); CB.ui.input('press', 0); });
        else if (m === 'needSwitch') await T.eval(() => { const s = CB.ui.screens.battle, L = s.swapList(); s.sub = L.findIndex((x) => x.ok); CB.ui.input('press', 0); });
        else if (m === 'moves') await T.eval(() => CB.ui.input('holdStart', 0));
        else await T.eval(() => CB.ui.input('press', 0));
      }
      await A.wait(90);
    }
    check(sawWait, 'a side that locked in first shows "waiting for <friend>…"');
    await A.waitScreen('linkLobby', 15000); await B.waitScreen('linkLobby', 15000);
    const res = [await A.eval(() => CB.ui.linkLive.s.battle.view(CB.ui.linkLive.s.battle.battle.result).result), await B.eval(() => CB.ui.linkLive.s.battle.view(CB.ui.linkLive.s.battle.battle.result).result)];
    check((res[0] === 'win' && res[1] === 'lose') || (res[0] === 'lose' && res[1] === 'win') || (res[0] === 'draw' && res[1] === 'draw'), 'live battle ended consistently on both sides (' + res.join(' / ') + '), back in the lobby');
    // trade
    const aBefore = await A.eval(() => CB.game.all().map((m) => m.sp).sort().join(','));
    await A.wheel(1); await A.press(); await A.waitScreen('linkTrade');
    await A.press(); await A.wait(300); await A.press(); await A.wait(400);              // offer → first beast
    await B.waitScreen('linkTrade', 8000);
    await B.eval(() => { CB.ui.input('press', 0); }); await B.wait(300); await B.eval(() => CB.ui.input('press', 0)); await B.wait(400);
    await shot(A, '16-pocket-trade-offers');
    await A.wheel(1); await A.press(); await A.wait(300);                                 // confirm
    await B.eval(() => { CB.ui.screens.linkTrade.sel = 1; CB.ui.input('press', 0); }); await B.wait(300);
    await A.wait(600); await shot(A, '17-pocket-trade-swap'); await A.wait(1300); await shot(A, '18-pocket-trade-done'); await shot(B, '19-phone-trade-done');
    const aAfter = await A.eval(() => CB.game.all().map((m) => m.sp).sort().join(','));
    check(aBefore !== aAfter && (await A.eval(() => CB.ui.screens.linkTrade.anim && !!CB.ui.screens.linkTrade.anim.got)), 'trade swapped one beast each way (' + aBefore + ' → ' + aAfter + ')');
    // disconnect from B; A notices
    await B.eval(() => CB.ui.input('press', 0)); await B.waitScreen('linkLobby');
    await B.eval(() => { CB.ui.linkClose(); CB.ui.go('link', {}); });
    await A.wait(800);
    check(['link', 'linkLobby'].includes(await A.screen()) && (await A.eval(() => !CB.ui.linkLive || CB.ui.linkLive.status !== 'connected')), 'friend disconnects → the pocket leaves the link');
    await shot(A, '20-pocket-after-disconnect');
  } catch (e) { fails.push('exception: ' + e.message.split('\n')[0]); console.log(e); await shot(A, 'zz-A').catch(() => { }); await shot(B, 'zz-B').catch(() => { }); }
  check(A.errors.length === 0 && B.errors.length === 0, 'no console errors' + (A.errors.concat(B.errors).length ? ': ' + A.errors.concat(B.errors).slice(0, 4).join(' | ') : ''));
  console.log(`\n${fails.length ? 'FAILED' : 'PASSED'}  ${shots} screenshots` + (fails.length ? '\n - ' + fails.join('\n - ') : ''));
  await A.close(); await B.close(); process.exit(fails.length ? 1 : 0);
})();

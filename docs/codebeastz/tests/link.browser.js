#!/usr/bin/env node
/* DATAVORE — real two-browser LINK test (owner: CODE).
 * Starts a LOCAL PeerJS broker (npm `peer`, with its bundled express) + a static server for docs/codebeastz, opens two separate headless Chromium
 * browsers (two players), links them over real WebRTC with CB.link.host()/join(), plays a full live battle and a trade,
 * and checks error paths (unknown code, busy host).
 *
 *   NODE_PATH=$(npm root -g):/tmp/peersrv/node_modules node tests/link.browser.js
 * Needs: playwright (global) and `peer` (e.g. `mkdir /tmp/peersrv && cd /tmp/peersrv && npm i peer`).
 */
'use strict';
var http = require('http'), fs = require('fs'), path = require('path');
var ROOT = path.resolve(__dirname, '..');
var chromium = require('playwright').chromium;
var peerPkg;
try { peerPkg = require('peer'); } catch (e) {
  try { peerPkg = require('/tmp/peersrv/node_modules/peer'); } catch (e2) { console.error('needs the `peer` package (npm i peer)'); process.exit(2); }
}
// the broker: PeerJS's own signalling server mounted on a plain http server bound to 127.0.0.1 (IPv4 only, no express needed)
function startBroker() {
  var express;
  try { express = require('express'); } catch (e) { express = require(path.join(path.dirname(require.resolve('peer')), '..', '..', 'express')); }
  var app = express(), srv = http.createServer(app);
  app.use('/', peerPkg.ExpressPeerServer(srv, { path: '/' }));   // routes register on express's mount event
  srv.listen(PEER_PORT, '127.0.0.1');
  return srv;
}
var PEER_PORT = 9123, WEB_PORT = 9124;
var SCRIPTS = ['vendor/peerjs-1.5.5.min.js', 'vendor/zxing-library-0.21.3.min.js', 'src/rng.js', 'src/data.js', 'src/mon.js', 'src/scan.js',
  'src/battle.js', 'src/breed.js', 'src/train.js', 'src/save.js', 'src/state.js', 'src/qr.js', 'src/link.js'];
var PAGE = '<!doctype html><meta charset=utf-8><title>link test</title><body>' + SCRIPTS.map(function (s) { return '<script src="' + s + '"></script>'; }).join('') +
  '<script>CB.link.config.host="127.0.0.1";CB.link.config.port=' + PEER_PORT + ';CB.link.config.path="/";CB.link.config.secure=false;CB.link.config.iceServers=[];</script></body>';

var passed = 0, failed = 0;
function ok(c, msg) { if (c) { passed++; console.log('  ok   ' + msg); } else { failed++; console.log('  FAIL ' + msg); } }

function serve() {
  return http.createServer(function (req, res) {
    var u = decodeURIComponent(req.url.split('?')[0]);
    if (u === '/' || u === '/__link.html') { res.writeHead(200, { 'content-type': 'text/html' }); return res.end(PAGE); }
    var f = path.join(ROOT, u);
    if (f.indexOf(ROOT) !== 0 || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': /\.js$/.test(f) ? 'application/javascript' : 'application/octet-stream' });
    fs.createReadStream(f).pipe(res);
  }).listen(WEB_PORT, '127.0.0.1');
}

(async function () {
  var broker = startBroker();
  var web = serve();
  var bA = await chromium.launch(), bB = await chromium.launch(), bC = await chromium.launch();
  var A = await bA.newPage(), B = await bB.newPage(), C = await bC.newPage();
  [A, B, C].forEach(function (p, i) { p.on('pageerror', function (e) { console.log('  [page ' + 'ABC'[i] + ' error] ' + e); }); });
  var url = 'http://127.0.0.1:' + WEB_PORT + '/__link.html';
  await Promise.all([A.goto(url), B.goto(url), C.goto(url)]);
  function setup(p, name, sps) {
    return p.evaluate(function (a) {
      CB.game.newGame(a.name); CB.save.reset();
      a.sps.forEach(function (sp, i) { CB.game.keep(CB.mon.create(sp, { level: 25 + i * 3, nick: i === 0 ? a.name + 'S PET' : '' })); });
      window.log = [];
      return CB.link.available();
    }, { name: name, sps: sps });
  }
  ok(await setup(A, 'ALICE', [2, 53, 68]) && await setup(B, 'BOB', [33, 36, 66]) && await setup(C, 'CAROL', [5]), 'CB.link.available() in Chromium');

  try {
    // ---- connect ----
    var code = await A.evaluate(function () {
      return new Promise(function (res, rej) {
        window.S = CB.link.host();
        S.on('ready', function (e) { res(e.code); }); S.on('error', function (e) { rej(new Error(e.why)); });
        S.on('connected', function (e) { window.peerName = e.peer.name; });
      });
    });
    ok(/^[A-Z]{5}$/.test(code), 'host got a 5-letter link code: ' + code);
    var bPeer = await B.evaluate(function (code) {
      return new Promise(function (res, rej) {
        window.S = CB.link.join(code.toLowerCase());
        S.on('connected', function (e) { res(e.peer.name); }); S.on('error', function (e) { rej(new Error(e.why)); });
      });
    }, code);
    ok(bPeer === 'ALICE', 'guest connected over WebRTC, sees ALICE');
    await A.waitForFunction(function () { return window.peerName === 'BOB'; });
    ok(true, 'host sees BOB');

    // ---- busy host + unknown code ----
    var busy = await C.evaluate(function (code) {
      return new Promise(function (res) {
        var s = CB.link.join(code);
        s.on('connected', function () { res('connected?'); }); s.on('disconnected', function (e) { res(e.reason); }); s.on('error', function (e) { res(e.why); });
        setTimeout(function () { res('nothing'); }, 15000);
      });
    }, code);
    ok(busy === 'busy', 'a third device is turned away: ' + busy);
    var nope = await C.evaluate(function () {
      return new Promise(function (res) { var s = CB.link.join('QQQQQ'); s.on('error', function (e) { res(e.why + ': ' + e.msg); }); setTimeout(function () { res('nothing'); }, 15000); });
    });
    ok(/^noSuchCode/.test(nope), 'unknown code → ' + nope);

    // ---- live battle ----
    var drive = function () {
      window.ended = null; window.turns = 0;
      S.on('battleInvite', function () { S.acceptBattle(); });
      S.on('battle', function (lb) {
        window.LB = lb;
        var act = function () {
          if (lb.state !== 'choose' || lb.battle.state === 'over') return;
          var o = lb.options();
          if (lb.battle.state === 'needSwitch') lb.choose({ switch: o.canSwitch[0] });
          else { var r = o.moves.filter(function (m) { return m.ready; }); lb.choose({ move: r.length ? r[Math.floor(Math.random() * r.length)].i : 0 }); }
        };
        lb.on('events', function () { setTimeout(act, 5); });
        lb.on('end', function (e) { window.ended = { result: e.result, hash: lb.battle.stateHash(), turn: lb.battle.turn, desync: !!e.desync, reward: lb.reward().length }; });
      });
    };
    await A.evaluate(drive); await B.evaluate(drive);
    await A.evaluate(function () { return S.inviteBattle(); });
    await A.waitForFunction(function () { return window.ended; }, null, { timeout: 60000 });
    await B.waitForFunction(function () { return window.ended; }, null, { timeout: 60000 });
    var eA = await A.evaluate(function () { return window.ended; }), eB = await B.evaluate(function () { return window.ended; });
    ok(eA.hash === eB.hash && eA.turn === eB.turn && !eA.desync, 'live battle: same final state on both browsers (' + eA.turn + ' turns)');
    ok((eA.result === 'win' && eB.result === 'lose') || (eA.result === 'lose' && eB.result === 'win') || (eA.result === 'draw' && eB.result === 'draw'),
      'mirrored results: alice ' + eA.result + ', bob ' + eB.result);
    ok(eA.reward > 0 && eB.reward > 0, 'both got rewards');

    // ---- trade ----
    var tr = function () {
      window.tdone = null;
      S.on('trade', function (t) { if (t.state === 'done') window.tdone = { got: t.received.sp, gave: t.gave.sp, ot: t.received.ot && t.received.ot.name }; });
      return S.trade.offer(CB.state.team[1]).ok;
    };
    ok(await A.evaluate(tr) && await B.evaluate(tr), 'both offered');
    await A.waitForFunction(function () { return S.trade.state === 'ready'; });
    await B.waitForFunction(function () { return S.trade.state === 'ready'; });
    await A.evaluate(function () { S.trade.confirm(); });
    await B.evaluate(function () { S.trade.confirm(); });
    await A.waitForFunction(function () { return window.tdone; }, null, { timeout: 20000 });
    await B.waitForFunction(function () { return window.tdone; }, null, { timeout: 20000 });
    var tA = await A.evaluate(function () { return { t: window.tdone, team: CB.state.team.concat(CB.state.box).map(function (m) { return m.sp; }), saved: !!CB.save.load() }; });
    var tB = await B.evaluate(function () { return { t: window.tdone, team: CB.state.team.concat(CB.state.box).map(function (m) { return m.sp; }) }; });
    ok(tA.t.got === 36 && tA.t.gave === 53 && tB.t.got === 53 && tB.t.gave === 36, 'trade swapped FRANKENKONG ↔ SEWERGATOR');
    ok(tA.team.indexOf(53) < 0 && tA.team.indexOf(36) >= 0 && tB.team.indexOf(36) < 0 && tB.team.indexOf(53) >= 0, 'saves reflect the swap');
    ok(tA.t.ot === 'BOB' && tB.t.ot === 'ALICE', 'original trainer remembered');

    // ---- leaving ends the link on the other side ----
    await A.evaluate(function () { window.gone = null; S.on('disconnected', function (e) { window.gone = e.reason; }); });
    await B.evaluate(function () { S.close(); });
    await A.waitForFunction(function () { return window.gone; }, null, { timeout: 40000 });
    ok((await A.evaluate(function () { return window.gone; })) === 'peerLeft', 'host is told the friend left');
  } catch (e) {
    failed++; console.log('  FAIL ' + (e && e.stack || e));
  }
  await bA.close(); await bB.close(); await bC.close();
  web.close(); broker.close();
  console.log('\n' + passed + ' passed, ' + failed + ' failed');
  process.exit(failed ? 1 : 0);
})();

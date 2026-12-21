/* CODEBEASTZ — ui/main.js (owner: GUI) — boot: fonts, options, first screen. */
(function () {
  'use strict';
  var U = CB.ui;
  function start() {
    var o = U.G.opts();
    if (o.sound) U.snd.level(o.sound);
    if (o.scanlines === false) U.scanlines = false;
    try { if (U.G.hasSave()) U.G.load(); } catch (e) { console.error(e); }
    try { var rec = CB.link && CB.link.recover ? CB.link.recover() : []; if (rec && rec.length) setTimeout(function () { U.toast(rec[0].text, 2600, U.C.rust2); }, 2500); } catch (e) { }
    var b = document.getElementById('boot'); if (b) b.remove();
    document.title = U.title().toLowerCase();
    U.init();
    var q = new URLSearchParams(location.search);
    if (U.isPhone && U.isPhone()) {
      U.phoneInit();
      var go = function () { U.go(q.get('screen') || 'title', {}, { instant: true }); U.after(1200, function () { U.maybeInstallHint(); }); };
      if (q.get('boot') === '0') go(); else U.phoneBoot(go);
    } else if (U.mode && U.mode() === 'g1' && U.phoneBoot && CB.art && CB.art.drawBoot && q.get('boot') !== '0') {
      U.phoneBoot(function () { U.go(q.get('screen') || 'title', {}, { instant: true }); });    // POCKET: the DATAVORE intro, then the title
    } else U.go(q.get('screen') || 'title', {}, { instant: true });
  }
  var fonts = document.fonts && document.fonts.load ? Promise.all([document.fonts.load('16px VT323'), document.fonts.load('16px "Share Tech Mono"')]) : Promise.resolve();
  Promise.race([fonts, new Promise(function (r) { setTimeout(r, 1500); })]).then(start, start);
})();

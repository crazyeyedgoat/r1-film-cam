#!/usr/bin/env node
/* Makes every icon the Android app and the PWA need, from ONE source:
 *   - ART's files if present:  docs/codebeastz/art/icons/icon-foreground.png (transparent, 432x432, art inside the
 *     central 264x264 safe zone) and optional art/icons/icon-full.png (square, opaque).
 *   - otherwise a placeholder composed from CB.art sprites (a barcode, a red scan laser and a beast leaking out).
 * Writes: android mipmap-(dpi)/ic_launcher(.png|_round.png|_foreground.png) and docs/codebeastz/icons/*.png
 * Needs Playwright (headless Chromium). Run locally:  NODE_PATH=$(npm root -g) node scripts/make-icons.js
 * The outputs are committed, so CI never needs a browser. */
'use strict';
var fs = require('fs'), path = require('path');
var { chromium } = require('playwright');
var APP = path.resolve(__dirname, '..'), GAME = path.resolve(APP, '../../docs/codebeastz');
var RES = path.join(APP, 'android/app/src/main/res'), WEB = path.join(GAME, 'icons');
var ART_FG = path.join(GAME, 'art/icons/adaptive-fg.png'), ART_FULL = path.join(GAME, 'art/icons/icon-1024.png');   // ART's files

(async function () {
  var b = await chromium.launch(), p = await b.newPage();
  await p.setContent('<html><body style="margin:0;background:#000"></body></html>');
  var haveArt = fs.existsSync(ART_FG);
  if (!haveArt) await p.addScriptTag({ path: path.join(GAME, 'art/sprites.js') });
  var fgData = haveArt ? 'data:image/png;base64,' + fs.readFileSync(ART_FG).toString('base64') : null;
  var fullData = fs.existsSync(ART_FULL) ? 'data:image/png;base64,' + fs.readFileSync(ART_FULL).toString('base64') : null;
  // draw(kind, size) → PNG base64. kind: 'fg' (transparent adaptive foreground), 'full' (square opaque), 'round', 'maskable'
  var draw = async function (kind, size) {
    return p.evaluate(async function (a) {
      var kind = a.kind, S = a.size, c = document.createElement('canvas'); c.width = c.height = S;
      var g = c.getContext('2d'); g.imageSmoothingEnabled = false;
      function load(src) { return new Promise(function (r) { var i = new Image(); i.onload = function () { r(i); }; i.src = src; }); }
      // the foreground art on a 108-unit grid (adaptive icon), drawn into a box of side `box` at (ox, oy)
      async function foreground(ox, oy, box) {
        if (a.fg) { g.drawImage(await load(a.fg), ox, oy, box, box); return; }
        var u = box / 108, cx = ox + box / 2;
        // barcode in terminal green, inside the 66-unit safe zone
        var bars = [3, 1, 2, 1, 1, 3, 1, 2, 2, 1, 1, 2, 3, 1, 1, 2, 1, 3, 2, 1, 1, 2, 3], bw = 1.6 * u, x = cx - bars.reduce(function (s2, w) { return s2 + w; }, 0) * bw / 2, top = oy + 34 * u, h = 40 * u;
        bars.forEach(function (w, i) { if (i % 2 === 0) { g.fillStyle = i % 4 ? '#3fa868' : '#7dffa0'; g.fillRect(Math.round(x), Math.round(top), Math.max(1, Math.round(w * bw)), Math.round(h)); } x += w * bw; });
        // beast leaking out of the code (GLITCHCAT, a tuxedo glitch cat; not Scrapwire)
        if (window.CB && CB.art && CB.art.getSprite) {
          var spr = CB.art.getSprite(67, 'normal', 0), k = Math.max(1, Math.floor(44 * u / 32));
          g.drawImage(spr, Math.round(cx - 16 * k), Math.round(oy + 26 * u - 4 * k), 32 * k, 32 * k);
        }
        // red scan laser
        g.fillStyle = 'rgba(209,26,42,0.35)'; g.fillRect(cx - 36 * u, oy + 60 * u, 72 * u, 4 * u);
        g.fillStyle = '#ff4a57'; g.fillRect(cx - 36 * u, oy + 61.5 * u, 72 * u, Math.max(1, 1.2 * u));
      }
      if (kind === 'fg') { await foreground(0, 0, S); }
      else {
        if (a.full && kind !== 'maskable') { g.drawImage(await load(a.full), 0, 0, S, S); }
        else {
          g.fillStyle = '#030504'; g.fillRect(0, 0, S, S);
          // faint scanlines
          g.fillStyle = 'rgba(125,255,160,0.05)'; for (var y = 0; y < S; y += Math.max(2, S / 64)) g.fillRect(0, y, S, Math.max(1, S / 256));
          var box = kind === 'maskable' ? S : S * 108 / 72;   // legacy icons show the 72-unit middle of the 108 grid
          await foreground((S - box) / 2, (S - box) / 2, box);
        }
        if (kind === 'round') { var r = document.createElement('canvas'); r.width = r.height = S; var rg = r.getContext('2d'); rg.beginPath(); rg.arc(S / 2, S / 2, S / 2, 0, 7); rg.clip(); rg.drawImage(c, 0, 0); c = r; }
      }
      return c.toDataURL('image/png').split(',')[1];
    }, { kind: kind, size: size, fg: fgData, full: fullData });
  };
  var save = function (file, b64) { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, Buffer.from(b64, 'base64')); };
  var D = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
  for (var k in D) {
    var dir = path.join(RES, 'mipmap-' + k);
    save(path.join(dir, 'ic_launcher.png'), await draw('full', Math.round(48 * D[k])));
    save(path.join(dir, 'ic_launcher_round.png'), await draw('round', Math.round(48 * D[k])));
    save(path.join(dir, 'ic_launcher_foreground.png'), await draw('fg', Math.round(108 * D[k])));
  }
  // Capacitor's legacy splash.png files are unused on Android 12+ (system splash) but shown on 8-11: make them plain dark + icon
  var splashDirs = fs.readdirSync(RES).filter(function (d) { return /^drawable/.test(d) && fs.existsSync(path.join(RES, d, 'splash.png')); });
  for (var i = 0; i < splashDirs.length; i++) save(path.join(RES, splashDirs[i], 'splash.png'), await draw('maskable', 288));
  save(path.join(WEB, 'icon-192.png'), await draw('full', 192));
  save(path.join(WEB, 'icon-512.png'), await draw('full', 512));
  save(path.join(WEB, 'icon-maskable-512.png'), await draw('maskable', 512));
  save(path.join(WEB, 'apple-touch-icon.png'), await draw('full', 180));
  save(path.join(WEB, 'favicon-32.png'), await draw('full', 32));
  await b.close();
  console.log('icons written (' + (haveArt ? "ART's art/icons" : 'placeholder from CB.art sprites') + ')');
})().catch(function (e) { console.error(e); process.exit(1); });

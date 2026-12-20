#!/usr/bin/env node
/* Copies the game from docs/codebeastz into www/ (Capacitor's webDir), only what the app needs, and stamps the app name
 * from CB.TITLE (docs/codebeastz/src/platform.js) into capacitor.config.json and the Android strings.xml.
 * Usage: node scripts/copy-web.js   (run from apps/codebeastz-android) */
'use strict';
var fs = require('fs'), path = require('path');
var APP = path.resolve(__dirname, '..');
var SRC = path.resolve(APP, '../../docs/codebeastz');
var OUT = path.join(APP, 'www');

function rm(p) { fs.rmSync(p, { recursive: true, force: true }); }
function copy(rel, filter) {
  var from = path.join(SRC, rel), to = path.join(OUT, rel);
  if (!fs.existsSync(from)) return 0;
  var st = fs.statSync(from), n = 0;
  if (st.isDirectory()) {
    fs.readdirSync(from).forEach(function (f) { n += copy(path.join(rel, f), filter); });
    return n;
  }
  if (filter && !filter(rel)) return 0;
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(from, to);
  return 1;
}
var notDocs = function (rel) { return !/(^|\/)(README|CHECK|CONCEPTS|DESIGN|HANDOFF)[^/]*\.md$/.test(rel) && !/preview\.html$/.test(rel); };
var jsOnly = function (rel) { return /\.js$/.test(rel); };

rm(OUT);
fs.mkdirSync(OUT, { recursive: true });
var n = 0;
['index.html', 'manifest.webmanifest', 'sw.js', 'favicon.ico'].forEach(function (f) { n += copy(f); });
n += copy('vendor');
n += copy('src', jsOnly);
n += copy('ui', notDocs);
n += copy('art', function (rel) { return /^art\/[^/]+\.js$/.test(rel) || /^art\/icons\//.test(rel); });
n += copy('audio', function (rel) { return /^audio\/[^/]+\.js$/.test(rel); });
if (!fs.existsSync(path.join(OUT, 'index.html'))) { console.error('copy-web: docs/codebeastz/index.html not found'); process.exit(1); }

// name from CB.TITLE (single source of truth)
var title = 'CODEBEASTZ';
try {
  var m = /CB\.TITLE\s*=\s*['"]([^'"]+)['"]/.exec(fs.readFileSync(path.join(SRC, 'src/platform.js'), 'utf8'));
  if (m) title = m[1];
} catch (e) { }
var cfgPath = path.join(APP, 'capacitor.config.json');
var cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
if (cfg.appName !== title) { cfg.appName = title; fs.writeFileSync(cfgPath, JSON.stringify(cfg, null, 2) + '\n'); }
var strings = path.join(APP, 'android/app/src/main/res/values/strings.xml');
if (fs.existsSync(strings)) {
  var x = fs.readFileSync(strings, 'utf8')
    .replace(/(<string name="app_name">)[^<]*(<\/string>)/, '$1' + title + '$2')
    .replace(/(<string name="title_activity_main">)[^<]*(<\/string>)/, '$1' + title + '$2');
  fs.writeFileSync(strings, x);
}
// app icon source for the adaptive icon step (ART's art/icons/, if present)
console.log('copy-web: ' + n + ' files → www/, app name "' + title + '"');

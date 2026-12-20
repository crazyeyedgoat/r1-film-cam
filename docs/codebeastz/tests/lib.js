/* CODEBEASTZ — tests/lib.js (owner: GUI). Shared Playwright helpers.
 * Serves docs/codebeastz over http://127.0.0.1 (secure context for getUserMedia), opens it at the G1's
 * 384x512 CSS px / DPR 1.25, and drives it only through window.goat.input like goat_os does. */
const http = require('http'), fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const ROOT = path.resolve(__dirname, '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.woff2': 'font/woff2', '.json': 'application/json', '.ogg': 'audio/ogg', '.txt': 'text/plain' };

function serve() {
  return new Promise((res) => {
    const srv = http.createServer((req, rsp) => {
      let p = decodeURIComponent(req.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html';
      const f = path.join(ROOT, p);
      if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { rsp.writeHead(404); rsp.end('nf'); return; }
      rsp.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(rsp);
    });
    srv.listen(0, '127.0.0.1', () => res({ srv, url: 'http://127.0.0.1:' + srv.address().port + '/' }));
  });
}

async function open(opts = {}) {
  const { srv, url } = await serve();
  const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
  const ctx = await browser.newContext(Object.assign({ viewport: { width: opts.w || 384, height: opts.h || 512 }, deviceScaleFactor: opts.dpr || 1.25, permissions: ['camera'] }, opts.ctx || {}));
  const page = await ctx.newPage();
  const errors = [], logs = [];
  page.on('console', (m) => { const t = m.type(); if (t === 'error') errors.push(m.text()); else if (t === 'warning') logs.push('warn: ' + m.text()); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('requestfailed', (r) => errors.push('requestfailed: ' + r.url()));
  page.on('response', (r) => { if (r.status() >= 400) errors.push('http ' + r.status() + ': ' + r.url()); });
  if (opts.clear !== false) await page.addInitScript(() => { if (!sessionStorage.getItem('cbz-test-init')) { localStorage.clear(); sessionStorage.setItem('cbz-test-init', '1'); } });
  // G1 runs inside goat_os's WebView, which exposes window.GoatNative → platform 'g1'. Phone tests pass {g1:false}.
  if (opts.g1 !== false) await page.addInitScript(() => { window.GoatNative = { isNative: () => true }; });
  if (opts.init) await page.addInitScript(opts.init);
  // the pocket/phone intro plays on every launch; tests skip it (?boot=0) unless they ask for it ({boot:true})
  let q = opts.query || '';
  if (!opts.boot && !/[?&]boot=/.test(q)) q += (q ? '&' : '?') + 'boot=0';
  await page.goto(url + q);
  if (!opts.noWait) await page.waitForFunction(() => window.CB && CB.ui && CB.ui.curName && CB.ui.curName() !== '', null, { timeout: 20000 });
  const T = {
    page, errors, logs, url,
    wait: (ms) => page.waitForTimeout(ms),
    input: async (kind, arg, pause = 120) => { await page.evaluate(([k, a]) => window.goat.input(k, a), [kind, arg == null ? 0 : arg]); await page.waitForTimeout(pause); },
    press: async (pause) => T.input('press', 0, pause),
    wheel: async (n, pause = 70) => { const d = n < 0 ? -1 : 1; for (let i = 0; i < Math.abs(n); i++) await T.input('wheel', d, pause); },
    hold: async (ms = 450) => { await T.input('holdStart', 0, ms); await T.input('holdEnd', 0, 150); },
    screen: () => page.evaluate(() => CB.ui.curName()),
    waitScreen: async (name, timeout = 8000) => { await page.waitForFunction((n) => CB.ui.curName() === n && !CB.ui.busy(), name, { timeout }); await page.waitForTimeout(150); },
    eval: (fn, arg) => page.evaluate(fn, arg),
    shot: async (name) => { const p = path.join(__dirname, 'shots', name + '.png'); await page.screenshot({ path: p }); return p; },
    close: async () => { await browser.close(); srv.close(); },
  };
  return T;
}
module.exports = { open, serve, ROOT };

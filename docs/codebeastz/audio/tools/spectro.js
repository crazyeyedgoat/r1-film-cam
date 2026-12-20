// Draws spectrograms of chosen sounds into a PNG for a visual sanity check.
// usage: NODE_PATH=$(npm root -g) node audio/tools/spectro.js out.png item1 item2 ...
//   item = sfxName | cry:ID:VARIANT | music:TRACK:SECONDS
const { chromium } = require('playwright'); const path = require('path');
(async () => {
  const [out, ...items] = process.argv.slice(2);
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1000, height: 140 * items.length } });
  await p.goto('about:blank');
  await p.addScriptTag({ path: path.join(__dirname, '../sfx.js') }); await p.addScriptTag({ path: path.join(__dirname, '../music.js') });
  await p.evaluate(async (items) => {
    document.body.style.cssText = 'margin:0;background:#000;color:#7dffa0;font:11px monospace';
    for (const it of items) {
      const [k, a, c] = it.split(':'); let buf;
      if (k === 'cry') buf = await CB.sfx._render({ cry: +a, variant: +c }, 3.2);
      else if (k === 'music') buf = await CB.music._render(a, +c);
      else if (k === 'boot') buf = await CB.sfx._render({ boot: a, from: +(c || 0) }, a === 'short' ? 3.4 : 7.5);
      else buf = await CB.sfx._render(k, it === 'evolve' || it === 'mega' ? 4.6 : 2.2);
      const d = buf.getChannelData(0), W = 1000, H = 128, cv = document.createElement('canvas'); cv.width = W; cv.height = H + 12;
      const g = cv.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, W, H + 12); const N = 512, hop = Math.max(1, Math.floor((d.length - N) / W));
      for (let x = 0; x < W; x++) {
        const s = x * hop; if (s + N > d.length) break;
        for (let y = 0; y < H; y++) {   // naive DFT on a log-frequency axis 80 Hz..10 kHz
          const f = 80 * Math.pow(125, y / H), w = 2 * Math.PI * f / 44100; let re = 0, im = 0;
          for (let i = 0; i < N; i += 2) { const v = d[s + i] * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / N)); re += v * Math.cos(w * i); im += v * Math.sin(w * i); }
          const m = Math.sqrt(re * re + im * im) / N * 4, L = Math.max(0, Math.min(1, (20 * Math.log10(m + 1e-9) + 70) / 60));
          g.fillStyle = `rgb(${L * 255 | 0},${L * L * 255 | 0},${L * 120 | 0})`; g.fillRect(x, H - y, 1, 1);
        }
      }
      g.fillStyle = '#7dffa0'; g.fillText(it + '  (' + buf.duration.toFixed(2) + ' s)', 4, H + 10);
      document.body.appendChild(cv);
    }
  }, items);
  await p.screenshot({ path: out, fullPage: true }); await b.close(); console.log('wrote', out);
})();

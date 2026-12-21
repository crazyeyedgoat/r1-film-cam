// Level tuner: iteratively finds per-sound TRIM and per-line cry gains that hit the loudness targets below
// (loudest-50ms-RMS through the full master chain), prints JS to paste into sfx.js.
// usage: NODE_PATH=$(npm root -g) node audio/tools/tune.js [--write] [--only=name1,name2]
//   --write patches the tables in sfx.js; --only re-levels just those sfx and leaves every other trim and the cry gains alone
const { chromium } = require('playwright'); const path = require('path'); const fs = require('fs');
const TARGET = { // dBFS, loudest 50 ms window. UI ticks quiet ... big moments loud
  tick: -31, textBlip: -34, select: -24, back: -25, error: -15, scanStart: -17, scanBeep: -16, scanFail: -15,
  encounter: -8, eggWarm: -20, eggCrack: -16, hatch: -10, keep: -20, dissolve: -12, captureShake: -17, capture: -10,
  captureFail: -12, hitMagic: -11, hitTech: -11, hitPower: -10, crit: -9, miss: -20, faint: -10, statUp: -17,
  statDown: -17, heal: -16, levelUp: -10, evolve: -8, breed: -12, train: -18, trainPerfect: -12, victory: -9,
  defeat: -10, holoShine: -10, mega: -7, megaShard: -12, bootSkip: -18,
  linkSearch: -22, linkConnect: -14, linkLost: -14, opponentLocked: -18, tradeOffer: -17, tradeSwap: -10, giftMake: -15, giftRedeem: -11, qrShow: -19, specialShine: -15, item: -15, coin: -17, lowHp: -19, swap: -18, run: -22 };
const CRY_TARGET = { def: -12, scrap: -11, myth: -9, mega: -8 };   // group averages (stage 1 lands ~1 dB under, finals ~1 dB over)
(async () => {
  const b = await chromium.launch(); const p = await b.newPage(); await p.goto('about:blank');
  await p.addScriptTag({ path: path.join(__dirname, '../sfx.js') });
  const onlyArg = (process.argv.find(a => a.startsWith('--only=')) || '').slice(7);
  const ONLY_LIST = onlyArg ? onlyArg.split(',') : null;
  const res = await p.evaluate(async ({ TARGET, CRY_TARGET, ONLY_LIST }) => {
    function loud(buf) { const d = buf.getChannelData(0), W = 2205; let L = 0; for (let s = 0; s + W <= d.length; s += 1102) { let q = 0; for (let i = s; i < s + W; i++) q += d[i] * d[i]; L = Math.max(L, Math.sqrt(q / W)); } return 20 * Math.log10(L + 1e-9); }
    const T = CB.sfx._TRIM, log = {};
    const ONLY = ONLY_LIST; const NAMES = Object.keys(TARGET).filter(n => !ONLY || ONLY.includes(n));
    for (const n of NAMES) { T[n] = 1; }
    for (let it = 0; it < 4; it++) for (const n of NAMES) {
      const l = loud(await CB.sfx._render(n, 4)); log[n] = l;
      const err = TARGET[n] - l; if (Math.abs(err) > 0.4) T[n] = Math.max(0.1, Math.min(8, T[n] * Math.pow(10, err / 20)));
    }
    const LG = CB.sfx._LINE_GAIN, groups = ONLY ? [] : CB.sfx._cryGroups(), lineLoud = {};
    let scrap = 1;
    if (!ONLY) { for (const k of Object.keys(LG)) delete LG[k]; CB.sfx._setScrapGain(1); }
    const order = groups.filter(g => g.key[0] !== 'm').concat(groups.filter(g => g.key[0] === 'm'));   // megas after their bases
    for (const g of order) {
      const target = g.key === 'scrap' ? CRY_TARGET.scrap : g.key === 'myth' ? CRY_TARGET.myth : g.key[0] === 'm' ? CRY_TARGET.mega : CRY_TARGET.def;
      let gain = 1;
      for (let it = 0; it < 3; it++) {
        if (g.key === 'scrap') CB.sfx._setScrapGain(gain); else LG[g.key] = gain;
        let acc = 0; for (const id of g.ids) acc += loud(await CB.sfx._render({ cry: id, variant: 0 }, 4));
        const avg = acc / g.ids.length; lineLoud[g.key] = avg; const err = target - avg;
        if (Math.abs(err) <= 0.4) break;
        gain = Math.max(0.15, Math.min(6, gain * Math.pow(10, err / 20)));
      }
      if (g.key === 'scrap') { scrap = gain; CB.sfx._setScrapGain(gain); } else LG[g.key] = gain;
    }
    const r2 = x => Math.round(x * 100) / 100;
    const trim = {}; for (const n of Object.keys(TARGET)) trim[n] = r2(T[n] || 1);
    const lg = {}; for (const k of Object.keys(LG)) lg[k] = r2(LG[k]); const ll = {}; for (const k of Object.keys(lineLoud)) ll[k] = r2(lineLoud[k]);
    return { trim, lineGain: lg, scrap: r2(scrap), log, lineLoud: ll };
  }, { TARGET, CRY_TARGET, ONLY_LIST });
  await b.close();
  console.log('var TRIM = ' + JSON.stringify(res.trim) + ';');
  console.log('var LINE_GAIN = ' + JSON.stringify(res.lineGain) + ';');
  console.log('var SCRAP_GAIN = ' + res.scrap + ';');
  console.log('final sfx loud', JSON.stringify(Object.fromEntries(Object.entries(res.log).map(([k, v]) => [k, Math.round(v * 10) / 10]))));
  console.log('line loud', JSON.stringify(res.lineLoud));
  if (process.argv.includes('--write')) {
    const f = path.join(__dirname, '../sfx.js'); let src = fs.readFileSync(f, 'utf8');
    const keepLow = Object.assign({}, res.trim); // lowHp loops: keep it a notch under its one-shot target
    if (!ONLY_LIST || ONLY_LIST.includes('lowHp')) keepLow.lowHp = Math.round(res.trim.lowHp * 0.75 * 100) / 100;
    src = src.replace(/  var TRIM = \{[^}]*\};/, '  var TRIM = ' + JSON.stringify(keepLow) + ';')
    if (!ONLY_LIST) src = src.replace(/  var LINE_GAIN = \{[^}]*\};/, '  var LINE_GAIN = ' + JSON.stringify(res.lineGain) + ';')
             .replace(/  var SCRAP_GAIN = [\d.]+;/, '  var SCRAP_GAIN = ' + res.scrap + ';');
    fs.writeFileSync(f, src); console.log('patched', f);
  }
})();

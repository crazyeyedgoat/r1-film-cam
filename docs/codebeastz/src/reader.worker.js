/* CODEBEASTZ — src/reader.worker.js (owner: CODE)
 * Off-main-thread barcode decoding so a hard frame never stutters the game's animation on the G1.
 * Started automatically by src/reader.js (falls back to the main thread if workers are unavailable).
 * message in:  {id, lum:Uint8ClampedArray (transferred), w, h, opts}
 * message out: {id, r:{text, format, stage, rotated?, verified?}|null, ms}
 */
/* global importScripts */
self.window = self;   // ZXing looks for window.BigInt
importScripts('../vendor/zxing-library-0.21.3.min.js', 'blurean.js', 'reader.js');
self.onmessage = function (e) {
  var d = e.data || {}, t0 = Date.now(), r = null;
  try { r = self.CB.reader.decodeLuminance(d.lum, d.w, d.h, d.opts || {}); } catch (err) { r = null; }
  self.postMessage({ id: d.id, r: r, ms: Date.now() - t0 });
};
self.postMessage({ ready: true, zxing: !!self.ZXing });

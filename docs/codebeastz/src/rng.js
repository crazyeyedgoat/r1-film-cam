/* CODEBEASTZ — src/rng.js (owner: CODE)
 * Seeded PRNG + string hash. Pure, no DOM.
 *   var r = CB.rng(seed)      seed: number or string
 *   r()            → float [0,1)
 *   r.int(n)       → int [0,n)
 *   r.range(a,b)   → int [a,b] inclusive
 *   r.chance(p)    → bool
 *   r.pick(arr)    → element
 *   r.weighted(arr, wFn) → element picked by weight wFn(el)
 *   r.shuffle(arr) → new shuffled array
 *   r.fork(tag)    → independent child rng
 *   r.state()      → number (for saving), CB.rng(r.state()) resumes
 *   CB.rng.hash(str) → uint32 (FNV-1a + avalanche)
 *   CB.rng.hash2(str, salt) → uint32
 */
(function (root) {
  var CB = root.CB = root.CB || {};

  function hash(str) {
    str = String(str);
    var h = 0x811c9dc5 >>> 0;
    for (var i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    // murmur3 fmix32 avalanche so close strings diverge
    h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b) >>> 0;
    h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35) >>> 0;
    h ^= h >>> 16;
    return h >>> 0;
  }

  function rng(seed) {
    var s = (typeof seed === 'number' && isFinite(seed)) ? (seed >>> 0) : hash(seed == null ? Date.now() + ':' + Math.random() : seed);
    if (s === 0) s = 0x9e3779b9;
    // mulberry32
    function next() {
      s = (s + 0x6D2B79F5) >>> 0;
      var t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }
    next.int = function (n) { return Math.floor(next() * n); };
    next.range = function (a, b) { return a + Math.floor(next() * (b - a + 1)); };
    next.chance = function (p) { return next() < p; };
    next.pick = function (arr) { return arr[Math.floor(next() * arr.length)]; };
    next.weighted = function (arr, wFn) {
      var total = 0, i, w = [];
      for (i = 0; i < arr.length; i++) { w[i] = Math.max(0, +wFn(arr[i], i) || 0); total += w[i]; }
      if (total <= 0) return arr[Math.floor(next() * arr.length)];
      var x = next() * total;
      for (i = 0; i < arr.length; i++) { x -= w[i]; if (x < 0) return arr[i]; }
      return arr[arr.length - 1];
    };
    next.shuffle = function (arr) {
      var a = arr.slice();
      for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(next() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; }
      return a;
    };
    next.fork = function (tag) { return rng(hash(s + ':' + (tag == null ? '' : tag))); };
    next.state = function () { return s >>> 0; };
    return next;
  }

  rng.hash = hash;
  rng.hash2 = function (str, salt) { return hash(String(salt) + '|' + String(str)); };
  CB.rng = rng;
})(typeof window !== 'undefined' ? window : globalThis);

/* CODEBEASTZ — src/save.js (owner: CODE)
 * Versioned save in localStorage key 'codebeastz:save'. Migrates older saves forward.
 *   CB.save.load()        → state object (migrated) or null if no/corrupt save. Does NOT assign CB.state
 *                           (use CB.game.load() for that).
 *   CB.save.save(state?)  → true/false. Defaults to CB.state.
 *   CB.save.reset()       → removes the save.
 *   CB.save.exists()      → bool
 *   CB.save.exportString(state?) / importString(str) → base64 text for backup / transfer
 * Envelope: {v: SAVE_VERSION, savedAt, state}
 */
(function (root) {
  var CB = root.CB = root.CB || {};
  var save = CB.save = CB.save || {};
  save.KEY = 'codebeastz:save';
  save.VERSION = 3;

  var mem = {};
  function store() {
    try { if (root.localStorage) { root.localStorage.setItem('codebeastz:probe', '1'); root.localStorage.removeItem('codebeastz:probe'); return root.localStorage; } } catch (e) { }
    return { getItem: function (k) { return k in mem ? mem[k] : null; }, setItem: function (k, v) { mem[k] = String(v); }, removeItem: function (k) { delete mem[k]; } };
  }
  save._store = store;

  // migrations: MIGRATE[n] turns a version-n state into version n+1
  var MIGRATE = {
    0: function (s) {   // pre-versioned (raw state object) → v1
      s.player = s.player || {};
      var p = s.player;
      p.name = p.name || 'GOAT'; p.scrap = p.scrap || 0; p.bag = p.bag || {}; p.scannedToday = p.scannedToday || {};
      p.arenaRank = p.arenaRank || 0; p.scans = p.scans || 0;
      s.team = s.team || []; s.box = s.box || []; s.dex = s.dex || {}; s.eggs = s.eggs || [];
      s.flags = s.flags || {}; s.flags.graveyard = s.flags.graveyard || [];
      s.stats = s.stats || { wins: 0, losses: 0, captures: 0, hatched: 0, dissolved: 0, bred: 0 };
      return s;
    },
    1: function (s) {   // v1 (100-species dex) → v2 (roster 150). The dex is keyed by id so old entries stay valid;
      s.dex = s.dex || {};   // normalise every entry to the 3-variant arrays and drop anything malformed.
      Object.keys(s.dex).forEach(function (k) {
        var e = s.dex[k], id = +k;
        if (!(id >= 0 && id < 150) || !e) { delete s.dex[k]; return; }
        e.seen = [0, 1, 2].map(function (i) { return e.seen && e.seen[i] ? 1 : 0; });
        e.caught = [0, 1, 2].map(function (i) { return e.caught && e.caught[i] ? 1 : 0; });
      });
      return s;
    },
    2: function (s) {   // v2 → v3 (LINK): trainer tag, saved ghosts, redeemed gift ids, trade journal
      var l = s.link = s.link || {};
      l.tag = l.tag || ''; l.ghosts = l.ghosts || []; l.redeemed = l.redeemed || {}; l.sent = l.sent || [];
      if (l.pendingTrade === undefined) l.pendingTrade = null;
      return s;
    }
  };
  function fixMonster(m) {   // fill fields added after a monster was saved
    m.train = m.train || { hp: 0, atk: 0, def: 0, spd: 0 };
    m.known = m.known || (m.moves || []).slice();
    if (m.mood == null) m.mood = 60;
    if (m.hunger == null) m.hunger = 30;
    if (!m.abilities && CB.mon && CB.mon.activeAbilities && CB.data) m.abilities = CB.mon.activeAbilities(m.sp, m.variant);
    if (m.ability == null && m.abilities) m.ability = m.abilities[0];
    if (!m.uid && CB.mon) m.uid = CB.mon.newUid();
    return m;
  }
  save.migrate = function (env) {
    var state, v;
    if (env && env.state && typeof env.v === 'number') { state = env.state; v = env.v; }
    else { state = env; v = 0; }
    if (!state || typeof state !== 'object') return null;
    while (v < save.VERSION) { state = (MIGRATE[v] || function (s) { return s; })(state); v++; }
    state.v = save.VERSION;
    (state.team || []).forEach(fixMonster);
    (state.box || []).forEach(fixMonster);
    return state;
  };

  save.load = function () {
    try {
      var raw = store().getItem(save.KEY);
      if (!raw) return null;
      return save.migrate(JSON.parse(raw));
    } catch (e) { return null; }
  };
  save.save = function (state) {
    state = state || CB.state;
    if (!state) return false;
    try {
      store().setItem(save.KEY, JSON.stringify({ v: save.VERSION, savedAt: Date.now(), state: state }));
      return true;
    } catch (e) { return false; }
  };
  save.reset = function () { try { store().removeItem(save.KEY); } catch (e) { } return true; };
  save.exists = function () { try { return !!store().getItem(save.KEY); } catch (e) { return false; } };

  function b64e(s) { return typeof btoa === 'function' ? btoa(unescape(encodeURIComponent(s))) : Buffer.from(s, 'utf8').toString('base64'); }
  function b64d(s) { return typeof atob === 'function' ? decodeURIComponent(escape(atob(s))) : Buffer.from(s, 'base64').toString('utf8'); }
  save.exportString = function (state) { return b64e(JSON.stringify({ v: save.VERSION, savedAt: Date.now(), state: state || CB.state })); };
  save.importString = function (str) { try { return save.migrate(JSON.parse(b64d(String(str).trim()))); } catch (e) { return null; } };
})(typeof window !== 'undefined' ? window : globalThis);

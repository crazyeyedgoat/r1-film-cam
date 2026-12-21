/* CODEBEASTZ — src/scan.js (owner: CODE)
 * Barcode → game result. Deterministic per barcode (same code → same result, always). Roster 150: species come from
 * CB.data.scanPool() (never megas / SCRAPWIRE / NULLKING) shown in their form for the level (CB.data.formAt).
 * Validates EAN-13 / UPC-A / EAN-8 / UPC-E check digits; accepts any other Code-128-ish text.
 * Needs CB.rng, CB.data, CB.mon. Reads (never requires) CB.state for team level / cooldown / flags.
 *
 *   CB.scan.decode(text, {first, format, now, teamLevel}) → Result (pure: does not change CB.state)
 *   CB.scan.apply(result, {now}) → [{t, text, ...}]   mutates CB.state (cooldown, bag, scrap, heal, eggs, dex seen)
 *   CB.scan.validate(text, formatHint) → {ok, format, key, digits, why}
 *   CB.scan.DEMO_CODES → [{code, label, kind}]
 *
 * Result = {kind:'encounter'|'egg'|'item'|'heal'|'glitch'|'invalid'|'link' (DV1- codes → result.link = CB.link.parse(...)), code (normalised key), format, raw, text,
 *           cooldown:bool, nextAt?, first?, enemy?:[Monster], mon?:Monster, wild?:true, level?,
 *           egg?:Egg, item?:{id,n}, scrap?:n, glitch?:'holo'|'grudge'|'storm'|'cache'|'mythic'|'shard'|'scrapwire'|'locked', why?}
 */
(function (root) {
  var CB = root.CB = root.CB || {};
  var scan = CB.scan = CB.scan || {};

  // ---------------- check digits ----------------
  function digitsOnly(s) { return /^[0-9]+$/.test(s); }
  function gs1Check(body) {   // GS1 mod-10: weights 3,1,3,1... from the RIGHT of the body
    var sum = 0;
    for (var i = body.length - 1, w = 3; i >= 0; i--, w = 4 - w) sum += (body.charCodeAt(i) - 48) * w;
    return (10 - (sum % 10)) % 10;
  }
  scan.checkDigit = gs1Check;
  function validGs1(code) { return digitsOnly(code) && gs1Check(code.slice(0, -1)) === +code.slice(-1); }
  scan.validEAN13 = function (c) { return c.length === 13 && validGs1(c); };
  scan.validUPCA = function (c) { return c.length === 12 && validGs1(c); };
  scan.validEAN8 = function (c) { return c.length === 8 && validGs1(c); };
  // UPC-E (8 digits: number system 0/1 + 6 + check, or 6 bare digits) → UPC-A 12 digits (or null)
  scan.expandUPCE = function (c) {
    var ns = '0', mid, chk = null;
    if (c.length === 6) mid = c;
    else if (c.length === 7) { ns = c[0]; mid = c.slice(1); }
    else if (c.length === 8) { ns = c[0]; mid = c.slice(1, 7); chk = c[7]; }
    else return null;
    if (!digitsOnly(c) || (ns !== '0' && ns !== '1')) return null;
    var d = mid.split(''), last = d[5], body;
    if (last <= '2') body = d[0] + d[1] + last + '0000' + d[2] + d[3] + d[4];
    else if (last === '3') body = d[0] + d[1] + d[2] + '00000' + d[3] + d[4];
    else if (last === '4') body = d[0] + d[1] + d[2] + d[3] + '00000' + d[4];
    else body = d[0] + d[1] + d[2] + d[3] + d[4] + '0000' + last;
    var a11 = ns + body, ck = gs1Check(a11);
    if (chk != null && +chk !== ck) return null;
    return a11 + ck;
  };

  // validate(text, hint) → {ok, format:'ean13'|'ean8'|'upce'|'code128', key, digits, why}
  scan.validate = function (text, hint) {
    var raw = String(text == null ? '' : text).trim();
    hint = String(hint || '').toLowerCase().replace(/[^a-z0-9]/g, '');   // 'EAN_13' → 'ean13'
    if (!raw) return { ok: false, why: 'empty code' };
    var c = raw.replace(/[\s-]/g, '');
    if (digitsOnly(c) && hint !== 'code128' && hint !== 'code39' && hint !== 'code93' && hint !== 'itf') {
      if (c.length === 13) return scan.validEAN13(c) ? { ok: true, format: 'ean13', key: c, digits: c } : { ok: false, why: 'bad check digit', format: 'ean13' };
      if (c.length === 12) return scan.validUPCA(c) ? { ok: true, format: 'upca', key: '0' + c, digits: c } : { ok: false, why: 'bad check digit', format: 'upca' };
      if (c.length === 8) {
        var e8 = scan.validEAN8(c), ue = (c[0] === '0' || c[0] === '1') ? scan.expandUPCE(c) : null;
        if (hint === 'upce' && ue) return { ok: true, format: 'upce', key: '0' + ue, digits: c };
        if (e8) return { ok: true, format: 'ean8', key: 'E8' + c, digits: c };
        if (ue) return { ok: true, format: 'upce', key: '0' + ue, digits: c };
        return { ok: false, why: 'bad check digit', format: 'ean8' };
      }
      if (c.length === 6 || c.length === 7) {
        var u = scan.expandUPCE(c);
        if (u) return { ok: true, format: 'upce', key: '0' + u, digits: c };
      }
      if (c.length < 4) return { ok: false, why: 'too short' };
    }
    // anything else: code-128 style free text (printable ascii, 3..64 chars)
    if (raw.length < 3) return { ok: false, why: 'too short' };
    if (raw.length > 64) return { ok: false, why: 'too long' };
    if (!/^[\x20-\x7e]+$/.test(raw)) return { ok: false, why: 'unreadable' };
    return { ok: true, format: 'code128', key: 'C:' + raw, digits: raw };
  };

  // ---------------- helpers ----------------
  scan.today = function (now) {
    var d = new Date(now || Date.now());
    var p = function (n) { return (n < 10 ? '0' : '') + n; };
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  };
  function nextMidnight(now) { var d = new Date(now || Date.now()); d.setHours(24, 0, 0, 0); return d.getTime(); }

  scan.teamLevel = function (st) {
    st = st || CB.state;
    var team = st && st.team && st.team.length ? st.team : null;
    if (!team) return 3;
    var sum = 0, mx = 0;
    team.forEach(function (m) { sum += m.lvl; mx = Math.max(mx, m.lvl); });
    return Math.round((sum / team.length + mx) / 2);   // between average and best
  };

  var RARITY_W = [0, 100, 45, 16, 5, 1.2];
  var EGG_W = [0, 100, 45, 8, 0, 0];
  scan.SPECIAL_ODDS = 1 / 12;
  scan.HOLO_ODDS = 1 / 64;
  function rollVariant(r, boost) {
    boost = boost || 1;
    var x = r();
    if (x < scan.HOLO_ODDS * boost) return 'holo';
    if (x < (scan.HOLO_ODDS + scan.SPECIAL_ODDS) * boost) return 'special';
    return 'normal';
  }
  scan.rollVariant = rollVariant;
  // wild species: any scan-able species weighted by rarity (megas, #145 and SCRAPWIRE never), then shown in the form
  // its line would have at that level (CB.data.formAt walks back through `prev`)
  function pickWildSpecies(r, lvl) {
    var D = CB.data;
    var s = r.weighted(D.scanPool(), function (x) { return RARITY_W[x.rarity]; });
    return D.formAt(s.id, lvl);
  }
  function pickEggSpecies(r) {
    var pool = CB.data.eggPool();
    return r.weighted(pool, function (x) { return EGG_W[x.rarity] || 0.5; }).id;
  }
  function genesFrom(r) { return { hp: r.int(16), atk: r.int(16), def: r.int(16), spd: r.int(16) }; }
  function makeEgg(r, sp, variant, key, steps) {
    var s = CB.data.SPECIES[sp];
    return {
      uid: (CB.mon && CB.mon.newUid ? CB.mon.newUid() : 'e' + Date.now()), sp: sp, variant: variant, genes: genesFrom(r),
      style: { tribe: s.tribe, pattern: r.int(8), hue: Math.round(r() * 1000) / 1000, holo: variant === 'holo' },
      steps: steps, stepsTotal: steps, from: key, level: 1
    };
  }
  scan.makeEgg = makeEgg;
  function makeWild(sp, variant, lvl, genes, key) {
    var m = CB.mon.create(sp, { variant: variant, level: lvl, genes: genes, from: key });
    m.wild = true;
    return m;
  }
  function pickItem(r, filterFn) {
    var pool = CB.data.ITEM_IDS.map(function (id) { return CB.data.ITEMS[id]; }).filter(function (it) { return it.drop > 0 && (!filterFn || filterFn(it)); });
    var it = r.weighted(pool, function (x) { return x.drop; });
    var n = 1;
    if (it.kind === 'food' || it.kind === 'potion' || it.id === 'rust_shackle') n += (r() < 0.35 ? 1 : 0) + (r() < 0.1 ? 1 : 0);
    return { id: it.id, n: n };
  }
  scan.pickItem = pickItem;
  var name = function (sp) { return CB.data.SPECIES[sp].name; };
  var vtag = function (v) { return v === 'holo' ? 'HOLO ' : v === 'special' ? 'SPECIAL ' : ''; };

  scan.SECRET_CODES = ['GOAT_OS', 'SCRAPWIRE', 'GOATOS'];

  // ---------------- decode ----------------
  // DATAVORE link codes (DV1-T team / DV1-G gift, usually from a QR) are NEVER product barcodes: they go to CB.link
  scan.isLinkCode = function (text) { return /^\s*DV\d+-[A-Z]/i.test(String(text == null ? '' : text)); };
  scan.decode = function (text, opts) {
    opts = opts || {};
    if (scan.isLinkCode(text)) {
      var raw0 = String(text).trim();
      var lk = CB.link && CB.link.parse ? CB.link.parse(raw0) : { ok: false, why: 'unsupported', msg: 'link codes need src/link.js' };
      return { kind: 'link', link: lk, linkKind: lk.ok ? lk.kind : null, code: null, raw: raw0, format: opts.format || 'qr_code', cooldown: false,
        text: !lk.ok ? lk.msg : lk.kind === 'team' ? 'team code from ' + lk.trainer.name.toLowerCase() + '. fight their ghost?' : 'a gift from ' + lk.trainer.name.toLowerCase() + '!' };
    }
    var D = CB.data, st = CB.state, now = opts.now || Date.now();
    var v = scan.validate(text, opts.format);
    var raw = String(text == null ? '' : text).trim();
    if (!v.ok) return { kind: 'invalid', raw: raw, code: null, format: v.format || null, why: v.why, cooldown: false, text: 'unreadable code: ' + v.why };
    var key = v.key;
    var res = { kind: null, code: key, format: v.format, raw: raw, cooldown: false };
    var r = CB.rng('cbz1:' + key);
    var lvlBase = opts.teamLevel != null ? opts.teamLevel : scan.teamLevel(st);

    // cooldown (not for the first scan)
    var seen = st && st.player && st.player.scannedToday;
    if (!opts.first && seen && seen[key] === scan.today(now)) {
      res.cooldown = true; res.nextAt = nextMidnight(now);
    }

    if (opts.first) {   // the very first scan always makes an egg; species leans common, from the code
      var r0 = r.fork('first');
      var sp0 = pickEggSpecies(r0), var0 = rollVariant(r0);
      res.kind = 'egg'; res.first = true;
      res.egg = makeEgg(r0, sp0, var0, key, 0);
      res.text = 'the code shivers... an egg condenses out of the data';
      return res;
    }

    var roll = r(), offset = r.range(-2, 2);
    if (lvlBase <= 4) offset = Math.min(offset, 0) - (lvlBase <= 2 ? 1 : 0);
    var lvl = Math.max(1, Math.min(D.MAX_LEVEL, lvlBase + offset));
    var secret = v.format === 'code128' && scan.SECRET_CODES.indexOf(raw.toUpperCase()) >= 0;

    if (secret) {
      res.kind = 'glitch';
      if (st && st.flags && st.flags.champion) {
        res.glitch = 'scrapwire';
        var g0 = r.fork('sw');
        var wl = Math.max(35, Math.min(50, lvlBase + 3));
        res.enemy = [makeWild(99, rollVariant(g0, 2), wl, genesFrom(g0), key)];
        res.level = wl;
        res.text = 'the screen bleeds. something with one chrome eye crawls out of goat_os';
      } else {
        res.glitch = 'locked';
        res.text = 'access denied. something behind the code is watching you. come back a champion.';
      }
    } else if (roll < 0.55) {
      res.kind = 'encounter';
      var sp = pickWildSpecies(r, lvl), vr = rollVariant(r);
      res.enemy = [makeWild(sp, vr, lvl, genesFrom(r), key)];
      res.level = lvl;
      res.text = 'a wild ' + vtag(vr) + name(sp) + ' leaks out of the code';
    } else if (roll < 0.70) {
      res.kind = 'egg';
      var esp = pickEggSpecies(r), ev = rollVariant(r);
      res.egg = makeEgg(r, esp, ev, key, 3 + D.SPECIES[esp].rarity * 2);
      res.text = (ev === 'holo' ? 'a glittering ' : 'a ') + 'code-egg drops out of the scanner';
    } else if (roll < 0.90) {
      res.kind = 'item';
      res.item = pickItem(r);
      var it = D.ITEMS[res.item.id];
      res.text = 'salvaged ' + (res.item.n > 1 ? res.item.n + 'x ' : '') + it.name.toLowerCase();
    } else if (roll < 0.95) {
      res.kind = 'heal';
      res.text = 'a medic code. your team is patched up';
    } else {
      res.kind = 'glitch';
      var g = r(), gr = r.fork('glitch');
      if (g < 0.30) {
        res.glitch = 'holo';
        var hsp = pickWildSpecies(gr, lvl + 1);
        res.enemy = [makeWild(hsp, 'holo', Math.min(D.MAX_LEVEL, lvl + 1), genesFrom(gr), key)];
        res.level = lvl + 1;
        res.text = 'GLITCH: reality tears. a HOLO ' + name(hsp) + ' shimmers through';
      } else if (g >= 0.47 && g < 0.50) {
        res.glitch = 'mythic';
        var ml = Math.max(30, Math.min(D.MAX_LEVEL, lvl + 5));
        res.enemy = [makeWild(145, rollVariant(gr), ml, genesFrom(gr), key)];
        res.level = ml;
        res.text = 'GLITCH: every screen in the district goes blue. NULLKING is looking at you.';
      } else if (g >= 0.94) {
        res.glitch = 'shard';
        res.item = { id: 'mega_shard', n: 1 };
        res.text = 'GLITCH: the code splinters. you pocket a pulsing MEGA SHARD';
      } else if (g < 0.50) {
        res.glitch = 'grudge';
        var grave = st && st.flags && st.flags.graveyard || [];
        var gl = Math.min(D.MAX_LEVEL, lvl + 3), gsp, gv;
        if (grave.length) { var gg = grave[gr.int(grave.length)]; gsp = gg.sp; gv = gg.variant || 'normal'; }
        else { gsp = pickWildSpecies(gr, gl); gv = rollVariant(gr, 2); }
        gsp = D.formAt(gsp, gl);
        res.enemy = [makeWild(gsp, gv, gl, genesFrom(gr), key)];
        res.enemy[0].grudge = true;
        res.level = gl;
        res.text = 'GLITCH: a dissolved ' + name(gsp) + ' reassembles. it remembers you. grudge match.';
      } else if (g < 0.75) {
        res.glitch = 'storm';
        res.scrap = 30 + gr.int(91);
        res.text = 'GLITCH: data storm! ' + res.scrap + ' scrap data rains down';
      } else {
        res.glitch = 'cache';
        res.item = pickItem(gr, function (x) { return x.kind === 'catalyst' || x.kind === 'key' || x.kind === 'chip' || x.id === 'black_ice_shackle' || x.id === 'null_shackle' || x.id === 'full_reboot'; });
        res.text = 'GLITCH: a hidden cache! ' + D.ITEMS[res.item.id].name.toLowerCase();
      }
    }
    if (res.enemy) { res.mon = res.enemy[0]; res.wild = true; }
    if (res.cooldown) res.text = 'code exhausted. it regenerates tomorrow.';
    return res;
  };

  // ---------------- apply ----------------
  scan.EGG_MAX = 6;
  scan.apply = function (res, opts) {
    opts = opts || {};
    var st = CB.state, D = CB.data, now = opts.now || Date.now(), out = [];
    if (!res || res.kind === 'invalid') return [{ t: 'invalid', text: (res && res.text) || 'unreadable code' }];
    if (res.kind === 'link') return [{ t: 'link', link: res.link, text: res.text }];   // nothing happens to the save here: the LINK screens act on it
    if (!st) return [{ t: 'error', text: 'no game state' }];
    if (res.cooldown) return [{ t: 'cooldown', text: res.text, nextAt: res.nextAt }];
    if (res.applied) return [{ t: 'error', text: 'already applied' }];
    res.applied = true;
    var p = st.player;
    p.scannedToday = p.scannedToday || {};
    var today = scan.today(now);
    for (var k in p.scannedToday) if (p.scannedToday[k] !== today) delete p.scannedToday[k];
    p.scannedToday[res.code] = today;
    p.scans = (p.scans || 0) + 1;
    if (res.first) st.flags.started = true;

    // each scan warms the eggs you're carrying
    if (CB.game && CB.game.stepEggs) out.push.apply(out, CB.game.stepEggs(1));

    var bag = p.bag = p.bag || {};
    if (res.enemy) {
      res.enemy.forEach(function (m) { if (CB.dex) CB.dex.mark(m.sp, m.variant, 'seen'); });
      out.push({ t: 'encounter', text: res.text, enemy: res.enemy });
    }
    if (res.egg) {
      if (res.first || (st.eggs || []).length < scan.EGG_MAX) {
        st.eggs = st.eggs || [];
        st.eggs.push(res.egg);
        out.push({ t: 'egg', text: res.text, egg: res.egg });
      } else {
        p.scrap += 15;
        out.push({ t: 'scrap', n: 15, text: 'egg rack full. the egg dissolves into 15 scrap' });
      }
    }
    if (res.item) {
      bag[res.item.id] = (bag[res.item.id] || 0) + res.item.n;
      out.push({ t: 'item', id: res.item.id, n: res.item.n, text: res.text });
    }
    if (res.kind === 'heal') {
      (st.team || []).forEach(function (m) { CB.mon.heal(m); });
      out.push({ t: 'heal', text: res.text });
    }
    if (res.scrap) {
      p.scrap += res.scrap;
      out.push({ t: 'scrap', n: res.scrap, text: res.text });
    }
    if (res.glitch === 'locked') out.push({ t: 'glitch', text: res.text });
    return out;
  };

  // ---------------- demo codes (valid, real-looking, cover every outcome) ----------------
  // found by brute force over the scan hash (re-run if scan rules change; the test checks each kind); every one is check-digit valid. labels are the outcome.
  scan.DEMO_CODES = [
    { code: '9310842873153', kind: 'encounter', label: 'wild encounter' },
    { code: '9300601483402', kind: 'encounter', label: 'wild encounter' },
    { code: '9300675222068', kind: 'encounter', label: 'wild encounter' },
    { code: '9312660480506', kind: 'encounter', label: 'wild SPECIAL encounter' },
    { code: '9312535241782', kind: 'encounter', label: 'wild HOLO encounter' },
    { code: '9313201750188', kind: 'egg', label: 'egg' },
    { code: '9300601295913', kind: 'egg', label: 'egg' },
    { code: '9313771654442', kind: 'egg', label: 'SPECIAL egg' },
    { code: '9300601263165', kind: 'egg', label: 'HOLO egg' },
    { code: '9300675481915', kind: 'item', label: 'item: food' },
    { code: '9310072637907', kind: 'item', label: 'item: potion' },
    { code: '9300062422750', kind: 'item', label: 'item: shackle' },
    { code: '9300648615262', kind: 'item', label: 'item: training chip' },
    { code: '9310072237855', kind: 'item', label: 'item: catalyst' },
    { code: '9312927158193', kind: 'item', label: 'item: evolution key' },
    { code: '9300669094916', kind: 'heal', label: 'heal code' },
    { code: '9310683731834', kind: 'glitch', label: 'glitch: HOLO encounter' },
    { code: '9300633983420', kind: 'glitch', label: 'glitch: grudge match' },
    { code: '9300633138868', kind: 'glitch', label: 'glitch: data storm' },
    { code: '9300675473507', kind: 'glitch', label: 'glitch: hidden cache' },
    { code: '9300633001568', kind: 'glitch', label: 'glitch: MYTHIC NULLKING' },
    { code: '9300675810906', kind: 'glitch', label: 'glitch: MEGA SHARD' },
    { code: '036000291452', kind: 'encounter', label: 'UPC-A: wild encounter' },
    { code: '96385074', kind: 'encounter', label: 'EAN-8: wild encounter' },
    { code: '04252614', kind: 'glitch', label: 'UPC-E: glitch data storm' },
    { code: 'CODEBEASTZ-01', kind: 'egg', label: 'CODE-128 text: egg' }
  ];
})(typeof window !== 'undefined' ? window : globalThis);

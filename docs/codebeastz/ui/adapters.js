/* CODEBEASTZ — ui/adapters.js (owner: GUI)
 * Thin adapters over the ART and SOUND modules, with placeholder drawing / beeps when a module
 * (or one of its functions) isn't there yet. Screens only ever call CB.ui.gfx.* and CB.ui.snd.*.
 */
(function () {
  'use strict';
  var CB = window.CB = window.CB || {};
  var U = CB.ui = CB.ui || {};
  var C = U.C;
  function art(fn) { return CB.art && typeof CB.art[fn] === 'function'; }
  function safe(fn, fallback) {
    return function () {
      try { return fn.apply(null, arguments); } catch (e) { if (!safe.warned[e.message]) { safe.warned[e.message] = 1; console.warn('[gfx] ' + e.message); } return fallback && fallback.apply(null, arguments); }
    };
  }
  safe.warned = {};

  // ---------------- graphics ----------------
  var gfx = U.gfx = {};
  gfx.SIZE = 32;
  function spec(sp) { return (U.G && U.G.sp) ? U.G.sp(sp) : { tribe: 0, stage: 0 }; }
  function tribeOf(sp) { return spec(sp).tribe || 0; }
  function spColor(sp, variant) {
    var base = [[224, 122, 42], [155, 227, 74], [95, 244, 255]][tribeOf(sp)];
    var h = ((sp * 37) % 60) - 30;
    var c = base.map(function (v, i) { return Math.max(0, Math.min(255, v + (i === (sp % 3) ? h : 0))); });
    if (variant === 'special') c = [c[2], c[0], c[1]];
    return 'rgb(' + c.join(',') + ')';
  }
  // placeholder monster: chunky silhouette by stage, eyes, outline
  function phMonster(g, sp, variant, o) {
    var s = o.scale || 1, x = o.x, y = o.y, f = o.frame || 0;
    var stage = Math.min(2, spec(sp).stage || 0);
    var w = (14 + stage * 6) * s, h = (12 + stage * 6) * s;
    var cx = x + 16 * s, by = y + 30 * s - (f ? s : 0);
    g.save();
    g.globalAlpha *= (o.fade == null ? 1 : o.fade);
    var col = o.hurt ? '#ffffff' : spColor(sp, variant);
    if (variant === 'holo') { var hue = ((o.t || U.now) / 8) % 360; col = 'hsl(' + hue + ',90%,65%)'; }
    g.fillStyle = '#000'; g.fillRect(Math.round(cx - w / 2 - s), Math.round(by - h - s), Math.round(w + 2 * s), Math.round(h + 2 * s));
    g.fillStyle = col; g.fillRect(Math.round(cx - w / 2), Math.round(by - h), Math.round(w), Math.round(h));
    // horns / ears
    g.fillRect(Math.round(cx - w / 2), Math.round(by - h - 3 * s), 2 * s, 3 * s);
    g.fillRect(Math.round(cx + w / 2 - 2 * s), Math.round(by - h - 3 * s), 2 * s, 3 * s);
    // eyes
    var dir = o.flip ? 1 : -1;
    g.fillStyle = '#000';
    g.fillRect(Math.round(cx + dir * 3 * s - s), Math.round(by - h + 3 * s), 2 * s, 2 * s);
    g.fillRect(Math.round(cx + dir * 3 * s + dir * 4 * s - s), Math.round(by - h + 3 * s), 2 * s, 2 * s);
    g.fillStyle = '#fff';
    g.fillRect(Math.round(cx + dir * 3 * s - s), Math.round(by - h + 3 * s), s, s);
    // feet
    g.fillStyle = '#000';
    g.fillRect(Math.round(cx - w / 2 + s), Math.round(by), 3 * s, s); g.fillRect(Math.round(cx + w / 2 - 4 * s), Math.round(by), 3 * s, s);
    g.restore();
  }
  gfx.monster = safe(function (g, sp, variant, o) {
    o = o || {};
    if (o.t == null) o.t = U.now;
    if (art('drawMonster')) { g.save(); CB.art.drawMonster(g, sp, variant || 'normal', o); g.restore(); }
    else phMonster(g, sp, variant, o);
  }, function (g, sp, variant, o) { phMonster(g, sp, variant, o || {}); });
  // silhouette (dex unseen / evolve flash): draw then fill with a flat colour via an offscreen
  var sil = document.createElement('canvas'); sil.width = 64 * 4; sil.height = 64 * 4;
  var sg = sil.getContext('2d');
  gfx.silhouette = function (g, sp, variant, o, color) {
    var s = o.scale || 1, R = 2, size = 32 * s * R;
    if (sil.width < size + 8) { sil.width = sil.height = size + 8; }
    sg.setTransform(1, 0, 0, 1, 0, 0); sg.clearRect(0, 0, sil.width, sil.height);
    sg.imageSmoothingEnabled = false;
    sg.setTransform(R, 0, 0, R, 0, 0);
    var oo = {}; for (var k in o) oo[k] = o[k]; oo.x = 0; oo.y = 0;
    gfx.monster(sg, sp, variant, oo);
    sg.setTransform(1, 0, 0, 1, 0, 0);
    sg.globalCompositeOperation = 'source-in'; sg.fillStyle = color || '#000'; sg.fillRect(0, 0, sil.width, sil.height);
    sg.globalCompositeOperation = 'source-over';
    g.drawImage(sil, 0, 0, size, size, o.x, o.y, 32 * s, 32 * s);
  };

  gfx.EGG = function () { return (CB.art && CB.art.EGG_SIZE) || [24, 32]; };
  function phEgg(g, style, o) {
    var s = o.scale || 1, sz = gfx.EGG(), w = sz[0] * s, h = sz[1] * s;
    var x = o.x, y = o.y, wob = Math.sin((o.t || U.now) / 60) * (o.wobble || 0) * 2 * s;
    var col = ['#e07a2a', '#9be34a', '#5ff4ff'][(style && style.tribe) || 0];
    if (o.holo) col = 'hsl(' + (((o.t || U.now) / 6) % 360) + ',90%,70%)';
    g.save(); g.translate(x + w / 2 + wob, y + h);
    g.fillStyle = '#000'; g.beginPath(); g.ellipse(0, -h / 2, w / 2 + s, h / 2 + s, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = col; g.beginPath(); g.ellipse(0, -h / 2, w / 2, h / 2, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = 'rgba(0,0,0,0.35)';
    for (var i = 0; i < 4; i++) g.fillRect(-w / 2 + ((i * 7 + ((style && style.pattern) || 0) * 3) % (w - 4)), -h * 0.7 + i * 5 * s, 3 * s, 2 * s);
    g.fillStyle = '#000';
    var cr = o.crack || 0;
    for (var c = 0; c < cr; c++) { g.fillRect(-w / 2 + 3 * s + c * 6 * s, -h * 0.55 + (c % 2) * 3 * s, 5 * s, s); g.fillRect(-w / 2 + 6 * s + c * 6 * s, -h * 0.55 + (c % 2) * 3 * s, s, 4 * s); }
    g.restore();
  }
  gfx.egg = safe(function (g, style, o) {
    o = o || {}; if (o.t == null) o.t = U.now;
    if (art('drawEgg')) { g.save(); CB.art.drawEgg(g, style || { tribe: 0, pattern: 0, hue: 0 }, o); g.restore(); } else phEgg(g, style, o);
  }, function (g, style, o) { phEgg(g, style, o || {}); });

  var ICON_COL = { scan: C.g, team: C.g, battle: C.red2, train: C.rust, breed: C.magenta, dex: C.teal, bag: C.rust2, options: C.dim,
    heart: C.red2, food: C.rust2, potion: C.g, chip: C.cyan, shackle: C.bone, scrap: C.teal, heal: C.g, glitch: C.magenta, star: C.yellow,
    holo: C.cyan, magic: C.magic, tech: C.tech, power: C.power, rust: C.tribe[0], rot: C.tribe[1], void: C.tribe[2], lvlup: C.yellow };
  var ICON_CH = { scan: '|||', team: '@', battle: 'X', train: '^', breed: '&', dex: '#', bag: '$', options: '*', heart: 'v', food: 'f', potion: '+',
    chip: 'c', shackle: 'o', scrap: '%', heal: '+', glitch: '?', star: '*', holo: '~', magic: 'M', tech: 'T', power: 'P', rust: 'R', rot: 'r', void: 'V', lvlup: '^' };
  function phIcon(g, name, x, y, s) {
    s = s || 1;
    var c = ICON_COL[name] || C.g;
    g.fillStyle = '#000'; g.fillRect(x + 1 * s, y + 1 * s, 14 * s, 14 * s);
    g.strokeStyle = c; g.lineWidth = 1; g.strokeRect(x + 1.5 * s, y + 1.5 * s, 13 * s - 1, 13 * s - 1);
    U.text(g, ICON_CH[name] || name.charAt(0), x + 8 * s, y + 2 * s, { size: 12 * s, align: 'center', color: c, shadow: false });
  }
  gfx.icon = safe(function (g, name, x, y, s) {
    if (art('drawIcon')) { g.save(); CB.art.drawIcon(g, name, x, y, s || 1); g.restore(); } else phIcon(g, name, x, y, s);
  }, phIcon);

  var BD = { home: ['#06120b', '#0b2216'], scan: ['#020604', '#06140c'], hatch: ['#0a0612', '#160b22'], breed: ['#12060f', '#24102a'],
    lab: ['#040a10', '#0b1a24'], arena: ['#120404', '#2a0b0b'], battle_rust: ['#140a04', '#2a1608'], battle_rot: ['#081204', '#162a0b'], battle_void: ['#04080f', '#0b1626'] };
  function phBackdrop(g, kind, t) {
    var c = BD[kind] || BD.home;
    var gr = g.createLinearGradient(0, 0, 0, 320); gr.addColorStop(0, c[0]); gr.addColorStop(1, c[1]);
    g.fillStyle = gr; g.fillRect(0, 0, 240, 320);
    // perspective floor grid
    g.strokeStyle = 'rgba(125,255,160,0.08)'; g.lineWidth = 1; g.beginPath();
    for (var i = -8; i <= 8; i++) { g.moveTo(120 + i * 8, 200); g.lineTo(120 + i * 40, 320); }
    var off = ((t || 0) / 60) % 12;
    for (var yy = 0; yy < 8; yy++) { var py = 200 + Math.pow(yy + off / 12, 2) * 2; g.moveTo(0, Math.round(py) + 0.5); g.lineTo(240, Math.round(py) + 0.5); }
    g.stroke();
  }
  gfx.backdrop = safe(function (g, kind, t) {
    if (art('drawBackdrop')) { g.save(); CB.art.drawBackdrop(g, kind, t || U.now); g.restore(); } else phBackdrop(g, kind, t);
  }, phBackdrop);

  // fx: art's if present; else a few placeholder particle bursts
  function phFx(g, name, o) {
    var p = U.clamp((o.p != null ? o.p : (o.t || 0) / 400), 0, 1), x = o.x, y = o.y;
    var col = { hit: '#fff', crit: C.yellow, magic: C.magic, tech: C.tech, power: C.power, heal: C.g, capture: C.bone, dissolve: C.teal, sparkle: C.cyan, levelup: C.yellow, hatch_burst: C.bone }[name] || '#fff';
    g.save(); g.globalAlpha *= 1 - p; g.fillStyle = col;
    var n = name === 'hatch_burst' ? 16 : 8;
    for (var i = 0; i < n; i++) {
      var a = i / n * Math.PI * 2 + (name === 'magic' ? p * 3 : 0), r = 4 + p * (name === 'hatch_burst' ? 50 : 22);
      var px = Math.round(x + Math.cos(a) * r), py = Math.round(y + Math.sin(a) * r - (name === 'heal' || name === 'levelup' ? p * 20 : 0));
      g.fillRect(px - 1, py - 1, name === 'crit' ? 3 : 2, name === 'crit' ? 3 : 2);
    }
    if (name === 'hit' || name === 'crit' || name === 'power') { g.strokeStyle = col; g.lineWidth = 2; g.beginPath(); g.moveTo(x - 10 + p * 4, y - 10); g.lineTo(x + 10 - p * 4, y + 10); g.moveTo(x + 10, y - 10); g.lineTo(x - 10, y + 10); g.stroke(); }
    g.restore();
  }
  gfx.fx = safe(function (g, name, o) {
    if (art('fx')) { g.save(); CB.art.fx(g, name, o); g.restore(); } else phFx(g, name, o);
  }, function (g, name, o) { phFx(g, name, o); });

  // ---------------- sound ----------------
  var snd = U.snd = {};
  var level = 'on', ac = null, curTrack = null;
  function ph(name) {
    if (level === 'off') return;
    try {
      if (!ac) ac = new (window.AudioContext || window.webkitAudioContext)();
      if (ac.state === 'suspended') ac.resume();
      var f = { tick: 1400, select: 900, back: 400, error: 140, scanBeep: 1900, hit: 200 }[name] || (300 + (name.length * 97) % 900);
      var o = ac.createOscillator(), gn = ac.createGain();
      o.type = name === 'error' ? 'sawtooth' : 'square'; o.frequency.value = f;
      gn.gain.value = (level === 'quiet' ? 0.02 : 0.05);
      gn.gain.setTargetAtTime(0, ac.currentTime + 0.03, 0.02);
      o.connect(gn); gn.connect(ac.destination); o.start(); o.stop(ac.currentTime + 0.12);
    } catch (e) { }
  }
  snd.sfx = function (name, o) {
    if (U.hapticFor) U.hapticFor(name);          // phone edition only (no-op on the G1)
    if (CB.sfx && CB.sfx.play) { try { CB.sfx.play(name, o); } catch (e) { console.warn('[sfx]', e.message); } }
    else ph(name);
  };
  snd.cry = function (sp, v) { if (CB.sfx && CB.sfx.cry) { try { CB.sfx.cry(sp, v || 'normal'); } catch (e) { } } else ph('cry'); };
  snd.music = function (track) {
    if (track === curTrack) return;
    curTrack = track;
    if (!CB.music) return;
    try { if (track) CB.music.play(track); else CB.music.stop(); } catch (e) { console.warn('[music]', e.message); }
  };
  snd.loop = function (name, vol) { if (CB.sfx && CB.sfx.loop) try { CB.sfx.loop(name, vol); } catch (e) { } };
  snd.stopLoop = function (name) { if (CB.sfx && CB.sfx.stopLoop) try { CB.sfx.stopLoop(name); } catch (e) { } };
  snd.restartMusic = function () { var t = curTrack; curTrack = null; snd.music(t); };
  snd.level = function (l) {
    if (l == null) return level;
    level = l;
    if (CB.sfx && CB.sfx.setLevel) try { CB.sfx.setLevel(l); } catch (e) { }
    if (CB.music && CB.music.setLevel) try { CB.music.setLevel(l); } catch (e) { }
  };
  var unlocked = false;
  snd.unlock = function () {
    if (unlocked) return; unlocked = true;
    if (CB.sfx && CB.sfx.unlock) try { CB.sfx.unlock(); } catch (e) { }
    if (curTrack) snd.restartMusic();
  };
})();

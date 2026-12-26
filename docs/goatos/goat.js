/* goat_os UI.
 * Runs inside the goat_os launcher on the r1 (window.GoatNative is there), or in any browser for testing:
 *   space = side button (hold to talk), arrow keys = wheel, esc = back, and you type instead of speaking.
 * Events from the r1 arrive as goat.input('press'|'holdStart'|'holdEnd'|'wheel', dir).
 */
{
"use strict";
const $ = (s, r = document) => r.querySelector(s);
const scr = $("#screen");
const N = window.GoatNative && window.GoatNative.isNative ? window.GoatNative : null;
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

/* ---------- fill the r1's screen: the UI is drawn at 240x282 and scaled ---------- */
function fit() {
  const k = Math.min(innerWidth / 240, innerHeight / 282);
  scr.style.transform = `scale(${k})`;
  scr.style.transformOrigin = "center";
}
addEventListener("resize", fit); fit();

/* ---------- settings, kept on the r1 ---------- */
const CFG_KEY = "goatos:cfg";
const DEFAULTS = {
  lab: "auto",                                           // the film lab: home wifi first, Tailscale when out
  token: "",
  kuro: "auto",
  filmcam: "https://crazyeyedgoat.github.io/r1-film-cam/",
  filmcamLab: "auto",
  voice: "heavy",                                       // grit | heavy | clean (Piper on the Pi + Web Audio grime) | phone | off
  sounds: "on",
  lang: "en-AU",
};
let cfg = { ...DEFAULTS };
try { cfg = { ...DEFAULTS, ...JSON.parse(localStorage.getItem(CFG_KEY) || "{}") }; } catch (e) {}
// older setups saved the fixed Tailscale / hostname addresses: switch them to auto
if (cfg.voice === "on") cfg.voice = "heavy";                // before Scrapwire had his own voice
for (const k of ["lab", "filmcamLab", "kuro"]) if (!cfg[k] || /tail3e550a\.ts\.net\/?$|^http:\/\/goatberrypi:8080\/?$/.test(cfg[k])) cfg[k] = "auto";
/* where the Pi is: home wifi (fast, no Tailscale needed) first, then Tailscale for when you're out */
const ROUTES = {
  lab:  ["http://goatberrypi:8090", "http://192.168.8.208:8090", "https://goatberrypi.tail3e550a.ts.net"],
  kuro: ["http://goatberrypi:8080", "http://192.168.8.208:8080", "https://goatberrypi.tail3e550a.ts.net:8443"],
};
const routeCache = {};
function reachable(u) {
  if (!N || !N.reach) return true;
  try { const x = new URL(u); return N.reach(x.hostname, +(x.port || (x.protocol === "https:" ? 443 : 80)), 900); } catch (e) { return false; }
}
function where(kind) {                       // the address to use right now for "lab" or "kuro"
  const set = kind === "kuro" ? cfg.kuro : cfg.lab;
  if (set && set !== "auto") return set.replace(/\/+$/, "");
  const c = routeCache[kind];
  if (c && Date.now() - c.t < 60000) return c.u;
  const u = ROUTES[kind].find(reachable) || ROUTES[kind][ROUTES[kind].length - 1];
  routeCache[kind] = { u, t: Date.now() };
  return u;
}
const saveCfg = () => { try { localStorage.setItem(CFG_KEY, JSON.stringify(cfg)); } catch (e) {} if (window.SFX) SFX.setLevel(cfg.sounds); };
const sfx = (n) => { if (window.SFX) SFX.play(n); };
if (window.SFX) SFX.setLevel(cfg.sounds);

/* ---------- talking to the lab on goatberrypi ---------- */
async function lab(path, body) {
  const r = await fetch(where("lab") + path, {
    method: body ? "POST" : "GET",
    headers: body ? Object.assign({ "Content-Type": "application/json" }, cfg.token ? { "X-Filmlab-Token": cfg.token } : {}) : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  if (r.status === 401) throw new Error("lab is asking for a token. is it on an old setup?");
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).detail || "lab error " + r.status);
  return r.json();
}

/* ---------- screens ---------- */
let cur = "boot";
const pc = $("#patch").getContext("2d");
const mc = $("#mini").getContext("2d"); mc.imageSmoothingEnabled = false;
let blinkT = 0, earT = 0, glitchT = 0, talking = false;

/* ---------- moods: like a Doom status-bar face, he reacts to everything ----------
   transient moods (startled, happy, thinking, listening, glance) beat context (kuro),
   which beats status (god mode while charging, no signal, sleepy). battery sets damage. */
const M = { mood: "idle", until: 0, glance: 0, glanceUntil: 0, battery: 82, charging: false, online: true, lastInput: performance.now(), wheelHits: [] };
function setMood(m, ms) { if (m === "psycho" && M.mood !== "psycho") sfx("glitch"); M.mood = m; M.until = performance.now() + ms; }
function poke() {                       // any input: wake him up (and he's not pleased about it)
  const asleep = performance.now() - M.lastInput > 30000;
  M.lastInput = performance.now();
  if (asleep) setMood("startled", 700);
}
function moodNow(t) {
  if (t < M.until) return M.mood;
  if (talking) return "listening";
  if (cur === "kuro") return "kuro";
  if (M.charging) return "god";
  if (!M.online) return "offline";
  if (M.battery <= 0) return "dead";
  const idle = t - M.lastInput;
  if (idle > 30000) return "asleep";
  if (idle > 15000) return "sleepy";
  return "idle";
}
function damage() { const b = M.battery; return b > 75 ? 0 : b > 50 ? 1 : b > 25 ? 2 : b > 10 ? 3 : 4; }
const MOOD_TEXT = { idle: "idle // chewing a cable", listening: "listening...", thinking: "thinking // grinding gears", happy: "got it", startled: "whoa. easy on the wheel", sleepy: "running on fumes of boredom", asleep: "asleep // zzz", kuro: "kuro! best cat on the block", god: "charging // invincible", offline: "no signal // where is everyone", dead: "flatlined. plug me in", psycho: "cyberpsychosis // stop. thrashing. the wheel.", glance: "idle // chewing a cable" };

function px(ctx, x, y, w, h, c) { ctx.fillStyle = c; ctx.fillRect(x, y, w, h); }
function drawPatch(t) {
  const c = pc; c.clearRect(0, 0, 48, 48);
  const mood = moodNow(t), dmg = damage();
  const jump = mood === "startled" ? -2 : mood === "happy" ? -Math.abs(Math.round(Math.sin(t / 90))) : 0;
  const sag = mood === "asleep" || mood === "dead" ? 1 : 0;
  const oy = Math.round(Math.sin(t / 700) * (mood === "asleep" ? 0 : 1)) + (talking ? -1 : 0) + jump + sag;
  const gx = mood === "psycho" ? Math.round((Math.random() - .5) * 4) : glitchT > 0 || (dmg === 4 && Math.random() < .08) ? (Math.random() < .5 ? -1 : 1) : 0;

  // horns: left curls up and out, right snapped off
  const H = "#b9b39a", Hd = "#7c7660";
  [[17,9],[16,8],[15,7],[14,6],[14,5],[15,4],[16,3],[17,3]].forEach(([x,y]) => px(c, x + gx, y + oy, 2, 2, H));
  px(c, 18 + gx, 10 + oy, 2, 2, Hd);
  // right horn: snapped off and replaced with bolted-on chrome
  const Cr = "#8e9a9c", Ch = "#dbe6e8", Cd = "#4a5456";
  [[29,9],[30,8],[31,7],[32,6],[33,5],[33,4],[32,3]].forEach(([x,y], i) => { px(c, x + gx, y + oy, 2, 2, Cr); if (i % 2 === 0) px(c, x + gx, y + oy, 1, 1, Ch); });
  px(c, 27 + gx, 10 + oy, 5, 2, Cd); px(c, 28 + gx, 10 + oy, 1, 1, Ch); px(c, 30 + gx, 10 + oy, 1, 1, Ch);
  if (mood === "god") {                                   // a faint halo while charging
    c.globalAlpha = .55 + .25 * Math.sin(t / 200); px(c, 17, 1 + oy, 14, 1, "#ffd23a"); px(c, 15, 2 + oy, 2, 1, "#ffd23a"); px(c, 31, 2 + oy, 2, 1, "#ffd23a"); c.globalAlpha = 1;
  }

  // ears: perk up when startled or listening, droop when sleepy
  const et = earT > 0 || mood === "startled" || mood === "listening" ? -1 : mood === "sleepy" || mood === "asleep" || mood === "dead" ? 2 : 0;
  const F = "#2b322e", Fl = "#46514a", Fd = "#1a1f1c";
  px(c, 7, 15 + oy + et, 10, 4, F); px(c, 6, 16 + oy + et, 3, 2, Fl); px(c, 9, 18 + oy + et, 7, 1, Fd);
  px(c, 31, 15 + oy + et, 10, 4, F); px(c, 39, 16 + oy + et, 3, 2, Fl); px(c, 32, 18 + oy + et, 7, 1, Fd);
  // head
  px(c, 16, 11 + oy, 16, 6, F); px(c, 15, 14 + oy, 18, 14, F); px(c, 17, 28 + oy, 14, 6, F); px(c, 19, 34 + oy, 10, 4, F);
  px(c, 17, 12 + oy, 6, 3, Fl); px(c, 16, 15 + oy, 2, 10, Fl);
  // right side: the fur's torn back, showing a chrome skull underneath
  const tear = [[26,14,7],[25,15,8],[25,16,8],[24,17,9],[24,18,9],[24,19,9],[24,20,9],[24,21,9],[24,22,9],[24,23,9],[25,24,8],[26,25,7],[26,26,6],[27,27,5],[28,28,3]];
  tear.forEach(([x,y,w]) => px(c, x, y + oy, w, 1, "#161b1d"));
  tear.forEach(([x,y,w], i) => { px(c, x, y + oy, 1, 1, i % 2 ? "#5d6a62" : "#46514a"); });          // ragged fur edge
  [[27,15,4],[32,17,1],[32,18,1],[33,20,1],[33,21,1],[29,26,3]].forEach(([x,y,w]) => px(c, x, y + oy, w, 1, "#9aa6a8"));   // chrome bone contours
  px(c, 27, 15 + oy, 1, 1, "#e3edef"); px(c, 31, 26 + oy, 1, 1, "#e3edef");
  // red wiring hanging out of the socket
  px(c, 26, 24 + oy, 1, 3, "#b3121f"); px(c, 27, 26 + oy, 1, 2, "#7a0c15"); px(c, 30, 24 + oy, 1, 2, "#b3121f");
  // glowing circuit traces across the left brow and cheek
  const tr = .45 + .35 * Math.sin(t / 300);
  c.globalAlpha = tr;
  [[18,13,4,1],[21,13,1,2],[22,14,2,1],[17,24,1,3],[17,26,3,1],[20,26,1,2]].forEach(([x,y,w,h]) => px(c, x, y + oy, w, h, "#7dffa0"));
  c.globalAlpha = 1;
  // cables running out of the skull into the chrome horn
  px(c, 24, 10 + oy, 1, 2, "#111"); px(c, 25, 9 + oy, 2, 1, "#111"); px(c, 26, 9 + oy, 1, 1, "#d11a2a");
  // stitched brow scar
  for (let x = 19; x < 30; x += 2) px(c, x, 16 + oy, 1, 1, "#5d6a62");
  px(c, 19, 17 + oy, 11, 1, "#151a17");
  // brows: angled down in a bad mood, up when startled
  if (mood === "offline" || dmg >= 3) { px(c, 16, 18 + oy, 3, 1, "#0d100e"); px(c, 29, 18 + oy, 3, 1, "#0d100e"); }
  if (mood === "startled") { px(c, 16, 16 + oy, 6, 1, "#0d100e"); px(c, 26, 16 + oy, 6, 1, "#0d100e"); }

  // ---- eyes ----
  let L = "#7dffa0", R = "#ff3344", Ld = "#2a6a40", Rd = "#6a1a20";
  if (mood === "god") { L = R = "#ffd23a"; Ld = Rd = "#7a6010"; }
  if (dmg === 4 || mood === "dead" || mood === "psycho") { L = "#ff3344"; Ld = "#6a1a20"; }
  let glow = talking || mood === "god" ? 1 : .75 + .25 * Math.sin(t / 400);
  const dx = mood === "thinking" ? Math.round(Math.sin(t / 140)) : t < M.glanceUntil ? M.glance : Math.round(Math.sin(t / 2300) * .6);
  const flick = dmg >= 2 && Math.random() < .12;            // cracked lens flickers
  const blink = blinkT > 0 && !["startled","listening","god"].includes(mood);
  const eye = (x, col, dark, isLeft) => {
    const a = isLeft && flick ? .25 : glow;
    if (mood === "dead") {                                 // x_x
      [[0,0],[1,1],[2,2],[3,3],[3,0],[2,1],[1,2],[0,3]].forEach(([i,j]) => px(c, x + 1 + i, 19 + oy + j, 1, 1, dark)); return;
    }
    if (mood === "asleep" || blink) { px(c, x, 21 + oy, 6, 1, dark); return; }
    if (mood === "kuro") {                                 // heart eyes
      c.globalAlpha = glow; ["010100".slice(0,5), "11111", "01110", "00100"].forEach((r, j) => [...r].forEach((v, i) => v === "1" && px(c, x + i, 19 + oy + j, 1, 1, "#ff5a8a"))); c.globalAlpha = 1; return;
    }
    if (mood === "happy") {                                // ^ ^
      c.globalAlpha = glow; px(c, x + 1, 19 + oy, 4, 1, col); px(c, x, 20 + oy, 1, 2, col); px(c, x + 5, 20 + oy, 1, 2, col); c.globalAlpha = 1; return;
    }
    if (mood === "sleepy") {                               // heavy lids
      c.globalAlpha = a; px(c, x, 21 + oy, 6, 2, col); px(c, x + 2 + dx, 21 + oy, 2, 1, "#020302"); c.globalAlpha = 1; px(c, x, 20 + oy, 6, 1, F); return;
    }
    if (mood === "offline") {                              // static in the lenses
      for (let i = 0; i < 6; i++) for (let j = 0; j < 4; j++) if (Math.random() < .5) px(c, x + i, 19 + oy + j, 1, 1, Math.random() < .5 ? "#6f7f78" : "#20261f");
      return;
    }
    const wide = mood === "startled" || mood === "listening" || mood === "psycho";
    c.globalAlpha = a;
    if (wide) { px(c, x, 18 + oy, 6, 6, col); px(c, x + 2 + dx, 20 + oy, 2, 2, "#020302"); }
    else { px(c, x, 19 + oy, 6, 4, col); px(c, x + 1 + Math.max(0, dx), 20 + oy, 4 - Math.abs(dx), 2, "#020302"); }
    c.globalAlpha = .25 * a; px(c, x - 1, 18 + oy, 8, 6, col); c.globalAlpha = 1;
  };
  eye(16 + gx, L, Ld, true); eye(26 - gx, R, Rd, false);
  // chrome socket ring around the red eye, two tiny sensor lenses under it
  px(c, 25 - gx, 18 + oy, 8, 1, "#aeb9bb"); px(c, 25 - gx, 23 + oy, 8, 1, "#6f7c7e"); px(c, 25 - gx, 19 + oy, 1, 4, "#8e9a9c"); px(c, 32 - gx, 19 + oy, 1, 4, "#6f7c7e");
  if (mood !== "asleep" && mood !== "dead") {
    const oc = mood === "god" ? "#ffd23a" : "#ff3344";
    c.globalAlpha = Math.sin(t / 170) > -.2 ? 1 : .2; px(c, 28, 25 + oy, 1, 1, oc);
    c.globalAlpha = Math.sin(t / 230 + 2) > -.2 ? 1 : .2; px(c, 30, 25 + oy, 1, 1, oc);
    c.globalAlpha = 1;
  }
  if (dmg >= 2) { px(c, 17 + gx, 19 + oy, 1, 1, "#d9ffe4"); px(c, 18 + gx, 20 + oy, 1, 1, "#d9ffe4"); px(c, 19 + gx, 21 + oy, 1, 1, "#0a0c0b"); }   // crack across the green lens

  // ---- snout and mouth ----
  px(c, 19, 28 + oy, 10, 6, "#38423c"); px(c, 20, 29 + oy, 2, 1, "#0a0c0b"); px(c, 26, 29 + oy, 2, 1, "#0a0c0b");
  if (mood === "happy" || mood === "kuro" || mood === "god") { px(c, 20, 32 + oy, 8, 1, "#151a17"); px(c, 19, 31 + oy, 1, 1, "#151a17"); px(c, 28, 31 + oy, 1, 1, "#151a17"); }
  else if (mood === "psycho") { for (let i = 0; i < 8; i++) px(c, 20 + i, 31 + oy + (i % 2), 1, 2, i % 2 ? "#ff3344" : "#d9ffe4"); }
  else if (mood === "startled" || mood === "listening") { px(c, 22, 31 + oy, 4, 2, talking && Math.sin(t / 90) > 0 ? "#ff5a66" : "#0a0c0b"); }
  else if (dmg >= 3 || mood === "offline") { for (let i = 0; i < 8; i++) px(c, 20 + i, 32 + oy, 1, 1, i % 2 ? "#151a17" : "#b9b39a"); }   // gritted teeth
  else if (mood === "sleepy" || mood === "asleep" || mood === "dead") { px(c, 21, 33 + oy, 6, 1, "#151a17"); px(c, 20, 32 + oy, 1, 1, "#151a17"); px(c, 27, 32 + oy, 1, 1, "#151a17"); }
  else px(c, 21, 32 + oy, 6, 1, "#151a17");

  // beard and cheek bolt
  px(c, 21, 38 + oy, 6, 2, "#38423c"); px(c, 22, 40 + oy, 4, 2, "#2b322e"); px(c, 23, 42 + oy, 2, 2, "#2b322e"); px(c, 24, 44 + oy, 1, 1, "#2b322e");
  // chrome jaw plate with a voice light: pulses when he talks, takes on his mood
  px(c, 19, 34 + oy, 10, 3, "#6f7c7e"); px(c, 20, 37 + oy, 8, 1, "#4a5456"); px(c, 19, 34 + oy, 10, 1, "#c4cfd1"); px(c, 19, 35 + oy, 1, 2, "#4a5456"); px(c, 28, 35 + oy, 1, 2, "#4a5456");
  const vl = mood === "god" ? "#ffd23a" : mood === "happy" || mood === "kuro" ? "#7dffa0" : "#ff3344";
  let vw = 2, va = .6;
  if (talking || speaking || mood === "listening") { vw = 2 + Math.round(Math.abs(Math.sin(t / 70)) * 5); va = 1; }
  else if (mood === "thinking") { vw = 1 + Math.floor(t / 120) % 7; va = .9; }
  else if (mood === "happy" || mood === "kuro" || mood === "god") { vw = 7; va = .9; }
  else if (mood === "psycho") { vw = 1 + Math.floor(Math.random() * 7); va = 1; }
  else if (mood === "asleep" || mood === "dead" || mood === "offline") { vw = 0; }
  else va = .45 + .2 * Math.sin(t / 600);
  if (vw) { c.globalAlpha = va; px(c, 24 - Math.floor(vw / 2), 35 + oy, vw, 1, vl); c.globalAlpha = va * .3; px(c, 23 - Math.floor(vw / 2), 34 + oy, vw + 2, 3, vl); c.globalAlpha = 1; }

  // ---- damage, Doom style: the lower the battery, the worse he looks ----
  if (dmg >= 1) { [[20,24],[21,25],[22,26],[27,13],[28,14]].forEach(([x,y]) => px(c, x, y + oy, 1, 1, "#151a17")); }          // scratches
  if (dmg >= 3) {                                                                                                             // oil leaking from the cracked eye, sparks off the cable
    const dl = 2 + Math.floor((t / 300) % 4); px(c, 17, 23 + oy, 1, dl, "#0a0806"); px(c, 16, 23 + oy + dl, 1, 1, "#0a0806");
    if (Math.random() < .25) px(c, 9 + Math.round(Math.random() * 2 - 1), 34 + oy + Math.round(Math.random() * 2), 1, 1, Math.random() < .5 ? "#ffd23a" : "#fff3b0");
  }
  if (dmg === 4) {                                                                                                            // smoke and static
    for (let i = 0; i < 3; i++) { const sy = (t / 40 + i * 7) % 12; c.globalAlpha = .5 - sy / 30; px(c, 30 + i * 2 + Math.round(Math.sin(t / 200 + i)), 8 - sy + oy, 2, 2, "#5d6a62"); }
    c.globalAlpha = .35; for (let j = 0; j < 3; j++) px(c, 14, Math.floor(Math.random() * 40) + 4, 20, 1, "#7dffa0"); c.globalAlpha = 1;
  }

  // ---- extras ----
  if (mood === "asleep" || mood === "sleepy") {                                                                              // z z z drifting up
    for (let i = 0; i < (mood === "asleep" ? 3 : 1); i++) {
      const p = ((t / 1200) + i / 3) % 1, zx = 36 + Math.round(p * 6), zy = 14 - Math.round(p * 12);
      c.globalAlpha = 1 - p; px(c, zx, zy, 3, 1, "#7dffa0"); px(c, zx + 1, zy + 1, 1, 1, "#7dffa0"); px(c, zx, zy + 2, 3, 1, "#7dffa0"); c.globalAlpha = 1;
    }
  }
  if (mood === "thinking") { for (let i = 0; i < 3; i++) if (Math.floor(t / 250) % 4 > i) px(c, 20 + i * 4, 6 + oy, 2, 2, "#7dffa0"); }  // loading dots
  if (mood === "startled") { px(c, 12, 10 + oy, 1, 3, "#d9ffe4"); px(c, 35, 10 + oy, 1, 3, "#d9ffe4"); }                     // shock lines
  if (glitchT > 0) { c.globalAlpha = .5; c.drawImage(c.canvas, 0, 12, 48, 3, 2, 12, 48, 3); c.globalAlpha = 1; }
  if (mood === "psycho") {                                   // cyberpsychosis: the image tears, everything goes red
    for (let k = 0; k < 4; k++) { const y = Math.floor(Math.random() * 44), h = 1 + Math.floor(Math.random() * 3), sh = Math.round((Math.random() - .5) * 8); c.drawImage(c.canvas, 0, y, 48, h, sh, y, 48, h); }
    c.globalCompositeOperation = "source-atop"; c.globalAlpha = .28 + .2 * Math.random(); px(c, 0, 0, 48, 48, "#ff1a2a"); c.globalCompositeOperation = "source-over"; c.globalAlpha = 1;
    if (Math.random() < .3) { c.globalAlpha = .6; px(c, 0, Math.floor(Math.random() * 48), 48, 1, "#ff3344"); c.globalAlpha = 1; }
  }

  // keep the home screen caption in step with his face
  if (cur === "home" && !talking) { const m = MOOD_TEXT[mood] || MOOD_TEXT.idle; if (moodTxt !== m) { moodTxt = m; $("#mood").textContent = m; } }
}
let moodTxt = "";

/* ---------- Kuro: tuxedo, white chest and paws, a nub for a tail ---------- */
const kc = $("#kcat").getContext("2d");
let kx = 20, kdir = 1;
function drawKuro(t) {
  const c = kc; c.clearRect(0, 0, 32, 22);
  const step = Math.floor(t / 160) % 2, a = step ? 1 : 0, B = "#0c0c0e", W = "#e8e4d8";
  // the cat as boxes: body, nub tail, head, ears, legs
  const shape = [[6,9,16,7],[4,9,2,2],[20,5,8,7],[20,3,2,2],[26,3,2,2],[8+a,16,2,4],[13-a,16,2,4],[17+a,16,2,4],[20-a,16,2,4]];
  c.save(); if (kdir < 0) { c.translate(32, 0); c.scale(-1, 1); }
  // a faint rim of light so a black cat still reads in a dark room
  for (const [dx, dy] of [[-1,0],[1,0],[0,-1],[0,1]]) shape.forEach(([x,y,w,h]) => px(c, x + dx, y + dy, w, h, "#3a4a52"));
  shape.forEach(([x,y,w,h]) => px(c, x, y, w, h, B));
  px(c, 23, 9, 5, 3, W);                        // white muzzle
  px(c, 18, 12, 5, 4, W);                       // white chest
  px(c, 22, 7, 1, 1, "#cfe08a"); px(c, 26, 7, 1, 1, "#cfe08a");
  [8 + a, 13 - a, 17 + a, 20 - a].forEach((x) => px(c, x, 19, 2, 1, W));   // white paws
  c.restore();
}


/* ---------- cards ---------- */
const ICONS = {
  chat: '<path d="M2 3h12v8H7l-3 3v-3H2z" fill="none" stroke="currentColor" stroke-width="1.5"/>',
  tr:   '<path d="M1 3h7M4.5 1v2M2.5 3c.5 2.5 2 4 4.5 5M6.5 3C6 5.5 4.5 7.5 2 8.5" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M8 15l3-7 3 7M9.2 12.5h3.6" fill="none" stroke="currentColor" stroke-width="1.3"/>',
  cam:  '<path d="M1 5h4l1-2h4l1 2h4v8H1z" fill="none" stroke="currentColor" stroke-width="1.5"/><rect x="6" y="7" width="4" height="4" fill="#d11a2a"/>',
  cat:  '<path d="M3 14V6l2-3 2 3h2l2-3 2 3v8z" fill="none" stroke="currentColor" stroke-width="1.5"/><rect x="5" y="8" width="2" height="1" fill="currentColor"/><rect x="9" y="8" width="2" height="1" fill="currentColor"/>',
  reel: '<circle cx="5" cy="4.5" r="3" fill="none" stroke="currentColor" stroke-width="1.4"/><circle cx="11" cy="4.5" r="2.2" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M2 8.5h9v5H2zM11 10l3.5-1.6v5.2L11 12" fill="none" stroke="currentColor" stroke-width="1.4"/><rect x="4" y="10" width="2" height="2" fill="#d11a2a"/>',
  film: '<rect x="2" y="2" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M2 5h12M2 11h12" stroke="currentColor"/>',
  term: '<path d="M2 4l4 4-4 4M8 12h6" fill="none" stroke="currentColor" stroke-width="1.5"/>',
  grid: '<path d="M2 2h5v5H2zM9 2h5v5H9zM2 9h5v5H2zM9 9h5v5H9z" fill="none" stroke="currentColor" stroke-width="1.3"/>',
  cog:  '<circle cx="8" cy="8" r="3" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M8 1v3M8 12v3M1 8h3M12 8h3M3 3l2 2M11 11l2 2M3 13l2-2M11 5l2-2" stroke="currentColor" stroke-width="1.3"/>',
};
const CARDS = [
  { id: "claude",   n: "claude",       s: "hold to talk, anywhere",  b: "> ask me anything",        e: "#7dffa0", ic: "chat" },
  { id: "beastz",   n: "datavore",     s: "scan. hatch. fight. breed.", b: "> jack in",            e: "#ff4a57", ic: "cam" },
  { id: "claudeai", n: "claude.ai",    s: "your account: same chats", b: "> open my claude",      e: "#d97757", ic: "chat" },
  { id: "tr",       n: "translator",   s: "hold, speak, it talks back", b: "> en ⇄ fr",            e: "#5aa0b0", ic: "tr" },
  { id: "cam",      n: "film_cam",     s: "24 exp, no previews",     b: "> opens the camera",       e: "#d11a2a", ic: "cam" },
  { id: "reel",     n: "reel_cam",     s: "90 s of film per reel",   b: "> roll camera",            e: "#d11a2a", ic: "reel" },
  { id: "kuro",     n: "kuro_world",   s: "goatberrypi:8080",        b: "> go see her",             e: "#e8e2d0", ic: "cat" },
  { id: "lab",      n: "1-hour photo", s: "prints and reels",     b: "> opens the gallery",      e: "#e07a2a", ic: "film" },
  { id: "term",     n: "terminal",     s: "root. no limits.",        b: "> opens termux",           e: "#3fa868", ic: "term" },
  { id: "apps",     n: "apps",         s: "full android",            b: "> anything that runs",     e: "#5aa0b0", ic: "grid" },
  { id: "settings", n: "settings",     s: "brightness, volume, lab",        b: "> tune it",                e: "#7f8f88", ic: "cog" },
];
let focus = 0;
$("#cards").innerHTML = CARDS.map((c, i) => `<div class="card" style="--e:${c.e}" data-i="${i}"><span class="n">${c.n}</span><svg class="ic" viewBox="0 0 16 16" style="color:${c.e}">${ICONS[c.ic]}</svg><span class="s">${c.s}</span><span class="big">${c.b}</span></div>`).join("");
scr.querySelectorAll(".card").forEach((el) => el.addEventListener("click", (e) => { e.stopPropagation(); poke(); const i = +el.dataset.i; if (i === focus) openCard(); else { focus = i; drawStack(); } }));
function drawStack() {
  const H = 92, S = 24;
  scr.querySelectorAll(".card").forEach((el, i) => {
    const rel = i - focus;
    const t = rel < 0 ? 128 - H / 2 + rel * S - 4 : rel === 0 ? 128 - H / 2 : 128 + H / 2 + (rel - 1) * S + 4;
    el.style.transform = `translateY(${t}px)`; el.style.height = (rel === 0 ? H : S - 3) + "px";
    el.style.opacity = t < 16 || t > 270 ? 0 : 1; el.style.zIndex = 10 - Math.abs(rel);
    el.classList.toggle("f", rel === 0);
  });
  $("#spos").textContent = String(focus + 1).padStart(2, "0") + "/" + String(CARDS.length).padStart(2, "0");
}
function setCardLine(id, b) { const i = CARDS.findIndex((c) => c.id === id); const el = scr.querySelector(`.card[data-i="${i}"] .big`); if (el) el.textContent = b; }

let quietShow = true, backing = false;
function show(id) {
  if (id !== "settings") setAdj = false;
  if (!quietShow && !quietOnce && id !== cur) sfx(backing ? "close" : id === "kuro" ? "kuro" : "open");
  quietOnce = false;
  backing = false;
  cur = id;
  scr.querySelectorAll(".scr").forEach((s) => s.classList.toggle("on", s.id === id));
  $("#back").hidden = id === "home" || id === "boot";
  if (id === "stack") drawStack();
  if (id === "apps") loadApps();
  if (id === "settings") drawSettings();
  if (id === "keys") drawRoles();
  if (id === "panel") drawPanel();
  if (N && N.rawKeys) N.rawKeys(id === "keys");
  if (id === "tr") drawLangs();
}
let tt = 0;
function toast(m, ms = 1600) { const t = $("#toast"); t.textContent = m; t.classList.add("on"); clearTimeout(tt); tt = setTimeout(() => t.classList.remove("on"), ms); }

// leaving goat_os for a page (film_cam, kuro_world, the lab): back on the r1 brings you home
function go(url) { if (!quietGo) sfx("open"); quietGo = false; toast("opening..."); setTimeout(() => { location.href = url; }, 150); }
function openCard() {
  const id = CARDS[focus].id;
  if (id === "cam" || id === "reel") {
    const u = new URL(id === "reel" ? "reel/" : "", cfg.filmcam);
    u.searchParams.set("lab", cfg.filmcamLab && cfg.filmcamLab !== "auto" ? cfg.filmcamLab : where("lab")); if (cfg.token) u.searchParams.set("token", cfg.token);
    return go(u.toString());
  }
  if (id === "lab") return go(where("lab"));
  if (id === "beastz") return go("https://crazyeyedgoat.github.io/r1-film-cam/codebeastz/");
  if (id === "claudeai") { if (N && N.openWeb) { sfx("open"); return N.openWeb("https://claude.ai/new"); } return go("https://claude.ai/new"); }      // the real account: chats, projects, memory
  if (id === "term") {
    if (N && N.launch("com.termux")) return;
    return toast("install termux (f-droid) for a real shell", 2500);
  }
  if (id === "kuro") { show("kuro"); return; }
  show(id);
}

/* ---------- apps ---------- */
let apps = [], appF = 0;
function loadApps() {
  try { apps = N ? JSON.parse(N.listApps()) : [{ label: "browser", pkg: "" }, { label: "music", pkg: "" }, { label: "maps", pkg: "" }, { label: "files", pkg: "" }]; } catch (e) { apps = []; }
  appF = Math.min(appF, Math.max(0, apps.length - 1)); drawApps();
}
const APPC = ["#7dffa0", "#ff5a66", "#e07a2a", "#5aa0b0", "#cfe9d7", "#e8e2d0", "#3fa868"];
function drawApps() {
  const first = Math.max(0, Math.floor(appF / 8) * 8);
  const page = apps.slice(first, first + 8);
  $("#applist").innerHTML = page.map((a, k) => { const i = first + k; return `<div class="app${i === appF ? " f" : ""}" data-i="${i}" style="--c:${APPC[i % APPC.length]}"><i></i>${esc(a.label.toLowerCase().slice(0, 10))}</div>`; }).join("") || '<div class="dim" style="grid-column:1/-1">no apps found</div>';
  $("#applist").querySelectorAll(".app").forEach((el) => el.addEventListener("click", (e) => { e.stopPropagation(); appF = +el.dataset.i; launchApp(); }));
}
function launchApp() { const a = apps[appF]; if (!a) return; if (N && a.pkg) { if (!N.launch(a.pkg)) toast("can't open " + a.label); } else toast("launching " + a.label); }
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/* ---------- claude ---------- */
let history = [];
try { history = JSON.parse(localStorage.getItem("goatos:history") || "[]"); } catch (e) {}
function addLine(cls, text) {
  const log = $("#log"), el = document.createElement("div"); el.className = cls; el.textContent = text; log.appendChild(el);
  while (log.children.length > 8) log.removeChild(log.firstChild);
  return el;
}
function typeOut(el, text, done) {
  let i = 0; const iv = setInterval(() => { el.textContent = text.slice(0, i += 3); if (i >= text.length) { clearInterval(iv); done && done(); } }, reduce ? 0 : 22);
}
let outbox = [];
try { outbox = JSON.parse(localStorage.getItem("goatos:outbox") || "[]"); } catch (e) {}
async function askClaude(text) {
  if (!text.trim()) return;
  addLine("u", text);
  if (!M.online) { outbox.push(text); localStorage.setItem("goatos:outbox", JSON.stringify(outbox)); setMood("offline", 1500); addLine("c", "no signal. i'll ask when we're back."); return; }
  setMood("thinking", 30000);
  const el = addLine("c", "...");
  try {
    const { reply } = await lab("/api/claude", { text, history: history.slice(-10) });
    history.push({ role: "user", text }, { role: "assistant", text: reply }); history = history.slice(-20);
    localStorage.setItem("goatos:history", JSON.stringify(history));
    M.until = 0; sfx("reply"); typeOut(el, reply, () => setMood("happy", 1100));
    say(reply, cfg.lang);
  } catch (e) { M.until = 0; sfx("error"); setMood("startled", 900); el.textContent = "x " + e.message; el.className = "u"; }
}
/* his voice: Piper on the Pi, grimed up on the G1 (voice.js). The phone's own voice if the lab can't. */
let speaking = false, sayN = 0;
function stopVoice() { sayN++; speaking = false; if (window.GoatVoice) GoatVoice.stop(); if (N && N.stopSpeaking) N.stopSpeaking(); }
async function say(text, lang) {
  if (cfg.voice === "off" || !text) return;
  stopVoice(); const me = sayN;
  if (cfg.voice !== "phone" && window.GoatVoice && M.online && (!lang || /^en/i.test(lang))) {
    try {
      const r = await fetch(where("lab") + "/api/tts", { method: "POST", body: JSON.stringify({ text }),
        headers: Object.assign({ "Content-Type": "application/json" }, cfg.token ? { "X-Filmlab-Token": cfg.token } : {}) });
      if (!r.ok) throw new Error("tts " + r.status);
      const wav = await r.arrayBuffer();
      if (me !== sayN) return;                               // he got interrupted while the Pi was talking
      speaking = true; await GoatVoice.play(wav, cfg.voice); if (me === sayN) speaking = false;
      return;
    } catch (e) { speaking = false; if (me !== sayN) return; }
  }
  if (N) N.speak(text, lang);
}
async function flushOutbox() {
  if (!outbox.length || !M.online) return;
  const q = outbox.splice(0); localStorage.setItem("goatos:outbox", "[]");
  for (const t of q) await askClaude(t);
}

/* ---------- translator ---------- */
const LANGS = [["french","fr","fr-FR"],["japanese","ja","ja-JP"],["korean","ko","ko-KR"],["spanish","es","es-ES"],["mandarin","zh","zh-CN"],["german","de","de-DE"],["indonesian","id","id-ID"]];
let li = 0, flip = false;
function drawLangs() {
  const t = LANGS[li][0];
  $("#lfrom").textContent = flip ? t : "english"; $("#lto").textContent = flip ? "english" : t;
  setCardLine("tr", "> en ⇄ " + LANGS[li][1]);
}
async function translateIt(text) {
  if (!text.trim()) return;
  $("#tsaid").textContent = (flip ? "them: " : "you: ") + text;
  const out = $("#tout"); out.textContent = "..."; $("#tspk").textContent = "";
  const to = flip ? "en" : LANGS[li][1], speakIn = flip ? cfg.lang : LANGS[li][2];
  out.lang = to;
  setMood("thinking", 30000);
  try {
    const r = await lab("/api/translate", { text, to, source: flip ? LANGS[li][1] : "en" });
    M.until = 0; sfx("reply"); out.textContent = ""; typeOut(out, r.text, () => { setMood("happy", 900); $("#tspk").textContent = "\u25B6 speaking " + (flip ? "english" : LANGS[li][0]); });
    if (N) N.speak(r.text, speakIn);
  } catch (e) { M.until = 0; sfx("error"); setMood("startled", 900); out.textContent = ""; $("#tsaid").textContent = "x " + e.message; }
}

/* ---------- hold to talk: speech on the r1, typing in a browser ---------- */
let listenFor = null, partial = "";
function startTalk() {
  talking = true; poke(); stopVoice(); sfx("talkOn");
  if (cur === "tr") { listenFor = "tr"; $("#twave").classList.add("on"); $("#tpt").style.visibility = "hidden"; $("#tsaid").textContent = "listening..."; $("#tout").textContent = ""; }
  else {
    listenFor = "claude";
    if (cur === "home") { $("#mood").textContent = "listening..."; $("#hwave").classList.add("on"); }
    else { if (cur !== "claude") show("claude"); $("#cwave").classList.add("on"); $("#cpt").style.visibility = "hidden"; }
  }
  partial = "";
  if (N) N.listen(listenFor === "tr" ? (flip ? LANGS[li][2] : cfg.lang) : cfg.lang);
}
function endTalk() {
  talking = false; sfx("talkOff");
  $("#hwave").classList.remove("on"); $("#cwave").classList.remove("on"); $("#twave").classList.remove("on");
  $("#cpt").style.visibility = ""; $("#tpt").style.visibility = "";
  if (cur === "home") show("claude");
  if (N) { N.stopListening(); setMood("thinking", 4000); return; }      // the final words arrive in goat.onSpeech
  // in a browser: type it instead
  const box = $("#typebox"); box.hidden = false; box.dataset.for = listenFor;
  if (listenFor === "tr" && cur !== "tr") show("tr");
  if (listenFor === "tr") $("#tr").appendChild(box); else $("#claude").appendChild(box);
  $("#typein").value = ""; $("#typein").focus();
}
$("#typebox").addEventListener("submit", (e) => {
  e.preventDefault(); const box = $("#typebox"), v = $("#typein").value; box.hidden = true; $("#typein").blur();
  if (box.dataset.for === "tr") translateIt(v); else askClaude(v);
});
function heard(text) {
  M.until = 0;
  if (!text) { sfx("error"); toast("didn't catch that"); return; }
  if (listenFor === "tr") translateIt(text); else askClaude(text);
}

/* ---------- settings ---------- */
const SETS = [
  { k: "_bri", label: "brightness", bar: "bri" },
  { k: "_vol", label: "volume", bar: "vol" },
  { k: "lab", label: "lab", edit: true },
  { k: "kuro", label: "kuro_world", edit: true },
  { k: "voice", label: "voice", toggle: ["heavy", "grit", "clean", "phone", "off"] },
  { k: "sounds", label: "sounds", toggle: ["on", "quiet", "off"] },
  { k: "lang", label: "my language", toggle: ["en-AU", "en-US", "en-GB"] },
  { k: "_panel", label: "quick panel", action: () => openPanel() },
  { k: "_keys", label: "key test", action: () => show("keys") },
  { k: "_reload", label: "update ui", action: () => (N ? N.reloadUi() : location.reload()) },
  { k: "_ver", label: "version", info: () => (N ? JSON.parse(N.state()).version : "browser") },
];
let setF = 0, setAdj = false;      // setAdj: press on brightness/volume, then the wheel slides the bar; back or press again ends it
const barVal = (k) => (k === "bri" ? pState.brightness ?? .7 : pState.volume ?? .6);
function drawSettings() {
  if (SETS.some((s) => s.bar) && pState.brightness === undefined) readPanel();
  $("#setlist").innerHTML = SETS.map((s, i) => {
    if (s.bar) return `<div class="row${i === setF ? " f" : ""}${i === setF && setAdj ? " adj" : ""}" data-i="${i}"><span>${s.label}</span><span class="dim"><span class="bar"><i style="width:${Math.round(barVal(s.bar) * 100)}%"></i></span></span></div>`;
    let v = s.info ? s.info() : s.action ? ">" : cfg[s.k] || "";
    if (s.secret) v = v ? "set" : "not set";
    return `<div class="row${i === setF ? " f" : ""}" data-i="${i}"><span>${s.label}</span><span class="dim">${esc(String(v).replace(/^https?:\/\//, "").slice(0, 26))}</span></div>`;
  }).join("");
  $("#setlist").querySelectorAll(".row").forEach((el) => el.addEventListener("click", (e) => {
    e.stopPropagation(); setF = +el.dataset.i;
    const b = el.querySelector(".bar");
    if (b && SETS[setF].bar) { const rc = b.getBoundingClientRect(); setBar(SETS[setF].bar, (e.clientX - rc.left) / rc.width); return drawSettings(); }
    activateSetting();
  }));
}
function activateSetting() {
  const s = SETS[setF];
  if (s.bar) { setAdj = !setAdj; sfx("select"); return drawSettings(); }
  if (s.action) return s.action();
  if (s.toggle) { const i = s.toggle.indexOf(cfg[s.k]); cfg[s.k] = s.toggle[(i + 1) % s.toggle.length]; saveCfg(); if (s.k === "sounds") sfx("select"); if (s.k === "voice") say("voice check. scrapwire online.", cfg.lang); return drawSettings(); }
  if (s.edit) {
    const f = $("#edit"); f.hidden = false; f.dataset.k = s.k;
    $("#editl").textContent = s.label; $("#editin").value = s.secret ? "" : cfg[s.k] || "";
    $("#editin").type = s.secret ? "password" : "text"; $("#editin").focus();
  }
}
$("#edit").addEventListener("submit", (e) => {
  e.preventDefault(); const f = $("#edit"); const v = $("#editin").value.trim();
  if (v || f.dataset.k !== "token") cfg[f.dataset.k] = v || "auto";
  delete routeCache[f.dataset.k];
  if (f.dataset.k === "lab") cfg.filmcamLab = v; 
  saveCfg(); f.hidden = true; $("#editin").blur(); drawSettings(); checkLab();
});

/* ---------- key test: find out what the r1's wheel and button send ---------- */
let lastRaw = null;
const keylog = [];
function drawRoles() {
  $("#roles").innerHTML = ["up", "down", "side", "back"].map((r) => `<button type="button" data-r="${r}">${r}</button>`).join("");
  $("#roles").querySelectorAll("button").forEach((b) => b.addEventListener("click", (e) => {
    e.stopPropagation();
    if (lastRaw === null) return toast("press a key on the r1 first");
    if (N) N.mapKey(lastRaw, b.dataset.r);
    toast(`key ${lastRaw} is now ${b.dataset.r}`);
  }));
}

/* ---------- input ---------- */
function wheel(d) {
  poke(); const now = performance.now();
  M.glance = d; M.glanceUntil = now + 600;
  M.wheelHits = M.wheelHits.filter((x) => now - x < 1000); M.wheelHits.push(now);
  if (M.wheelHits.length >= 12) { setMood("psycho", 1600); M.wheelHits = []; }
  else if (M.wheelHits.length === 7) setMood("startled", 900);
  if (cur === "home") { show("stack"); return; }
  const step = (v, n) => { const w = Math.max(0, Math.min(n - 1, v + d)); sfx(w === v ? "edge" : "tick"); return w; };
  if (cur === "stack") { focus = step(focus, CARDS.length); drawStack(); }
  else if (cur === "apps") { appF = step(appF, apps.length); drawApps(); }
  else if (cur === "tr") { sfx("tick"); li = (li + d + LANGS.length) % LANGS.length; drawLangs(); toast(LANGS[li][0], 600); }
  else if (cur === "settings") {
    if (setAdj && SETS[setF].bar) { setBar(SETS[setF].bar, barVal(SETS[setF].bar) - d * 0.1); drawSettings(); }
    else { setF = step(setF, SETS.length); drawSettings(); }
  }
  else if (cur === "claude") { sfx("tick"); $("#log").scrollTop += d * 20; }
  else if (cur === "panel") {
    const r = PROWS[pF];
    if (pAdj && r.bar) setBar(r.k, ((r.k === "bri" ? pState.brightness : pState.volume) ?? .5) - d * 0.1);
    else { pF = step(pF, PROWS.length); drawPanel(); }
  }
  else if (cur === "power") { powF = step(powF, POW.length); drawPower(); }
}
function press() {
  if (cur === "boot") return;
  poke(); sfx("select");
  if (cur === "home") show("stack");
  else if (cur === "stack") openCard();
  else if (cur === "kuro") go(where("kuro"));
  else if (cur === "apps") launchApp();
  else if (cur === "tr") { flip = !flip; drawLangs(); toast(flip ? "their turn: they speak" : "your turn: you speak english", 1200); }
  else if (cur === "settings") activateSetting();
  else if (cur === "panel") panelAct();
  else if (cur === "power") powerAct();
}
function back() {
  poke(); backing = true;
  if (!$("#edit").hidden) { backing = false; quietOnce = false; sfx("close"); $("#edit").hidden = true; $("#editin").blur(); return; }
  if (!$("#typebox").hidden) { backing = false; quietOnce = false; sfx("close"); $("#typebox").hidden = true; $("#typein").blur(); return; }
  if (cur === "panel") { if (pAdj) { pAdj = false; drawPanel(); return; } return closePanel(); }
  if (cur === "settings" && setAdj) { setAdj = false; backing = false; drawSettings(); return; }
  if (cur === "power") return show(powFrom);
  if (cur === "keys") show("settings");
  else if (cur === "stack") show("home");
  else if (cur !== "home" && cur !== "boot") show("stack");
  else { backing = false; if (!quietOnce) sfx("edge"); quietOnce = false; }
}

/* ---------- side button: 1 click open, 2 clicks back, 3 clicks film_cam, hold = lock (talk on claude / translator) ---------- */
let locked = false, lockT = 0;
const TALK_SCREENS = ["claude", "tr"];
function lockNow() {
  if (locked) return;
  locked = true; talking = false; sfx("lock");
  const l = $("#lockscr"); l.classList.remove("wake"); l.classList.add("on");
  setTimeout(() => { if (locked && N) N.lock(true); }, 330);     // let the CRT collapse play, then go dark
}
function unlockNow() {
  if (!locked) return;
  locked = false; if (N) N.lock(false); sfx("unlock"); poke();
  const l = $("#lockscr"); l.classList.add("wake");
  setTimeout(() => { l.classList.remove("on", "wake"); }, 280);
}
function doubleClick() { if (cur === "boot") return; sfx("eject"); poke(); backing = true; quietOnce = true; back(); }
function tripleClick() { if (cur === "boot") return; sfx("shutter"); poke(); quietGo = true; focus = CARDS.findIndex((c) => c.id === "cam"); openCard(); }
let quietOnce = false, quietGo = false;

/* ---------- quick panel: goat_os's own pull-down (swipe down from the top) ---------- */
let pF = 0, pAdj = false, pState = {}, panelFrom = "home";
const PROWS = [
  { k: "bri", label: "brightness", bar: true },
  { k: "vol", label: "volume", bar: true },
  { k: "snd", label: "sounds" },
  { k: "wifi", label: "wifi" },
  { k: "net", label: "join network" },
  { k: "lab", label: "lab_01" },
  { k: "bat", label: "battery" },
  { k: "and", label: "android settings" },
];
function readPanel() {
  try { pState = N ? JSON.parse(N.panel()) : { brightness: pState.brightness ?? .7, volume: pState.volume ?? .6, wifi: true, owner: false }; } catch (e) { pState = {}; }
}
function drawPanel() {
  const v = (r) => {
    if (r.k === "bri") return `<span class="bar"><i style="width:${Math.round((pState.brightness ?? .7) * 100)}%"></i></span>`;
    if (r.k === "vol") return `<span class="bar"><i style="width:${Math.round((pState.volume ?? .6) * 100)}%"></i></span>`;
    if (r.k === "snd") return cfg.sounds;
    if (r.k === "wifi") return pState.wifi === false ? "off" : M.online ? "on · connected" : "on · no signal";
    if (r.k === "net") return ">";
    if (r.k === "lab") return labOk ? "online" : "unreachable";
    if (r.k === "bat") return (M.charging ? "+ " : "") + M.battery + "%";
    if (r.k === "and") return ">";
  };
  $("#plist").innerHTML = PROWS.map((r, i) => `<div class="row${i === pF ? " f" : ""}${i === pF && pAdj ? " adj" : ""}" data-i="${i}"><span>${r.label}</span><span class="dim">${v(r)}</span></div>`).join("");
  $("#plist").querySelectorAll(".row").forEach((el) => {
    el.addEventListener("click", (e) => { e.stopPropagation(); pF = +el.dataset.i; const b = el.querySelector(".bar"); if (b) { const rc = b.getBoundingClientRect(); setBar(PROWS[pF].k, (e.clientX - rc.left) / rc.width); } else panelAct(); });
  });
}
function setBar(k, x) {
  x = Math.max(0, Math.min(1, x));
  if (k === "bri") { pState.brightness = x; if (N) N.setBrightness(x); }
  if (k === "vol") { pState.volume = x; if (N) N.setVolume(x); }
  sfx("tick"); if (cur === "panel") drawPanel();
}
function panelAct() {
  const r = PROWS[pF];
  if (r.bar) { pAdj = !pAdj; sfx("select"); return drawPanel(); }
  sfx("select");
  if (r.k === "snd") { const o = ["on", "quiet", "off"]; cfg.sounds = o[(o.indexOf(cfg.sounds) + 1) % 3]; saveCfg(); sfx("select"); }
  if (r.k === "wifi") { const on = pState.wifi === false; if (N && !N.setWifi(on)) toast("wifi switch needs device owner", 1800); readPanel(); }
  if (r.k === "net") { if (N) N.wifiPicker(); else toast("opens the wifi picker on the G1"); }
  if (r.k === "lab") checkLab().then(drawPanel);
  if (r.k === "and") { if (N) N.androidSettings(); else toast("opens android settings on the G1"); }
  drawPanel();
}
function openPanel() { if (cur === "panel" || cur === "boot" || locked) return; panelFrom = cur; readPanel(); pAdj = false; show("panel"); }
function closePanel() { pAdj = false; backing = true; show(panelFrom === "panel" ? "home" : panelFrom); }
// swipe down from the top edge opens it, swipe up closes it
let swY = null, swX = 0;
scr.addEventListener("touchstart", (e) => { const r = scr.getBoundingClientRect(), k = r.height / 282, y = (e.touches[0].clientY - r.top) / k; swY = y; swX = e.touches[0].clientX; }, { passive: true });
scr.addEventListener("touchmove", (e) => {
  if (swY === null) return; const r = scr.getBoundingClientRect(), k = r.height / 282, y = (e.touches[0].clientY - r.top) / k;
  if (swY < 34 && y - swY > 40 && cur !== "panel") { swY = null; openPanel(); }
  else if (cur === "panel" && swY - y > 50) { swY = null; closePanel(); }
}, { passive: true });
scr.addEventListener("touchend", () => { swY = null; }, { passive: true });

/* ---------- power menu (hold the side button 5 s) ---------- */
let powF = 0, powFrom = "home";
const POW = [
  { k: "restart", label: "restart the G1" },
  { k: "lock", label: "lock" },
  { k: "cancel", label: "cancel" },
];
function drawPower() {
  $("#powlist").innerHTML = POW.map((r, i) => `<div class="row${i === powF ? " f" : ""}" data-i="${i}"><span>${r.label}</span><span class="dim">${i === powF ? "<" : ""}</span></div>`).join("");
  $("#powlist").querySelectorAll(".row").forEach((el) => el.addEventListener("click", (e) => { e.stopPropagation(); powF = +el.dataset.i; powerAct(); }));
}
function openPower() { powFrom = cur === "power" ? "home" : cur; powF = 0; show("power"); drawPower(); }
function powerAct() {
  const k = POW[powF].k;
  if (k === "cancel") { backing = true; return show(powFrom); }
  if (k === "lock") { show(powFrom); return lockNow(); }
  if (k === "restart") {
    sfx("unplug"); toast("restarting...", 3000);
    if (!N) return;
    setTimeout(() => { if (!N.reboot()) { sfx("error"); toast("restart needs device owner (set from the pi)", 3000); } }, 700);
  }
}

/* ---------- the hold ring: 3 s to lock, 5 s for the power menu ---------- */
const NATIVE_HOLD = 380, LOCK_AT = 3000, POWER_AT = 5000;
let holdFrom = 0, ringRaf = 0, armed = false;
function ringTick() {
  const t = performance.now() - holdFrom, f = Math.min(1, t / POWER_AT);
  $("#ringa").setAttribute("stroke-dasharray", `${(f * 251.3).toFixed(1)} 252`);
  $("#ringa").setAttribute("stroke", t >= LOCK_AT ? "#ff5a66" : "#7dffa0");
  $("#ringl").textContent = t < LOCK_AT ? "hold to lock" : "let go: lock · hold: power";
  if (t >= LOCK_AT && !armed) { armed = true; sfx("select"); }
  if (t >= POWER_AT) { endRing(); sfx("plugIn"); openPower(); return; }
  ringRaf = requestAnimationFrame(ringTick);
}
function startRing() { holdFrom = performance.now() - NATIVE_HOLD; armed = false; $("#ring").classList.add("on"); cancelAnimationFrame(ringRaf); ringRaf = requestAnimationFrame(ringTick); }
function endRing() { cancelAnimationFrame(ringRaf); ringRaf = 0; $("#ring").classList.remove("on"); }

// what the launcher calls
window.goat = {
  input(kind, arg) {
    if (locked) { if (kind === "press" || kind === "double" || kind === "triple") unlockNow(); return; }
    if (kind === "wheel") wheel(arg);
    else if (kind === "press") press();
    else if (kind === "double") doubleClick();
    else if (kind === "triple") tripleClick();
    else if (kind === "holdStart" && cur !== "boot") {
      if (TALK_SCREENS.includes(cur)) startTalk();
      else startRing();                                       // 3 s: lock on release · 5 s: power menu
    }
    else if (kind === "holdEnd") {
      if (talking) endTalk();
      if (ringRaf) { const t = performance.now() - holdFrom; endRing(); if (t >= LOCK_AT) lockNow(); }
    }
  },
  back, home() { show("home"); },
  onRawKey(code, down) { if (!down) return; lastRaw = code; keylog.unshift(code); keylog.length = Math.min(keylog.length, 8); if (cur === "keys") { $("#rawkey").textContent = code; $("#keylog").textContent = "recent: " + keylog.join(" "); } },
  onSpeech(text, final) { if (!final) { partial = text; if (listenFor === "tr") $("#tsaid").textContent = text; else $("#mood").textContent = text.slice(-30); return; } heard(text || partial); },
  onSpeechError(msg) { sfx("error"); M.until = 0; talking = false; setMood("startled", 900); toast(msg.includes("7") ? "didn't catch that" : msg, 1800); },
  onLevel() {},
  onBattery(level, charging) { power(level, charging); syncStatus(); },
  onNet(on) { if (on !== M.online) sfx(on ? "online" : "offline"); M.online = on; syncStatus(); if (on) { flushOutbox(); checkLab(); } else setMood("offline", 1200); },
  onState(s) { power(s.battery, s.charging); M.online = s.online; syncStatus(); },
  onDim(d) { document.body.classList.toggle("dimmed", d); },
  onResume() { checkLab(); },
};

// keyboard for testing in a browser (the r1 sends goat.input instead)
let downAt = 0, holdT = 0, holding = false;
addEventListener("keydown", (e) => {
  if (e.target.closest && e.target.closest("input")) { if (e.key === "Escape") back(); return; }
  if (N) return;
  if (e.key === " ") { e.preventDefault(); if (e.repeat || downAt) return; downAt = Date.now(); holdT = setTimeout(() => { holding = true; goat.input("holdStart"); }, 380); }
  else if (e.key === "ArrowUp") { e.preventDefault(); goat.input("wheel", -1); }
  else if (e.key === "ArrowDown") { e.preventDefault(); goat.input("wheel", 1); }
  else if (e.key === "Escape" || e.key === "Backspace") back();
});
addEventListener("keyup", (e) => {
  if (N || e.key !== " " || !downAt) return;
  clearTimeout(holdT); downAt = 0;
  if (holding) { holding = false; goat.input("holdEnd"); return; }
  if (locked) { goat.input("press"); return; }
  taps++; clearTimeout(tapT);
  tapT = setTimeout(() => { const n = taps; taps = 0; goat.input(n >= 3 ? "triple" : n === 2 ? "double" : "press"); }, 260);
});
let taps = 0, tapT = 0;
let acc = 0;
addEventListener("wheel", (e) => { if (N) return; acc += e.deltaY; if (Math.abs(acc) > 40) { goat.input("wheel", acc > 0 ? 1 : -1); acc = 0; } }, { passive: true });
$("#back").addEventListener("click", (e) => { e.stopPropagation(); back(); });
$("#patch").addEventListener("click", () => { poke(); show("stack"); });

/* ---------- power: charger in/out and low-battery warnings ---------- */
let powerKnown = false;
function power(level, charging) {
  if (powerKnown) {
    if (charging && !M.charging) sfx("plugIn");
    else if (!charging && M.charging) sfx("unplug");
    else if (!charging && ((M.battery > 25 && level <= 25) || (M.battery > 10 && level <= 10))) sfx("lowBatt");
  }
  powerKnown = true; M.battery = level; M.charging = charging;
}

/* ---------- status bar ---------- */
function syncStatus() {
  const b = M.battery, bars = Math.max(0, Math.min(4, Math.round(b / 25)));
  $("#sbbat").textContent = (M.charging ? "+" : "") + "▮".repeat(bars) + "▯".repeat(4 - bars);
  $("#sbbat").style.color = b <= 25 && !M.charging ? "var(--redt)" : "";
  $("#sbnet").textContent = !M.online ? "no signal" : labOk ? "lab ▮▮▮" : "wifi ▮▮▮";
  $("#sbnet").style.color = M.online ? "" : "var(--redt)";
}
let labOk = false;
async function checkLab() {
  try {
    const s = await lab("/api/status"); labOk = true;
    setCardLine("cam", s.loaded ? `> ${s.shots_left} exp left · ${s.camera}` : "> no film loaded");
    lab("/api/reel/status").then((r) => setCardLine("reel", r.loaded ? `> ${Math.floor(r.seconds_left)}s left · ${r.takes} takes` : "> no reel loaded")).catch(() => {});
  } catch (e) { labOk = false; }
  syncStatus();
}
function tick() { const d = new Date(); $("#clock").textContent = String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0"); }
tick(); setInterval(tick, 15000); setInterval(checkLab, 60000);

/* ---------- animation ---------- */
$("#hwave").innerHTML = $("#cwave").innerHTML = $("#twave").innerHTML = Array.from({ length: 14 }, (_, i) => `<i style="animation-delay:${(i % 5) * 70}ms"></i>`).join("");
let last = 0;
function loop(t) {
  if (t - last < 40) { requestAnimationFrame(loop); return; }   // ~24fps is plenty for pixel art, and leaves the G1 free for input
  const dt = Math.min(t - last, 200); last = t;
  if (blinkT > 0) blinkT -= dt; else if (Math.random() < .006) blinkT = 140;
  if (earT > 0) earT -= dt; else if (Math.random() < .004) earT = 220;
  if (glitchT > 0) glitchT -= dt; else if (Math.random() < .002) glitchT = 120;
  if (damage() === 4 && t > M.until && Math.random() < .0015) setMood("psycho", 500);
  drawPatch(t);
  mc.clearRect(0, 0, 18, 18); mc.drawImage(pc.canvas, 10, 2, 28, 42, 3, 0, 12, 18);
  if (cur === "kuro") { kx += kdir * dt * .02; if (kx > 140) kdir = -1; if (kx < 0) kdir = 1; $("#kcat").style.left = kx + "px"; drawKuro(t); }
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

/* ---------- boot ---------- */
if (N) { try { const s = JSON.parse(N.state()); goat.onState(s); } catch (e) {} } else { M.battery = 100; }
syncStatus();
const BOOT = ["[ 0.000] goat_os // r1 mt6765", "[ 0.140] scrapwire.ko loaded", "[ 0.320] wheel + side button: armed", N ? "[ 0.410] native bridge: up" : "[ 0.410] browser mode: space/arrows", "[ 0.600] looking for lab_01..."];
const bl = $("#bootlog"); show("boot"); sfx("boot");
let bi = 0;
const biv = setInterval(() => {
  if (bi < BOOT.length) { bl.innerHTML += esc(BOOT[bi++]) + "<br>"; return; }
  clearInterval(biv);
  checkLab().then(() => {
    bl.innerHTML += esc(labOk ? "[ 0.810] lab_01: online" : "[ 0.810] lab_01: not reachable") + "<br>";
    $("#bootbig").classList.add("on");
    setTimeout(() => { show("home"); quietShow = false; flushOutbox(); }, 700);
  });
}, reduce ? 0 : 120);
}

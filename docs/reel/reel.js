/* reel_cam: film_cam's moving-picture sibling.
 * Side button = roll / cut, wheel = film stock, tap = flip the eye, hold = new reel.
 * A reel is 90 seconds in as many takes as you like. Takes wait on the G1 and go to the film lab when it's in reach.
 * Phones get the same controls on the glass (and the reel_cam app also uses the volume keys as the shutter).
 * On a computer: space = side button, arrow keys = wheel, M or Esc = hold, F = flip the eye.
 */
(() => {
  "use strict";
  function fit() {
    const w = innerWidth || 240, h = innerHeight || 282, z = w / 240;
    document.documentElement.style.zoom = z;
    document.documentElement.style.setProperty("--h", Math.max(282, Math.round(h / z)) + "px");
  }
  fit(); addEventListener("resize", fit);

  const REEL = 90, MIN = 0.8;                                  // seconds
  const STOCKS = [
    { key: "super8",    label: "super 8",    sub: "1984 / 18 fps" },
    { key: "vhs",       label: "vhs",        sub: "1994 / long play" },
    { key: "minidv",    label: "minidv",     sub: "2001 / interlaced" },
    { key: "nightshot", label: "nightshot",  sub: "1999 / infrared" },
    { key: "bloodrave", label: "blood rave", sub: "2002 / cold teal" },
    { key: "sodium",    label: "sodium",     sub: "2001 / street amber" },
    { key: "fmv",       label: "psx fmv",    sub: "1997 / 15 fps" },
    { key: "cctv",      label: "cctv",       sub: "2003 / 6 fps" },
  ];
  const $ = (id) => document.getElementById(id), app = $("app");
  const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
  const buzz = (p) => { try { if (window.GoatNative && GoatNative.vibrate) GoatNative.vibrate(JSON.stringify(p)); else if (window.ReelNative) ReelNative.vibrate(p[0][1]); else if (navigator.vibrate) navigator.vibrate(p[0][1]); } catch (e) { /* no motor */ } };

  // a phone rather than the G1: touch, a tall screen, and no goat_os around it
  const touch = !window.GoatNative && matchMedia("(pointer: coarse)").matches && innerHeight / (innerWidth / 240) >= 400;
  app.classList.toggle("touch", touch);

  /* ---------------- storage ---------------- */
  const kv = {
    get(k) { try { return JSON.parse(localStorage.getItem("reelcam:" + k)); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem("reelcam:" + k, JSON.stringify(v)); } catch (e) { /* carry on in memory */ } },
  };
  let db = null, mem = [], memId = 1;
  const ready = new Promise((res) => {
    try {
      const r = indexedDB.open("reelcam", 1);
      r.onupgradeneeded = () => r.result.createObjectStore("q", { keyPath: "id", autoIncrement: true });
      r.onsuccess = () => { db = r.result; res(); }; r.onerror = () => res();
    } catch (e) { res(); }
  });
  const tx = (mode, fn) => new Promise((res, rej) => {
    const t = db.transaction("q", mode), out = fn(t.objectStore("q"));
    t.oncomplete = () => res(out && out.result); t.onerror = t.onabort = () => rej(t.error || new Error("storage full"));
  });
  const queue = {
    add: (it) => (db ? tx("readwrite", (s) => s.add(it)) : Promise.resolve(mem.push({ ...it, id: memId++ }))),
    keys: () => (db ? tx("readonly", (s) => s.getAllKeys()) : Promise.resolve(mem.map((i) => i.id))),
    get: (id) => (db ? tx("readonly", (s) => s.get(id)) : Promise.resolve(mem.find((i) => i.id === id))),
    remove: (id) => (db ? tx("readwrite", (s) => s.delete(id)) : Promise.resolve(void (mem = mem.filter((i) => i.id !== id)))),
  };

  /* ---------------- state ---------------- */
  let cfg = { lab: "", token: "" };
  let state = { stock: "super8", takes: [], facing: "environment" };      // takes = seconds of each one on this reel
  let screen = "view", sel = 0, live = false, online = false, waiting = 0;
  let rec = null;                                                          // the take being shot right now
  const save = () => kv.set("state", state);
  const used = () => state.takes.reduce((a, b) => a + b, 0);
  const left = () => Math.max(0, REEL - used());
  const isFull = () => left() < 1;
  const stockAt = () => Math.max(0, STOCKS.findIndex((s) => s.key === state.stock));

  /* ---------------- ui ---------------- */
  function show(name) {
    screen = name;
    document.querySelectorAll(".screen").forEach((s) => s.classList.toggle("on", s.id === name));
    if (name === "menu") menu();
    if (name === "full") fullInfo();
  }
  const home = () => { show(isFull() ? "full" : "view"); render(); };
  let toastT = 0;
  function toast(msg, ms = 2200) { const t = $("toast"); t.textContent = msg; t.classList.add("on"); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("on"), ms); }

  function render() {
    const s = STOCKS[stockAt()], on = rec && !rec.done, now = on ? (performance.now() - rec.t0) / 1000 : 0;
    app.className = "s-" + s.key + (on ? " rolling" : "") + (touch ? " touch" : "");
    $("stock").textContent = s.label.replace(/ /g, "_"); $("stockSub").textContent = s.sub;
    $("pos2").textContent = `${String(stockAt() + 1).padStart(2, "0")}/${String(STOCKS.length).padStart(2, "0")}`;
    $("net").textContent = online ? "\u25AE\u25AE\u25AE lab" : "offline"; $("net").style.color = online ? "" : "#ff4a57";
    $("eyeDir").textContent = state.facing === "user" ? "eye:self" : "eye:rear";
    $("rec").textContent = on ? "\u25A0 rec" : "stby"; $("rec").classList.toggle("off", !on);
    $("tc").textContent = clock(now);
    $("left").textContent = clock(Math.max(0, left() - now));
    $("queue").textContent = waiting ? `${waiting} waiting` : `${state.takes.length} takes`;
    $("video").style.transform = state.facing === "user" ? "scaleX(-1)" : "";
    $("film").innerHTML = state.takes.map((t) => `<i style="width:${(t / REEL) * 100}%"></i>`).join("") + (on ? `<i class="now" style="width:${(now / REEL) * 100}%"></i>` : "");
  }
  function menu() {
    const inner = $("listInner");
    if (!inner.children.length) {
      inner.innerHTML = STOCKS.map((c) => `<div class="row"><b>${c.label}</b><small>${c.sub}</small></div>`).join("");
      [...inner.children].forEach((r, i) => r.addEventListener("click", (e) => { e.stopPropagation(); sel = i; newReel(); }));
    }
    [...inner.children].forEach((r, i) => r.classList.toggle("sel", i === sel));
    const rows = Math.max(1, Math.floor(($("list").clientHeight - 8) / 36));
    inner.style.transform = `translateY(${-Math.max(0, Math.min(sel - 2, STOCKS.length - rows)) * 36}px)`;
    $("pos").textContent = `${String(sel + 1).padStart(2, "0")}/${String(STOCKS.length).padStart(2, "0")}`;
  }
  function fullInfo() {
    const n = Math.max(1, state.takes.length);
    $("upBar").style.width = Math.round((1 - Math.min(waiting, n) / n) * 100) + "%";
    $("upTxt").textContent = waiting ? (online ? `uplink >> lab  ${waiting} left` : `${waiting} on board / no signal`) : "delivered to lab";
  }

  /* ---------------- camera ---------------- */
  // Hardware H.264 first: the G1's chip can't keep up with software VP8 at full size
  const MIME = ["video/webm;codecs=h264,opus", "video/mp4;codecs=avc1.42E01F,mp4a.40.2", "video/webm;codecs=vp8,opus", "video/webm", "video/mp4"]
    .find((m) => window.MediaRecorder && MediaRecorder.isTypeSupported(m)) || "";
  const hw = /h264|avc1/.test(MIME);
  function stopCamera() { const v = $("video"); if (v.srcObject) v.srcObject.getTracks().forEach((t) => t.stop()); v.srcObject = null; live = false; }
  async function openEye(facing) {
    const w = touch ? (hw ? 1920 : 1280) : hw ? 1280 : 800;             // phones have the camera and the chip for more
    const size = { width: { ideal: w }, height: { ideal: w * 3 / 4 }, frameRate: { ideal: 24, max: 30 } };
    try { return await navigator.mediaDevices.getUserMedia({ video: { facingMode: { exact: facing }, ...size } }); }
    catch (e) {
      if (e && e.name === "NotAllowedError") throw e;
      const cams = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === "videoinput");
      const pick = cams.length > 1 ? cams[facing === "user" ? 1 : 0] : cams[0];
      return navigator.mediaDevices.getUserMedia({ video: pick ? { deviceId: { exact: pick.deviceId }, ...size } : { facingMode: facing, ...size } });
    }
  }
  async function startCamera() {
    const v = $("video"); stopCamera();
    try {
      const st = await openEye(state.facing);
      try {                                                   // sound is a bonus: no mic still means a silent film
        const a = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: true } });
        a.getAudioTracks().forEach((t) => st.addTrack(t));
      } catch (e) { /* silent */ }
      $("mic").classList.toggle("off", !st.getAudioTracks().length);
      v.srcObject = st; await v.play().catch(() => {});
      await new Promise((r) => (v.readyState >= 2 ? r() : v.addEventListener("loadeddata", r, { once: true })));
      const cw = Math.min(v.videoWidth, Math.round(v.videoHeight * 4 / 3)); $("res").textContent = `${cw}x${Math.round(cw * 3 / 4)}`;
      live = true; $("novideo").classList.remove("on");
    } catch (e) {
      live = false; $("novideo").classList.add("on");
      $("novideo").firstElementChild.innerHTML = "camera offline<br><br>" + (e && e.name === "NotAllowedError" ? "camera permission blocked" : "side button retries");
    }
  }
  let flipping = false;
  async function flip() {
    if (flipping) return; if (rec) return toast("cut first, then turn the eye", 1400);
    flipping = true; state.facing = state.facing === "user" ? "environment" : "user"; save();
    $("blink").classList.add("on"); toast(state.facing === "user" ? "eye: turning to you" : "eye: turning out", 1200);
    await startCamera(); $("blink").classList.remove("on"); flipping = false; render();
  }

  /* ---------------- roll / cut ---------------- */
  async function roll() {
    if (rec || flipping) return;
    if (isFull()) return show("full");
    if (!live) { toast("camera not ready, retrying"); return startCamera(); }
    if (!MIME) return toast("this browser can't record video", 4000);
    const r = { chunks: [], stock: state.stock, t0: performance.now(), at: new Date(), done: false };
    try {
      r.mr = new MediaRecorder($("video").srcObject, { mimeType: MIME, videoBitsPerSecond: touch ? 12e6 : hw ? 5e6 : 3e6, audioBitsPerSecond: 96000 });
    } catch (e) { return toast("couldn't start: " + e.message, 4000); }
    r.mr.ondataavailable = (e) => { if (e.data && e.data.size) r.chunks.push(e.data); };
    r.mr.onstart = () => { r.t0 = performance.now(); };
    r.mr.onstop = () => finish(r);
    r.mr.onerror = () => cut();
    rec = r; r.mr.start(1000); buzz([[0, 60, 200]]);
    r.tick = setInterval(() => { render(); if ((performance.now() - r.t0) / 1000 >= left()) cut(); }, 200);
    render();
  }
  function cut() {
    if (!rec || rec.done) return;
    const s = (performance.now() - rec.t0) / 1000;
    if (s < MIN) { const r = rec; return void setTimeout(() => { if (rec === r) cut(); }, (MIN - s) * 1000 + 20); }
    rec.done = true; rec.secs = Math.min(left(), s); clearInterval(rec.tick); buzz([[0, 40, 160], [90, 40, 160]]);
    try { rec.mr.stop(); } catch (e) { finish(rec); }
    render();
  }
  async function finish(r) {
    if (r.saved) return; r.saved = true;
    if (!r.done) { r.done = true; r.secs = Math.min(left(), (performance.now() - r.t0) / 1000); clearInterval(r.tick); }   // the camera stopped by itself
    try {
      const blob = new Blob(r.chunks, { type: MIME.split(";")[0] });
      if (!blob.size) throw new Error("nothing recorded");
      const d = r.at, local = new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 19);
      await queue.add({ type: "shoot", stock: r.stock, blob, taken: local, key: d.getTime().toString(36) + Math.random().toString(36).slice(2, 7) });
      state.takes.push(+r.secs.toFixed(1)); save();
      if (isFull()) await queue.add({ type: "develop", stock: r.stock });      // end of film: tell the lab to get on with it
      $("cutTxt").textContent = `take_${String(state.takes.length).padStart(2, "0")} // in the can`;
      $("cutBig").textContent = clock(r.secs); $("cutLeft").textContent = clock(left()) + " left";
      show("cut"); setTimeout(() => { if (screen === "cut") home(); }, 1100);
    } catch (e) { toast("take lost: " + (e.message || e), 4000); }
    rec = null; render(); flush();
  }
  async function newReel() {
    const s = STOCKS[sel];
    await queue.add({ type: "load", stock: s.key });
    state.stock = s.key; state.takes = []; save(); show("view"); render(); toast(`threaded: ${s.label}, 90 s`, 1500); flush();
  }

  /* ---------------- talking to the lab ---------------- */
  // In the reel_cam app the app itself talks to the lab (it finds home wifi or Tailscale, and no browser rules get in the way)
  const nat = window.ReelNative, calls = {}; let callId = 0;
  window.reelReply = (id, status, text) => { const f = calls[id]; delete calls[id]; if (f) f(status, text); };
  async function call(path, fields, blob) {
    if (!nat) {
      const o = { headers: cfg.token ? { "X-Filmlab-Token": cfg.token } : {} };
      if (fields) { o.method = "POST"; o.body = new FormData(); for (const k in fields) o.body.append(k, fields[k]); if (blob) o.body.append("clip", blob, "take"); }
      const r = await fetch(cfg.lab + path, o); return { ok: r.ok, status: r.status, json: () => r.json() };
    }
    const id = ++callId, N = 768 * 1024;
    if (blob) for (let at = 0; at < blob.size; at += N) {
      const b = new Uint8Array(await blob.slice(at, at + N).arrayBuffer()); let s = "";
      for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode.apply(null, b.subarray(i, i + 32768));
      nat.chunk(id, btoa(s)); await new Promise((r) => setTimeout(r));
    }
    return new Promise((res, rej) => {
      calls[id] = (status, text) => (status ? res({ ok: status < 300, status, json: async () => JSON.parse(text) }) : rej(new Error("no signal")));
      nat.send(id, path, fields ? JSON.stringify(fields) : "", !!blob);
    });
  }
  let flushing = false;
  async function count() {
    const ids = await queue.keys(); let n = 0;
    for (const id of ids) { const it = await queue.get(id); if (it && it.type === "shoot") n++; }
    waiting = n; return ids;
  }
  async function flush() {
    if (flushing || !cfg.lab || rec) return;                  // never upload while the film is rolling
    flushing = true;
    try {
      let ids = await count(); render();
      while (ids.length && !rec) {
        const it = await queue.get(ids[0]);
        const f = { stock: it.stock }; if (it.type === "shoot") { f.key = it.key; f.taken = it.taken; }
        let res;
        try { res = await call("/api/reel/" + it.type, f, it.blob); }
        catch (e) { online = false; break; }
        online = true;
        if (res.status === 400 || res.status === 413) { if (it.type === "shoot") toast("lab rejected one take", 3000); }
        else if (res.status === 404) { toast("the lab needs its video update", 4000); break; }
        else if (!res.ok) break;                              // lab trouble: keep the take, try later
        await queue.remove(it.id); ids = await count(); render(); if (screen === "full") fullInfo();
      }
      if (!ids.length && !rec) {
        try {
          const r = await call("/api/reel/status"); online = r.ok;
          const s = r.ok ? await r.json() : null;
          // someone may have finished the reel early on the lab's page: then this one is over
          if (s && !rec && !isFull() && state.takes.length && !(await queue.keys()).length && (!s.loaded || s.takes === 0)) { state.takes = []; save(); }
        } catch (e) { online = false; }
      }
    } catch (e) { /* storage hiccup: next round */ }
    finally { flushing = false; render(); if (screen === "full") fullInfo(); }
  }

  /* ---------------- controls ---------------- */
  function side() {
    if (rec) return cut();
    if (screen === "view") roll();
    else if (screen === "menu") newReel();
    else if (screen === "cut") home();
    else if (screen === "full") openMenu();
  }
  function openMenu() { sel = stockAt(); show("menu"); }
  function hold() { if (rec) return cut(); if (screen === "menu") home(); else openMenu(); }
  let nameT = 0;
  function wheel(d) {
    if (rec) return;
    if (screen === "menu") { sel = (sel + d + STOCKS.length) % STOCKS.length; return menu(); }
    if (screen !== "view") return;
    const s = STOCKS[(stockAt() + d + STOCKS.length) % STOCKS.length]; state.stock = s.key; save(); render();
    const f = $("filterName"); f.querySelector("b").textContent = s.label.split(" ").map((w) => w.split("").join(" ")).join("   "); f.querySelector("small").textContent = s.sub;
    f.classList.add("on"); clearTimeout(nameT); nameT = setTimeout(() => f.classList.remove("on"), 900);
  }
  addEventListener("sideClick", side);
  addEventListener("longPressStart", hold);
  addEventListener("scrollUp", () => wheel(-1));
  addEventListener("scrollDown", () => wheel(1));
  addEventListener("keydown", (e) => {
    if (e.repeat) return;
    if (e.key === " " || e.key === "Enter") { e.preventDefault(); side(); }
    else if (e.key === "ArrowUp") wheel(-1); else if (e.key === "ArrowDown") wheel(1);
    else if (/^(m|Escape)$/i.test(e.key)) hold(); else if (/^f$/i.test(e.key) && screen === "view") flip();
  });
  const tap = (id, fn) => $(id).addEventListener("click", (e) => { e.stopPropagation(); fn(); });
  tap("bRoll", side); tap("bPrev", () => wheel(-1)); tap("bNext", () => wheel(1)); tap("bFlip", flip); tap("bReel", () => { if (!rec) openMenu(); }); tap("bBack", home);
  let x0 = null;                                             // swipe the picture = next film stock
  $("gate").addEventListener("pointerdown", (e) => { x0 = e.clientX; });
  addEventListener("pointerup", (e) => { if (touch && x0 != null && Math.abs(e.clientX - x0) > innerWidth * .12) wheel(e.clientX < x0 ? 1 : -1); x0 = null; });
  window.reelBack = () => { if (rec) { cut(); return true; } if (screen === "view") return false; home(); return true; };      // the app's back button
  if (touch) { $("list").style.overflowY = "auto"; $("gate").style.touchAction = "none"; }
  app.addEventListener("click", () => (touch && (screen === "view" || screen === "menu") ? 0 : screen === "view" ? (rec ? cut() : flip()) : side()));
  addEventListener("online", flush); setInterval(flush, 20000);
  document.addEventListener("visibilitychange", () => { if (document.hidden) cut(); else { if (!live) startCamera(); flush(); } });
  addEventListener("pagehide", cut);

  /* ---------------- boot ---------------- */
  (async () => {
    await ready;
    const q = new URLSearchParams(location.search), old = kv.get("cfg") || {};
    cfg = { lab: (q.get("lab") || old.lab || "https://goatberrypi.tail3e550a.ts.net").replace(/\/+$/, ""), token: q.get("token") || old.token || "" };
    if (q.get("lab")) { kv.set("cfg", cfg); history.replaceState(null, "", location.pathname); }
    state = { ...state, ...(kv.get("state") || {}) };
    home(); startCamera().then(render); flush();
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("../sw.js").catch(() => {});
  })();
})();

/* film_cam: r1 creation.
 * Side button = shutter, scroll wheel = switch filter, tap the screen = flip the eye, long press = new roll.
 * Shots queue on the r1 and upload to the film lab on the Pi whenever it can be reached.
 * On a computer: space = side button, arrow keys = wheel, M or Esc = long press, F or click = flip the eye.
 * Each shot carries the filter that was on when it was taken, so a roll can mix looks.
 */
(() => {
  "use strict";

  // fill whatever screen we're on: 240px wide design, zoomed to the width, as tall as the screen allows
  // (stock r1 window = 240x282 -> unchanged; the G1 on LineageOS = full 480x640)
  function fit() {
    const w = window.innerWidth || 240, h = window.innerHeight || 282;
    const z = w / 240, ht = Math.max(282, Math.round(h / z));
    document.documentElement.style.zoom = z;
    document.documentElement.style.setProperty("--h", ht + "px");
  }
  fit(); window.addEventListener("resize", fit);

  const ROLL = 24;
  const MAX_SIDE = 2048;          // upload size cap (long side, px)
  const CAMERAS = [
    { key: "cybershot",  label: "cybershot",     sub: "2003 / 2mp",          era: 2003, stamp: "#e07a2a" },
    { key: "powershot",  label: "powershot",     sub: "2003 / 3mp",          era: 2003, stamp: "#e07a2a" },
    { key: "disposable", label: "disposable",    sub: "1998 / iso 400",      era: 1998 },
    { key: "pointshoot", label: "point-n-shoot", sub: "1999 / iso 200",      era: 1999, stamp: "#e07a2a" },
    { key: "vga",        label: "phone cam",     sub: "2005 / vga",          era: 2005 },
    { key: "coldteal",   label: "cold teal",     sub: "2002 / night grade",  era: 2002, stamp: "#ff3a3a" },
    { key: "phosphor",   label: "phosphor",      sub: "1999 / crt green",    era: 1999 },
    { key: "sodium",     label: "sodium",        sub: "2001 / street amber", era: 2001 },
    { key: "ps1",        label: "psx",           sub: "1997 / 320x240",      era: 1997 },
    { key: "cctv",       label: "cctv",          sub: "2003 / cam 03",       era: 2003 },
  ];
  const camByKey = Object.fromEntries(CAMERAS.map((c) => [c.key, c]));

  const $ = (id) => document.getElementById(id);
  const app = $("app");

  /* ---------------- storage ---------------- */
  // Small settings: the r1's creationStorage (base64 strings) if present, else localStorage.
  const kv = {
    async get(k) {
      try {
        if (window.creationStorage) {
          const v = await window.creationStorage.plain.getItem(k);
          return v == null ? null : JSON.parse(decodeURIComponent(escape(atob(v))));
        }
        const v = localStorage.getItem("filmcam:" + k);
        return v == null ? null : JSON.parse(v);
      } catch (e) { return null; }
    },
    async set(k, val) {
      try {
        const s = JSON.stringify(val);
        if (window.creationStorage) return await window.creationStorage.plain.setItem(k, btoa(unescape(encodeURIComponent(s))));
        localStorage.setItem("filmcam:" + k, s);
      } catch (e) { /* storage full or blocked: keep going in memory */ }
    },
  };

  // Photos waiting to upload: IndexedDB (room for a full roll), else memory.
  const queue = (() => {
    let db = null, mem = [], memId = 1;
    const open = () => new Promise((res) => {
      try {
        const r = indexedDB.open("filmcam", 1);
        r.onupgradeneeded = () => r.result.createObjectStore("q", { keyPath: "id", autoIncrement: true });
        r.onsuccess = () => { db = r.result; res(); };
        r.onerror = () => res();
      } catch (e) { res(); }
    });
    const tx = (mode, fn) => new Promise((res, rej) => {
      const t = db.transaction("q", mode); const st = t.objectStore("q");
      const out = fn(st); t.oncomplete = () => res(out && out.result); t.onerror = () => rej(t.error);
    });
    return {
      ready: open(),
      async add(item) { if (db) return tx("readwrite", (s) => s.add(item)); mem.push({ ...item, id: memId++ }); },
      async first() {
        if (!db) return mem[0] || null;
        return new Promise((res) => {
          const t = db.transaction("q", "readonly"); const c = t.objectStore("q").openCursor();
          c.onsuccess = () => res(c.result ? c.result.value : null); c.onerror = () => res(null);
        });
      },
      async remove(id) { if (db) return tx("readwrite", (s) => s.delete(id)); mem = mem.filter((i) => i.id !== id); },
      async count() { if (!db) return mem.length; return tx("readonly", (s) => s.count()); },
      async shotsPending() {
        if (!db) return mem.filter((i) => i.type === "shoot").length;
        return new Promise((res) => {
          let n = 0; const c = db.transaction("q", "readonly").objectStore("q").openCursor();
          c.onsuccess = () => { const cur = c.result; if (!cur) return res(n); if (cur.value.type === "shoot") n++; cur.continue(); };
          c.onerror = () => res(n);
        });
      },
    };
  })();

  /* ---------------- state ---------------- */
  let cfg = { lab: "", token: "" };
  let state = { camera: "cybershot", shots: 0, loaded: false, facing: "environment" };
  let screen = "view";
  let zoom = 1;                   // fixed at 1: the wheel picks filters now
  let filterT = 0;
  let sel = 0;
  let videoReady = false;
  let labOnline = false;
  let busy = false;

  const saveState = () => kv.set("state", state);
  const left = () => Math.max(0, ROLL - state.shots);

  /* ---------------- ui ---------------- */
  function show(name) {
    screen = name;
    document.querySelectorAll(".screen").forEach((s) => s.classList.toggle("on", s.id === name));
    if (name === "menu") renderMenu();
    if (name === "full") updateFull();
  }

  let toastT = 0;
  function toast(msg, ms = 2200) {
    const t = $("toast"); t.textContent = msg; t.classList.add("on");
    clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("on"), ms);
  }

  function renderView() {
    const cam = camByKey[state.camera] || CAMERAS[0];
    app.className = "grade-" + cam.key;
    $("optic").textContent = "optic: " + cam.label.replace(/ /g, "_") + "_" + String(cam.era).slice(2);
    $("left").textContent = String(left()).padStart(2, "0");
    const st = $("stamp");
    if (cam.stamp) {
      const d = new Date();
      st.textContent = `'${String(cam.era).slice(2)} ${d.getMonth() + 1} ${d.getDate()}`;
      st.style.color = cam.stamp; st.style.display = "";
    } else st.style.display = "none";
    const i = CAMERAS.findIndex((c) => c.key === cam.key);
    $("zoom").textContent = `${String(i + 1).padStart(2, "0")}/${CAMERAS.length}`;
    // selfie preview is mirrored like any front camera; the saved photo isn't
    $("video").style.transform = `scale(${zoom})` + (state.facing === "user" ? " scaleX(-1)" : "");
    $("eyeDir").textContent = state.facing === "user" ? "eye:self" : "eye:rear";
    $("net").textContent = labOnline ? "\u25AE\u25AE\u25AE lab" : "offline";
    $("net").style.color = labOnline ? "" : "#ff4a57";
    $("rec").classList.toggle("off", !state.loaded && state.shots === 0);
  }

  async function renderQueue() {
    const n = await queue.shotsPending();
    $("queue").textContent = n ? `${n} waiting` : "";
    return n;
  }

  function renderMenu() {
    const inner = $("listInner");
    if (!inner.children.length) {
      inner.innerHTML = CAMERAS.map((c) => `<div class="row" data-k="${c.key}"><b>${c.label}</b><small>${c.sub}</small></div>`).join("");
      inner.querySelectorAll(".row").forEach((r, i) => r.addEventListener("click", (e) => { e.stopPropagation(); sel = i; loadRoll(); }));
    }
    inner.querySelectorAll(".row").forEach((r, i) => r.classList.toggle("sel", i === sel));
    // keep the selection in view: 6 rows fit, scroll one row (36px) at a time
    const top = Math.max(0, Math.min(sel - 2, CAMERAS.length - 6));
    inner.style.transform = `translateY(${-top * 36}px)`;
    $("pos").textContent = `${String(sel + 1).padStart(2, "0")}/${CAMERAS.length}`;
  }

  function renderTicks() {
    const t = $("ticks");
    if (!t.children.length) t.innerHTML = "<i></i>".repeat(ROLL);
    [...t.children].forEach((el, i) => el.classList.toggle("on", i < state.shots));
  }

  async function updateFull() {
    const n = await renderQueue();
    $("upBar").style.width = Math.round(((ROLL - Math.min(n, ROLL)) / ROLL) * 100) + "%";
    $("upTxt").textContent = n ? (labOnline ? `uplink >> lab  ${n} left` : `${n} on board / no signal`) : "delivered to lab";
  }

  /* ---------------- camera ---------------- */
  // the r1's eye is one camera on a motor: asking for the front or rear camera is what turns it
  let cams = [];
  function stopCamera() {
    const v = $("video");
    if (v.srcObject) v.srcObject.getTracks().forEach((t) => t.stop());
    v.srcObject = null; videoReady = false;
  }
  async function openStream(facing) {
    const size = { width: { ideal: 1920 }, height: { ideal: 1440 } };
    try {
      return await navigator.mediaDevices.getUserMedia({ video: { facingMode: { exact: facing }, ...size }, audio: false });
    } catch (e) {
      if (e && e.name === "NotAllowedError") throw e;
      // no exact match: fall back to picking a camera by position in the device list
      if (!cams.length) cams = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === "videoinput");
      const pick = cams.length > 1 ? cams[facing === "user" ? 1 : 0] : cams[0];
      return navigator.mediaDevices.getUserMedia({ video: pick ? { deviceId: { exact: pick.deviceId }, ...size } : { facingMode: facing, ...size }, audio: false });
    }
  }
  async function startCamera() {
    const v = $("video");
    stopCamera();
    try {
      const stream = await openStream(state.facing || "environment");
      v.srcObject = stream;
      await v.play().catch(() => {});
      await new Promise((r) => (v.readyState >= 2 ? r() : v.addEventListener("loadeddata", r, { once: true })));
      videoReady = true;
      $("novideo").classList.remove("on");
      $("mp").textContent = Math.max(0.3, Math.round((v.videoWidth * v.videoHeight) / 1e5) / 10) + "mp";
    } catch (e) {
      videoReady = false;
      $("novideo").classList.add("on");
      $("novideo").firstElementChild.innerHTML = "camera offline<br><br>" + (e && e.name === "NotAllowedError" ? "camera permission blocked" : "side button retries");
    }
  }

  let flipping = false;
  async function flipEye() {
    if (flipping) return;
    flipping = true;
    state.facing = state.facing === "user" ? "environment" : "user"; await saveState();
    $("blink").classList.add("on");
    toast(state.facing === "user" ? "eye: turning to you" : "eye: turning out", 1200);
    await startCamera();
    $("blink").classList.remove("on");
    renderView(); flipping = false;
  }

  function capture() {
    const v = $("video");
    const vw = v.videoWidth, vh = v.videoHeight;
    // match what the 240x282 viewfinder shows (object-fit: cover, then zoom)
    const viewAR = 240 / ($("app").offsetHeight || 282);
    let cw = vw, ch = vh;
    if (vw / vh > viewAR) cw = vh * viewAR; else ch = vw / viewAR;
    cw /= zoom; ch /= zoom;
    const sx = (vw - cw) / 2, sy = (vh - ch) / 2;
    const scale = Math.min(1, MAX_SIDE / Math.max(cw, ch));
    const c = document.createElement("canvas");
    c.width = Math.round(cw * scale); c.height = Math.round(ch * scale);
    c.getContext("2d").drawImage(v, sx, sy, cw, ch, 0, 0, c.width, c.height);
    return new Promise((res) => c.toBlob(res, "image/jpeg", 0.88));
  }

  /* ---------------- actions ---------------- */
  async function shoot() {
    if (busy) return;
    if (left() === 0) return show("full");
    if (!videoReady) { toast("camera not ready, retrying"); return startCamera(); }
    busy = true;
    try {
      const blob = await capture();
      $("blink").classList.add("on");
      setTimeout(() => $("blink").classList.remove("on"), 140);
      if (!blob) throw new Error("capture failed");
      await queue.add({ type: "shoot", camera: state.camera, blob, ts: Date.now() });
      state.shots += 1; state.loaded = true; await saveState();
      $("frameTxt").textContent = `frame_${String(state.shots).padStart(2, "0")} // exposed`;
      $("leftBig").textContent = String(left()).padStart(2, "0");
      renderTicks(); show("exposed");
      setTimeout(() => { if (screen === "exposed") { show(left() === 0 ? "full" : "view"); renderView(); } }, 900);
      flush();
    } catch (e) {
      toast("shot failed: " + (e.message || e));
    } finally { busy = false; }
  }

  async function loadRoll() {
    const cam = CAMERAS[sel];
    await queue.add({ type: "load", camera: cam.key, ts: Date.now() });
    state = { camera: cam.key, shots: 0, loaded: true }; await saveState();
    zoom = 1; renderView(); renderTicks(); show("view");
    toast(`loaded: ${cam.label}, 24 exp`, 1500);
    flush();
  }

  function openMenu() {
    sel = Math.max(0, CAMERAS.findIndex((c) => c.key === state.camera));
    show("menu");
  }

  /* ---------------- talking to the lab ---------------- */
  let flushing = false;
  async function flush() {
    if (flushing || !cfg.lab) return;
    flushing = true;
    try {
      for (;;) {
        const item = await queue.first();
        if (!item) break;
        let res;
        try {
          const body = new FormData();
          body.append("camera", item.camera || "");
          if (item.type === "shoot") body.append("photo", item.blob, `shot-${item.ts}.jpg`);
          const url = cfg.lab + (item.type === "shoot" ? "/api/shoot" : "/api/load");
          res = await fetch(url, { method: "POST", body, headers: cfg.token ? { "X-Filmlab-Token": cfg.token } : {} });
        } catch (e) { labOnline = false; break; }       // no signal: try later
        labOnline = true;
        if (res.ok) { await queue.remove(item.id); continue; }
        if (res.status === 401) { toast("lab is asking for a token: old setup?", 4000); break; }
        if (res.status === 400 || res.status === 413) { await queue.remove(item.id); toast("lab rejected one frame", 2500); continue; }
        break;                                           // lab error: try later
      }
      if (!(await queue.count())) await syncStatus();   // also tells us whether the lab is reachable
    } finally {
      flushing = false;
      renderView(); renderQueue();
      if (screen === "full") updateFull();
    }
  }

  async function syncStatus() {
    try {
      const r = await fetch(cfg.lab + "/api/status");
      if (!r.ok) return;
      const s = await r.json();
      labOnline = true;
      if (s.loaded) {
        // the lab is the source of truth for the count; the filter stays whatever is on the wheel
        state.shots = s.shots_taken; state.loaded = true;
        await saveState();
      }
    } catch (e) { labOnline = false; }
  }

  /* ---------------- controls ---------------- */
  function side() {
    if (screen === "view") shoot();
    else if (screen === "menu") loadRoll();
    else if (screen === "exposed") { show(left() === 0 ? "full" : "view"); renderView(); }
    else if (screen === "full") openMenu();
    else if (screen === "setup") { show(state.shots >= ROLL ? "full" : "view"); renderView(); }
  }
  function longPress() {
    if (screen === "menu") { show(left() === 0 ? "full" : "view"); renderView(); }
    else openMenu();
  }
  function wheel(dir) {
    if (screen === "menu") { sel = (sel + dir + CAMERAS.length) % CAMERAS.length; renderMenu(); }
    else if (screen === "view") switchFilter(dir);
  }

  // scroll wheel in the viewfinder: next/previous filter, live tint, name flashes up
  function switchFilter(dir) {
    const i = Math.max(0, CAMERAS.findIndex((c) => c.key === state.camera));
    const cam = CAMERAS[(i + dir + CAMERAS.length) % CAMERAS.length];
    state.camera = cam.key; saveState(); renderView();
    const f = $("filterName");
    f.querySelector("b").textContent = cam.label.split(" ").map((w) => w.split("").join(" ")).join("   ");
    f.querySelector("small").textContent = cam.sub;
    f.classList.add("on");
    clearTimeout(filterT); filterT = setTimeout(() => f.classList.remove("on"), 900);
  }

  window.addEventListener("sideClick", side);
  window.addEventListener("longPressStart", longPress);
  window.addEventListener("scrollUp", () => wheel(-1));
  window.addEventListener("scrollDown", () => wheel(1));
  window.addEventListener("keydown", (e) => {
    if (e.key === " " || e.key === "Enter") { e.preventDefault(); side(); }
    else if (e.key === "ArrowUp") wheel(-1);
    else if (e.key === "ArrowDown") wheel(1);
    else if (e.key === "m" || e.key === "M" || e.key === "Escape") longPress();
    else if (e.key === "f" || e.key === "F") { if (screen === "view") flipEye(); }
  });
  // touch fallback: tap the screen = side button
  // touch: tap the viewfinder to flip the eye; anywhere else a tap = side button
  app.addEventListener("click", () => (screen === "view" ? flipEye() : side()));

  window.addEventListener("online", flush);
  setInterval(flush, 20000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) flush(); });

  /* ---------------- boot ---------------- */
  (async () => {
    await queue.ready;
    // the install QR opens ?lab=https://...&token=...: remember it, then hide it from the address
    const q = new URLSearchParams(location.search);
    const saved = (await kv.get("cfg")) || {};
    cfg = { lab: (q.get("lab") || saved.lab || "https://goatberrypi.tail3e550a.ts.net").replace(/\/+$/, ""), token: q.get("token") || saved.token || "" };
    if (q.get("lab")) { await kv.set("cfg", cfg); history.replaceState(null, "", location.pathname); }
    state = { ...state, ...((await kv.get("state")) || {}) };

    renderTicks(); renderView(); renderQueue();
    show(!cfg.lab ? "setup" : left() === 0 ? "full" : "view");
    startCamera();
    flush();

    if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
  })();
})();

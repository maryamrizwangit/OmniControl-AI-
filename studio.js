// OmniControl AI · Access Studio: choose how you control the web (hands, head & face, or both), try it live, and tune it.
// The camera card runs the real engine in local mode: what you practise here is exactly what runs on real pages.
(() => {
  "use strict";
  const { $, clamp, store, sfx, fx, cam } = SH;
  const FM = { click: "blink", rclick: "wink", scroll: "brow", blinkMs: 450, scrollSpeed: 1 };
  const usesFace = c => c === "head" || c === "nose" || c === "all", usesHand = c => c === "hands" || c === "all";
  let CFG = { ctrl: "hands", steady: 0, airSpeed: 1, big: false, dwell: false, dwellMs: 1200, faceMap: { ...FM } };
  let ready = false, tFace = 0, tHand = 0, savedT = 0;
  const pick = a => a[Math.floor(Math.random() * a.length)];
  const now = () => performance.now();

  /* ---------- settings: load, save, render ---------- */
  async function load() {
    const v = await chrome.storage.local.get(["ctrl", "steady", "airSpeed", "big", "dwell", "dwellMs", "faceMap"]);
    for (const k of ["ctrl", "steady", "airSpeed", "big", "dwell", "dwellMs"]) if (v[k] !== undefined) CFG[k] = v[k];
    CFG.ctrl = { face: "nose", both: "all" }[CFG.ctrl] || CFG.ctrl;
    CFG.faceMap = { ...FM, ...(v.faceMap || {}) };
  }
  function save(patch) {
    const p = { ...patch }; if (p.faceMap) { CFG.faceMap = { ...CFG.faceMap, ...p.faceMap }; p.faceMap = CFG.faceMap; }
    for (const k of Object.keys(p)) if (k !== "faceMap") CFG[k] = p[k];
    store.set(p); const s = $("saved"); s.classList.add("on"); clearTimeout(savedT); savedT = setTimeout(() => s.classList.remove("on"), 1300);
  }
  const TUNE = [
    { h: "Cursor" },
    { k: "steady", t: "range", label: "Steady strength", min: 0, max: 100, step: 5, hint: "Smooths tremor and shaky movement. Higher means steadier.", get: () => Math.round(CFG.steady * 100), set: v => ({ steady: v / 100 }), fmt: v => (v ? v + "%" : "Off") },
    { k: "airSpeed", t: "range", label: "Cursor speed", min: 50, max: 200, step: 10, hint: "How far the cursor travels for each movement.", get: () => Math.round(CFG.airSpeed * 100), set: v => ({ airSpeed: v / 100 }), fmt: v => v + "%" },
    { k: "big", t: "switch", label: "Big cursor", hint: "A larger pointer ring for low vision.", get: () => CFG.big, set: v => ({ big: v }) },
    { h: "Clicking without hands" },
    { k: "dwell", t: "switch", label: "Dwell click", hint: "Hold the cursor still on a button and it clicks by itself. No blinking or pinching.", get: () => CFG.dwell, set: v => ({ dwell: v }) },
    { k: "dwellMs", t: "range", label: "Dwell time", min: 600, max: 2500, step: 100, hint: "How long to hold still before it clicks.", get: () => CFG.dwellMs, set: v => ({ dwellMs: v }), fmt: v => (v / 1000).toFixed(1) + " s" },
    { k: "click", t: "select", label: "Click with", opts: [["blink", "Slow blink"], ["wink", "Wink"], ["mouth", "Open mouth"], ["off", "Off"]], get: () => CFG.faceMap.click },
    { k: "rclick", t: "select", label: "Right-click with", opts: [["wink", "Wink"], ["blink", "Slow blink"], ["mouth", "Open mouth"], ["off", "Off"]], get: () => CFG.faceMap.rclick },
    { k: "scroll", t: "select", label: "Scroll mode with", opts: [["brow", "Raise eyebrows"], ["off", "Off"]], get: () => CFG.faceMap.scroll },
    { k: "blinkMs", t: "range", label: "Blink / wink hold", min: 300, max: 900, step: 50, hint: "How long to hold, so natural blinks never click.", get: () => CFG.faceMap.blinkMs, set: v => ({ faceMap: { blinkMs: v } }), fmt: v => v + " ms" },
    { k: "scrollSpeed", t: "range", label: "Nod-scroll speed", min: 50, max: 200, step: 10, hint: "In scroll mode, how fast nodding scrolls the page.", get: () => Math.round(CFG.faceMap.scrollSpeed * 100), set: v => ({ faceMap: { scrollSpeed: v / 100 } }), fmt: v => v + "%" }
  ];
  const PROFILES = [
    { id: "nohands", e: "🙂", name: "No hands needed", desc: "Head pointer, slow blink to click, wink to right-click, eyebrows to scroll.", patch: { ctrl: "nose", steady: .3, big: true, dwell: false, airSpeed: 1, faceMap: { click: "blink", rclick: "wink", scroll: "brow", blinkMs: 450, scrollSpeed: 1 } } },
    { id: "dwell", e: "⏱️", name: "Head + dwell", desc: "Point with your head and hold still to click. No blinking at all.", patch: { ctrl: "head", steady: .5, big: true, dwell: true, dwellMs: 1200, faceMap: { click: "off", rclick: "off", scroll: "brow", blinkMs: 450, scrollSpeed: 1 } } },
    { id: "tremor", e: "🫨", name: "Tremor-friendly", desc: "Extra-steady cursor, big pointer, a strong magnet and dwell click.", patch: { ctrl: "hands", steady: .8, big: true, dwell: true, dwellMs: 1600, airSpeed: .8 } },
    { id: "lowvision", e: "👁️", name: "Low vision", desc: "A big cursor with a gentle pull toward buttons.", patch: { steady: .4, big: true } },
    { id: "classic", e: "🖐", name: "Classic hands", desc: "The default: quick, precise, great for everyday use.", patch: { ctrl: "hands", steady: 0, big: false, dwell: false, airSpeed: 1 } }
  ];
  const optHTML = (o, cur) => o.map(([v, l]) => `<option value="${v}" ${v === cur ? "selected" : ""}>${l}</option>`).join("");
  function renderTune() {
    $("tune").innerHTML = TUNE.map(c => {
      if (c.h) return `<h3 class="gh">${c.h}</h3>`;
      const v = c.get(), id = "c-" + c.k;
      if (c.t === "range") return `<div class="ctl"><div class="lbl"><label for="${id}">${c.label}</label><em id="${id}-v">${c.fmt(v)}</em></div><input type="range" id="${id}" data-k="${c.k}" min="${c.min}" max="${c.max}" step="${c.step}" value="${v}" style="--v:${(v - c.min) / (c.max - c.min) * 100}%"><div class="hint">${c.hint || ""}</div></div>`;
      if (c.t === "switch") return `<div class="ctl"><div class="sw"><div><div class="lbl"><label for="${id}">${c.label}</label></div><div class="hint">${c.hint}</div></div><button class="switch" id="${id}" data-k="${c.k}" role="switch" aria-checked="${!!v}"></button></div></div>`;
      return `<div class="ctl"><div class="lbl"><label for="${id}">${c.label}</label></div><select id="${id}" data-k="${c.k}">${optHTML(c.opts, v)}</select></div>`;
    }).join("");
  }
  $("tune").addEventListener("input", e => {
    const el = e.target, c = TUNE.find(x => x.k === el.dataset.k); if (!c || c.t !== "range") return;
    const v = +el.value; el.style.setProperty("--v", (v - c.min) / (c.max - c.min) * 100 + "%"); $("c-" + c.k + "-v").textContent = c.fmt(v); save(c.set(v));
  });
  $("tune").addEventListener("change", e => {
    const el = e.target, c = TUNE.find(x => x.k === el.dataset.k); if (!c || c.t !== "select") return;
    const patch = { [c.k]: el.value }; const other = c.k === "click" ? "rclick" : c.k === "rclick" ? "click" : null;
    if (other && el.value !== "off" && CFG.faceMap[other] === el.value) { patch[other] = "off"; }   // one gesture cannot do two jobs
    save({ faceMap: patch }); renderTune();
  });
  $("tune").addEventListener("click", e => {
    const el = e.target.closest(".switch"); if (!el) return; const c = TUNE.find(x => x.k === el.dataset.k), v = el.getAttribute("aria-checked") !== "true";
    el.setAttribute("aria-checked", v); save(c.set(v)); sfx.init(); sfx.tick();
  });
  function renderProfiles() {
    $("profiles").innerHTML = PROFILES.map(p => `<button class="prof" data-id="${p.id}"><span class="pe">${p.e}</span><span><b>${p.name}</b><small>${p.desc}</small></span></button>`).join("");
  }
  $("profiles").addEventListener("click", e => {
    const b = e.target.closest(".prof"); if (!b) return; const p = PROFILES.find(x => x.id === b.dataset.id); sfx.init(); sfx.chime(2);
    save(p.patch); renderAll(); b.classList.add("applied"); say(`${p.name} is on. Try it out on the left!`);
    if (p.patch.ctrl && usesFace(p.patch.ctrl)) restartTrainer();
  });

  /* ---------- control mode cards ---------- */
  function renderModes() {
    document.querySelectorAll(".mode").forEach(m => m.setAttribute("aria-checked", m.dataset.ctrl === CFG.ctrl));
    $("face-panel").hidden = !usesFace(CFG.ctrl); $("hand-panel").hidden = !usesHand(CFG.ctrl);
  }
  document.querySelectorAll(".mode").forEach(m => { m.onclick = () => { sfx.init(); sfx.pop(); save({ ctrl: m.dataset.ctrl }); renderModes(); if (usesFace(m.dataset.ctrl)) restartTrainer(); say(m.dataset.ctrl === "hands" ? "Hands it is. Show me a hand!" : "Show me your face and we'll find what works for you."); }; });
  const renderAll = () => { renderModes(); renderTune(); };

  /* ---------- live signals ---------- */
  const SIGS = [["blink", "👁 Blink", .55], ["wink", "😉 Wink", .55], ["mouth", "😮 Mouth", .4], ["brow", "🤨 Brows", .3], ["smile", "🙂 Smile", .6]];
  $("meters").innerHTML = SIGS.map(([k, l, th]) => `<div class="meter" data-k="${k}"><span>${l}</span><div class="mb"><i></i><b class="tick" style="left:${th * 100}%"></b></div><em>0%</em></div>`).join("");
  const sigVal = (s, k) => (k === "wink" ? Math.max(s.winkL, s.winkR) : s[k] || 0);
  function updateMeters(s) {
    for (const [k, , th] of SIGS) { const v = sigVal(s, k), row = $("meters").querySelector(`[data-k="${k}"]`); row.querySelector("i").style.width = Math.round(clamp(v, 0, 1) * 100) + "%"; row.querySelector("em").textContent = Math.round(v * 100) + "%"; row.classList.toggle("on", v > th); }
  }

  /* ---------- the face trainer: five quick moves, like a game ---------- */
  const STEPS = [
    { id: "head", e: "🙂", title: "Move your head to the ⭐", hint: "Your nose is the pointer. Lean and turn gently.", say: "Steer the glowing dot on your nose onto the star." },
    { id: "blink", e: "😑", title: "Blink slowly", hint: "Close both eyes for about half a second, like a slow, sleepy blink.", sig: "blink", thr: .55, say: "A quick blink does nothing, so you never click by accident." },
    { id: "wink", e: "😉", title: "Wink", hint: "Close just one eye and hold for half a second.", sig: "wink", thr: .55, say: "A wink is a right click. Either eye works." },
    { id: "mouth", e: "😮", title: "Open your mouth", hint: "Open wide and hold. It's an optional click, off by default so talking is safe.", sig: "mouth", thr: .4, say: "Great if blinking is hard for you. Turn it on below." },
    { id: "brow", e: "🤨", title: "Raise your eyebrows", hint: "Lift both brows and hold. This switches scroll mode on and off.", sig: "brow", thr: .3, say: "In scroll mode, nodding scrolls the page." }
  ];
  const T = { i: 0, locked: false, obj: null, dwell: 0, hist: [], done: false, lastT: 0 };
  const say = t => { $("tr-say").textContent = t; };
  function setOrb(p, m) { const o = $("orb"); o.style.setProperty("--p", p.toFixed(3)); o.style.setProperty("--m", clamp(m, 0, 1).toFixed(3)); $("orb-pct").textContent = Math.round(clamp(m, 0, 1) * 100) + "%"; o.classList.toggle("good", m >= .9); }
  function loadStep(i) {
    T.i = i; T.locked = false; T.dwell = 0; T.hist = []; T.done = false; if (cam.layer) cam.layer.innerHTML = ""; T.obj = null; const s = STEPS[i];
    $("tr-step").textContent = `Face trainer · ${i + 1} of ${STEPS.length}`; $("tr-em").textContent = s.e; $("tr-title").textContent = s.title; $("tr-hint").textContent = s.hint; say(s.say); setOrb(0, 0);
    if (s.id === "head") spawnStar();
  }
  function restartTrainer() { loadStep(0); }
  $("tr-restart").onclick = () => { sfx.init(); restartTrainer(); };
  $("tr-skip").onclick = () => { sfx.init(); sfx.tick(); T.i + 1 < STEPS.length ? loadStep(T.i + 1) : finishTrainer(); };
  function spawnStar() {
    if (!cam.layer) return; const o = document.createElement("div"); o.className = "obj"; const x = 20 + Math.random() * 60, y = 24 + Math.random() * 52;
    o.style.left = x + "%"; o.style.top = y + "%"; o.dataset.x = x; o.dataset.y = y; o.innerHTML = `<span class="fill"></span>⭐`; cam.layer.appendChild(o); T.obj = o;
  }
  function win(acc) {
    if (T.locked) return; T.locked = true; const pct = Math.round(clamp(acc, .55, 1) * 100), i = T.i;
    sfx.chime(i); sfx.pop(); setOrb(1, 1); const r = cam.root.getBoundingClientRect(); fx.burst(r.left + r.width / 2, r.top + r.height / 2, 60, { speed: 11, emoji: ["⭐", "✨"] });
    if (T.obj) T.obj.classList.add("hit");
    const w = document.createElement("div"); w.className = "win2"; w.innerHTML = `<div><div class="ok">✔ Great!</div><div class="acc">${pct}% Accuracy</div></div>`; cam.root.appendChild(w); setTimeout(() => w.remove(), 1400);
    say(pick(["That was smooth!", "Nailed it, nice and clean.", "You make it look easy!", "Yes! Exactly right."]));
    setTimeout(() => { if (T.i === i) (i + 1 < STEPS.length ? loadStep(i + 1) : finishTrainer()); }, 1500);
  }
  function finishTrainer() {
    T.done = true; T.locked = true; store.set({ faceTrained: true }); sfx.fanfare(); fx.rain(3200, { emoji: ["⭐", "✨", "🎉"] }); if (cam.layer) cam.layer.innerHTML = "";
    $("tr-step").textContent = "All done"; $("tr-em").textContent = "🎉"; $("tr-title").textContent = "Your head is now a mouse!"; $("tr-hint").textContent = "Open any website, press Start, and use the same moves there. Fine-tune below any time."; setOrb(1, 1);
    say("You're set. Say \"scroll down\" or \"click Sign in\" to mix in your voice.");
  }

  /* ---------- frames from the engine ---------- */
  window.SH_LOCAL = m => {
    if (m.kind === "face") onFace(m); else if (m.kind === "frame") onHand(m); else if (m.kind === "facedid") onFaceDid(m);
  };
  function onFace(f) {
    if (!f.ok) { cam.drawFace(null); cam.live(false, "face"); return; }
    tFace = now(); cam.live(true); if (now() - tHand > 350) cam.drawFace(f);
    updateMeters(f.sig);
    if (!ready || T.done || T.locked) return;
    const s = STEPS[T.i], t = now(), dt = Math.min(t - (T.lastT || t), 150); T.lastT = t;
    if (s.id === "head" && T.obj) {
      const [px, py] = cam.toBox(f.lm[1].x, f.lm[1].y), W = cam.root.clientWidth, H = cam.root.clientHeight;
      const near = Math.hypot(px - T.obj.dataset.x / 100 * W, py - T.obj.dataset.y / 100 * H) < Math.max(52, W * .09);
      T.dwell = clamp(T.dwell + (near ? dt : -dt * 1.5), 0, 350); T.obj.firstChild.style.setProperty("--p", T.dwell / 350); setOrb(T.dwell / 350, near ? 1 : .35);
      if (T.dwell >= 350) win(.97);
    } else if (s.sig) {
      const v = sigVal(f.sig, s.sig); T.hist.push({ t, v }); while (T.hist.length && t - T.hist[0].t > 1500) T.hist.shift();
      setOrb(f.hold || 0, clamp(v / (s.thr * 1.3), 0, 1));
    }
  }
  function onFaceDid(m) {
    if (!ready || T.done || T.locked) return; const s = STEPS[T.i]; if (s.id !== m.name) return;
    const a = T.hist.filter(h => now() - h.t < 1400).map(h => h.v), avg = a.length ? a.reduce((x, y) => x + y, 0) / a.length : s.thr * 1.5;
    win(clamp(avg / (s.thr * 1.6), 0, 1) * .5 + .5);
  }
  const POSE = { point: ["☝️", "Pointing"], two: ["✌️", "Two fingers"], three: ["🤟", "Three fingers"], palm: ["🖐", "Open palm"], fist: ["✊", "Fist"], pinch: ["🤏", "Pinch"], up: ["👍", "Thumbs up"], down: ["👎", "Thumbs down"], horns: ["🤘", "Horns"], idle: ["🖐", "Hand detected"] };
  function onHand(f) {
    if (f.lost) { cam.draw(null); return; }
    tHand = now(); cam.live(true); cam.draw(f, !!(f.sc && f.pose && f.sc[f.pose] > .9));
    const p = POSE[f.pose] || POSE.idle; $("hp-em").textContent = p[0]; $("hp-name").textContent = p[1]; $("hp-acc").textContent = Math.round((f.sc && f.sc[f.pose] || 0) * 100) + "%";
  }
  setInterval(() => {                                   // friendly nudge when nothing is in view
    if (!ready) return; const t = now(), seenF = usesFace(CFG.ctrl) && t - tFace < 900, seenH = usesHand(CFG.ctrl) && t - tHand < 900;
    if (seenF || seenH) return cam.veil("");
    if (CFG.ctrl === "voice") cam.veil(`<div><div class="wave">🎤</div><p>Voice mode</p><small>Press Start on the OmniControl AI tab, then speak on any web page</small></div>`);
    else cam.veil(`<div><div class="wave">${usesFace(CFG.ctrl) ? "🙂" : "👋"}</div><p>Show me your ${CFG.ctrl === "all" ? "face or hand" : usesFace(CFG.ctrl) ? "face" : "hand"}</p><small>Look at the camera in good light</small></div>`);
  }, 400);

  /* ---------- camera ---------- */
  const setState = (kind, text) => { $("enable-state").innerHTML = kind === "spin" ? `<i class="spin"></i><span>${text}</span>` : `<span>${text}</span>`; };
  async function enable() {
    sfx.init(); $("deny").hidden = true; $("enable-btn").disabled = true; setState("spin", "Waiting for your OK… look near the address bar ↖");
    try { const s = await navigator.mediaDevices.getUserMedia({ video: true }); s.getTracks().forEach(t => t.stop()); } catch (e) { return denied(e); }
    setState("spin", "Warming up…"); $("start").click();
  }
  function denied(e) {
    $("enable-btn").disabled = false; $("enable-btn").textContent = "Try again"; setState("", ""); const n = (e && e.name) || "";
    $("deny").innerHTML = /NotAllowed|Security/.test(n) ? `<b>The camera is blocked.</b><ol><li>Click the camera icon at the right end of the address bar.</li><li>Choose <b>Allow</b>, then press <b>Try again</b>.</li></ol>`
      : /NotFound|Overconstrained/.test(n) ? `<b>I can't find a camera.</b> Plug one in and press <b>Try again</b>.`
      : /NotReadable|Abort/.test(n) ? `<b>Another app is using your camera.</b> Close it, then press <b>Try again</b>.`
      : `<b>I couldn't start the tracking engine.</b> Run <code>node setup.mjs</code> once in the extension folder, then reload.<br><small>${(e && e.message) || n}</small>`;
    $("deny").hidden = false;
  }
  $("enable-btn").onclick = enable; window.SH_ERROR = denied;
  window.SH_FACE_ERROR = () => say("The face model is missing. Run node setup.mjs once more, then reload this page.");
  window.SH_READY = () => { cam.mount($("st-cam")); cam.attach(); cam.live(false, usesFace(CFG.ctrl) ? "face" : "hand"); ready = true; $("enable").hidden = true; sfx.chime(2); if (usesFace(CFG.ctrl)) loadStep(T.i); };

  /* ---------- go ---------- */
  (async () => {
    await load(); renderProfiles(); renderAll(); cam.mount($("st-cam")); loadStep(0);
    if (new URLSearchParams(location.search).has("tour")) say("Welcome! Let's find the way that works best for you.");
    if (navigator.permissions && navigator.permissions.query) navigator.permissions.query({ name: "camera" }).then(p => { if (p.state === "granted") { setState("spin", "Warming up…"); $("enable-btn").disabled = true; $("start").click(); } }).catch(() => {});
  })();
})();

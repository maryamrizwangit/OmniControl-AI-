// Sensor + voice. Runs in a pinned background tab; all on-screen UI lives in the web page (content.js).
const $ = id => document.getElementById(id);
// Local mode: the welcome tour and the Playground embed this same engine, so what you practise is exactly what runs on real pages.
// Nothing is sent to a tab and nothing on any page is touched; every message goes to window.SH_LOCAL instead.
const LOCAL = !!(document.body && document.body.hasAttribute && document.body.hasAttribute("data-local"));
let model, running = false, paused = false, tabId = null, stream = null, cap = null, rec = null, worker = null;
let busy = false, fails = 0, meId = null, pinchOn = false, mode = "-", heard = "";
let pr = "-", fl = "----", fps = 0, ms = 0, frames = 0, fpsT = 0, delegateName = "-", VB = null, VBfs = null;
const dbgText = () => `${delegateName} ${fps}fps ${ms.toFixed(0)}ms pinch ${pr} thumb ${thv} fingers ${fl} → ${stable}`;
const backId = +new URLSearchParams(location.search).get("back") || null;
const status = s => $("status").textContent = s;
// ---- Premium: 7-day trial, then a license key. LOCAL pages (tour, Playground, Studio) are practice areas and are never locked. ----
let proNow = true, planInfo = null, ctrlRaw, lockAt = {};
const isPro = () => LOCAL || proNow;
function lockToast(what) { const n = Date.now(); if (n - (lockAt[what] || 0) < 15000) return; lockAt[what] = n; toast("🔒 " + what + " is a Premium feature. Open OmniControl AI → 💎 Premium", "pause"); }
const gate = what => { if (isPro()) return true; lockToast(what); return false; };
function paintPlan() {
  const e = $("plan"); if (!e || !planInfo) return;
  e.textContent = planInfo.plan === "premium" ? "💎 Premium active" + (planInfo.expires ? " · " + planInfo.daysLeft + " days left" : " · lifetime") : planInfo.plan === "trial" ? "🎁 Free trial: " + planInfo.daysLeft + " day" + (planInfo.daysLeft === 1 ? "" : "s") + " left, everything is unlocked" : "🔒 Free plan: voice, head & face control and tab / zoom gestures need Premium";
}
async function refreshPro() {
  if (LOCAL || !window.PREMIUM) return;
  try { const st = await PREMIUM.status(), was = proNow; proNow = st.active; planInfo = st; paintPlan(); if (was !== proNow && typeof feX !== "undefined") { ctrl = normMode(ctrlRaw); resetInput(); ensureFace(); } } catch {}
}
if (!LOCAL) { setInterval(refreshPro, 30000); chrome.storage.onChanged.addListener(c => { if (c.lic || c.trialStart) refreshPro(); }); }
// Your hand, learned: thresholds come from the Teach step (open palm, fist, pinch), not from fixed guesses.
const DEFCAL = { ext: [1.45, 1.45, 1.45, 1.45], th: .95, on: .25, off: .4 };
let thv = "-";
let camAsp = 4 / 3, hsE = 0;
let cal = DEFCAL, pose = null, teaching = false, ac = null, soundOn = true;
const taught = {}, NUMW = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9 };
chrome.storage.local.get("hand3").then(v => { if (v.hand3) cal = { ...DEFCAL, ...v.hand3 }; });
chrome.storage.onChanged.addListener(c => { if (c.hand3) cal = c.hand3.newValue ? { ...DEFCAL, ...c.hand3.newValue } : DEFCAL; });
const mean1 = a => a.reduce((t, v) => t + v, 0) / a.length;
function beep(t) {                                    // short audio cue for every recognised action
  if (!ac || !soundOn || LOCAL) return;
  const o = ac.createOscillator(), g = ac.createGain();
  o.frequency.value = { click: 880, dbl: 1100, right: 660, nav: 520, pause: 330 }[t] || 880; g.gain.value = .06;
  o.connect(g); g.connect(ac.destination); o.start(); o.stop(ac.currentTime + .06);
}
function finishPose(r) {
  if (r.s.length < 8) return { ok: false, msg: "I can't see your hand. Move it into view and try again." };
  taught[r.name] = { pr: mean1(r.s.map(f => f.pr)), th: mean1(r.s.map(f => f.th)), er: [0, 1, 2, 3].map(k => mean1(r.s.map(f => f.er[k]))) };
  if (!(taught.palm && taught.fist && taught.pinch)) return { ok: true };
  const P = taught.palm, F = taught.fist, K = taught.pinch;
  Object.keys(taught).forEach(k => delete taught[k]);
  const base = Math.min(P.pr, F.pr);                             // the pinch must be clearly tighter than both an open hand and a fist
  if (base - K.pr < .15) return { ok: false, msg: "Your pinch looked too much like a fist or open hand. Touch the fingertips together and try again." };
  const h = {
    ext: [0, 1, 2, 3].map(k => P.er[k] - F.er[k] > .25 ? (P.er[k] + F.er[k]) / 2 : 1.45),
    th: P.th - F.th > .2 ? (P.th + F.th) / 2 : DEFCAL.th,       // thumb out (open palm) vs thumb tucked (fist)
    on: K.pr + .35 * (base - K.pr), off: K.pr + .7 * (base - K.pr)
  };
  cal = h; chrome.storage.local.set({ hand3: h });
  return { ok: true, msg: "Learned your hand. Gestures are now tuned to you." };
}
chrome.runtime.onMessage.addListener((m, sender, respond) => {
  if (m.kind === "recordPose") { pose = { name: m.pose, s: [] }; setTimeout(() => { const r = pose; pose = null; respond(finishPose(r)); }, 1400); return true; }
  if (m.kind === "ctx" && sender && sender.tab) ctxByTab[sender.tab.id] = m.ctx;   // the page tells us what it is: video, slides ...
  if (m.kind === "teach") teaching = m.on;
  if (m.kind === "practice" && !LOCAL) practiceUntil = m.on ? performance.now() + 4000 : 0;   // the lesson renews this every 2 s, so it can never get stuck on
  if (m.kind === "beep") beep(m.t);
  if (m.kind === "nav" && tabId != null) chrome.tabs.update(tabId, { url: m.url });
});

async function active() { const t = await chrome.tabs.query({ active: true, lastFocusedWindow: true }); return t.find(x => x.id !== meId) || null; }
async function refreshTab() { const t = await active(); if (t) tabId = /^chrome-extension:/.test(t.url || "") ? null : t.id; }   // while the Playground or welcome tour is in front, nothing is sent to other tabs
chrome.tabs.getCurrent().then(t => { meId = t && t.id; refreshTab(); if (!LOCAL && meId != null) chrome.tabs.update(meId, { autoDiscardable: false }).catch(() => {}); });
chrome.tabs.onActivated.addListener(refreshTab);
setInterval(refreshTab, 1000);
const injected = {};
const send = msg => {
  if (LOCAL) { if (window.SH_LOCAL) window.SH_LOCAL(msg); return; }
  if (tabId == null) return; const id = tabId;
  chrome.tabs.sendMessage(id, msg).catch(e => {
    if (!/Receiving end/.test((e && e.message) || "")) return;
    const n = Date.now();                                    // page was opened before the extension loaded: inject once
    if (chrome.scripting && n - (injected[id] || 0) > 5000) { injected[id] = n; chrome.scripting.executeScript({ target: { tabId: id }, files: ["content.js"] }).catch(() => {}); }
  });
};
const push = () => send({ kind: "status", mode, heard, dbg: dbgText() });
const setMode = m => { if (m !== mode) { mode = m; push(); } };
setInterval(() => running && push(), 1000);

async function start() {
  if (running) return stop();
  $("start").disabled = true; status("Loading…");
  ac = new (window.AudioContext || window.webkitAudioContext)();
  await refreshPro();
  if (!LOCAL) { await grabMic(); voice(); }                       // voice starts FIRST and does not depend on the camera
  try {
    const gum = a => navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 60 } }, audio: a });
    stream = await gum(false);
    $("cam").srcObject = stream; await $("cam").play();
    camAsp = ($("cam").videoWidth / $("cam").videoHeight) || 4 / 3;
    cap = window.ImageCapture ? new ImageCapture(stream.getVideoTracks()[0]) : null;
    const VBm = await import("./lib/vision_bundle.mjs"); VB = VBm; const { FilesetResolver, HandLandmarker } = VBm;
    const fs = await FilesetResolver.forVisionTasks("./lib/wasm"); VBfs = fs;
    const mk = d => HandLandmarker.createFromOptions(fs, { baseOptions: { modelAssetPath: "./model/hand_landmarker.task", delegate: d }, runningMode: "VIDEO", numHands: 1, minHandDetectionConfidence: .35, minHandPresenceConfidence: .35, minTrackingConfidence: .35 });
    let mdl; delegateName = "GPU"; try { mdl = await mk("GPU"); mdl.detectForVideo($("cam"), performance.now()); } catch { delegateName = "CPU"; mdl = await mk("CPU"); }   // GPU is faster; fall back if unsupported
    model = mdl; await ensureFace();
    running = true; $("start").disabled = false; $("start").textContent = "Stop";
    worker = new Worker("tick.js"); worker.onmessage = tick;
    status("Running. Leave this tab open and use your page.");
    if (backId && !LOCAL) chrome.tabs.update(backId, { active: true }).catch(() => {});
    if (LOCAL && window.SH_READY) window.SH_READY();
  } catch (e) {
    if (!LOCAL && voiceOn) {                                      // no camera (or refused): voice control keeps working
      running = true; $("start").disabled = false; $("start").textContent = "Stop";
      status("Voice control is running. The camera is not available (" + e.message + "), so hand and face gestures are off.");
      if (backId) chrome.tabs.update(backId, { active: true }).catch(() => {});
    } else { status("Error: " + e.message); $("start").disabled = false; if (LOCAL && window.SH_ERROR) window.SH_ERROR(e); }
  }
}
function stop() {
  running = false; voiceOn = false; if (worker) worker.terminate(); paused = latched = false; send({ kind: "pscrollend" }); send({ kind: "hide" });
  if (rec) { rec.onend = null; try { rec.stop(); } catch {} }
  if (stream) stream.getTracks().forEach(t => t.stop());
  $("start").textContent = "Start"; status("Stopped.");
}
$("start").onclick = start;
if (!LOCAL && new URLSearchParams(location.search).has("autostart")) setTimeout(start, 400);   // opened by the welcome tour: start straight away

// ---- Face & head control: the whole web for people who cannot use their hands ----
// Move your head to move the cursor. Deliberate facial gestures do the rest:
//   slow blink = click · wink = right click · raised eyebrows = scroll mode (nod to scroll) · mouth open = optional click.
// Everything is mapped by the Access Studio and runs on this computer; no video leaves it.
// Control modes: hands · head (turn it) · nose (move the tip) · voice (no camera gestures) · all. Voice commands work in every mode.
const MODES = { hands: "✋ Hand", head: "🙂 Head", nose: "👃 Nose", voice: "🎤 Voice", all: "✨ All" };
const FORCE_HANDS = LOCAL && !/studio/.test(location.pathname);   // the tour and Playground teach hand gestures
const normMode = v => FORCE_HANDS ? "hands" : (!isPro() && v && v !== "hands") ? "hands" : v === "face" ? "nose" : v === "both" ? "all" : MODES[v] ? v : "hands";
const usesHands = () => ctrl === "hands" || ctrl === "all", usesFace = () => ctrl === "head" || ctrl === "nose" || ctrl === "all";
let ctrl = "hands", faceModel = null, faceLoading = false, faceErr = "", lastFaceT = 0, lastHandT = 0, faceScroll = false, faceScrollAt = 0, steadyAmt = 0;
let faceMap = { click: "blink", rclick: "wink", scroll: "brow", blinkMs: 450, scrollSpeed: 1 };
const ctxByTab = {}, ctxNow = () => ctxByTab[tabId] || "default";
refreshPro().then(() => chrome.storage.local.get(["ctrl", "faceMap", "steady", "voiceLang"])).then(v => { ctrlRaw = v.ctrl; ctrl = normMode(v.ctrl); if (v.voiceLang) voiceLang = v.voiceLang; if ($("lang")) $("lang").value = voiceLang; if (v.faceMap) faceMap = { ...faceMap, ...v.faceMap }; if (v.steady != null) steadyAmt = v.steady; ensureFace(); });
chrome.storage.onChanged.addListener(c => {
  if (c.voiceLang) { voiceLang = c.voiceLang.newValue || "en-US"; if (rec) { rec.lang = voiceLang; try { rec.abort(); } catch {} } }
  if (c.ctrl) { ctrlRaw = c.ctrl.newValue; if (!isPro() && ctrlRaw && ctrlRaw !== "hands") lockToast("Head, nose and voice modes"); ctrl = normMode(ctrlRaw); resetInput(); ensureFace(); if (running) toast(MODES[ctrl] + " mode"); }
  if (c.faceMap) faceMap = { ...faceMap, ...(c.faceMap.newValue || {}) };
  if (c.steady) steadyAmt = c.steady.newValue || 0;
});
function resetInput() {                          // nothing half-finished carries over into another mode
  endTwo(); votes.length = 0; stable = "idle"; pinchOn = false; holdName = ""; FACE.holds = {}; FACE.py = null; faceScroll = false; feX.reset(); feY.reset();
  send({ kind: "pscrollend" }); send({ kind: "hide" });
}
async function ensureFace() {                    // load the face model the first time it is needed
  if (!usesFace() || faceModel || faceLoading || !VB || !VBfs || !VB.FaceLandmarker) return; faceLoading = true;
  const mk = d => VB.FaceLandmarker.createFromOptions(VBfs, { baseOptions: { modelAssetPath: "./model/face_landmarker.task", delegate: d }, runningMode: "VIDEO", numFaces: 1, outputFaceBlendshapes: true, minFaceDetectionConfidence: .4, minFacePresenceConfidence: .4, minTrackingConfidence: .4 });
  try { try { faceModel = await mk(delegateName === "CPU" ? "CPU" : "GPU"); } catch { faceModel = await mk("CPU"); } faceErr = ""; }
  catch (e) { faceErr = (e && e.message) || String(e); toast("Face model missing. Run node setup.mjs again."); if (LOCAL && window.SH_FACE_ERROR) window.SH_FACE_ERROR(e); }
  faceLoading = false;
}
class OneEuro {                                  // smooths the head pointer: steady when still, quick when you really move
  constructor(mc, b) { this.mc = mc; this.b = b; this.x = null; this.dx = 0; this.t = 0; }
  al(cut, dt) { const tau = 1 / (2 * Math.PI * cut); return 1 / (1 + tau / dt); }
  f(v, t, k = 1) {
    if (this.x === null) { this.x = v; this.t = t; return v; }
    const dt = Math.max((t - this.t) / 1000, 1 / 120); this.t = t; const d = (v - this.x) / dt;
    this.dx += (d - this.dx) * this.al(1, dt); const cut = this.mc * k + this.b * Math.abs(this.dx);
    this.x += (v - this.x) * this.al(cut, dt); return this.x;
  }
  reset() { this.x = null; this.dx = 0; }
}
const feX = new OneEuro(1.4, 9), feY = new OneEuro(1.4, 9);
const FACE = { base: { brow: .05, jaw: .02 }, holds: {}, py: null, ringT: 0, ringP: 0 };
function faceHold(name, active, ms, now) {       // fires once after the signal has been held for ms; re-arms when released
  const s = FACE.holds[name] || (FACE.holds[name] = { since: 0, fired: false, p: 0, last: 0 });
  if (active) s.last = now;
  else if (s.since && now - s.last < 120) return false;      // one noisy frame must not restart the hold
  if (!active) { s.since = 0; s.fired = false; s.p = 0; return false; }
  if (!s.since) s.since = now;
  s.p = s.fired ? 0 : clamp01((now - s.since) / ms);
  if (!s.fired && now - s.since >= ms) { s.fired = true; return true; }
  return false;
}
function faceAct(name, ts) {
  const m = faceMap; let act = null;
  if (name === "brow") { if (m.scroll === "brow") act = "scroll"; }
  else if (m.click === name) act = "click"; else if (m.rclick === name) act = "rclick";
  if (LOCAL) send({ kind: "facedid", name, act });
  if (!act) return;
  if (act === "scroll") { faceScroll = !faceScroll; faceScrollAt = ts; FACE.py = null; send({ kind: "pscrollend" }); toast(faceScroll ? "↕ Scroll mode: nod your head" : "☝ Pointer mode", "nav"); return; }
  if (LOCAL) return;                             // practice: recognised, nothing on any page is touched
  send({ kind: act }); toast(act === "click" ? "👁 Click" : "👁 Right click", "click");
}
function faceLost(ts) {
  if (LOCAL) send({ kind: "face", ok: false });
  if (ctrl === "all" && ts - lastHandT < 700) return;          // the hand is in charge
  if (ts - lastFaceT > 800 && mode !== "no face") {
    setMode("no face"); send({ kind: "hide" }); feX.reset(); feY.reset(); FACE.holds = {}; FACE.py = null;
    if (faceScroll) { faceScroll = false; send({ kind: "pscrollend" }); }
  }
}
function aimPoint(lm, fw) {                      // nose: where the tip is in the picture. head: how far the head is turned / tilted, wherever it sits
  if (ctrl !== "head") return { x: 1 - lm[1].x, y: lm[1].y };
  const rx = (lm[1].x - (lm[234].x + lm[454].x) / 2) / (Math.abs(lm[454].x - lm[234].x) || 1);
  const h = (lm[152].y - lm[10].y) || 1, ry = (lm[1].y - (lm[10].y + lm[152].y) / 2) / h;
  return { x: .5 - rx * fw * 2.2, y: .5 + ry * h * 2.2 };
}
function onFace(fr, ts) {
  const lm = fr.faceLandmarks && fr.faceLandmarks[0], cats = fr.faceBlendshapes && fr.faceBlendshapes[0] && fr.faceBlendshapes[0].categories;
  if (!lm || !cats) return faceLost(ts);
  lastFaceT = ts;
  if (!LOCAL && (paused || latched)) { FACE.holds = {}; faceScroll = false; send({ kind: "pscrollend" }); setMode("paused (say wake up)"); return; }
  const bs = {}; for (const c of cats) bs[c.categoryName] = c.score;
  const b = k => bs[k] || 0, bl = b("eyeBlinkLeft"), br = b("eyeBlinkRight"), jaw = b("jawOpen");
  const brow = (b("browInnerUp") + b("browOuterUpLeft") + b("browOuterUpRight")) / 3, smile = (b("mouthSmileLeft") + b("mouthSmileRight")) / 2;
  if (brow < FACE.base.brow + .1) FACE.base.brow += (brow - FACE.base.brow) * .02;   // the neutral face is learned slowly, so a naturally raised brow
  if (jaw < FACE.base.jaw + .1) FACE.base.jaw += (jaw - FACE.base.jaw) * .02;       // or a resting open mouth is never mistaken for a gesture
  const sig = { blink: Math.min(bl, br), winkL: bl > .55 && br < .35 ? bl : 0, winkR: br > .55 && bl < .35 ? br : 0, mouth: clamp01(jaw - FACE.base.jaw), brow: clamp01(brow - FACE.base.brow), smile };
  const on = { blink: sig.blink > .55, wink: sig.winkL > 0 || sig.winkR > 0, mouth: sig.mouth > .4, brow: sig.brow > .3 };
  const ms = faceMap.blinkMs || 450, used = { blink: faceMap.click === "blink" || faceMap.rclick === "blink", wink: faceMap.click === "wink" || faceMap.rclick === "wink", mouth: faceMap.click === "mouth" || faceMap.rclick === "mouth", brow: faceMap.scroll === "brow" };
  if (faceHold("blink", on.blink, ms, ts)) faceAct("blink", ts);       // a natural blink is over in ~300 ms; a deliberate slow one is not
  if (faceHold("wink", on.wink, ms, ts)) faceAct("wink", ts);
  if (faceHold("mouth", on.mouth, 650, ts)) faceAct("mouth", ts);
  if (faceHold("brow", on.brow, 600, ts)) faceAct("brow", ts);
  let pend = 0; for (const k of ["blink", "wink", "mouth", "brow"]) if (used[k] || LOCAL) pend = Math.max(pend, FACE.holds[k] ? FACE.holds[k].p : 0);
  if (!LOCAL && (Math.abs(pend - FACE.ringP) > .04 || (pend === 0 && FACE.ringP !== 0)) && ts - FACE.ringT > 45) { FACE.ringT = ts; FACE.ringP = pend; send({ kind: "ring", p: pend }); }   // a ring fills up on the cursor while you hold a gesture
  const dN = (a, c) => Math.hypot(a.x - c.x, (a.y - c.y) / camAsp), fw = dN(lm[234], lm[454]), hsF = Math.max(.03, fw * .12);
  const k = 1 - .75 * steadyAmt, aim = aimPoint(lm, fw), nx = feX.f(aim.x, ts, k), ny = feY.f(aim.y, ts, k);
  if (faceScroll) {                              // scroll mode: nod up and down, the cursor rests
    const dy = FACE.py == null ? 0 : ny - FACE.py; FACE.py = ny;
    if (Math.abs(dy) > .0006) { faceScrollAt = ts; if (!LOCAL) send({ kind: "pscroll", dx: 0, dy: -dy * 1.6 * (faceMap.scrollSpeed || 1), hs: hsF }); }
    if (ts - faceScrollAt > 25000) { faceScroll = false; send({ kind: "pscrollend" }); toast("☝ Pointer mode", "nav"); }
  } else {
    FACE.py = null;
    if (!(ctrl === "all" && ts - lastHandT < 600)) send({ kind: "raw", mode: "point", x: nx, y: ny, t: ts, hs: hsF, ar: camAsp, src: "face" });   // hands win when both are visible
  }
  if (!(ctrl === "all" && ts - lastHandT < 600)) setMode(faceScroll ? "scroll 🙂↕" : ctrl === "head" ? "head 🙂" : "nose 👃");
  if (LOCAL) send({ kind: "face", ok: true, lm, bs, sig, on, nose: { x: nx, y: ny }, fw, ar: camAsp, hold: pend, scroll: faceScroll });
}

async function tick() {
  if (!running || busy || !model) return;
  if (ctrl === "voice") return setMode(paused ? "paused (say wake up)" : "voice 🎤");
  if (ctrl !== "hands" && ctrl !== "all" && faceErr) return setMode("face model missing: run setup.mjs");
  busy = true;
  const t0 = performance.now();
  try {
    const src = cap ? await cap.grabFrame() : $("cam");
    const wantH = usesHands(), r = wantH ? model.detectForVideo(src, performance.now()) : { landmarks: [] };
    const fr = faceModel && usesFace() ? faceModel.detectForVideo(src, performance.now()) : null;
    if (cap) src.close();
    fails = 0; frames++; ms = ms * .8 + (performance.now() - t0) * .2;
    if (t0 - fpsT > 1000) { fps = frames; frames = 0; fpsT = t0; }
    const l = wantH && r.landmarks && r.landmarks[0];
    if (fr) onFace(fr, t0);
    if (!wantH) { /* head and face only: no hand logic */ } else if (l) {
      lastHandT = t0;
      lostAt = 0;
      const sig = l[8].x + "," + l[8].y + "," + l[4].x + "," + l[0].y;
      if (sig !== lastSig) { lastSig = sig; onHand(l, t0, r.worldLandmarks && r.worldLandmarks[0]); }     // the loop runs faster than the camera: skip a frame we already handled
    } else {
      if (!lostAt) lostAt = t0;
      if (LOCAL) send({ kind: "frame", lost: true });
      if (t0 - lostAt > 250) { votes.length = 0; stable = "idle"; pinchOn = false; holdName = ""; }
      if (t0 - lostAt > 800 && mode !== "no hand" && !(ctrl === "all" && t0 - lastFaceT < 700)) { setMode("no hand"); endTwo(); send({ kind: "hide" }); }   // short detection drops do not hide the cursor
    }
  } catch (e) { if (++fails > 5) cap = null; }
  busy = false;
}
// ---- gesture engine: read the finger pattern, vote over a few frames, then act ----
// The 15 gestures
//  ☝️ point = move · 🤏 pinch = click · 🤏🤏 = double click · 🤏 hold = right click
//  ✌️ up/down = scroll · ✌️ flick ◀ ▶ = back / forward
//  🤟 flick ◀ ▶ = previous / next tab · 🤟 flick ▲ ▼ = top / bottom
//  👍 = zoom in · 👎 = zoom out · 🤘 hold = refresh · 🖐 hold = pause / resume
const votes = [];                                // last few raw poses; a pose must win enough of them, so one bad frame changes nothing
const NEED = { point: 3, two: 3, three: 3, palm: 4, horns: 4, fist: 4, up: 4, down: 4, pinch: 2, idle: 6 };
const PAT = { point: [1, 0, 0, 0], two: [1, 1, 0, 0], three: [1, 1, 1, 0], palm: [1, 1, 1, 1], horns: [1, 0, 0, 1], fist: [0, 0, 0, 0] };   // index, middle, ring, pinky
let SC = {};
let stable = "idle", latched = false, thOn = false, lostAt = 0, lastSig = "";
let holdName = "", holdSince = 0, holdFired = false, zoomNext = 0, swipeUntil = 0, settleUntil = 0;
const M = { name: "", hist: [], since: 0, sx: 0, sy: 0, prev: null };       // motion tracker for the 2- and 3-finger gestures
const clamp01 = v => Math.max(0, Math.min(1, v));
const toast = (text, snd) => { send({ kind: "toast", text }); if (snd) beep(snd); };
let practiceUntil = LOCAL ? Infinity : 0;                           // lesson mode: gestures are recognised and acknowledged, but nothing on the page is changed
const practicing = () => performance.now() < practiceUntil;
const did = name => send({ kind: "did", name });   // tells the assistant a gesture was performed

function feat(l, w) {                            // world landmarks are metric 3D: same numbers near or far, however the hand is turned
  const P = w || l, d = (a, b) => Math.hypot((P[a].x - P[b].x) * (w ? 1 : camAsp), P[a].y - P[b].y, w ? P[a].z - P[b].z : 0) || 1e-6;
  const sz = d(0, 9);
  return { pr: d(4, 8) / sz, th: d(4, 17) / sz, er: [[8, 5], [12, 9], [16, 13], [20, 17]].map(([t, b]) => d(t, 0) / d(b, 0)) };
}
function classify(l, w, hs) {
  const f = feat(l, w); if (pose) pose.s.push(f);
  pinchOn = pinchOn ? f.pr < cal.off : f.pr < cal.on;            // hysteresis: no flicker at the threshold
  const s = f.er.map((v, k) => clamp01((v - cal.ext[k]) / .4 + .5));   // 0 = curled … 1 = straight, per finger
  fl = s.map((v, k) => (v > .5 ? "IMRP"[k] : "-")).join(""); pr = f.pr.toFixed(2); thv = f.th.toFixed(2);
  if (LOCAL) {                                                   // how well does the hand match each pose? (drives the Playground's live accuracy)
    const acc = name => { const d = s.reduce((a, v, k) => a + Math.abs(v - PAT[name][k]), 0); return clamp01(1 - Math.pow(d / 1.1, 1.5)); };
    SC = { point: acc("point"), two: acc("two"), three: acc("three"), palm: acc("palm"), horns: acc("horns"), fist: acc("fist"),
      pinch: f.pr <= cal.on ? clamp01(1 - .2 * f.pr / cal.on) : clamp01(.8 * (cal.off - f.pr) / Math.max(cal.off - cal.on, .01)) };
    const thS = clamp01(.5 + (f.th - cal.th) / .5), dyN = (l[4].y - l[0].y) / camAsp;
    SC.up = SC.fist * thS * clamp01(-dyN / (1.1 * hs)); SC.down = SC.fist * thS * clamp01(dyN / (1.1 * hs));
  }
  if (pinchOn) return "pinch";
  let best = "idle", bs = 9, second = 9;                         // nearest finger pattern wins; an unclear hand is "idle" and changes nothing
  for (const [name, p] of Object.entries(PAT)) {
    const d = s.reduce((a, v, k) => a + Math.abs(v - p[k]), 0);
    if (d < bs) { second = bs; bs = d; best = name; } else if (d < second) second = d;
  }
  if (bs > 1.1 || second - bs < .25) return "idle";
  if (best !== "fist") return best;
  thOn = thOn ? f.th > cal.th - .08 : f.th > cal.th + .08;       // fist with the thumb out = thumbs up / down
  if (!thOn) return "fist";
  const dy = (l[4].y - l[0].y) / camAsp;                         // thumb tip vs wrist, in picture-width units
  return dy < -.7 * hs ? "up" : dy > .7 * hs ? "down" : "fist";
}

// ---- motion: one smoothed point per gesture, judged in hand-size units so it works at any distance
function track(name, x, y, now) {
  if (M.name !== name) { M.name = name; M.hist.length = 0; M.since = now; M.sx = x; M.sy = y; M.prev = null; M.sum = 0; M.did = false; }
  M.sx += (x - M.sx) * .55; M.sy += (y - M.sy) * .55;            // light smoothing against tremor
  M.hist.push({ x: M.sx, y: M.sy, t: now }); while (M.hist.length && now - M.hist[0].t > 450) M.hist.shift();
  return now - M.since > 160;                                    // settled: the fingers have formed
}
function flickDir(now, hs, vertical) {
  const f = M.hist[0], b = M.hist[M.hist.length - 1]; if (!f || now - f.t < 120) return null;
  const dx = b.x - f.x, dy = (b.y - f.y) / camAsp;
  if (Math.abs(dx) > 1.5 * hs && Math.abs(dy) < .9 * hs) return dx < 0 ? "left" : "right";
  if (vertical && Math.abs(dy) > 1.4 * hs && Math.abs(dx) < .9 * hs) return dy < 0 ? "up" : "down";
  return null;
}
function swipe(d, kind) {
  if (!practicing() && !gate("Flick gestures (back, forward, tabs, top, bottom)")) return;
  swipeUntil = performance.now() + 900; M.hist.length = 0;
  const live = !practicing(), ok = live ? "" : "  ✓", cx = live ? ctxNow() : "default", L = d === "left";
  if (kind === "two") {
    send({ kind: "pscrollend" }); M.prev = null;
    if (cx === "video") { send({ kind: "media", op: "seek", d: L ? -10 : 10 }); toast(L ? "⏪ 10 s back" : "⏩ 10 s ahead", "nav"); }
    else if (cx === "slides") { send({ kind: "key", key: L ? "ArrowLeft" : "ArrowRight" }); toast(L ? "◀ Previous slide" : "▶ Next slide", "nav"); }
    else { if (live && tabId != null) (L ? chrome.tabs.goBack(tabId) : chrome.tabs.goForward(tabId)).catch(() => {}); toast((L ? "◀ Back" : "▶ Forward") + ok, "nav"); }
    did(L ? "back" : "forward");
  } else if (d === "left" || d === "right") {
    if (live) neighbor(L ? -1 : 1);
    toast((L ? "◀ Previous tab" : "▶ Next tab") + ok, "nav"); did(L ? "prevtab" : "nexttab");
  } else {
    if (live) send({ kind: "cmd", name: d === "up" ? "top" : "bottom" });
    toast((d === "up" ? "⤒ Top" : "⤓ Bottom") + ok, "nav"); did(d === "up" ? "top" : "bottom");
  }
}
function twoFinger(x, y, now, hs) {                              // ✌️ move = scroll, quick sideways flick = back / forward
  const settled = track("two", x, y, now), sx = M.sx, sy = M.sy;
  if (now < swipeUntil) { M.prev = { x: sx, y: sy, t: now }; return; }
  if (settled) { const d = flickDir(now, hs, false); if (d) return swipe(d, "two"); }
  if (M.prev) {
    const dt = Math.max((now - M.prev.t) / 1000, .008); let dx = sx - M.prev.x, dy = sy - M.prev.y;
    if (Math.abs(dx) / dt > 5.5 * hs) dx = 0;                                  // fast sideways motion is a flick, not a scroll
    if (!settled || Math.abs(dy) / camAsp < .005 * hs) dy = 0;                 // dead zone: tremor must not scroll the page
    if (!settled) dx = 0;
    if (dx || dy) { send({ kind: "pscroll", dx, dy, hs }); M.sum += Math.abs(dy); if (M.sum > .05 && !M.did) { M.did = true; did("scroll"); } }
  }
  M.prev = { x: sx, y: sy, t: now };
}
function endTwo() { if (M.name === "two" && M.prev) send({ kind: "pscrollend" }); M.name = ""; M.prev = null; M.hist.length = 0; }
function hold(name, ms, now, fn) {                               // fire once after the pose has been held for ms
  if (holdName !== name) { holdName = name; holdSince = now; holdFired = false; }
  if (!holdFired && now - holdSince > ms) { holdFired = true; fn(); }
}
function zoom(d) {
  if (!practicing() && !gate("Zoom and volume gestures")) return;
  const nm = d > 0 ? "zoomin" : "zoomout";
  if (practicing()) { did(nm); return toast(d > 0 ? "🔍 Zoom in  ✓" : "🔍 Zoom out  ✓", "nav"); }
  if (ctxNow() === "video") { send({ kind: "media", op: "vol", d: d > 0 ? .1 : -.1 }); toast(d > 0 ? "🔊 Volume up" : "🔉 Volume down", "nav"); return did(nm); }   // in a video, thumbs control the volume
  if (tabId == null) return; const id = tabId;
  chrome.tabs.getZoom(id).then(z => { const n = Math.round(Math.max(.25, Math.min(3, z + d)) * 100) / 100; chrome.tabs.setZoom(id, n); toast("🔍 Zoom " + Math.round(n * 100) + "%", "nav"); did(nm); }).catch(() => {});
}

function onHand(l, ts, w) {
  const now = performance.now(), mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  const dN = (a, b) => Math.hypot(a.x - b.x, (a.y - b.y) / camAsp);              // distance as a fraction of the picture width
  const hs = Math.max(dN(l[0], l[9]), dN(l[5], l[17]), .02); hsE = hsE ? hsE + (hs - hsE) * .15 : hs;   // how big the hand looks = how far away it is
  const raw = classify(l, w, hsE);
  votes.push(raw); if (votes.length > 6) votes.shift();
  if (votes.filter(v => v === raw).length >= (NEED[raw] || 3)) stable = raw;
  else if (stable === "pinch" && raw !== "pinch") stable = raw === "idle" ? "point" : raw;   // letting go of a pinch is instant, so the click lands on time
  const g = stable;
  if (LOCAL) send({ kind: "frame", pose: stable, raw, sc: SC, l, ar: camAsp, hs: hsE, fl, pr, th: thv });
  if (teaching) { setMode("teaching"); return; }
  if (holdName && g !== holdName) holdName = "";
  if (g === "palm") {                                            // 🖐 hold 1 s = pause / resume
    endTwo();
    hold("palm", 1000, now, () => { did("pause"); if (practicing()) return toast("🖐 Pause  ✓", "pause"); latched = !latched; settleUntil = now + 600; send({ kind: "hide" }); toast(latched ? "⏸ Gestures paused" : "▶ Gestures resumed", "pause"); });
    setMode(latched ? "paused 🖐 hold to resume" : "palm… hold 1 s"); return;
  }
  if (latched || paused) { endTwo(); setMode("paused"); return; }
  if (now < settleUntil) { endTwo(); setMode("resuming"); return; }
  if (g === "two") { const c = mid(l[8], l[12]); twoFinger(1 - c.x, c.y, now, hsE); setMode("scroll ✌️"); return; }
  if (g === "three") {                                           // 🤟 flick = tabs / top / bottom
    if (M.name === "two") endTwo();
    const c = { x: (l[8].x + l[12].x + l[16].x) / 3, y: (l[8].y + l[12].y + l[16].y) / 3 };
    const settled = track("three", 1 - c.x, c.y, now);
    if (settled && now >= swipeUntil) { const d = flickDir(now, hsE, true); if (d) swipe(d, "three"); }
    setMode("tabs 🤟"); return;
  }
  endTwo();
  if (g === "up" || g === "down") {                              // 👍 / 👎 zoom, repeats while held
    if (holdName !== g) { holdName = g; holdSince = now; zoomNext = now + 250; }
    if (now >= zoomNext) { zoomNext = now + 650; zoom(g === "up" ? .1 : -.1); }
    setMode(g === "up" ? "zoom in 👍" : "zoom out 👎"); return;
  }
  if (g === "horns") { hold("horns", 800, now, () => { if (!practicing() && window.armAgent) return armAgent(); if (!practicing() && !gate("The refresh / play-pause gesture")) return; did("refresh"); if (practicing()) return toast("↻ Refresh  ✓", "click"); if (ctxNow() === "video") { send({ kind: "media", op: "toggle" }); return toast("⏯ Play / pause", "click"); } if (tabId != null) chrome.tabs.reload(tabId); toast("↻ Refreshing", "click"); }); setMode("refresh 🤘 hold"); return; }
  if (g === "pinch") { const c = mid(l[4], l[8]); send({ kind: "raw", mode: "pinch", x: 1 - c.x, y: c.y, t: ts, hs: hsE, ar: camAsp }); setMode("pinch 🤏"); return; }
  if (g === "point") { send({ kind: "raw", mode: "point", x: 1 - l[8].x, y: l[8].y, t: ts, hs: hsE, ar: camAsp }); setMode("point ☝️"); return; }
  setMode(g === "fist" ? "rest ✊" : "idle");
}

// ================= Voice =================
// Chrome's speech engine lives in this tab. It starts FIRST (independent of the camera), restarts itself, shows your words as you speak
// and runs safe commands the moment the words are stable (about 0.4 s), without waiting for the end of the sentence.
// Everything that can run from here (open sites, search, tabs, windows, zoom, history, scrolling) works on EVERY page, including chrome:// pages
// and the New Tab page, because it does not depend on the page. Page-level commands (click Sign in, type, numbers, video) go to the page.
let micOn = false, micBlocked = false, voiceOn = false, voiceLang = "en-US", restartDelay = 250, recSid = 0;
const consumed = new Set(); let fastT = 0, fastKey = "", fastTxt = "";
const micLine = s => { const e = $("mic"); if (e) e.textContent = s; };
function hearNow(txt, interim) { heard = txt + (interim ? " …" : ""); push(); const e = $("heard"); if (e) e.textContent = "“" + heard + "”"; }
async function grabMic() {
  try { const m = await navigator.mediaDevices.getUserMedia({ audio: true }); m.getTracks().forEach(t => t.stop()); micBlocked = false; return true; }
  catch { micBlocked = true; heard = "Allow the microphone"; micLine("🎤 Microphone blocked. Click the 🔒 icon in this tab's address bar, set Microphone to Allow, then wait a few seconds."); push(); return false; }
}
function voice() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) { heard = "Voice needs Chrome"; micLine("Speech recognition is not available here. Use Google Chrome."); return; }
  voiceOn = true; makeRec(SR);
}
function makeRec(SR) {
  if (rec) { rec.onstart = rec.onend = rec.onerror = rec.onresult = null; try { rec.abort(); } catch {} }
  const r = rec = new SR(), sid = ++recSid; consumed.clear(); micOn = false;
  r.continuous = true; r.interimResults = true; r.maxAlternatives = 3; r.lang = voiceLang;
  r.onstart = () => { micOn = true; restartDelay = 250; micLine("🎤 Listening (" + r.lang + "). Try: “open Instagram”, “scroll down”, “new tab”."); };
  r.onresult = e => {
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const res = e.results[i], key = sid + ":" + i, alts = [];
      for (let k = 0; k < res.length; k++) { const w = (res[k].transcript || "").trim(); if (w) alts.push(w); }
      if (!alts.length) continue;
      if (res.isFinal) {
        clearTimeout(fastT); fastKey = "";
        if (consumed.delete(key)) continue;                       // already done from the interim words
        hearNow(alts[0], false); run(alts).catch(() => {});
      } else interimWords(key, alts[0]);
    }
  };
  r.onend = () => { micOn = false; if (voiceOn) setTimeout(listen, restartDelay); };
  r.onerror = e => {
    if (e.error === "not-allowed" || e.error === "service-not-allowed") { micBlocked = true; heard = "Allow the microphone"; micLine("🎤 Microphone blocked. Click the 🔒 icon in this tab's address bar, set Microphone to Allow, then wait a few seconds."); }
    else if (e.error === "network") { restartDelay = Math.min(restartDelay * 2, 8000); heard = "Voice needs internet"; micLine("🌐 Chrome's speech engine needs an internet connection. Retrying…"); }
    else if (e.error === "audio-capture") { heard = "No microphone found"; micLine("No microphone found. Plug one in and it will start by itself."); }
    else if (e.error === "language-not-supported") { voiceLang = "en-US"; r.lang = "en-US"; }
    push();
  };
  listen();
}
function listen() { if (!voiceOn || !rec || micOn || micBlocked) return; try { rec.start(); } catch {} }
setInterval(listen, 3000);                                          // watchdog: if Chrome ever drops the session, it is started again
setInterval(async () => { if (voiceOn && micBlocked && await grabMic()) listen(); }, 6000);   // once the microphone is allowed, voice starts by itself
function interimWords(key, txt) {
  hearNow(txt, true);
  if (consumed.has(key) || (fastKey === key && fastTxt === txt)) return;
  clearTimeout(fastT); fastKey = key; fastTxt = txt;
  fastT = setTimeout(() => {
    if (consumed.has(key) || !window.NLU) return;
    const it = NLU.parse(txt);
    if (it && it.fast) { consumed.add(key); hearNow(txt, false); exec(it, txt).catch(() => {}); }
  }, 380);
}
async function run(alts) {                                          // Chrome gives up to 3 guesses: use the first one that is a command
  let it = null, said = alts[0];
  if (window.NLU) for (const w of alts) { const x = NLU.parse(w); if (x) { it = x; said = w; break; } }
  await exec(it, said);
}
const restricted = u => !u || /^(chrome|edge|about|chrome-extension|chrome-untrusted|chrome-search|devtools|view-source):|^https?:\/\/(chromewebstore\.google\.com|chrome\.google\.com\/webstore)/.test(u);
async function neighbor(step) {
  const t = await active(); if (!t) return;
  const all = (await chrome.tabs.query({ windowId: t.windowId })).filter(x => x.id !== meId).sort((a, b) => a.index - b.index);
  const i = all.findIndex(x => x.id === t.id); chrome.tabs.update(all[(i + step + all.length) % all.length].id, { active: true });
}
async function exec(it, raw) {
  if (!LOCAL && !proNow && !(it && it.a === "ext")) return lockToast("Voice control");
  if (it && it.a === "wake") { paused = latched = false; toast("▶ Resumed"); return; }
  if (it && it.a === "sleep") { paused = true; send({ kind: "pscrollend" }); send({ kind: "hide" }); toast("⏸ Paused. Say “wake up”"); return; }
  if (paused) return;
  if (!it) return send({ kind: "voice", text: raw });               // click …, type …, numbers, video: the page understands these
  const a = await active(), ours = a && /^chrome-extension:/.test(a.url || ""), say = s => toast("🎤 " + s);
  const open = async url => { if (a && !ours) await chrome.tabs.update(a.id, { url }); else await chrome.tabs.create({ url }); };
  const tabs = async () => (await chrome.tabs.query({ windowId: a.windowId })).filter(x => x.id !== meId).sort((p, q) => p.index - q.index);
  const need = () => !a && (toast("Click on a web page first"), true);
  switch (it.a) {
    case "mode": chrome.storage.local.set({ ctrl: it.v }); return;
    case "sound": soundOn = it.on; return;
    case "ext": chrome.runtime.sendMessage({ kind: "open", page: it.page }).catch(() => {}); return;
    case "calibrate": return send({ kind: "calibrate" });
    case "test": return send({ kind: "test" });
    case "page": return send({ kind: "voice", text: it.text });
    case "cmd": if (it.name === "rclick") return send({ kind: "rclick" }); return send({ kind: "cmd", name: it.name });
    case "chrome": say("Opening " + it.name); return open(it.url);
    case "search": case "open":
      if (it.ambiguous) {                                           // "open pricing": a button on this page first, otherwise the website
        if (a && !ours && !restricted(a.url)) { send({ kind: "voice", text: "click " + it.name, fb: it.url }); return; }
        return open(it.url);
      }
      say(it.a === "search" ? "Searching " + it.q : it.name === "home" ? "Home" : "Opening " + it.name); return open(it.url);
    case "nav":
      if (need()) return;
      if (it.op === "back") return chrome.tabs.goBack(a.id).catch(() => {});
      if (it.op === "forward") return chrome.tabs.goForward(a.id).catch(() => {});
      if (it.op === "stop") return chrome.scripting.executeScript({ target: { tabId: a.id }, func: () => window.stop() }).catch(() => {});
      say(it.op === "hard" ? "Hard refresh" : "Refreshing"); return chrome.tabs.reload(a.id, { bypassCache: it.op === "hard" });
    case "zoom":
      if (need()) return;
      if (it.op === "reset") return chrome.tabs.setZoom(a.id, 0);
      return chrome.tabs.getZoom(a.id).then(z => { const n = Math.round(Math.max(.25, Math.min(5, z + (it.op === "in" ? .1 : -.1))) * 100) / 100; chrome.tabs.setZoom(a.id, n); say("Zoom " + Math.round(n * 100) + "%"); });
    case "tab": {
      if (it.op === "new") return chrome.tabs.create({});
      if (it.op === "reopen") { try { await chrome.sessions.restore(); say("Reopened"); } catch { toast("Nothing to reopen"); } return; }
      if (it.op === "next") return neighbor(1);
      if (it.op === "prev") return neighbor(-1);
      if (need()) return;
      if (it.op === "close") return chrome.tabs.remove(a.id);
      if (it.op === "closeOthers") { const o = (await tabs()).filter(x => x.id !== a.id); if (o.length) chrome.tabs.remove(o.map(x => x.id)); return say(o.length + " tabs closed"); }
      if (it.op === "duplicate") return chrome.tabs.duplicate(a.id);
      if (it.op === "pin" || it.op === "unpin") return chrome.tabs.update(a.id, { pinned: it.op === "pin" });
      if (it.op === "mute" || it.op === "unmute") { say(it.op === "mute" ? "Tab muted" : "Tab unmuted"); return chrome.tabs.update(a.id, { muted: it.op === "mute" }); }
      const all = await tabs(), t = it.op === "first" ? all[0] : it.op === "last" ? all[all.length - 1] : all[it.n - 1];
      if (t) chrome.tabs.update(t.id, { active: true }); else toast("No tab " + (it.n || ""));
      return;
    }
    case "window": {
      if (it.op === "new") return chrome.windows.create({});
      if (it.op === "incognito") return chrome.windows.create({ incognito: true }).catch(() => toast("Allow OmniControl AI in Incognito: chrome://extensions → Details"));
      if (need()) return;
      if (it.op === "close") return toast("Closing the window would stop voice control. Say “close tab” instead.");
      return chrome.windows.update(a.windowId, { state: it.op });
    }
    case "bookmark": if (need()) return; try { await chrome.bookmarks.create({ title: a.title || a.url, url: a.url }); say("Bookmarked ⭐"); } catch { toast("Could not bookmark this page"); } return;
    case "print": if (need()) return; return chrome.scripting.executeScript({ target: { tabId: a.id }, world: "MAIN", func: () => window.print() }).catch(() => toast("Can't print this page"));
  }
}

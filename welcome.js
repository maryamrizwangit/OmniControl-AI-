// OmniControl AI · welcome tour: welcome → camera → "Show me gestures" → 20-second challenge → celebration.
// The hand tracking is the real engine (tracker.js in local mode), so what you practise here is what runs on real pages.
(() => {
  "use strict";
  const { $, clamp, store, sfx, fx, cam } = SH;
  const STEPS = ["welcome", "camera", "show", "challenge", "done"];
  let step = "welcome", handOn = false, last = null, reelTimer = 0, finished = false;
  const H = [];                                     // last ~1.2 s of frames, to average the accuracy of a move
  const say = t => { $("say").textContent = t; };
  const pick = a => a[Math.floor(Math.random() * a.length)];

  /* ---------- steps ---------- */
  function go(name) {
    step = name; document.body.dataset.step = name;
    STEPS.forEach((s, i) => { $("s-" + s).classList.toggle("on", s === name); });
    [...$("dots").children].forEach((d, i) => { const at = STEPS.indexOf(name); d.className = i < at ? "done" : i === at ? "on" : ""; });
    clearTimeout(reelTimer);
    if (name === "camera") enterCamera();
    if (name === "show") enterShow();
    if (name === "challenge") enterChallenge();
    if (name === "done") enterDone();
  }
  $("go").onclick = () => { sfx.init(); sfx.go(); go("camera"); };

  /* ---------- camera ---------- */
  const setState = (kind, text) => { $("cam-state").className = "state " + kind; $("cam-state").innerHTML = kind === "spin" ? `<i class="spin"></i><span>${text}</span>` : `<span>${text}</span>`; };
  function enterCamera() {
    if (typeof running !== "undefined" && running) return go("show");
    if (navigator.permissions && navigator.permissions.query) navigator.permissions.query({ name: "camera" }).then(p => { if (p.state === "granted" && step === "camera") setTimeout(() => { if (step === "camera" && !$("allow").disabled) askCamera(); }, 900); }).catch(() => {});
  }
  async function askCamera() {
    sfx.init(); $("deny").hidden = true; $("allow").disabled = true;
    setState("spin", "Waiting for your OK… look for the prompt near the address bar ↖");
    const probe = async a => { const s = await navigator.mediaDevices.getUserMedia({ video: true, audio: a }); s.getTracks().forEach(t => t.stop()); };
    try { await probe(true); }                                    // camera + microphone in one prompt, so the main app never has to ask again
    catch { try { await probe(false); } catch (e) { return denied(e); } }   // microphone refused: the camera alone is enough for gestures
    setState("spin", "Warming up my hand-eyes…");
    $("start").click();                                           // starts the real engine (local mode)
  }
  function denied(e) {
    $("allow").disabled = false; $("allow").textContent = "Try again"; setState("", "");
    const n = (e && e.name) || "";
    const msg = /NotAllowed|Security/.test(n)
      ? `<b>The camera is blocked.</b> No problem, here is the fix:<ol><li>Click the camera icon at the right end of the address bar.</li><li>Choose <b>Allow</b>, then press <b>Try again</b>.</li></ol>`
      : /NotFound|Overconstrained/.test(n) ? `<b>I can't find a camera.</b> Plug one in (or check that it is switched on) and press <b>Try again</b>.`
      : /NotReadable|Abort/.test(n) ? `<b>Another app is using your camera.</b> Close it, then press <b>Try again</b>.`
      : `<b>I couldn't start my hand-tracking brain.</b> Run <code>node setup.mjs</code> once in the extension folder, then reload this page.<br><small>${(e && e.message) || n}</small>`;
    $("deny").innerHTML = msg; $("deny").hidden = false;
  }
  $("allow").onclick = askCamera;
  window.SH_ERROR = denied;
  window.SH_READY = () => {
    setState("ok", "Camera ready ✓"); sfx.chime(2); $("allow").disabled = false;
    setTimeout(() => { if (step === "camera") go("show"); }, 900);
  };

  /* ---------- the stream of hand frames from the engine ---------- */
  window.SH_LOCAL = m => {
    if (m.kind === "frame") onFrame(m);
    else if (m.kind === "pscroll") onScroll(m);
  };
  function onFrame(f) {
    const now = performance.now();
    if (f.lost) { if (handOn) { handOn = false; cam.live(false); cam.draw(null); } return; }
    if (!handOn) { handOn = true; cam.live(true); if (step === "challenge") armed(); }
    cam.draw(f, !!(f.sc && f.pose && f.sc[f.pose] > .9));
    last = f; H.push({ t: now, sc: f.sc, pose: f.pose }); while (H.length && now - H[0].t > 1200) H.shift();
    if (step === "challenge") chal.frame(f, now);
  }
  const avg = (name, ms) => { const now = performance.now(), a = H.filter(h => now - h.t < ms && h.sc && h.sc[name] !== undefined); return a.length ? a.reduce((t, h) => t + h.sc[name], 0) / a.length : .8; };
  const mountCam = id => { cam.mount($(id)); cam.attach(); cam.live(handOn); };

  /* ---------- "Show me gestures" ---------- */
  const REEL = [
    { e: "☝️", a: "point", t: "Point", d: "Aim with one finger and the cursor follows." },
    { e: "🤏", a: "pinch", t: "Pinch", d: "Touch thumb and finger together to click." },
    { e: "✌️", a: "scroll", t: "Two fingers", d: "Slide your hand up or down to scroll." },
    { e: "✌️", a: "flick", t: "Flick", d: "A quick sweep left or right: Back and Forward." },
    { e: "🤟", a: "tabs", t: "Three fingers", d: "Flick to jump between tabs." },
    { e: "👍", a: "thumb", t: "Thumbs", d: "Thumbs up zooms in. Thumbs down zooms out." },
    { e: "🖐", a: "palm", t: "Open palm", d: "Hold it for a second to pause or resume." }
  ];
  const DUR = 2600; let ri = 0;
  const demoHTML = SH.demoHTML;
  function enterShow() {
    mountCam("show-cam");
    $("show-intro").hidden = false; $("reel").hidden = true; $("rgo").hidden = true;
  }
  function slide(i) {
    clearTimeout(reelTimer); ri = clamp(i, 0, REEL.length - 1); const s = REEL[ri];
    $("demo").dataset.a = s.a; $("demo").innerHTML = demoHTML(s.a, s.e); $("rt").textContent = s.e + "  " + s.t; $("rd").textContent = s.d;
    $("rprog").innerHTML = REEL.map((_, k) => `<i class="${k < ri ? "done" : k === ri ? "now" : ""}" style="--dur:${DUR}ms"><b></b></i>`).join("");
    const lastOne = ri === REEL.length - 1; $("rgo").hidden = !lastOne; $("rnext").hidden = lastOne;
    if (!lastOne) reelTimer = setTimeout(() => slide(ri + 1), DUR);
    sfx.tick();
  }
  $("showme").onclick = () => { sfx.init(); sfx.pop(); $("show-intro").hidden = true; $("reel").hidden = false; slide(0); };
  $("rnext").onclick = () => slide(ri + 1); $("rprev").onclick = () => slide(ri - 1);
  $("rgo").onclick = $("rskip").onclick = () => { sfx.go(); go("challenge"); };

  /* ---------- the 20-second challenge ---------- */
  const CH = [
    { id: "star", e: "☝️", title: "Point at the star", hint: "One finger up, then touch the ⭐ with your fingertip.", say: "Aim your fingertip at the star. You've got this!" },
    { id: "pinch", e: "🤏", title: "Pinch to pop the bubble", hint: "Touch your thumb and index fingertips together.", say: "Now pinch, like picking up a tiny pearl." },
    { id: "scroll", e: "✌️", title: "Two fingers, slide up or down", hint: "Raise index and middle, fold the rest, move your hand.", say: "Two fingers up, then glide your hand." },
    { id: "thumb", e: "👍", title: "Give me a thumbs up", hint: "Make a fist and stick your thumb straight up.", say: "Last one! Thumbs up, nice and clear." }
  ];
  const TOTAL = 20, CAP = 5000, NEEDSCROLL = .1;
  const chal = { on: false, idx: 0, t0: 0, cs: 0, res: [], dwell: 0, pinchN: 0, sum: 0, up: 0, obj: null, timer: 0, lastT: 0, locked: false, counting: false, tw: 0 };
  const pipsHTML = () => CH.map((c, i) => `<div class="pip ${i === chal.idx && chal.on ? "now" : ""} ${chal.res[i] ? (chal.res[i].ok ? "ok" : "skip") : ""}" aria-label="${c.title}">${chal.res[i] && chal.res[i].ok ? "✓" : c.e}</div>`).join("");
  function enterChallenge() {
    mountCam("chal-cam"); clearInterval(chal.timer);
    Object.assign(chal, { on: false, idx: 0, res: [], counting: false, locked: false });
    $("pips").innerHTML = pipsHTML(); setTimer(TOTAL); $("pstep").textContent = "Get ready"; $("pemoji").textContent = "👋"; $("ptitle").textContent = "Show me your hand"; $("phint").textContent = "The 20-second clock starts when I see it."; $("pbar").style.width = "0";
    say("Hold your hand up to the camera and I'll start the clock.");
    if (handOn) armed(); else cam.veil(`<div><div class="wave">👋</div><p>Show me your hand</p><small>I'll start the 20-second clock when I see it</small></div>`);
  }
  function armed() {                                                  // hand seen: 3, 2, 1, go
    if (chal.on || chal.counting || finished) return; chal.counting = true;
    let n = 3; const tick = () => {
      if (step !== "challenge") return chal.counting = false;
      if (n > 0) { cam.veil(`<div class="count">${n}</div>`); sfx.tick(); n--; setTimeout(tick, 780); }
      else { cam.veil(""); sfx.go(); startClock(); }
    }; tick();
  }
  function setTimer(remain) {
    $("tnum").textContent = Math.max(0, Math.ceil(remain)); $("tring").style.strokeDashoffset = 176 * (1 - clamp(remain / TOTAL, 0, 1));
    $("tring").parentNode.parentNode.classList.toggle("low", remain <= 5);
  }
  function startClock() {
    chal.on = true; chal.t0 = performance.now(); startChallenge(0);
    chal.timer = setInterval(() => {
      const now = performance.now(), remain = TOTAL - (now - chal.t0) / 1000; setTimer(remain);
      if (remain <= 0) return finish();
      if (now - chal.cs > CAP && !chal.locked) skip();
    }, 100);
  }
  function startChallenge(i) {
    chal.idx = i; const c = CH[i], now = performance.now(); chal.cs = now; chal.locked = false;
    Object.assign(chal, { dwell: 0, pinchN: 0, sum: 0, up: 0, lastT: now });
    $("pstep").textContent = `Challenge ${i + 1} of ${CH.length}`; $("pemoji").textContent = c.e; $("ptitle").textContent = c.title; $("phint").textContent = c.hint; $("pbar").style.width = "0"; say(c.say);
    $("pips").innerHTML = pipsHTML(); cam.layer.innerHTML = ""; chal.obj = null;
    if (c.id === "star") spawn("obj star", "⭐", 20 + Math.random() * 60, 24 + Math.random() * 52);
    if (c.id === "pinch") spawn("obj bubble", "", 50, 52);
    if (c.id === "scroll") { cam.layer.insertAdjacentHTML("beforeend", `<div class="scrollmeter"><i></i></div>`); chal.obj = cam.layer.firstChild; }
  }
  function spawn(cls, html, x, y) {
    const o = document.createElement("div"); o.className = cls; o.style.left = x + "%"; o.style.top = y + "%"; o.dataset.x = x; o.dataset.y = y;
    o.innerHTML = `<span class="fill"></span>${html}`; cam.layer.appendChild(o); chal.obj = o;
  }
  chal.frame = (f, now) => {
    if (!chal.on || chal.locked) return; const c = CH[chal.idx], dt = Math.min(now - chal.lastT, 150); chal.lastT = now;
    if (now - chal.cs < 350) return;                                   // let the new challenge appear before judging
    let prog = 0;
    if (c.id === "star" && chal.obj) {
      const [px, py] = cam.toBox(f.l[8].x, f.l[8].y), W = cam.root.clientWidth, H2 = cam.root.clientHeight;
      const sx = chal.obj.dataset.x / 100 * W, sy = chal.obj.dataset.y / 100 * H2, near = Math.hypot(px - sx, py - sy) < Math.max(50, W * .085);
      chal.dwell = clamp(chal.dwell + (near && (f.pose === "point" || (f.sc && f.sc.point > .4)) ? dt : -dt * 1.5), 0, 260); prog = chal.dwell / 260;
      chal.obj.firstChild.style.setProperty("--p", prog); if (chal.dwell >= 260) win(avg("point", 500));
    } else if (c.id === "pinch") {
      chal.pinchN = f.pose === "pinch" ? chal.pinchN + 1 : 0; prog = Math.min(chal.pinchN / 2, 1); if (chal.pinchN >= 2) win(avg("pinch", 500));
    } else if (c.id === "scroll") {
      prog = clamp(chal.sum / NEEDSCROLL, 0, 1);
      if (f.pose === "two") chal.tw += dt; else chal.tw = 0;
      if (chal.tw > 2600) win(avg("two", 700) * .93);                    // held the pose but barely moved: still counts, a touch lower
    } else if (c.id === "thumb") {
      chal.up = f.pose === "up" ? chal.up + dt : 0; prog = clamp(chal.up / 420, 0, 1); if (chal.up >= 420) win(avg("up", 500));
    }
    $("pbar").style.width = Math.round(prog * 100) + "%";
  };
  function onScroll(m) {
    if (step !== "challenge" || !chal.on || chal.locked || CH[chal.idx].id !== "scroll" || performance.now() - chal.cs < 350) return;
    chal.sum += Math.abs(m.dy); if (chal.obj) chal.obj.firstChild.style.setProperty("--p", clamp(chal.sum / NEEDSCROLL, 0, 1));
    if (chal.sum >= NEEDSCROLL) win(avg("two", 700));
  }
  function win(acc) {
    if (chal.locked) return; chal.locked = true; const pct = Math.round(clamp(acc, .5, 1) * 100), i = chal.idx;
    chal.res[i] = { ok: true, acc: pct, ms: performance.now() - chal.cs };
    sfx.chime(i); sfx.pop(); $("pips").innerHTML = pipsHTML(); $("pbar").style.width = "100%";
    const r = chal.obj ? chal.obj.getBoundingClientRect() : cam.root.getBoundingClientRect();
    fx.burst(r.left + r.width / 2, r.top + r.height / 2, 46, { emoji: ["⭐", "✨"] });
    if (chal.obj && chal.obj.classList.contains("obj")) chal.obj.classList.add("hit");
    const w = document.createElement("div"); w.className = "win"; w.innerHTML = `<div>✔ Great!<small>${pct}% accuracy</small></div>`; cam.root.appendChild(w); setTimeout(() => w.remove(), 1000);
    say(pick(["Boom! Nailed it.", "Smooth move!", "Look at you go!", "Yes! Exactly that."]));
    setTimeout(() => { if (step === "challenge" && chal.on) (i + 1 < CH.length ? startChallenge(i + 1) : finish()); }, 950);
  }
  function skip() {
    chal.locked = true; chal.res[chal.idx] = { ok: false }; $("pips").innerHTML = pipsHTML(); say("No worries, let's try the next one!"); sfx.oops();
    const i = chal.idx; setTimeout(() => { if (step === "challenge" && chal.on) (i + 1 < CH.length ? startChallenge(i + 1) : finish()); }, 600);
  }
  function finish(skipped) {
    if (finished) return; finished = true; clearInterval(chal.timer); chal.on = false; cam.layer.innerHTML = "";
    const ok = chal.res.filter(r => r && r.ok), n = ok.length, secs = Math.min(TOTAL, Math.round((performance.now() - chal.t0) / 100) / 10);
    $("dstats").hidden = !!skipped || !chal.t0;
    if (skipped || !chal.t0) { $("dtitle").textContent = "All set!"; $("dsub").textContent = "Welcome aboard. The Playground is a friendly place to practise whenever you like."; }
    else {
      $("dtitle").textContent = n === CH.length ? "You're a natural!" : n >= 2 ? "Nice moves!" : "Great start!";
      $("dsub").textContent = n === CH.length ? "Four for four. You just controlled a screen with nothing but your hand." : n >= 2 ? "You've got the basics. The Playground will turn you into a pro." : "Gestures take a minute to click. The Playground is a friendly place to practise.";
      $("d1").textContent = n + "/" + CH.length; $("d2").textContent = n ? Math.round(ok.reduce((t, r) => t + r.acc, 0) / n) + "%" : "–"; $("d3").textContent = secs + "s";
    }
    go("done");
  }
  function enterDone() {
    store.set({ onboarded: true }); sfx.fanfare();
    const c = innerWidth / 2; fx.burst(c, innerHeight * .38, 90, { speed: 15, emoji: ["⭐", "✨", "🎉"] }); fx.rain(4200, { emoji: ["⭐", "✨", "🎉", "👋"] });
    setTimeout(() => { if (typeof running !== "undefined" && running) stop(); }, 600);   // free the camera
  }

  /* ---------- the end, and the escape hatches ---------- */
  $("launch").onclick = () => { chrome.runtime.sendMessage({ kind: "launch" }); $("launch").disabled = true; $("launch").textContent = "Starting…"; };
  $("toplay").onclick = () => { location.href = "playground.html"; };
  $("tostudio").onclick = () => { location.href = "studio.html?tour=1"; };
  $("replay").onclick = () => { location.href = "welcome.html"; };
  $("skip").onclick = () => { clearInterval(chal.timer); chal.on = false; if (step !== "done") { finished = false; finish(true); } };
  addEventListener("keydown", e => {
    if (e.key === "Escape" && step !== "done") return $("skip").click();
    if (e.key === "Enter" && !/BUTTON|A/.test(document.activeElement.tagName)) { const b = { welcome: "go", camera: "allow", show: $("reel").hidden ? "showme" : "rgo", done: "launch" }[step]; if (b && $(b) && !$(b).hidden && !$(b).disabled) $(b).click(); }
  });
  go("welcome");
})();

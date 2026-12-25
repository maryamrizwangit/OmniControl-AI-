// OmniControl AI · Gesture Playground: practise every gesture like a game.
// Runs the real hand-tracking engine (tracker.js in local mode), so a ✔ here means the gesture will work on any web page.
(() => {
  "use strict";
  const { $, clamp, store, sfx, fx, cam, stars, starsHTML, diagnose, demoHTML } = SH;

  /* ---------- the 17 challenges, in four worlds ---------- */
  const WORLDS = [
    { name: "Cursor", levels: [
      { id: "point", e: "☝️", name: "Point", kind: "pose", pose: "point", hold: 700, demo: "point", say: "Make a ☝️", hint: "Only your index finger up. Fold the other three." },
      { id: "stars", e: "⭐", name: "Pop the stars", kind: "stars", pose: "point", n: 3, demo: "point", say: "Pop 3 ⭐ with your fingertip", hint: "Point, then touch each star with your fingertip." },
      { id: "click", e: "🤏", name: "Click", kind: "click", pose: "pinch", demo: "pinch", say: "Pinch 🤏 and let go", hint: "Touch thumb and index fingertips, then release quickly. That's a click." },
      { id: "rightclick", e: "🤏", name: "Right click", kind: "holdpinch", pose: "pinch", hold: 1000, demo: "pinch", say: "Pinch 🤏 and hold for a second", hint: "Keep the pinch until the ring fills up. That's a right click." } ] },
    { name: "Two fingers", levels: [
      { id: "two", e: "✌️", name: "Two fingers", kind: "pose", pose: "two", hold: 700, demo: "scroll", say: "Make a ✌️", hint: "Index and middle up. Ring and pinky folded." },
      { id: "scroll", e: "✌️", name: "Scroll", kind: "did", did: "scroll", pose: "two", demo: "scroll", say: "Raise ✌️ and slide up or down", hint: "Move your hand slowly, like dragging a page." },
      { id: "back", e: "✌️", name: "Back", kind: "did", did: "back", pose: "two", dir: "left", demo: "flick", say: "✌️ then flick left", hint: "One quick sweep of your whole hand to the left. That's Back." },
      { id: "forward", e: "✌️", name: "Forward", kind: "did", did: "forward", pose: "two", dir: "right", demo: "flick", say: "✌️ then flick right", hint: "One quick sweep of your whole hand to the right. That's Forward." } ] },
    { name: "Three fingers", levels: [
      { id: "three", e: "🤟", name: "Three fingers", kind: "pose", pose: "three", hold: 700, demo: "tabs", say: "Make a 🤟", hint: "Index, middle and ring up. Pinky folded." },
      { id: "prevtab", e: "🤟", name: "Previous tab", kind: "did", did: "prevtab", pose: "three", dir: "left", demo: "tabs", say: "🤟 then flick left", hint: "Three fingers, one quick sweep to the left." },
      { id: "nexttab", e: "🤟", name: "Next tab", kind: "did", did: "nexttab", pose: "three", dir: "right", demo: "tabs", say: "🤟 then flick right", hint: "Three fingers, one quick sweep to the right." },
      { id: "top", e: "🤟", name: "Top of page", kind: "did", did: "top", pose: "three", dir: "up", demo: "tabs", say: "🤟 then flick up", hint: "Three fingers, one quick sweep upward." },
      { id: "bottom", e: "🤟", name: "Bottom", kind: "did", did: "bottom", pose: "three", dir: "down", demo: "tabs", say: "🤟 then flick down", hint: "Three fingers, one quick sweep downward." } ] },
    { name: "Thumbs & holds", levels: [
      { id: "up", e: "👍", name: "Zoom in", kind: "pose", pose: "up", hold: 600, demo: "thumb", say: "Make a 👍", hint: "Make a fist and stick your thumb straight up. That zooms in." },
      { id: "down", e: "👎", name: "Zoom out", kind: "pose", pose: "down", hold: 600, demo: "thumb", say: "Make a 👎", hint: "Make a fist and point your thumb straight down. That zooms out." },
      { id: "horns", e: "🤘", name: "Refresh", kind: "pose", pose: "horns", hold: 800, demo: "horns", say: "Make a 🤘", hint: "Index and pinky up, middle and ring folded. Hold to refresh." },
      { id: "palm", e: "🖐", name: "Pause", kind: "pose", pose: "palm", hold: 1000, demo: "palm", say: "Make a 🖐", hint: "All five fingers spread. Hold for a second to pause." } ] }
  ];
  const LV = WORLDS.flatMap((w, wi) => w.levels.map(l => ({ ...l, world: w.name, wi })));
  const SPEEDPOOL = LV.filter(l => ["point", "two", "three", "up", "down", "horns"].includes(l.id));

  /* ---------- state ---------- */
  let winTimer = 0, mode = "journey", idx = 0, ready = false, handOn = false, lostAt = 0, last = null, modalOpen = false;
  let PG = { best: {}, high: { journey: 0, speed: 0 }, plays: 0 };
  const run = { score: 0, streak: 0, bestStreak: 0, wins: 0, accSum: 0, skips: 0 };
  const L = { locked: false, t0: 0, lastT: 0, hold: 0, accSum: 0, accT: 0, m: 0, pin: null, n: 0, obj: null, dwell: 0, sum: 0, hintShown: false, mdir: null };
  const SP = { on: false, remain: 60, t0: 0, timer: 0, target: null, score: 0, combo: 0, wins: 0, accSum: 0, best: 0, counting: false };
  const H = [], MH = [];                                   // recent frames, and recent hand positions (to judge how straight a flick was)
  const cur = () => (mode === "speed" ? SP.target : LV[idx]);
  const pick = a => a[Math.floor(Math.random() * a.length)];
  const say = t => { $("say").textContent = t; };
  const savePG = () => store.set({ pg: PG });
  const avg = (key, ms) => { const now = performance.now(), a = H.filter(h => now - h.t < ms && h.sc && h.sc[key] !== undefined); return a.length ? a.reduce((t, h) => t + h.sc[key], 0) / a.length : .85; };

  /* ---------- header + map ---------- */
  function renderHeader() {
    $("hs-score").textContent = mode === "speed" ? SP.score : run.score; $("hs-streak").textContent = mode === "speed" ? SP.combo : run.streak;
    const w = mode === "speed" ? SP.wins : run.wins, a = mode === "speed" ? SP.accSum : run.accSum; $("hs-acc").textContent = w ? Math.round(a / w) + "%" : "–";
  }
  function renderMap() {
    let html = "", i = 0;
    WORLDS.forEach(w => {
      html += `<div class="world"><div class="wl">${w.name}</div><div class="nodes">`;
      w.levels.forEach(l => {
        const b = PG.best[l.id], k = i;
        html += `<button class="node ${b ? "done" : ""} ${k === idx ? "now" : ""}" data-i="${k}" title="${l.name}"><span class="ne">${l.e}</span><i class="ns">${b ? "★".repeat(b.stars) : ""}</i><span class="nb">${b ? b.acc + "%" : "&nbsp;"}</span></button>`; i++;
      }); html += `</div></div>`;
    });
    $("mapnodes").innerHTML = html;
    const done = LV.filter(l => PG.best[l.id]).length; $("mbar").style.width = (done / LV.length * 100) + "%"; $("mtext").textContent = `${done} of ${LV.length} complete`;
    const sc = $("mapnodes"), n = sc.querySelector(".node.now");   // centre the current level in the map, without scrolling the whole page
    if (n) sc.scrollTo({ left: sc.scrollLeft + n.getBoundingClientRect().left - sc.getBoundingClientRect().left - sc.clientWidth / 2 + n.offsetWidth / 2, behavior: "smooth" });
  }
  $("mapnodes").addEventListener("click", e => { const b = e.target.closest(".node"); if (b) { sfx.init(); sfx.tick(); loadLevel(+b.dataset.i); } });

  /* ---------- levels ---------- */
  const sayFor = (lvl, first) => (first || mode === "free" ? lvl.say : lvl.kind === "pose" ? lvl.say.replace(/^Make a/, "Now make a") : "Next: " + lvl.say);
  function resetL() {
    Object.assign(L, { locked: false, t0: performance.now(), lastT: performance.now(), hold: 0, accSum: 0, accT: 0, m: 0, pin: null, n: 0, dwell: 0, sum: 0, hintShown: false, mdir: null });
    clearTimeout(winTimer); if (cam.layer) cam.layer.innerHTML = ""; L.obj = null; hideMini(); clearResult();
  }
  function loadLevel(i, first) {
    if (i >= LV.length) return complete();
    idx = i; const lvl = LV[i]; resetL();
    $("ch-eyebrow").textContent = `${lvl.world} · challenge ${i + 1} of ${LV.length}`; $("ch-say").innerHTML = sayFor(lvl, first !== false && i === 0 || mode === "free").replace(/(\p{Extended_Pictographic}\uFE0F?)/gu, '<span class="big">$1</span>');
    $("ch-hint").textContent = lvl.hint; $("orb-em").textContent = lvl.e; setOrb(0, 0);
    if (lvl.kind === "stars") spawnStar();
    if (lvl.id === "scroll" && cam.layer) { cam.layer.insertAdjacentHTML("beforeend", `<div class="scrollmeter"><i></i></div>`); L.obj = cam.layer.firstChild; }
    say(i === 0 ? "Let's warm up. Show me your hand!" : pick(["Ready when you are.", "Take your time, no rush.", "You've got this!"]));
    document.body.dataset.mode = mode; renderMap();
  }
  function setOrb(p, m) {
    const o = $("orb"); o.style.setProperty("--p", p.toFixed(3)); o.style.setProperty("--m", clamp(m, 0, 1).toFixed(3));
    $("orb-pct").textContent = Math.round(clamp(m, 0, 1) * 100) + "%"; o.classList.toggle("good", m >= .9);
  }
  function spawnStar() {
    if (!cam.layer) return; let x, y, tries = 0; const px = L.obj ? +L.obj.dataset.x : 50, py = L.obj ? +L.obj.dataset.y : 50;
    do { x = 18 + Math.random() * 64; y = 24 + Math.random() * 52; } while (Math.hypot(x - px, y - py) < 26 && ++tries < 20);
    const o = document.createElement("div"); o.className = "obj"; o.style.left = x + "%"; o.style.top = y + "%"; o.dataset.x = x; o.dataset.y = y; o.innerHTML = `<span class="fill"></span>⭐`;
    if (L.obj && L.obj.isConnected) L.obj.remove(); cam.layer.appendChild(o); L.obj = o; L.dwell = 0;
  }

  /* ---------- judging a frame ---------- */
  function poseHold(f, pose, need, dt) {
    const ok = f.pose === pose, v = f.sc ? f.sc[pose] || 0 : 0;
    if (ok) { L.hold += dt; L.accSum += v * dt; L.accT += dt; } else { L.hold = Math.max(0, L.hold - dt * 2); if (!L.hold) { L.accSum = 0; L.accT = 0; } }
    return { prog: clamp(L.hold / need, 0, 1), done: L.hold >= need, acc: L.accT ? L.accSum / L.accT : v };
  }
  function onFrame(f) {
    const now = performance.now();
    if (f.lost) { if (handOn) { handOn = false; lostAt = now; cam.live(false); cam.draw(null); } return; }
    if (!handOn) { handOn = true; cam.live(true); syncVeil(); }
    last = f; cam.draw(f, !!(f.sc && f.pose && f.sc[f.pose] > .9));
    H.push({ t: now, sc: f.sc, pose: f.pose }); while (H.length && now - H[0].t > 1400) H.shift();
    MH.push({ t: now, x: 1 - f.l[9].x, y: f.l[9].y / (f.ar || 1.33) }); while (MH.length && now - MH[0].t > 800) MH.shift();
    if (!ready || modalOpen) return;
    if (mode === "speed") return speedFrame(f, now);
    const lvl = LV[idx], dt = Math.min(now - L.lastT, 150); L.lastT = now;
    if (L.locked || now - L.t0 < 450) return;                      // let the challenge appear first
    L.m += ((f.sc ? f.sc[lvl.pose] || 0 : 0) - L.m) * .35;
    let prog = 0;
    if (lvl.kind === "pose") { const r = poseHold(f, lvl.pose, lvl.hold, dt); prog = r.prog; if (r.done) win(r.acc); }
    else if (lvl.kind === "holdpinch") { const r = poseHold(f, "pinch", lvl.hold, dt); prog = r.prog; if (r.done) win(r.acc); }
    else if (lvl.kind === "click") {
      if (f.pose === "pinch") { L.pin = L.pin || { t: now, sum: 0, n: 0 }; L.pin.sum += f.sc.pinch; L.pin.n++; prog = .5; }
      else if (L.pin) { const d = now - L.pin.t, p = L.pin; L.pin = null; if (d >= 80 && d <= 900 && p.n >= 2) win(p.sum / p.n); else if (d > 900) say("A little quicker: tap and let go. Holding is a right click."); }
    } else if (lvl.kind === "stars" && L.obj) {
      const [px, py] = cam.toBox(f.l[8].x, f.l[8].y), W = cam.root.clientWidth, H2 = cam.root.clientHeight;
      const near = Math.hypot(px - L.obj.dataset.x / 100 * W, py - L.obj.dataset.y / 100 * H2) < Math.max(50, W * .085), okp = f.pose === "point" || (f.sc && f.sc.point > .4);
      L.dwell = clamp(L.dwell + (near && okp ? dt : -dt * 1.5), 0, 260); if (near && okp) { L.accSum += (f.sc.point || .8) * dt; L.accT += dt; }
      L.obj.firstChild.style.setProperty("--p", L.dwell / 260); prog = (L.n + L.dwell / 260) / lvl.n;
      if (L.dwell >= 260) popStar();
    } else if (lvl.kind === "did") {
      prog = lvl.id === "scroll" ? clamp(L.sum / .05, 0, 1) : f.pose === lvl.pose ? .5 : 0;
      if (lvl.id === "scroll" && L.obj) L.obj.firstChild.style.setProperty("--p", clamp(L.sum / .05, 0, 1));
    }
    setOrb(prog, L.m);
  }
  function popStar() {
    const r = L.obj.getBoundingClientRect(); fx.burst(r.left + r.width / 2, r.top + r.height / 2, 30, { emoji: ["⭐", "✨"] }); sfx.pop(); L.n++;
    const lvl = LV[idx]; if (L.n >= lvl.n) { L.obj.classList.add("hit"); win(L.accT ? L.accSum / L.accT : .9); } else { sfx.chime(L.n); spawnStar(); }
  }
  function onScroll(m) { if (mode !== "speed" && ready && LV[idx].id === "scroll" && !L.locked) L.sum += Math.abs(m.dy); }
  function onDid(name) {
    if (!ready || mode === "speed" || L.locked || modalOpen) return;
    const lvl = LV[idx]; if (lvl.kind !== "did" || lvl.did !== name || performance.now() - L.t0 < 450) return;
    let straight = 1;
    if (lvl.dir && MH.length > 2) {                                // how straight was the flick? 100% = perfectly along the line
      const a = MH[0], b = MH[MH.length - 1], dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1;
      straight = lvl.dir === "left" || lvl.dir === "right" ? Math.abs(dx) / d : Math.abs(dy) / d;
    }
    win(clamp(avg(lvl.pose, 800), 0, 1) * (.86 + .14 * straight));
  }
  window.SH_LOCAL = m => { if (m.kind === "frame") onFrame(m); else if (m.kind === "pscroll") onScroll(m); else if (m.kind === "did") onDid(m.name); };

  /* ---------- winning ---------- */
  function clearResult() { const r = cam.root && cam.root.querySelector(".rcard"); if (r) r.remove(); }
  function showResult(pct, pts, streak, quick) {
    clearResult(); if (!cam.root) return;
    const word = pct >= 95 ? "Perfect!" : pct >= 85 ? "Great!" : "Nice!", d = document.createElement("div"); d.className = "rcard";
    d.innerHTML = quick ? `<div><div class="ok">+${pts}</div><div class="acc">${pct}% accuracy</div></div>`
      : `<div><div class="ok">✔ ${word}</div><div class="acc">${pct}% Accuracy</div><div class="st stars">${starsHTML(stars(pct))}</div><div class="pts">+${pts} pts${streak > 1 ? ` · 🔥 ×${streak}` : ""}</div></div>`;
    cam.root.appendChild(d); setTimeout(() => d.remove(), quick ? 650 : 1800);
  }
  function win(acc) {
    if (L.locked) return; L.locked = true;
    const lvl = LV[idx], pct = Math.round(clamp(acc, .5, 1) * 100), t = performance.now() - L.t0;
    run.streak++; run.bestStreak = Math.max(run.bestStreak, run.streak); run.wins++; run.accSum += pct;
    const pts = 100 + Math.round(Math.max(0, pct - 60) * 2) + Math.round(clamp((8000 - t) / 8000, 0, 1) * 50) + Math.min(run.streak - 1, 8) * 10; run.score += pts;
    const old = PG.best[lvl.id]; if (!old || pct > old.acc) PG.best[lvl.id] = { acc: pct, stars: stars(pct) }; savePG();
    sfx.chime(Math.min(run.streak - 1, 5)); setOrb(1, 1); $("orb").classList.add("win"); setTimeout(() => $("orb").classList.remove("win"), 650);
    const r = cam.root.getBoundingClientRect(); fx.burst(r.left + r.width / 2, r.top + r.height / 2, 70, { speed: 12, emoji: ["⭐", "✨", "🎉"] });
    showResult(pct, pts, run.streak); say(pick(["That was smooth!", "You make it look easy!", "Nailed it, nice and clean.", "Yes! That's exactly right."]) + (pct >= 95 ? " Pro level." : ""));
    renderHeader(); renderMap();
    if (mode === "journey") winTimer = setTimeout(() => { if (!modalOpen && mode === "journey") loadLevel(idx + 1, false); }, 1900);
  }
  function skip() {
    if (mode === "speed") { SP.combo = 0; return nextTarget(); }
    run.streak = 0; run.skips++; renderHeader(); sfx.tick(); loadLevel(mode === "free" ? (idx + 1) % LV.length : idx + 1, false);
  }
  function complete() {
    const n = run.wins, avgAcc = n ? Math.round(run.accSum / n) : 0, newBest = run.score > (PG.high.journey || 0);
    if (newBest) PG.high.journey = run.score; PG.plays++; savePG();
    const badges = []; if (avgAcc >= 95) badges.push("🎯 Sharpshooter"); if (run.bestStreak >= 8) badges.push("🔥 On fire"); if (!run.skips) badges.push("💎 Flawless"); if (n >= LV.length) badges.push("🏆 Completionist");
    openModal({ icon: "🏆", title: "Journey complete!", sub: newBest ? "A brand-new personal best. You really know your gestures now." : "Every gesture in your toolbox. You're ready for the real web.",
      stats: [[run.score, "points"], [avgAcc + "%", "accuracy"], [run.bestStreak, "best streak"]], badges, again: "Play again", other: "Try Speed round ⚡", otherMode: "speed" });
  }

  /* ---------- speed round ---------- */
  function startSpeed() {
    clearInterval(SP.timer); Object.assign(SP, { on: false, remain: 60, score: 0, combo: 0, wins: 0, accSum: 0, counting: true, best: PG.high.speed || 0 }); $("sp-best").textContent = SP.best;
    resetL(); renderHeader(); $("ch-eyebrow").textContent = "⚡ Speed round · 60 seconds"; $("ch-say").innerHTML = "Get <span class='big'>ready</span>"; $("ch-hint").textContent = "Show me gestures as fast as you can. Chains build a combo.";
    $("orb-em").textContent = "⚡"; setOrb(0, 0); say("Fast and clean wins. Here we go!");
    let n = 3; const tick = () => {
      if (mode !== "speed") return; if (n > 0) { cam.veil(`<div class="count">${n}</div>`); sfx.tick(); n--; setTimeout(tick, 780); }
      else { cam.veil(""); sfx.go(); SP.counting = false; SP.on = true; SP.t0 = performance.now(); nextTarget(); SP.timer = setInterval(speedTick, 100); }
    }; if (ready) tick(); else SP.counting = false;
  }
  function nextTarget() {
    const prev = SP.target; let t; do { t = pick(SPEEDPOOL); } while (prev && t.id === prev.id && SPEEDPOOL.length > 1);
    SP.target = { ...t, hold: 450 }; resetL(); L.t0 = performance.now() - 200;
    $("ch-say").innerHTML = `Make a <span class="big">${t.e}</span>`; $("ch-hint").textContent = SP.combo > 1 ? `Combo ×${SP.combo}! Keep it going.` : t.hint; $("orb-em").textContent = t.e; setOrb(0, 0); speedHeader();
  }
  function speedHeader() { $("ch-eyebrow").textContent = `⚡ ${Math.max(0, Math.ceil(SP.remain))}s · ${SP.score} pts`; renderHeader(); }
  function speedTick() { SP.remain = 60 - (performance.now() - SP.t0) / 1000; speedHeader(); if (SP.remain <= 0) endSpeed(); }
  function speedFrame(f, now) {
    if (!SP.on || !SP.target || L.locked) return; const dt = Math.min(now - L.lastT, 150); L.lastT = now; if (now - L.t0 < 250) return;
    L.m += ((f.sc ? f.sc[SP.target.pose] || 0 : 0) - L.m) * .4; const r = poseHold(f, SP.target.pose, 450, dt); setOrb(r.prog, L.m);
    if (r.done) {
      L.locked = true; const pct = Math.round(clamp(r.acc, .5, 1) * 100); SP.combo++; SP.wins++; SP.accSum += pct;
      const pts = 60 + Math.round(Math.max(0, pct - 60)) + Math.min(SP.combo - 1, 10) * 12 + Math.round(clamp((2500 - (now - L.t0)) / 2500, 0, 1) * 40); SP.score += pts;
      sfx.chime(Math.min(SP.combo - 1, 5)); showResult(pct, pts, SP.combo, true); const rr = cam.root.getBoundingClientRect(); fx.burst(rr.left + rr.width / 2, rr.top + rr.height / 2, 28, { speed: 9 });
      winTimer = setTimeout(() => { if (SP.on) nextTarget(); }, 420);
    }
  }
  function endSpeed() {
    clearInterval(SP.timer); SP.on = false; const n = SP.wins, a = n ? Math.round(SP.accSum / n) : 0, newBest = SP.score > (PG.high.speed || 0);
    if (newBest) PG.high.speed = SP.score; PG.plays++; savePG(); $("sp-best").textContent = PG.high.speed || 0; sfx.fanfare();
    const badges = []; if (n >= 12) badges.push("⚡ Lightning"); if (a >= 95 && n >= 5) badges.push("🎯 Sharpshooter"); if (SP.combo >= 8) badges.push("🔥 Combo master");
    openModal({ icon: "⚡", title: newBest ? "New high score!" : "Time's up!", sub: newBest ? "You just beat your best. Fast hands!" : `Your best is ${PG.high.speed}. Want another go?`,
      stats: [[SP.score, "points"], [n, "gestures"], [a ? a + "%" : "–", "accuracy"]], badges, again: "Play again", other: "Back to Journey 🗺️", otherMode: "journey" });
  }

  /* ---------- modal ---------- */
  let modalCfg = null;
  function openModal(c) {
    modalCfg = c; modalOpen = true; $("m-icon").textContent = c.icon; $("m-title").textContent = c.title; $("m-sub").textContent = c.sub;
    $("m-stats").innerHTML = c.stats.map(([v, l]) => `<div class="stat"><b>${v}</b><span>${l}</span></div>`).join(""); $("m-badges").innerHTML = c.badges.map((b, i) => `<span class="badge2" style="animation-delay:${.3 + i * .12}s">${b}</span>`).join("");
    $("m-again").textContent = c.again; $("m-other").textContent = c.other; $("modal").hidden = false; sfx.fanfare(); fx.rain(3200, { emoji: ["⭐", "✨", "🎉"] }); $("m-again").focus();
  }
  function closeModal() { modalOpen = false; $("modal").hidden = true; }
  $("m-again").onclick = () => { closeModal(); setMode(mode, true); };
  $("m-other").onclick = () => { const m = modalCfg && modalCfg.otherMode; closeModal(); setMode(m || "journey", true); };

  /* ---------- modes, hints, buttons ---------- */
  function setMode(m, force) {
    if (m === mode && !force) return; clearInterval(SP.timer); SP.on = false; SP.counting = false; mode = m; document.body.dataset.mode = m;
    document.querySelectorAll(".tab").forEach(t => { t.classList.toggle("on", t.dataset.mode === m); t.setAttribute("aria-selected", t.dataset.mode === m); });
    Object.assign(run, { score: 0, streak: 0, bestStreak: 0, wins: 0, accSum: 0, skips: 0 }); renderHeader(); cam.veil(""); closeModal();
    if (m === "speed") { $("sp-best").textContent = PG.high.speed || 0; startSpeed(); } else loadLevel(m === "free" ? idx : 0, true);
  }
  document.querySelectorAll(".tab").forEach(t => { t.onclick = () => { sfx.init(); setMode(t.dataset.mode); }; });
  function showMini() { const l = cur(); if (!l) return; const d = $("minidemo"); d.dataset.a = l.demo; d.innerHTML = demoHTML(l.demo, l.e); d.hidden = false; L.hintShown = true; }
  function hideMini() { $("minidemo").hidden = true; }
  $("hintbtn").onclick = () => { sfx.init(); $("minidemo").hidden ? showMini() : hideMini(); };
  $("skipbtn").onclick = () => { sfx.init(); skip(); };
  $("mute").onclick = () => { sfx.init(); sfx.on = !sfx.on; $("mute").textContent = sfx.on ? "🔊" : "🔇"; store.set({ sound: sfx.on }); if (sfx.on) sfx.tick(); };
  addEventListener("keydown", e => { if (e.key === "Escape" && modalOpen) closeModal(); if (modalOpen) return; if (e.key === "ArrowRight") skip(); if (e.key.toLowerCase() === "h") $("hintbtn").click(); });

  /* ---------- live coaching: what exactly is wrong with my hand? ---------- */
  function coachTick() {
    if (!ready || modalOpen || L.locked) return; const lvl = cur(); if (!lvl) return;
    const tipEl = $("livetip-t"), box = $("livetip"); let t = "", good = false;
    if (!handOn) t = "Show me your hand 👋";
    else if (L.m >= .9) { t = lvl.kind === "did" ? `Pose locked ✓ now ${lvl.id === "scroll" ? "slide" : "flick " + lvl.dir}!` : "Perfect, hold it… 🎯"; good = true; }
    else { const fix = last ? diagnose(lvl.pose, last.fl, last.raw) : ""; t = fix || (L.m > .6 ? "Almost there…" : lvl.kind === "stars" ? "Point at the ⭐" : "Match the emoji with your hand"); }
    tipEl.textContent = t; box.classList.toggle("good", good);
    if (handOn && !L.hintShown && performance.now() - L.t0 > 9000 && mode !== "speed") { showMini(); say("Here's a quick demo. Copy the hand!"); }
  }
  setInterval(coachTick, 450);
  function syncVeil() {
    if (!ready) return;
    if (handOn) cam.veil(""); else if (performance.now() - lostAt > 700 || !last) cam.veil(`<div><div class="wave">👋</div><p>Show me your hand</p><small>Hold it up to the camera</small></div>`);
  }
  setInterval(syncVeil, 400);

  /* ---------- camera ---------- */
  const setState = (kind, text) => { $("enable-state").innerHTML = kind === "spin" ? `<i class="spin"></i><span>${text}</span>` : `<span>${text}</span>`; };
  async function enable() {
    sfx.init(); $("deny").hidden = true; $("enable-btn").disabled = true; setState("spin", "Waiting for your OK… look near the address bar ↖");
    try { const s = await navigator.mediaDevices.getUserMedia({ video: true }); s.getTracks().forEach(t => t.stop()); } catch (e) { return denied(e); }
    setState("spin", "Warming up my hand-eyes…"); $("start").click();
  }
  function denied(e) {
    $("enable-btn").disabled = false; $("enable-btn").textContent = "Try again"; setState("", ""); const n = (e && e.name) || "";
    $("deny").innerHTML = /NotAllowed|Security/.test(n) ? `<b>The camera is blocked.</b><ol><li>Click the camera icon at the right end of the address bar.</li><li>Choose <b>Allow</b>, then press <b>Try again</b>.</li></ol>`
      : /NotFound|Overconstrained/.test(n) ? `<b>I can't find a camera.</b> Plug one in and press <b>Try again</b>.`
      : /NotReadable|Abort/.test(n) ? `<b>Another app is using your camera.</b> Close it, then press <b>Try again</b>.`
      : `<b>I couldn't start my hand-tracking brain.</b> Run <code>node setup.mjs</code> once in the extension folder, then reload.<br><small>${(e && e.message) || n}</small>`;
    $("deny").hidden = false;
  }
  $("enable-btn").onclick = enable; window.SH_ERROR = denied;
  window.SH_READY = () => { cam.mount($("stage-cam")); cam.attach(); cam.live(false); ready = true; $("enable").hidden = true; sfx.chime(2); syncVeil(); setMode(mode, true); };

  /* ---------- go ---------- */
  (async () => {
    PG = { ...PG, ...(await store.get("pg", {})) }; PG.best = PG.best || {}; PG.high = PG.high || { journey: 0, speed: 0 };
    sfx.on = await store.get("sound", true); $("mute").textContent = sfx.on ? "🔊" : "🔇";
    cam.mount($("stage-cam")); renderMap(); loadLevel(0, true); renderHeader();
    const q = new URLSearchParams(location.search).get("mode"); if (["free", "speed"].includes(q)) { mode = q; document.body.dataset.mode = q; }
    if (navigator.permissions && navigator.permissions.query) navigator.permissions.query({ name: "camera" }).then(p => { if (p.state === "granted") { setState("spin", "Warming up my hand-eyes…"); $("enable-btn").disabled = true; $("start").click(); } }).catch(() => {});
  })();
})();

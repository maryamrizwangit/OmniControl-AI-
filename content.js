// Runs in every page. The tracker window only sends raw hand data; all behaviour lives here.
(() => {
  if (window.__steadyhand) return; window.__steadyhand = true;
  const SEL = 'a[href],button,input,select,textarea,summary,[role="button"],[role="link"],[onclick],[tabindex]:not([tabindex="-1"])';
  const DEF = { x0: .06, x1: .94, y0: .12, y1: .88, minCut: .7, snap: 30 };
  let S = { ...DEF, fitOn: true, dwell: false, dwellMs: 1200 };
  const eff = () => S.fitOn ? S : { ...S, ...DEF };
  // Reach follows distance: the further your hand is, the less it moves in the picture, so the usable range shrinks with its apparent size.
  let hsE = 0;
  const seeHand = h => { if (h) hsE = hsE ? hsE + (h - hsE) * .05 : h; };
  function range() {
    const E = eff(), sc = hsE ? clamp(hsE / (S.hs0 || .14), .3, 1) : 1;
    const cx = (E.x0 + E.x1) / 2, cy = (E.y0 + E.y1) / 2, hx = (E.x1 - E.x0) / 2 * sc, hy = (E.y1 - E.y0) / 2 * sc;
    return { x0: cx - hx, x1: cx + hx, y0: cy - hy, y1: cy + hy, minCut: E.minCut, snap: E.snap };
  }
  let LRN = {}, TIPS = {};                       // gestures the person has already done, and how often each tip was shown
  const load = () => chrome.storage.local.get(null).then(v => { S = { ...DEF, fitOn: true, dwell: false, dwellMs: 1200, ...v }; LRN = S.learned || {}; TIPS = S.tips || {}; if (typeof dotSize === "function") dotSize(curSize, true); });
  load(); chrome.storage.onChanged.addListener(load);
  addEventListener("scroll", () => { tTs = 0; }, { capture: true, passive: true });   // targets move when the page scrolls

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const beepMsg = t => chrome.runtime.sendMessage({ kind: "beep", t }).catch(() => {});
  const mean = a => a.reduce((p, c) => p + c, 0) / a.length;
  const FLAT = "rgba(255,255,255,.07)", FREE = 30, TARGET = 42, PRESS = 18;
  const EASE = "cubic-bezier(.2,.8,.2,1)";
  const cur = document.createElement("div");            // the ring
  cur.style.cssText = `position:fixed;left:0;top:0;width:${FREE}px;height:${FREE}px;margin:${-FREE / 2}px 0 0 ${-FREE / 2}px;border-radius:50%;border:2px solid rgba(255,255,255,.95);box-shadow:0 0 0 1px rgba(109,40,217,.5),0 6px 20px rgba(109,40,217,.45),inset 0 0 10px rgba(255,255,255,.22);transition:width .16s ${EASE},height .16s ${EASE},margin .16s ${EASE},border-color .16s,opacity .2s;background:${FLAT};pointer-events:none;z-index:2147483647;display:none;box-sizing:border-box;will-change:transform`;
  const core = document.createElement("div");           // the dot in its middle
  core.style.cssText = "position:absolute;left:50%;top:50%;width:7px;height:7px;margin:-3.5px 0 0 -3.5px;border-radius:50%;background:#fff;box-shadow:0 0 8px #fff,0 0 2px rgba(109,40,217,.8)";
  cur.appendChild(core);
  const aura = document.createElement("div");           // soft glow that trails behind, so the cursor feels like it floats
  aura.style.cssText = "position:fixed;left:0;top:0;width:78px;height:78px;margin:-39px 0 0 -39px;border-radius:50%;background:radial-gradient(circle,rgba(139,92,246,.36),rgba(45,212,191,.13) 55%,transparent 72%);pointer-events:none;z-index:2147483646;display:none;will-change:transform;transition:opacity .2s";
  document.documentElement.append(aura, cur);
  const hl = document.createElement("div");             // glow around the button the cursor is locked onto
  hl.style.cssText = "position:fixed;pointer-events:none;z-index:2147483646;border:2.5px solid rgba(45,212,191,.92);border-radius:10px;box-shadow:0 0 22px rgba(45,212,191,.45),inset 0 0 12px rgba(45,212,191,.15);transition:all .14s;display:none;box-sizing:border-box";
  document.documentElement.appendChild(hl);
  const ring = p => cur.style.background = p > 0 ? `conic-gradient(#ff7a33 ${Math.min(p, 1) * 360}deg, ${FLAT} 0)` : FLAT;
  const curHidden = () => cur.style.display === "none";
  const curShow = () => { cur.style.display = aura.style.display = "block"; };
  const curHide = () => { cur.style.display = aura.style.display = "none"; };
  const curOpacity = v => { cur.style.opacity = v; aura.style.opacity = v; };
  let curSize = FREE;
  const dotSize = (n, force) => {                                // ring size doubles as the cursor's state: free / on a target / pressing
    if (n === curSize && !force) return; curSize = n; const w = n * (S.big ? 1.7 : 1);
    cur.style.width = cur.style.height = w + "px"; cur.style.margin = `${-w / 2}px 0 0 ${-w / 2}px`;
    cur.style.borderColor = n === TARGET ? "#2dd4bf" : n === PRESS ? "#ff7a33" : "rgba(255,255,255,.95)";
  };

  let x = innerWidth / 2, y = innerHeight / 2, ax = .5, ay = .5;
  let snapped = null, locked = null, lastEl = null, targets = [], tTs = 0, fitSink = null, busy = false;
  let dwellEl = null, dwellStart = 0, dwellDone = false;
  const under = () => document.elementFromPoint(x, y);
  // The camera delivers ~20-30 frames/s; this draws the cursor at screen refresh rate so it glides instead of stepping.
  let dX = x, dY = y, goalX = x, goalY = y, aX = x, aY = y, lastF = performance.now();
  (function frame(t) {
    const dt = Math.max(t - lastF, 1); lastF = t;
    const k = 1 - Math.exp(-dt / 22), pX = dX, pY = dY;
    dX += (goalX - dX) * k; dY += (goalY - dY) * k;
    if (cur.style.display !== "none") {
      const sp = Math.hypot(dX - pX, dY - pY) / dt, ka = 1 - Math.exp(-dt / 90);   // px per ms drives the glow
      aX += (dX - aX) * ka; aY += (dY - aY) * ka;
      cur.style.transform = `translate(${dX}px,${dY}px)`;
      aura.style.transform = `translate(${aX}px,${aY}px) scale(${1 + Math.min(sp * .5, .7)})`;
    }
    requestAnimationFrame(frame);
  })(performance.now());

  // --- magnetic targets ---
  function refreshTargets(force) {
    const n = performance.now(); if (!force && n - tTs < 400) return; tTs = n;
    targets = [...document.querySelectorAll(SEL)].filter(el => {
      const r = el.getBoundingClientRect();
      return r.width > 6 && r.height > 6 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth;
    }).slice(0, 400);
  }
  function dist(px, py, r) { return Math.hypot(Math.max(r.left - px, 0, px - r.right), Math.max(r.top - py, 0, py - r.bottom)); }
  function pickTarget(px, py, R) {
    if (!R) { locked = null; return null; }
    if (locked && document.contains(locked) && dist(px, py, locked.getBoundingClientRect()) < R * 1.4) return locked;
    refreshTargets();
    let best = null, bd = R;
    for (const el of targets) { const d = dist(px, py, el.getBoundingClientRect()); if (d < bd) { bd = d; best = el; } }
    return (locked = best);
  }

  // --- dwell click ---
  function dwell(el) {
    if (!S.dwell) { ring(0); dwellEl = null; return; }
    const t = el === host ? pillButton() : el && el.closest ? el.closest(SEL) : null;
    if (t !== dwellEl) { dwellEl = t; dwellStart = performance.now(); dwellDone = false; }
    if (t && !dwellDone) {
      const p = (performance.now() - dwellStart) / S.dwellMs; ring(p);
      if (p >= 1) { dwellDone = true; click(t); ring(0); }
    } else ring(0);
  }

  function scroller(el) {
    while (el && el !== document.body && el !== document.documentElement) {
      const s = getComputedStyle(el);
      if ((/(auto|scroll)/.test(s.overflowY) && el.scrollHeight > el.clientHeight + 1) || (/(auto|scroll)/.test(s.overflowX) && el.scrollWidth > el.clientWidth + 1)) return el;
      el = el.parentElement;
    }
    return null;
  }
  const scrollDy = (dy, smooth) => {             // an inner box that is already at its end hands the scroll to the page
    const s = scroller(under()), can = s && (dy < 0 ? s.scrollTop > 0 : s.scrollTop + s.clientHeight < s.scrollHeight - 1);
    (can ? s : window).scrollBy({ top: dy, behavior: smooth ? "smooth" : "auto" });
  };
  let lastMove = 0;
  function hover() {
    const el = under(), n = performance.now(); if (!el) return;
    const o = { bubbles: true, clientX: x, clientY: y, view: window, pointerType: "mouse", isPrimary: true };
    if (el !== lastEl) {
      lastEl = el;
      ["pointerover", "pointerenter", "pointermove"].forEach(t => el.dispatchEvent(new PointerEvent(t, o)));
      ["mouseover", "mouseenter", "mousemove"].forEach(t => el.dispatchEvent(new MouseEvent(t, o)));
    } else if (n - lastMove > 80) { lastMove = n; el.dispatchEvent(new PointerEvent("pointermove", o)); el.dispatchEvent(new MouseEvent("mousemove", o)); }
  }
  const pillButton = () => { const b = sh.elementFromPoint(x, y); return b && b.closest("button"); };   // our own pill works by gesture too
  function click(el) {
    el = el || snapped || under(); if (!el) return;
    if (el === host) { const b = pillButton(); if (b) { beepMsg("click"); b.click(); } return; }
    beepMsg("click");
    const rp = document.createElement("div");   // tap ripple
    rp.style.cssText = `position:fixed;left:${x}px;top:${y}px;width:20px;height:20px;margin:-10px 0 0 -10px;border-radius:50%;background:rgba(139,92,246,.5);pointer-events:none;z-index:2147483647;transition:transform .45s ${EASE},opacity .45s`;
    document.documentElement.appendChild(rp); requestAnimationFrame(() => { rp.style.transform = "scale(3.2)"; rp.style.opacity = "0"; }); setTimeout(() => rp.remove(), 500);
    cur.style.background = "rgba(255,201,51,.9)"; setTimeout(() => ring(0), 200);
    if (LS.active) return;                       // lesson: practise safely, nothing on the page is touched
    const o = { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, view: window, button: 0, pointerType: "mouse", isPrimary: true };
    [["pointerdown", 1], ["mousedown", 1], ["pointerup", 0], ["mouseup", 0], ["click", 0]].forEach(([t, b]) => {
      const e = { ...o, buttons: b };
      el.dispatchEvent(t.startsWith("pointer") ? new PointerEvent(t, e) : new MouseEvent(t, e));
    });
    if (el.focus) el.focus({ preventScroll: true });
  }

  // --- raw hand frame -> cursor. Pinch = finger touching a screen: quick pinch = tap, pinch + move = drag-scroll with momentum ---
  class LP { f(v, a) { return this.y = this.y == null ? v : a * v + (1 - a) * this.y; } }
  class Euro {                                   // One Euro filter: smooth when still, responsive when moving
    constructor() { this.v = new LP(); this.d = new LP(); this.t = null; this.p = 0; }
    reset() { this.t = null; this.v.y = null; this.d.y = null; }
    al(c, dt) { return 1 / (1 + 1 / (2 * Math.PI * c) / dt); }
    f(v, t, mc, b) {
      if (this.t == null) { this.t = t; this.p = v; return this.v.f(v, 1); }
      const dt = Math.max((t - this.t) / 1000, 1 / 120); this.t = t;
      const ed = this.d.f((v - this.p) / dt, this.al(1, dt)); this.p = v;
      return this.v.f(v, this.al(mc + b * Math.abs(ed), dt));
    }
  }
  const fx = new Euro(), fy = new Euro();
  let pin = null, vx = 0, vy = 0, lastP = 0;
  const scrollBy2 = (dx, dy) => (scroller(under()) || window).scrollBy({ left: dx, top: dy, behavior: "auto" });
  // Scroll engine: hand movement is queued, drained smoothly every screen frame, then glides out with momentum.
  const SC = { el: null, px: 0, py: 0, vx: 0, vy: 0, rx: 0, ry: 0, on: false, run: false, last: 0 };
  const scTarget = () => (SC.el && document.contains(SC.el) ? SC.el : window);
  function scLoop(t) {
    const dt = clamp(t - SC.last, 1, 50); SC.last = t;
    let mx = 0, my = 0;
    if (SC.px || SC.py) {
      const k = 1 - Math.exp(-dt / 40); mx = SC.px * k; my = SC.py * k; SC.px -= mx; SC.py -= my;
      if (Math.abs(SC.px) < .2) SC.px = 0; if (Math.abs(SC.py) < .2) SC.py = 0;
    }
    if (SC.on) { SC.vx = clamp(.75 * SC.vx + .25 * mx / dt, -3.5, 3.5); SC.vy = clamp(.75 * SC.vy + .25 * my / dt, -3.5, 3.5); }
    else { const d = Math.exp(-dt / 320); SC.vx *= d; SC.vy *= d; mx += SC.vx * dt; my += SC.vy * dt; }
    SC.rx += mx; SC.ry += my; const ix = Math.trunc(SC.rx), iy = Math.trunc(SC.ry); SC.rx -= ix; SC.ry -= iy;
    if (ix || iy) scTarget().scrollBy({ left: ix, top: iy, behavior: "auto" });
    if (SC.on || SC.px || SC.py || Math.abs(SC.vx) > .012 || Math.abs(SC.vy) > .012) requestAnimationFrame(scLoop); else SC.run = false;
  }
  function scrollFeed(dx, dy) {
    if (!SC.on) { SC.on = true; SC.el = scroller(under()); SC.vx = SC.vy = 0; curOpacity(".35"); }   // scroller is locked for the whole gesture
    SC.px += dx; SC.py += dy;
    if (!SC.run) { SC.run = true; SC.last = performance.now(); requestAnimationFrame(scLoop); }
  }
  const scrollEnd = () => { SC.on = false; };
  let lastTap = { el: null, t: 0 };
  function rightClick(el) {
    const first = !LRN.rightclick;
    if (!LS.active) {
      const o = { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 2, buttons: 2, view: window };
      ["pointerdown", "mousedown", "contextmenu", "pointerup", "mouseup"].forEach(t =>
        el.dispatchEvent(t.startsWith("pointer") ? new PointerEvent(t, o) : new MouseEvent(t, o)));
    }
    toast("Right click"); beepMsg("right");
    did("rightclick", first && !LS.active);      // the first time, explain instead of cheering
    if (first && !LS.active) showCard("rightclick", "That was a right-click: you held the pinch for a second. For a normal click, tap and let go.", { ttl: 6500 });
  }
  const posHist = [];                            // recent aim points: a pinch clicks where you aimed BEFORE the fingers closed
  let lastRawT = 0, lastMode = "", TRAVEL = 0;

  // ---- Air Cursor: a trackpad in the air ----
  // Your hand does not point at the screen, it slides the cursor like a finger on a trackpad:
  // relative motion, measured in hand-sizes (so distance does not matter), with pointer acceleration
  // (precise when slow, far-reaching when fast), a tremor filter, and clutching (stop pointing = lift your finger).
  const A = { x: innerWidth / 2, y: innerHeight / 2, px: 0, py: 0, t: 0, fresh: true };
  const smooth01 = v => { v = clamp(v, 0, 1); return v * v * (3 - 2 * v); };
  function airMove(vx, vy, ft, hs) {
    if (A.fresh) { A.fresh = false; A.px = vx; A.py = vy; A.t = ft; return; }     // the hand just landed on the pad: anchor, don't move
    const dt = Math.max((ft - A.t) / 1000, 1 / 120); A.t = ft;
    const hp = Math.max(hs, .03) * innerWidth;                                       // one hand-size, in the same units as vx / vy
    const hx = (vx - A.px) / hp, hy = (vy - A.py) / hp; A.px = vx; A.py = vy;
    const speed = Math.hypot(hx, hy) / dt;                                           // hand-sizes per second
    const stv = S.steady || 0, still = smooth01((speed - (.015 + .05 * stv)) / .045);                                   // tremor-level motion fades to nothing: no drift
    const ref = Math.hypot(innerWidth, innerHeight) * .85;
    const gain = (.12 + .33 * smooth01((speed - .15) / 2.3)) * (S.airSpeed || 1) * (1 - .3 * stv) * ref;   // pointer acceleration curve
    A.x = clamp(A.x + hx * gain * still, 0, innerWidth - 1); A.y = clamp(A.y + hy * gain * still, 0, innerHeight - 1);
  }

  function endPinch() {                          // pinch released: tap = click, two quick taps = double click
    const p = pin; pin = null; dotSize(FREE); ring(0);
    if (!p || p.cancel || p.done || !p.el) return;
    const now = performance.now(); if (now - p.t < 50) return;   // a one-frame flicker is not a tap
    click(p.el); did("click");
    if (lastTap.el === p.el && now - lastTap.t < 450) {
      if (!LS.active) p.el.dispatchEvent(new MouseEvent("dblclick", { bubbles: true, cancelable: true, clientX: x, clientY: y, detail: 2, view: window }));
      lastTap = { el: null, t: 0 }; beepMsg("dbl"); did("dblclick");
    } else lastTap = { el: p.el, t: now };
  }
  function pinchHold(px, py, now, lim) {
    if (!pin) {
      let ent = null; for (const h of posHist) if (h.t <= now - 140) ent = h;
      ent = ent || posHist[0];
      pin = { t: now, x: px, y: py, el: null, cancel: false, done: false };
      if (ent) { x = ent.x; y = ent.y; goalX = x; goalY = y; snapped = ent.el; pin.el = ent.el || document.elementFromPoint(x, y); }
      else pin.el = snapped || under();
      A.x = x; A.y = y;                          // the Air Cursor carries on from the click point
      dotSize(PRESS);
    }
    if (pin.done || pin.cancel) return;
    const held = now - pin.t;
    if (held < 160) { pin.x = px; pin.y = py; return; }          // fingers still closing: keep re-anchoring
    if (Math.hypot(px - pin.x, py - pin.y) > lim) { pin.cancel = true; ring(0); say("pinch-still", "click", "Keep your hand still while you pinch, then let go.", { max: 3, gap: 4000 }); return; }   // hand wandered: not a click
    if (held > 350) ring(Math.min((held - 350) / 650, 1));       // ring fills up to the right click
    if (held >= 1000) { pin.done = true; ring(0); if (pin.el) rightClick(pin.el); }
  }
  function onRaw(m) {
    seeHand(m.hs); if (fitSink) fitSink(m.x, m.y, hsE);
    const E = range(), now = performance.now(), ft = m.t || now, air = S.air !== false || m.src === "face", gap = now - lastRawT, st = S.steady || 0;
    if (gap > 300) { fx.reset(); fy.reset(); posHist.length = 0; }   // back after a pause: start the filter fresh
    if (gap > 160 || m.mode !== lastMode) A.fresh = true;            // hand landed or pose changed: re-anchor, the cursor must never jump
    lastRawT = now; lastMode = m.mode;
    let px, py;
    if (air) { const ar = m.ar || 16 / 9; px = fx.f(m.x * innerWidth, ft, E.minCut * (1 - .7 * st), .03 * (1 - .6 * st)); py = fy.f(m.y / ar * innerWidth, ft, E.minCut * (1 - .7 * st), .03 * (1 - .6 * st)); }
    else {
      const nx = clamp((m.x - E.x0) / (E.x1 - E.x0), 0, 1), ny = clamp((m.y - E.y0) / (E.y1 - E.y0), 0, 1);
      px = fx.f(nx * innerWidth, ft, E.minCut * (1 - .7 * st), .03 * (1 - .6 * st)); py = fy.f(ny * innerHeight, ft, E.minCut * (1 - .7 * st), .03 * (1 - .6 * st));
    }
    if (m.mode === "pinch") { pinchHold(px, py, now, air ? clamp(.45 * hsE * innerWidth, 40, 130) : 90); return; }   // cursor stays where you aimed
    if (pin) endPinch();
    if (air) airMove(px, py, ft, hsE);
    const fxp = air ? A.x : px, fyp = air ? A.y : py, ox = x, oy = y;   // the free cursor, before the magnet
    let tx = fxp, ty = fyp;
    const snapR = E.snap * (1 + .8 * st), t = pickTarget(fxp, fyp, snapR); snapped = t;
    if (t) {
      const r = t.getBoundingClientRect(), d = dist(fxp, fyp, r), big = r.width * r.height > 90000;
      const w = big ? 0 : d === 0 ? .85 : Math.max(.55 * (1 - d / (snapR * 1.4)), 0);   // soft magnet: pulls, never teleports
      tx = fxp + (r.left + r.width / 2 - fxp) * w; ty = fyp + (r.top + r.height / 2 - fyp) * w;
      hl.style.display = "block"; hl.style.left = r.left - 4 + "px"; hl.style.top = r.top - 4 + "px"; hl.style.width = r.width + 8 + "px"; hl.style.height = r.height + 8 + "px";
    } else hl.style.display = "none";
    dotSize(t ? TARGET : FREE);
    x = clamp(tx, 0, innerWidth - 1); y = clamp(ty, 0, innerHeight - 1);
    const wasHid = curHidden(); curShow(); curOpacity(""); goalX = x; goalY = y;
    if (wasHid) { dX = aX = x; dY = aY = y; cur.style.transform = `translate(${x}px,${y}px)`; aura.style.transform = `translate(${x}px,${y}px)`; }
    else if ((!LRN.move || (LS.active && ORDER[LS.i] === "move")) && (TRAVEL += Math.hypot(x - ox, y - oy)) > 450) { TRAVEL = 0; did("move"); }
    posHist.push({ t: now, x, y, el: t }); while (posHist.length && now - posHist[0].t > 500) posHist.shift();
    hover(); dwell(t || under());
  }

  // --- page-level voice understanding: "click this picture", "click the second link", "search YouTube for lo-fi" ... ---
  const toastEl = document.createElement("div");
  toastEl.style.cssText = "position:fixed;left:50%;bottom:28px;transform:translateX(-50%);background:rgba(22,14,44,.9);color:#fff;font:600 15px system-ui,-apple-system,sans-serif;padding:10px 18px;border-radius:99px;z-index:2147483647;display:none;box-shadow:0 10px 30px rgba(14,6,38,.5);border:1px solid rgba(255,255,255,.1);backdrop-filter:blur(12px)";
  document.documentElement.appendChild(toastEl);
  let tt; const toast = s => { toastEl.textContent = s; toastEl.style.display = "block"; clearTimeout(tt); tt = setTimeout(() => toastEl.style.display = "none", 1800); };
  const SITES = { youtube: "https://www.youtube.com", google: "https://www.google.com", gmail: "https://mail.google.com", maps: "https://maps.google.com", amazon: "https://www.amazon.com", wikipedia: "https://www.wikipedia.org", facebook: "https://www.facebook.com", instagram: "https://www.instagram.com", twitter: "https://x.com", x: "https://x.com", reddit: "https://www.reddit.com", netflix: "https://www.netflix.com", linkedin: "https://www.linkedin.com", github: "https://github.com", whatsapp: "https://web.whatsapp.com", chatgpt: "https://chatgpt.com", drive: "https://drive.google.com", googledrive: "https://drive.google.com", docs: "https://docs.google.com", news: "https://news.google.com" };
  const SEARCH = { google: q => "https://www.google.com/search?q=" + q, youtube: q => "https://www.youtube.com/results?search_query=" + q, amazon: q => "https://www.amazon.com/s?k=" + q, wikipedia: q => "https://en.wikipedia.org/w/index.php?search=" + q, maps: q => "https://www.google.com/maps/search/" + q, images: q => "https://www.google.com/search?tbm=isch&q=" + q };
  const NUM = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
  const ORD = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10 };
  const toNum = s => { if (/^\d+$/.test(s)) return +s; let n = 0; for (const w of s.split(/[\s-]+/)) { if (!(w in NUM)) return null; n += NUM[w]; } return n || null; };
  const INP = 'input:not([type=checkbox]):not([type=radio]):not([type=submit]):not([type=button]):not([type=hidden]),textarea,[contenteditable=true],[role=textbox],[role=searchbox]';
  const BTN = 'button,[role=button],input[type=submit],input[type=button]', LNK = 'a[href]', IMG = 'img';
  const SELS = { link: LNK, website: LNK, site: LNK, page: LNK, result: LNK, button: BTN, picture: IMG, image: IMG, photo: IMG, thumbnail: IMG, video: 'video,a[href*="watch"]', box: INP, field: INP, input: INP, "search bar": INP, "search box": INP, "text box": INP, checkbox: 'input[type=checkbox],[role=checkbox]', menu: '[role=menuitem],nav a' };
  const TYPE_RE = Object.keys(SELS).sort((a, b) => b.length - a.length).join("|");
  const nav = url => chrome.runtime.sendMessage({ kind: "nav", url }).catch(() => {});
  const visible = el => { const r = el.getBoundingClientRect(); return r.width > 8 && r.height > 8 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth; };
  const listOf = sel => [...document.querySelectorAll(sel)].filter(visible).sort((a, b) => { const p = a.getBoundingClientRect(), q = b.getBoundingClientRect(); return Math.abs(p.top - q.top) > 20 ? p.top - q.top : p.left - q.left; });
  const clickable = el => el.closest('a[href],button,[role=button],input,select,summary,[onclick]') || el;
  const label = el => ((el.getAttribute("aria-label") || el.alt || el.title || el.innerText || el.value || el.placeholder || (el.closest("a") && el.closest("a").innerText) || "") + "").trim().toLowerCase().replace(/\s+/g, " ");
  const editable = el => el && (/^(INPUT|TEXTAREA)$/.test(el.tagName) || el.isContentEditable);
  function findByText(q, sel) {
    const pool = sel ? listOf(sel) : (refreshTargets(true), targets); let best = null, bs = 0;
    for (const el of pool) {
      const t = label(el); if (!t) continue;
      let sc = t === q ? 4 : t.startsWith(q) ? 3 : t.includes(q) ? 2 : q.split(" ").every(w => t.includes(w)) ? 1.5 : 0;
      if (sc) sc -= Math.min(t.length, 300) / 1000;
      if (sc > bs) { bs = sc; best = el; }
    }
    return best;
  }
  function act(el, what) {
    if (!el) { toast("Can't find “" + what + "”"); return; }
    const tg = clickable(el); tg.scrollIntoView({ block: "center", behavior: "smooth" });
    const old = tg.style.outline; tg.style.outline = "4px solid #ffd23f"; setTimeout(() => { tg.style.outline = old; }, 900);
    setTimeout(() => { const r = tg.getBoundingClientRect(); x = clamp(r.left + r.width / 2, 0, innerWidth - 1); y = clamp(r.top + r.height / 2, 0, innerHeight - 1); goalX = x; goalY = y; A.x = x; A.y = y; click(tg); }, 400);
    toast("Click: " + what);
  }
  let numMap = null, nbox = null, helpEl = null;
  const hideNums = () => { if (nbox) nbox.remove(); nbox = numMap = null; };
  function showNums() {
    hideNums(); refreshTargets(true); numMap = targets.slice(0, 99);
    nbox = document.createElement("div"); nbox.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:2147483644";
    numMap.forEach((el, i) => { const r = el.getBoundingClientRect(), b = document.createElement("span"); b.textContent = i + 1; b.style.cssText = `position:absolute;left:${r.left}px;top:${r.top}px;background:#ffd23f;color:#111;font:700 12px system-ui;padding:1px 5px;border-radius:6px;box-shadow:0 1px 4px #0006`; nbox.appendChild(b); });
    document.documentElement.appendChild(nbox); toast("Say “click” and a number");
  }
  const closeHelp = () => { if (helpEl) helpEl.remove(); helpEl = null; };
  function help() {
    closeHelp(); helpEl = document.createElement("div");
    helpEl.style.cssText = "position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);max-width:min(560px,92vw);max-height:80vh;overflow:auto;background:rgba(11,17,24,.97);color:#eef3f7;font:15px/1.6 system-ui;padding:20px 24px;border-radius:18px;z-index:2147483647;box-shadow:0 20px 60px #000a";
    helpEl.innerHTML = "<b style='font-size:18px'>15 gestures</b><br><b>Modes</b><br>say “hand / head / nose / voice / all mode”<br><b>Cursor</b><br>☝️ point = move · 🤏 pinch = click<br>🤏🤏 quick double pinch = double click · 🤏 hold 1 s = right click<br><b>Two fingers ✌️</b><br>move up / down = scroll · flick left = back · flick right = forward<br><b>Three fingers 🤟</b><br>flick left / right = previous / next tab<br>flick up = top of page · flick down = bottom<br><b>Thumb</b><br>👍 = zoom in · 👎 = zoom out (hold to repeat)<br><b>Hold</b><br>🤘 index + pinky 1 s = refresh · 🖐 open palm 1 s = pause / resume<br><br><b style='font-size:18px'>Say (works on every page)</b><br>“click Sign in” · “click the second link” · “show numbers”, then “click 7”<br>“open YouTube” · “search for cheap flights” · “type hello” · “press enter”<br>“new tab / close tab / tab 2 / reopen tab” · “go back / refresh / zoom in” · “full screen” · “bookmark this page”<br>“open history” · “who is …” · “weather in …” · “play …” · “sleep” · “wake up”<br><br><b style='font-size:18px'>Ask Steady</b><br>“how do I scroll?” · “what can I do?” · “teach me” (guided lesson)<br>“cursor faster” / “cursor slower” · “tips off” / “tips on”<br>“practice” opens the Gesture Playground<br><br><i>Say “close help” to hide this.</i>";
    document.documentElement.appendChild(helpEl); setTimeout(closeHelp, 30000);
  }
  function pressKey(k) {
    const el = document.activeElement || document.body, K = { enter: 13, tab: 9, escape: 27, space: 32, left: 37, up: 38, right: 39, down: 40, backspace: 8 }[k];
    if (!K) return false;
    const key = { enter: "Enter", tab: "Tab", escape: "Escape", space: " ", left: "ArrowLeft", up: "ArrowUp", right: "ArrowRight", down: "ArrowDown", backspace: "Backspace" }[k];
    ["keydown", "keypress", "keyup"].forEach(e => el.dispatchEvent(new KeyboardEvent(e, { key, keyCode: K, which: K, bubbles: true })));
    if (k === "enter" && el.form && el.form.requestSubmit) el.form.requestSubmit();
    return true;
  }
  function clickCmd(q0, fb) {
    let q = q0.replace(/^(the|a|an)\s+/, "").replace(/\s+(please|now)$/, ""), m;
    if (/^(this|that|it|here)\b/.test(q)) return act(snapped || under(), "this");                     // “click this picture”, “open that website”
    let n = toNum(q.replace(/^(number|no)\s+/, ""));
    if (numMap) n = n || { to: 2, too: 2, for: 4, won: 1, ate: 8 }[q];
    if (n) { if (numMap && numMap[n - 1]) { const el = numMap[n - 1]; hideNums(); return act(el, "#" + n); } return toast("Say “show numbers” first"); }
    if ((m = q.match(new RegExp("^(first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|last)\\s*(" + TYPE_RE + ")?s?$")))) {   // “click the second link”
      const list = listOf(SELS[m[2] || "link"]), el = m[1] === "last" ? list[list.length - 1] : list[ORD[m[1]] - 1];
      return act(el, m[1] + " " + (m[2] || "link"));
    }
    if ((m = q.match(new RegExp("^(" + TYPE_RE + ")s?\\s*(?:of|with|called|named|for|that says|saying)?\\s*(.*)$"))) && m[2]) return act(findByText(m[2], SELS[m[1]]), m[2]);
    if ((m = q.match(new RegExp("^(.+?)\\s+(" + TYPE_RE + ")$")))) { const el = findByText(m[1], SELS[m[2]]); if (el) return act(el, m[1]); q = m[1]; }
    const alts = [q, q.replace(/^log ?in$/, "sign in"), q.replace(/^sign ?in$/, "log in"), q.replace(/^cart$/, "basket")];
    for (const a of alts) { const el = findByText(a); if (el) return act(el, q); }
    if (fb) { toast("Opening " + q); return nav(fb); }          // not on this page: it is a website
    act(null, q);
  }
  function voice(raw, fb) {
    const t = raw.toLowerCase().replace(/[.,!?]/g, "").replace(/^(please|can you|could you|would you|hey|okay|ok)\s+/, "").trim(); let m;
    if (assistantVoice(raw, t)) return;
    const v = [...document.querySelectorAll("video")].find(e => e.readyState > 0) || document.querySelector("video");
    if ((m = raw.match(/^(?:type|write|dictate)\s+(.+)/i))) {
      let el = document.activeElement; if (!editable(el)) { el = listOf(INP)[0]; if (el) el.focus(); }
      if (editable(el)) { document.execCommand("insertText", false, m[1]); return toast("Typed: " + m[1]); }
      return toast("No text box found");
    }
    if (/^(enter|submit|search|press enter)$/.test(t)) { pressKey("enter"); return toast("Enter"); }
    if ((m = t.match(/^(?:press|hit)\s+(\w+)$/)) && pressKey(m[1])) return toast("Pressed " + m[1]);
    if (/^(clear|clear text|delete all)$/.test(t)) { const el = document.activeElement; if (el && el.select) { el.select(); document.execCommand("delete"); } return toast("Cleared"); }
    if (/^(select all|copy|cut|undo|redo)$/.test(t)) { document.execCommand(t === "select all" ? "selectAll" : t); return toast(t); }
    if (/^(delete|backspace)$/.test(t)) { document.execCommand("delete"); return; }
    if (/^(help|what can i say|show commands)$/.test(t)) return help();
    if (/^(close help|hide help)$/.test(t)) return closeHelp();
    if (/^(show numbers|numbers|number links)$/.test(t)) return showNums();
    if (/^(hide numbers|numbers off)$/.test(t)) return hideNums();
    if (/^(play|pause|mute|unmute|volume up|volume down|skip forward|skip ahead|skip back|rewind|faster|slower|restart video)$/.test(t)) {
      if (!v) return toast("No video on this page");
      if (t === "play") v.play(); else if (t === "pause") v.pause(); else if (t === "mute") v.muted = true; else if (t === "unmute") v.muted = false;
      else if (t === "volume up") v.volume = Math.min(1, v.volume + .15); else if (t === "volume down") v.volume = Math.max(0, v.volume - .15);
      else if (/skip (forward|ahead)/.test(t)) v.currentTime += 10; else if (/skip back|rewind/.test(t)) v.currentTime -= 10;
      else if (t === "faster") v.playbackRate = Math.min(3, v.playbackRate + .25); else if (t === "slower") v.playbackRate = Math.max(.25, v.playbackRate - .25); else v.currentTime = 0;
      return toast(t);
    }
    if (t === "scroll left") return scrollBy2(-innerWidth * .6, 0);
    if (t === "scroll right") return scrollBy2(innerWidth * .6, 0);
    if (t === "page down") return scrollDy(innerHeight * .9, true);
    if (t === "page up") return scrollDy(-innerHeight * .9, true);
    if ((m = t.match(/^(?:find|scroll to)\s+(.+)/))) return toast(window.find(m[1], false, false, true) ? "Found: " + m[1] : "Not found: " + m[1]);
    if ((m = t.match(/^(?:navigate|directions|take me) to (.+)/))) return nav("https://www.google.com/maps/dir/?api=1&destination=" + encodeURIComponent(m[1]));
    if ((m = t.match(/^(?:search|look up|google)\s+(youtube|amazon|wikipedia|maps|images|google)\s+for\s+(.+)$/))) return nav(SEARCH[m[1]](encodeURIComponent(m[2])));
    if ((m = t.match(/^(?:search|look up|google)\s+(?:for\s+)?(.+?)(?:\s+(?:on|in)\s+(youtube|amazon|wikipedia|maps|images|google))?$/))) {
      if (editable(document.activeElement) && !m[2]) { document.execCommand("insertText", false, m[1]); pressKey("enter"); return toast("Search: " + m[1]); }
      return nav(SEARCH[m[2] || "google"](encodeURIComponent(m[1])));
    }
    if ((m = t.match(/^(open|go to|visit|launch)\s+(.+)/))) {
      const k = m[2].replace(/^(the|a)\s+/, "").replace(/\s+/g, "");
      if (SITES[k]) return nav(SITES[k]);
      if (/\.[a-z]{2,}$/.test(k)) return nav("https://" + k);
      if (m[1] !== "open") return nav("https://www." + k + ".com");
    }
    if ((m = t.match(/^(?:click|press|tap|open|select|choose)\s+(?:on\s+)?(.+)/))) return clickCmd(m[1], fb);
    toast("Didn't understand: " + raw);
  }

  // --- teach: learns open palm, fist and pinch so gestures fit YOUR hand ---
  async function teachHand() {
    if (busy) return; busy = true;
    const { o, msg } = overlay(); let res = null;
    chrome.runtime.sendMessage({ kind: "teach", on: true }).catch(() => {});
    try {
      for (const [pose, text] of [["palm", "Open your hand flat, fingers and thumb spread"], ["fist", "Make a fist, thumb tucked in"], ["pinch", "Touch your thumb and index fingertips together"]]) {
        msg.textContent = text; await sleep(2200);
        msg.textContent = text + "  ·  hold still";
        res = await chrome.runtime.sendMessage({ kind: "recordPose", pose });
        if (!res || !res.ok) throw new Error((res && res.msg) || "Couldn't reach OmniControl AI. Is it running?");
      }
      msg.textContent = res.msg;
    } catch (e) { msg.textContent = e.message; }
    chrome.runtime.sendMessage({ kind: "teach", on: false }).catch(() => {});
    await sleep(2500); o.remove(); busy = false;
  }

  // --- AutoFit: calibration + test ---
  function overlay() {
    const o = document.createElement("div");
    o.style.cssText = "position:fixed;inset:0;background:rgba(10,16,24,.95);z-index:2147483646;color:#fff;font:600 26px system-ui,sans-serif;text-align:center";
    const msg = document.createElement("div"); msg.style.cssText = "position:absolute;left:0;right:0;top:42%;padding:0 10%;pointer-events:none";
    o.appendChild(msg); document.documentElement.appendChild(o); return { o, msg };
  }
  function dot(o, px, py) {
    const d = document.createElement("button");
    d.style.cssText = `position:absolute;left:${px}px;top:${py}px;width:72px;height:72px;margin:-36px 0 0 -36px;border-radius:50%;border:4px solid #ffd23f;background:#2b3a4a;box-shadow:0 0 30px #ffd23f88;cursor:none`;
    o.appendChild(d); return d;
  }
  async function collect(ms) { const s = []; fitSink = (a, b, h) => s.push([a, b, h]); await sleep(ms); fitSink = null; return s; }

  async function calibrate() {
    if (busy) return; busy = true;
    const { o, msg } = overlay();
    try {
      const C = [[.08, .1], [.92, .1], [.92, .9], [.08, .9]], P = [];
      for (const [cx, cy] of C) {
        const d = dot(o, cx * innerWidth, cy * innerHeight);
        msg.textContent = "Point at the glowing dot, as far as is comfortable. Hold.";
        await sleep(1500); const s = await collect(1500); d.remove();
        if (s.length < 5) throw new Error("I can't see your hand. Try again with better light.");
        P.push([mean(s.map(p => p[0])), mean(s.map(p => p[1]))]);
      }
      const xl = (P[0][0] + P[3][0]) / 2, xr = (P[1][0] + P[2][0]) / 2, yt = (P[0][1] + P[1][1]) / 2, yb = (P[2][1] + P[3][1]) / 2;
      if (xr - xl < .05 || yb - yt < .05) throw new Error("Movement was too small to measure. Try again.");
      let x0 = xl - .08 * (xr - xl) / .84, x1 = xr + .08 * (xr - xl) / .84;
      if (x1 - x0 < .45) { const c = (x0 + x1) / 2; x0 = c - .225; x1 = c + .225; }   // never so sensitive that the cursor runs away
      let y0 = yt - .1 * (yb - yt) / .8, y1 = yb + .1 * (yb - yt) / .8;
      if (y1 - y0 < .4) { const c = (y0 + y1) / 2; y0 = c - .2; y1 = c + .2; }
      const d = dot(o, innerWidth / 2, innerHeight / 2);
      msg.textContent = "Now hold your finger as still as you can on the dot."; msg.style.top = "20%";
      await sleep(1200); const s = await collect(3000); d.remove();
      if (s.length < 10) throw new Error("I can't see your hand. Try again.");
      const mx = mean(s.map(p => p[0])), my = mean(s.map(p => p[1])), hs0 = +mean(s.map(p => p[2] || .14)).toFixed(3);
      const jit = mean(s.map(p => Math.hypot(p[0] - mx, p[1] - my)));
      const jpx = jit / (x1 - x0) * innerWidth;                     // shake in screen pixels
      const minCut = +clamp(2 / (1 + jpx / 12), .15, 2).toFixed(2), snap = Math.round(clamp(jpx * 3, 0, 120));
      await chrome.storage.local.set({ x0, x1, y0, y1, minCut, snap, hs0, fitOn: true, jitterPx: +jpx.toFixed(1) });
      msg.style.top = "42%"; msg.textContent = `Done. Your shake is about ${jpx.toFixed(0)} px. Smoothing ${minCut}, magnet ${snap} px. Your reach now covers the whole screen.`;
    } catch (e) { msg.textContent = e.message; }
    fitSink = null; await sleep(4000); o.remove(); busy = false;
  }

  async function runTest() {
    if (busy) return; busy = true;
    const { o, msg } = overlay(); let misses = 0; const times = [];
    o.addEventListener("click", e => { if (e.target === o) misses++; });
    msg.textContent = "Click each target as fast as you can. Starting…"; await sleep(2200); msg.style.display = "none";
    for (let i = 0; i < 8; i++) {
      const px = (.12 + Math.random() * .76) * innerWidth, py = (.15 + Math.random() * .7) * innerHeight, t0 = performance.now();
      const d = dot(o, px, py);
      await Promise.race([
        new Promise(res => { d.onclick = e => { e.stopPropagation(); times.push(performance.now() - t0); res(); }; }),
        sleep(20000).then(() => { times.push(20000); misses++; })
      ]);
      d.remove();
    }
    const avg = mean(times), fit = !!S.fitOn;
    const v = await chrome.storage.local.get("tests");
    await chrome.storage.local.set({ tests: (v.tests || []).concat({ t: Date.now(), fit, avg, misses }).slice(-20) });
    msg.style.display = "block"; msg.textContent = `Average ${(avg / 1000).toFixed(1)} s per target, ${misses} missed click(s). Mode: ${fit ? "my fit" : "default"}.`;
    await sleep(5000); o.remove(); busy = false;
  }

  // --- status pill + Steady, the tiny assistant (one closed shadow root: nothing leaks into or out of the page) ---
  const LOGO = "data:image/png;base64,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";
  const host = document.createElement("div"), sh = host.attachShadow({ mode: "closed" });
  host.style.cssText = "position:fixed;right:16px;bottom:16px;z-index:2147483645;display:none";
  sh.innerHTML = `<style>
    :host{all:initial}
    *{box-sizing:border-box}
    .w{position:relative;font:13px/1.35 system-ui,-apple-system,"Segoe UI",sans-serif;color:#f4f1ff}
    .p{display:flex;flex-wrap:wrap;gap:7px;align-items:center;max-width:460px;padding:8px 10px;border-radius:18px;background:rgba(22,14,44,.88);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);border:1px solid rgba(255,255,255,.09);box-shadow:0 10px 30px rgba(14,6,38,.5)}
    .lg{width:22px;height:22px;border-radius:7px;display:block}
    .m{background:rgba(255,255,255,.09);border-radius:99px;padding:2px 9px;font-weight:600}
    .h{max-width:170px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#a79fcc}
    button{font:600 12px system-ui,sans-serif;border:0;border-radius:9px;padding:6px 10px;background:rgba(255,255,255,.09);color:#fff;cursor:pointer;transition:background .15s}
    button:hover{background:rgba(255,255,255,.17)}
    button.pri{background:linear-gradient(135deg,#7c3aed,#9d5cff)}
    button.on{background:linear-gradient(135deg,#2dd4bf,#19a99a);color:#04231f}
    .more{display:none;flex-basis:100%;gap:7px;flex-wrap:wrap}
    .p.open .more{display:flex}
    .modes{flex-basis:100%;display:flex;gap:4px;padding:3px;border-radius:12px;background:rgba(255,255,255,.05)}
    .modes button{flex:1;padding:8px 9px;white-space:nowrap}
    .g{flex-basis:100%;font:11px ui-monospace,monospace;color:#a79fcc}
    .c{position:absolute;right:0;bottom:calc(100% + 10px);width:min(330px,86vw);display:flex;gap:12px;align-items:center;padding:12px 14px;border-radius:20px;background:rgba(22,14,44,.86);backdrop-filter:blur(18px) saturate(1.4);-webkit-backdrop-filter:blur(18px) saturate(1.4);border:1px solid rgba(255,255,255,.1);box-shadow:0 16px 40px rgba(14,6,38,.5),inset 0 1px 0 rgba(255,255,255,.08);opacity:0;transform:translateY(10px) scale(.98);pointer-events:none;transition:opacity .28s ease,transform .3s cubic-bezier(.2,.9,.3,1.15),border-color .2s}
    .c.on{opacity:1;transform:none}
    .c.ok{border-color:rgba(45,212,191,.6)}
    .av{width:38px;height:38px;border-radius:12px;flex:none;background:linear-gradient(135deg,#7c3aed,#2dd4bf);overflow:hidden}
    .av img{width:100%;height:100%;display:block}
    .cb{flex:1;min-width:0}
    .ct{display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:3px;font-size:11px;font-weight:700;letter-spacing:.03em;color:#c8b6ff}
    .ct i{font-style:normal;font-weight:600;color:#9a90c4;background:rgba(255,255,255,.07);border-radius:99px;padding:1px 8px}
    .cx{font-size:14px;line-height:1.4;color:#fff}
    .demo{width:46px;height:46px;flex:none;display:grid;place-items:center;font-size:26px;border-radius:14px;background:rgba(255,255,255,.07)}
    .a-v{animation:kv 1.3s ease-in-out infinite}.a-l{animation:kl 1.1s ease-in-out infinite}.a-r{animation:kr 1.1s ease-in-out infinite}
    .a-u{animation:ku 1.1s ease-in-out infinite}.a-d{animation:kd 1.1s ease-in-out infinite}
    .a-pulse{animation:kp 1.2s ease-in-out infinite}.a-pulse2{animation:kp2 1.4s ease-in-out infinite}.a-hold{animation:kh 1.6s ease-in-out infinite}
    @keyframes kv{0%,100%{transform:translateY(7px)}50%{transform:translateY(-7px)}}
    @keyframes kl{0%,30%{transform:translateX(9px)}70%,100%{transform:translateX(-9px)}}
    @keyframes kr{0%,30%{transform:translateX(-9px)}70%,100%{transform:translateX(9px)}}
    @keyframes ku{0%,30%{transform:translateY(8px)}70%,100%{transform:translateY(-8px)}}
    @keyframes kd{0%,30%{transform:translateY(-8px)}70%,100%{transform:translateY(8px)}}
    @keyframes kp{0%,100%{transform:scale(1)}50%{transform:scale(.8)}}
    @keyframes kp2{0%,100%{transform:scale(1)}15%{transform:scale(.8)}30%{transform:scale(1)}45%{transform:scale(.8)}60%{transform:scale(1)}}
    @keyframes kh{0%{transform:scale(1)}60%,100%{transform:scale(.78)}}
    @media (prefers-reduced-motion:reduce){.demo{animation:none!important}}
  </style><div class="w">
    <div class="c" id="c"><div class="av"><img src="${LOGO}" alt=""></div><div class="cb"><div class="ct"><span id="ct">Steady</span><i id="cp"></i></div><div class="cx" id="cx"></div></div><div class="demo" id="cd"></div></div>
    <div class="p" id="p"><img class="lg" src="${LOGO}" alt=""><b>OmniControl AI</b><span class="m" id="m">-</span><span class="h" id="h"></span>
      <div class="modes"><button data-m="hands">✋ Hand</button><button data-m="head">🙂 Head</button><button data-m="nose">👃 Nose</button><button data-m="voice">🎤 Voice</button><button data-m="all">✨ All</button></div>
      <button class="pri" id="l">Learn</button><button id="pg">Play</button><button id="a">Teach</button><button id="f">Fit</button><button id="q">Help</button><button id="s" title="Settings">⚙</button>
      <div class="more"><button id="studio">♿ Access</button><button id="t">Test</button><button id="u">My fit</button><button id="w">Dwell</button><button id="v">Flip</button><button id="air">Air</button><button id="co">Coach</button><button id="r">Reset</button></div>
      <div class="g" id="g"></div></div></div>`;
  document.documentElement.appendChild(host);
  sh.querySelectorAll("img").forEach(i => i.addEventListener("error", () => i.remove()));   // if a strict page blocks data: images, the gradient avatar remains
  const $h = id => sh.getElementById(id); let lastSt = 0, tipShown = false;
  const MB = [...sh.querySelectorAll("[data-m]")];
  MB.forEach(b => b.onclick = () => chrome.storage.local.set({ ctrl: b.dataset.m }));
  let ctxSent = 0;
  $h("f").onclick = calibrate; $h("t").onclick = runTest; $h("a").onclick = teachHand; $h("q").onclick = help;
  $h("l").onclick = () => (LS.active ? stopLesson() : startLesson());
  $h("s").onclick = () => $h("p").classList.toggle("open");
  $h("studio").onclick = () => chrome.runtime.sendMessage({ kind: "open", page: "studio" }).catch(() => {});
  $h("pg").onclick = () => chrome.runtime.sendMessage({ kind: "open", page: "playground" }).catch(() => {});   // the Gesture Playground
  $h("u").onclick = () => chrome.storage.local.set({ fitOn: !S.fitOn });
  $h("w").onclick = () => chrome.storage.local.set({ dwell: !S.dwell });
  $h("v").onclick = () => chrome.storage.local.set({ flip: !S.flip });
  $h("air").onclick = () => chrome.storage.local.set({ air: S.air === false });
  $h("co").onclick = () => chrome.storage.local.set({ coach: S.coach === false });
  $h("r").onclick = () => chrome.storage.local.remove(["x0", "x1", "y0", "y1", "minCut", "snap", "jitterPx", "hs0"]);
  const MODE = { key: "", since: Date.now() };       // which pose the hand is in right now, from the tracker
  function hud(m) {
    const now = Date.now(); lastSt = now; host.style.display = "block";
    if (now - ctxSent > 4000) { ctxSent = now; pushCtx(); }      // the tracker may have started after this page told it what it is
    const c = S.ctrl === "face" ? "nose" : S.ctrl === "both" ? "all" : S.ctrl || "hands";
    MB.forEach(b => { b.className = b.dataset.m === c ? "on" : ""; });
    const key = (m.mode || "").split(/[ …]/)[0];
    if (key !== MODE.key) { MODE.key = key; MODE.since = now; }
    if (!S.hand3 && !tipShown) { tipShown = true; toast("Tip: press Teach (10 s) so OmniControl AI learns your hand"); }
    $h("m").textContent = m.mode; $h("h").textContent = m.heard ? "🎤 " + m.heard : ""; $h("g").textContent = m.dbg || "";
    $h("u").className = S.fitOn ? "on" : ""; $h("w").className = S.dwell ? "on" : ""; $h("v").className = S.flip ? "on" : "";
    $h("air").className = S.air !== false ? "on" : ""; $h("co").className = S.coach !== false ? "on" : ""; $h("l").className = LS.active ? "on" : "pri";
    $h("l").textContent = LS.active ? "Stop" : "Learn";
  }
  setInterval(() => { if (Date.now() - lastSt > 3500) host.style.display = "none"; }, 1000);

  // ===== Steady: the tiny personal assistant =====
  // Nobody should have to read a manual. Steady watches what the hand is doing and explains the right gesture at the right
  // moment ("Raise two fingers to scroll."), celebrates the first time you pull one off, answers "how do I ...?" out loud,
  // and can walk you through all 15 gestures in a safe practice mode that never touches the page.
  const G = {
    move:       { e: "☝️", n: "Move",         a: "a-pulse",  say: "Point with one finger to move the cursor.",                    how: "Fold the other fingers and steer with your fingertip. Stop pointing to lift the cursor, like lifting a finger off a trackpad." },
    click:      { e: "🤏", n: "Click",        a: "a-pulse",  say: "Pinch your thumb and index finger together to click.",          how: "Tap and let go straight away." },
    dblclick:   { e: "🤏", n: "Double click", a: "a-pulse2", say: "Pinch twice, quickly, to double-click.",                        how: "Two fast taps on the same spot." },
    rightclick: { e: "🤏", n: "Right click",  a: "a-hold",   say: "Pinch and hold for one second to right-click.",                 how: "Watch the ring fill up, then it fires." },
    scroll:     { e: "✌️", n: "Scroll",       a: "a-v",      say: "Raise two fingers to scroll.",                                  how: "Then move your hand up or down, slowly." },
    back:       { e: "✌️", n: "Back",         a: "a-l",      say: "Raise two fingers, then flick left to go back.",                how: "One quick sweep of your whole hand." },
    forward:    { e: "✌️", n: "Forward",      a: "a-r",      say: "Raise two fingers, then flick right to go forward.",            how: "One quick sweep of your whole hand." },
    prevtab:    { e: "🤟", n: "Previous tab", a: "a-l",      say: "Raise three fingers and flick left for the previous tab.",      how: "One quick sweep of your whole hand." },
    nexttab:    { e: "🤟", n: "Next tab",     a: "a-r",      say: "Raise three fingers and flick right for the next tab.",         how: "One quick sweep of your whole hand." },
    top:        { e: "🤟", n: "Top of page",  a: "a-u",      say: "Raise three fingers and flick up to jump to the top.",          how: "One quick sweep of your whole hand." },
    bottom:     { e: "🤟", n: "Bottom",       a: "a-d",      say: "Raise three fingers and flick down to jump to the bottom.",     how: "One quick sweep of your whole hand." },
    zoomin:     { e: "👍", n: "Zoom in",      a: "a-u",      say: "Give a thumbs up to zoom in.",                                  how: "Make a fist, stick your thumb up, and keep holding to zoom further." },
    zoomout:    { e: "👎", n: "Zoom out",     a: "a-d",      say: "Give a thumbs down to zoom out.",                               how: "Make a fist, point your thumb down, and keep holding." },
    refresh:    { e: "🤘", n: "Refresh",      a: "a-hold",   say: "Hold index and pinky up for one second to refresh.",            how: "Fold the middle and ring fingers." },
    pause:      { e: "🖐", n: "Pause",        a: "a-hold",   say: "Hold an open palm for one second to pause or resume.",          how: "All five fingers spread, facing the camera." }
  };
  const ORDER = Object.keys(G);
  const COACH = { last: 0, seen: {}, hides: [], lastDid: Date.now(), start: Date.now() };
  const LS = { active: false, i: 0, wait: 0, hb: 0, busy: false };
  let cardT = 0;
  const learnedCount = () => ORDER.filter(k => LRN[k]).length;
  function showCard(key, text, o = {}) {
    const g = G[key] || {}, d = $h("cd");
    $h("ct").textContent = o.title || "Steady"; $h("cx").textContent = text; $h("cp").textContent = learnedCount() + "/" + ORDER.length;
    d.className = "demo " + (g.a || ""); d.textContent = o.glyph || g.e || "✨";
    $h("c").className = "c on" + (o.kind ? " " + o.kind : "");
    host.style.display = "block"; lastSt = Date.now();
    clearTimeout(cardT); if (o.ttl !== 0) cardT = setTimeout(hideCard, o.ttl || clamp(3000 + text.length * 55, 4500, 9500));
  }
  const hideCard = () => { clearTimeout(cardT); $h("c").className = "c"; };
  function say(id, key, text, o = {}) {              // a tip: rationed so it helps and never nags
    if (S.coach === false || LS.active) return false;
    const now = Date.now();
    if ((TIPS[id] || 0) >= (o.max || 2) || now - COACH.last < (o.gap ?? 6000)) return false;
    if (COACH.seen[id] && now - COACH.seen[id] < 60000) return false;
    COACH.seen[id] = COACH.last = now;
    TIPS = { ...TIPS, [id]: (TIPS[id] || 0) + 1 }; chrome.storage.local.set({ tips: TIPS });
    showCard(key, text, o); return true;
  }
  function cheer(k) { showCard(k, "✓ " + G[k].n + " — " + learnedCount() + " of " + ORDER.length + " learned", { kind: "ok", glyph: "✓", ttl: 2300 }); COACH.last = Date.now(); }
  function did(name, quiet) {                        // the tracker or the click code reports a finished gesture
    if (!G[name]) return;
    const first = !LRN[name];
    if (first) { LRN = { ...LRN, [name]: Date.now() }; chrome.storage.local.set({ learned: LRN }); }
    COACH.lastDid = Date.now();
    if (LS.active) return lessonDid(name);
    if (first && !quiet && S.coach !== false) cheer(name);
  }
  const pageScrolls = () => document.documentElement.scrollHeight > innerHeight * 1.4;
  function coachTick() {                             // look at what the hand is doing and say the one useful thing
    if (S.coach === false || LS.active || Date.now() - lastSt > 3000) return;
    const now = Date.now(), k = MODE.key, held = now - MODE.since, quiet = now - COACH.lastDid;
    if (!TIPS.hello && (k === "point" || k === "idle" || k === "rest" || k === "head" || k === "nose") && held > 1500) return say("hello", "move", k === "head" || k === "nose" ? "Hi, I'm Steady. Move your head to move the cursor. Blink slowly to click." : "Hi, I'm Steady. Point with one finger to move the cursor.", { max: 1, gap: 0 });
    if (k === "pinch" && held > 700 && !LRN.rightclick) return say("pinch-hold", "click", "Holding a pinch for a second right-clicks. Tap and let go quickly to click.", { max: 2 });
    if (k === "scroll" && held > 1800 && !LRN.scroll) return say("scroll-move", "scroll", "Now move your hand up or down, slowly, to scroll the page.", { max: 3, gap: 4000 });
    if (k === "tabs" && held > 1500 && !(LRN.prevtab && LRN.nexttab && LRN.top && LRN.bottom)) return say("tabs", "prevtab", "Three fingers: flick left or right for tabs, up or down for top or bottom.", { max: 2 });
    if (k === "zoom" && held > 900 && !(LRN.zoomin && LRN.zoomout)) return say("zoom", "zoomin", "Thumb up zooms in, thumb down zooms out. Keep holding to keep going.", { max: 2 });
    if (k === "refresh" && held > 500 && !LRN.refresh) return say("refresh", "refresh", "Keep holding for one second to refresh the page.", { max: 2 });
    if (k === "palm" && held > 500 && !LRN.pause) return say("palm", "pause", "Hold your open palm for one second to pause or resume.", { max: 2 });
    if (k === "paused" && held > 6000) return say("paused", "pause", "Gestures are paused. Hold an open palm for a second to resume.", { max: 3, gap: 30000 });
    if (k === "idle" && held > 6000) return say("idle", "move", "I can't tell which gesture that is. Try one finger to point, or two to scroll.", { max: 3, gap: 30000 });
    COACH.hides = COACH.hides.filter(t => now - t < 45000);
    if (COACH.hides.length >= 3) { COACH.hides = []; return say("lost", "move", "I keep losing your hand. Keep it in view of the camera, with some light on it.", { max: 3, gap: 30000 }); }
    if (LRN.move && !LRN.scroll && (k === "point" || k === "rest") && pageScrolls() && now - COACH.start > 8000) return say("scroll", "scroll", "This page scrolls. Raise two fingers, then move your hand up or down.", { max: 3, gap: 20000 });
    if (!LRN.click && k === "point" && snapped && held > 2200) return say("click", "click", "Pinch your thumb and index finger together to click.", { max: 3, gap: 12000 });
    if (quiet > 40000 && now - COACH.last > 40000 && k !== "paused") { const nx = ORDER.find(g => !LRN[g]); if (nx) return say("next-" + nx, nx, "Try this: " + G[nx].say, { max: 2, gap: 40000 }); }
  }
  setInterval(coachTick, 700);

  // --- guided lesson: every gesture, in order, in practice mode (the tracker acknowledges gestures but changes nothing) ---
  const practice = on => chrome.runtime.sendMessage({ kind: "practice", on }).catch(() => {});
  function lessonShow() {
    const k = ORDER[LS.i], title = `Lesson · step ${LS.i + 1} of ${ORDER.length}`; TRAVEL = 0; LS.busy = false;
    showCard(k, G[k].say + " " + G[k].how, { title, ttl: 0 });
    clearTimeout(LS.wait);
    LS.wait = setTimeout(() => { if (LS.active && ORDER[LS.i] === k) showCard(k, "Take your time. Say “skip” to move on, or “stop lesson” to leave.", { title, ttl: 0 }); }, 30000);
  }
  function startLesson() {
    if (LS.active) return;
    LS.active = true; LS.i = 0; practice(true); LS.hb = setInterval(() => practice(true), 2000); lessonShow();
  }
  function stopLesson(msg) {
    LS.active = false; clearInterval(LS.hb); clearTimeout(LS.wait); practice(false);
    if (msg) showCard("pause", msg, { glyph: "🎉", kind: "ok", ttl: 7000 }); else hideCard();
  }
  function lessonNext() {
    LS.i++;
    if (LS.i >= ORDER.length) stopLesson("That's all " + ORDER.length + " gestures. You're ready. I'll step in with tips if you ever need one.");
    else lessonShow();
  }
  function lessonDid(k) {
    if (k !== ORDER[LS.i] || LS.busy) return;
    LS.busy = true; clearTimeout(LS.wait);
    showCard(k, "✓ " + G[k].n + "!", { title: `Lesson · step ${LS.i + 1} of ${ORDER.length}`, kind: "ok", glyph: "✓", ttl: 0 });
    setTimeout(() => { if (LS.active) lessonNext(); }, 1300);
  }

  // --- ask Steady: "how do I scroll?", "what can I do?", "teach me" ---
  const TOPICS = [["dblclick", /double ?(click|tap)/], ["rightclick", /right ?click|context menu/], ["prevtab", /(previous|last) tab/], ["nexttab", /next tab|switch tab|change tab/], ["tab", /\btabs?\b/],
    ["back", /\bback\b/], ["forward", /forward/], ["top", /\btop\b|beginning|start of/], ["bottom", /bottom|\bend of\b/], ["zoomin", /zoom in|bigger|enlarge|magnify/], ["zoomout", /zoom out|smaller|shrink/],
    ["zoom", /zoom/], ["refresh", /refresh|reload/], ["pause", /pause|resume|stop (the )?gestures|sleep/], ["scroll", /scroll|page down|page up|go down|go up/], ["click", /click|tap|select|choose|press|pinch|open/], ["move", /move|cursor|pointer|point|aim/]];
  function answer(k) {
    if (k === "tab") return showCard("prevtab", "Raise three fingers, then flick left for the previous tab or right for the next one.", { ttl: 9000 });
    if (k === "zoom") return showCard("zoomin", "Thumbs up zooms in, thumbs down zooms out. Keep holding to keep going.", { ttl: 9000 });
    showCard(k, G[k].say + " " + G[k].how, { ttl: 9500 });
  }
  function overview() {
    showCard("move", "Point to move · pinch to click · two fingers to scroll · three fingers for tabs · thumbs to zoom · open palm to pause. Say “teach me” for a lesson.", { title: "Steady · all gestures", glyph: "✨", ttl: 12000 });
  }
  function assistantVoice(raw, t) {
    let m;
    if (/^(teach me|start (the )?(lesson|tutorial|tour)|learn( the)? gestures|lesson|tutorial|guide me)$/.test(t)) { startLesson(); return true; }
    if (/^(playground|practice|practise|open (the )?playground|let me (practice|practise)|play( a)? game|games?)$/.test(t)) { chrome.runtime.sendMessage({ kind: "open", page: "playground" }).catch(() => {}); toast("Opening the Playground 🎮"); return true; }
    if (/^(access(ibility)?( studio)?|open (the )?access(ibility)?( studio)?|accessibility settings)$/.test(t)) { chrome.runtime.sendMessage({ kind: "open", page: "studio" }).catch(() => {}); toast("Opening the Access Studio ♿"); return true; }
    if ((m = t.match(/^(steady|tremor|stabili[sz]e|smooth) (mode )?(on|off)$/))) { chrome.storage.local.set({ steady: m[3] === "on" ? .7 : 0 }); toast("Steady mode " + m[3]); return true; }
    if ((m = t.match(/^(big|large) (cursor|pointer) (on|off)$/))) { chrome.storage.local.set({ big: m[3] === "on" }); toast("Big cursor " + m[3]); return true; }
    if (LS.active) {
      if (/^(skip|next|skip this( one)?|next step)$/.test(t)) { clearTimeout(LS.wait); lessonNext(); return true; }
      if (/^(stop|end|exit|cancel|quit)( the)?( lesson| tutorial| tour)?$/.test(t)) { stopLesson(); return true; }
    }
    if ((m = t.match(/^(?:turn )?(coach|tips|assistant|steady)( mode)? (on|off)$/))) { chrome.storage.local.set({ coach: m[3] === "on" }); toast("Tips " + m[3]); return true; }
    if ((m = t.match(/^(?:cursor|pointer|air cursor) (faster|slower)$/))) {
      const sp = clamp((S.airSpeed || 1) * (m[1] === "faster" ? 1.2 : 1 / 1.2), .5, 2.2); chrome.storage.local.set({ airSpeed: sp }); toast("Cursor speed " + Math.round(sp * 100) + "%"); return true;
    }
    if (/^(what can i do|what gestures( are there)?|list gestures|explain( the)? gestures|gestures)$/.test(t)) { overview(); return true; }
    if (/^(how|what|which|where|can i|show me|explain|tell me)\b/.test(t)) {
      const hit = TOPICS.find(([, re]) => re.test(t));
      if (hit) { answer(hit[0]); return true; }
    }
    return false;
  }

  // ---- smart context: the page tells OmniControl AI what it is, so the same gesture means the right thing there ----
  // video pages: ✌️ flick = ±10 s, 🤘 = play/pause, 👍👎 = volume · slide decks (reveal.js, slides.com): ✌️ flick = previous / next slide
  let CTX = "default";
  function detectCtx() {
    const h = (location.hostname || "").replace(/^www\./, "");
    if (/(^|\.)slides\.com$/.test(h) || document.querySelector(".reveal .slides")) return "slides";
    if (/(youtube\.com|youtu\.be|netflix\.com|vimeo\.com|twitch\.tv|primevideo\.com|disneyplus\.com|max\.com|hulu\.com)$/.test(h)) return "video";
    const v = [...document.querySelectorAll("video")].find(e => e.readyState > 0 && e.clientWidth > innerWidth * .4);
    return v ? "video" : "default";
  }
  const pushCtx = () => chrome.runtime.sendMessage({ kind: "ctx", ctx: CTX }).catch(() => {});
  function checkCtx() {
    const n = detectCtx(); if (n === CTX) return; CTX = n; pushCtx();
    if (n === "video") say("ctx-video", "move", "Video mode: flick ✌️ to skip 10 s, hold 🤘 to play or pause, 👍 and 👎 change the volume.", { max: 2, gap: 0, title: "Smart mode", glyph: "🎬", ttl: 8000 });
    if (n === "slides") say("ctx-slides", "move", "Presenter mode: flick ✌️ left or right for the previous or next slide.", { max: 2, gap: 0, title: "Smart mode", glyph: "🎤", ttl: 8000 });
  }
  setTimeout(() => { pushCtx(); checkCtx(); }, 1500); setInterval(checkCtx, 4000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) pushCtx(); });
  function media(op, d) {
    const v = [...document.querySelectorAll("video")].filter(e => e.readyState > 0).sort((a, b) => b.clientWidth * b.clientHeight - a.clientWidth * a.clientHeight)[0]; if (!v) return;
    if (op === "seek") v.currentTime = clamp(v.currentTime + d, 0, v.duration || 1e9);
    else if (op === "vol") v.volume = clamp(v.volume + d, 0, 1);
    else if (op === "toggle") { if (v.paused) v.play(); else v.pause(); }
  }
  function sendKey(key) {
    const code = { ArrowLeft: 37, ArrowRight: 39, ArrowUp: 38, ArrowDown: 40 }[key] || 0, tgt = document.activeElement || document.body;
    for (const type of ["keydown", "keyup"]) { const e = new KeyboardEvent(type, { key, code: key, bubbles: true, cancelable: true }); Object.defineProperty(e, "keyCode", { get: () => code }); Object.defineProperty(e, "which", { get: () => code }); tgt.dispatchEvent(e); }
  }

  chrome.runtime.onMessage.addListener(m => {
    if (m.kind === "raw") onRaw(m);
    else if (m.kind === "hide") { curHide(); curOpacity(""); hl.style.display = "none"; ring(0); fx.reset(); fy.reset(); posHist.length = 0; pin = null; SC.on = false; dotSize(FREE); A.fresh = true; COACH.hides.push(Date.now()); }
    else if (m.kind === "did") did(m.name);
    else if (m.kind === "ring") ring(m.p);                                                  // face control: a ring fills while you hold a gesture
    else if (m.kind === "rclick") { const el = snapped || under(); if (el) rightClick(el); }
    else if (m.kind === "key") sendKey(m.key);
    else if (m.kind === "media") media(m.op, m.d);
    else if (m.kind === "click") click();
    else if (m.kind === "voice") voice(m.text, m.fb);
    else if (m.kind === "status") hud(m);
    else if (m.kind === "toast") toast(m.text);
    else if (m.kind === "pscroll") {                    // two-finger scroll, deltas in camera units
      seeHand(m.hs); const E = range(), sg = S.flip ? -1 : 1, g = S.scrollGain || 1.2;
      let dx = m.dx / (E.x1 - E.x0) * innerWidth * sg, dy = m.dy / (E.y1 - E.y0) * innerHeight * sg;
      if (Math.abs(dx) < Math.abs(dy) * 1.5) dx = 0;    // vertical unless clearly sideways
      if (pin) { pin = null; dotSize(FREE); ring(0); }    // a stale pinch must never click later
      scrollFeed(-dx * g, -dy * g);
    }
    else if (m.kind === "pscrollend") scrollEnd();
    else if (m.kind === "scroll") scrollDy(m.dy, false);
    else if (m.kind === "calibrate") calibrate();
    else if (m.kind === "test") runTest();
    else if (m.kind === "cmd") {
      if (m.name === "down") scrollDy(innerHeight * .7, true);
      if (m.name === "up") scrollDy(-innerHeight * .7, true);
      if (m.name === "top") scrollTo({ top: 0, behavior: "smooth" });
      if (m.name === "bottom") scrollTo({ top: document.documentElement.scrollHeight, behavior: "smooth" });
      if (m.name === "click") click();
      if (m.name === "dblclick") { const el = snapped || under(); if (el) { click(); setTimeout(() => { click(); el.dispatchEvent(new MouseEvent("dblclick", { bubbles: true, cancelable: true, detail: 2, view: window })); }, 120); } }
    }
  });
})();

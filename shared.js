// OmniControl AI · pieces shared by the welcome tour and the Gesture Playground:
// sounds, confetti, the live camera card with its glowing hand skeleton, and the "what is my hand doing wrong?" coach.
const SH = (() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const store = {
    get: (k, d) => chrome.storage.local.get(k).then(v => (v[k] === undefined ? d : v[k])),
    set: o => chrome.storage.local.set(o)
  };
  const stars = acc => (acc >= 95 ? 3 : acc >= 85 ? 2 : 1);
  const starsHTML = n => [1, 2, 3].map(i => `<span class="${i <= n ? "on" : ""}">⭐</span>`).join("");

  // ---------- sound: small happy bleeps, nothing annoying ----------
  const sfx = {
    on: true, ctx: null,
    init() {
      if (!this.ctx) { try { this.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch { this.on = false; } }
      if (this.ctx && this.ctx.state === "suspended") this.ctx.resume().catch(() => {});
    },
    note(f, at = 0, dur = .16, type = "sine", vol = .08) {
      if (!this.on || !this.ctx) return;
      const t = this.ctx.currentTime + at, o = this.ctx.createOscillator(), g = this.ctx.createGain();
      o.type = type; o.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + .012); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
      o.connect(g); g.connect(this.ctx.destination); o.start(t); o.stop(t + dur + .02);
    },
    chime(n = 0) { const s = [523.25, 587.33, 659.25, 783.99, 880, 1046.5], a = s[n % 6]; this.note(a, 0, .22); this.note(a * 1.5, .08, .3, "triangle", .05); },
    pop() { this.note(700, 0, .08, "triangle", .09); this.note(1100, .03, .1, "sine", .06); },
    tick() { this.note(1400, 0, .04, "square", .02); },
    go() { this.note(880, 0, .12, "triangle", .08); this.note(1320, .1, .2, "triangle", .08); },
    fanfare() { [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => this.note(f, i * .09, .38, "triangle", .07)); this.note(2093, .5, .5, "sine", .04); },
    oops() { this.note(300, 0, .16, "sine", .06); this.note(240, .09, .2, "sine", .05); }
  };

  // ---------- confetti ----------
  const fx = (() => {
    let cv, c, parts = [], raf = 0, dpr = 1;
    const COL = ["#8b5cf6", "#2dd4bf", "#ff7a33", "#ffc933", "#ff6fb5", "#ffffff"];
    const size = () => { dpr = Math.min(window.devicePixelRatio || 1, 2); cv.width = innerWidth * dpr; cv.height = innerHeight * dpr; };
    function ensure() {
      if (cv) return;
      cv = $("fx") || Object.assign(document.createElement("canvas"), { id: "fx" });
      if (!cv.parentNode) document.body.appendChild(cv);
      c = cv.getContext("2d"); size(); addEventListener("resize", size);
    }
    function add(p) { parts.push({ rot: Math.random() * 6.28, vr: (Math.random() - .5) * .3, life: 1, ...p }); }
    function burst(x, y, n = 40, o = {}) {
      ensure();
      for (let i = 0; i < n; i++) {
        const a = Math.random() * 6.283, v = (o.speed || 9) * (.35 + Math.random());
        add({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - (o.lift || 4), g: .3, drag: .985, w: 6 + Math.random() * 7, h: 4 + Math.random() * 6, kind: o.emoji && Math.random() < .25 ? "emoji" : Math.random() < .3 ? "dot" : "rect", emoji: o.emoji && o.emoji[i % o.emoji.length], col: COL[i % COL.length], decay: .012 + Math.random() * .01 });
      }
      kick();
    }
    function rain(ms = 3200, o = {}) {
      ensure(); const end = performance.now() + ms;
      (function drop() {
        const now = performance.now(); if (now > end) return;
        for (let i = 0; i < 5; i++) add({ x: Math.random() * innerWidth, y: -20, vx: (Math.random() - .5) * 3, vy: 2 + Math.random() * 3, g: .07, drag: .995, w: 7 + Math.random() * 8, h: 5 + Math.random() * 7, kind: o.emoji && Math.random() < .2 ? "emoji" : Math.random() < .2 ? "dot" : "rect", emoji: o.emoji && o.emoji[Math.floor(Math.random() * o.emoji.length)], col: COL[Math.floor(Math.random() * COL.length)], decay: .004 });
        kick(); requestAnimationFrame(drop);
      })();
    }
    const kick = () => { if (!raf) raf = requestAnimationFrame(loop); };
    function loop() {
      c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, cv.width, cv.height); c.scale(dpr, dpr);
      parts = parts.filter(p => p.life > 0 && p.y < innerHeight + 40);
      for (const p of parts) {
        p.vx *= p.drag; p.vy = p.vy * p.drag + p.g; p.x += p.vx; p.y += p.vy; p.rot += p.vr; p.life -= p.decay;
        c.save(); c.globalAlpha = clamp(p.life * 1.6, 0, 1); c.translate(p.x, p.y); c.rotate(p.rot);
        if (p.kind === "emoji") { c.font = "26px system-ui"; c.textAlign = "center"; c.fillText(p.emoji, 0, 8); }
        else { c.fillStyle = p.col; if (p.kind === "dot") { c.beginPath(); c.arc(0, 0, p.w / 2.4, 0, 6.283); c.fill(); } else c.fillRect(-p.w / 2, -p.h / 2, p.w, p.h); }
        c.restore();
      }
      raf = parts.length ? requestAnimationFrame(loop) : 0;
      if (!parts.length) c.clearRect(0, 0, cv.width, cv.height);
    }
    return { burst, rain };
  })();

  // ---------- the camera card: your mirrored video + a glowing hand skeleton ----------
  const FINGERS = [[0, 1, 2, 3, 4], [0, 5, 6, 7, 8], [0, 9, 10, 11, 12], [0, 13, 14, 15, 16], [0, 17, 18, 19, 20]];
  const cam = (() => {
    let root, video, cv, g, layer, tag, veilEl, ar = 4 / 3, last = null;
    function build() {
      root = document.createElement("div"); root.className = "cam";
      video = document.createElement("video"); video.playsInline = true; video.muted = true; video.autoplay = true;
      cv = document.createElement("canvas"); g = cv.getContext("2d");
      layer = document.createElement("div"); layer.className = "layer";
      tag = document.createElement("div"); tag.className = "tag"; tag.innerHTML = "<i></i><span>Camera</span>";
      veilEl = document.createElement("div"); veilEl.className = "veil"; veilEl.hidden = true;
      root.append(video, cv, layer, tag, veilEl);
      if (window.ResizeObserver) new ResizeObserver(fit).observe(root);
    }
    function fit() { const d = Math.min(window.devicePixelRatio || 1, 2); cv.width = Math.max(1, root.clientWidth * d); cv.height = Math.max(1, root.clientHeight * d); }
    function mount(parent) { if (!root) build(); parent.prepend(root); fit(); return root; }
    function attach() { const s = typeof stream !== "undefined" ? stream : null; if (s && video.srcObject !== s) { video.srcObject = s; video.play().catch(() => {}); } }
    function box() { const W = root.clientWidth, H = root.clientHeight, vh = Math.max(H, W / ar), vw = vh * ar; return { W, H, vw, vh, ox: (W - vw) / 2, oy: (H - vh) / 2 }; }
    // normalised camera coords (x,y from the landmarks) -> pixels inside the card; x is mirrored to match the mirrored video
    function toBox(x, y) { const b = box(); return [b.ox + (1 - x) * b.vw, b.oy + y * b.vh]; }
    function toPct(x, y) { const [px, py] = toBox(x, y), b = box(); return [px / b.W * 100, py / b.H * 100]; }
    function draw(f, hot) {
      if (!g) return; ar = (f && f.ar) || ar;
      const d = cv.width / (root.clientWidth || 1); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, cv.width, cv.height); g.scale(d, d);
      last = f; if (!f || !f.l) return;
      const l = f.l, P = i => toBox(l[i].x, l[i].y), glow = hot ? "#34d399" : "#a78bfa";
      g.lineCap = "round"; g.lineJoin = "round";
      FINGERS.forEach((chain, fi) => {
        const a = P(chain[1]), b = P(chain[chain.length - 1]), grad = g.createLinearGradient(a[0], a[1], b[0], b[1]);
        grad.addColorStop(0, hot ? "#2dd4bf" : "#8b5cf6"); grad.addColorStop(1, hot ? "#86efac" : "#2dd4bf");
        g.shadowColor = glow; g.shadowBlur = hot ? 20 : 12; g.strokeStyle = grad; g.lineWidth = 5.5;
        g.beginPath(); chain.forEach((i, k) => { const p = P(i); k ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]); }); g.stroke();
      });
      g.shadowBlur = 8; g.strokeStyle = "rgba(167,139,250,.55)"; g.lineWidth = 3; g.beginPath();
      [5, 9, 13, 17].forEach((i, k) => { const p = P(i); k ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]); }); g.stroke();
      for (let i = 0; i < 21; i++) {
        const p = P(i), tip = [4, 8, 12, 16, 20].includes(i);
        g.shadowBlur = tip ? 16 : 6; g.shadowColor = tip ? "#ffc933" : "#fff"; g.fillStyle = tip ? "#ffd75e" : "#fff";
        g.beginPath(); g.arc(p[0], p[1], tip ? 6.5 : 3.6, 0, 6.283); g.fill();
      }
      g.shadowBlur = 0;
    }
    // ---- face mesh: the contours that matter for control (eyes, brows, lips, nose), glowing when they are "active" ----
    const OVAL = [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109];
    const LIPS = [61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291, 409, 270, 269, 267, 0, 37, 39, 40, 185];
    const EYE_L = [263, 249, 390, 373, 374, 380, 381, 382, 362, 398, 384, 385, 386, 387, 388, 466], EYE_R = [33, 7, 163, 144, 145, 153, 154, 155, 133, 173, 157, 158, 159, 160, 161, 246];
    const BROW_L = [276, 283, 282, 295, 285], BROW_R = [46, 53, 52, 65, 55], NOSE = [168, 6, 197, 195, 5, 4, 1];
    function drawFace(f) {
      if (!g) return; ar = (f && f.ar) || ar;
      const d = cv.width / (root.clientWidth || 1); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, cv.width, cv.height); g.scale(d, d);
      if (!f || !f.ok || !f.lm) return;
      const lm = f.lm, P = i => toBox(lm[i].x, lm[i].y), s = f.sig || {};
      const path = (idx, close, col, w, glow) => { g.shadowColor = col; g.shadowBlur = glow; g.strokeStyle = col; g.lineWidth = w; g.beginPath(); idx.forEach((i, k) => { const p = P(i); k ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]); }); if (close) g.closePath(); g.stroke(); };
      g.lineCap = "round"; g.lineJoin = "round";
      path(OVAL, true, "rgba(167,139,250,.6)", 2.5, 10);
      path(NOSE, false, "rgba(167,139,250,.55)", 2, 6);
      path(BROW_L, false, s.brow > .3 ? "#ff9a33" : "#c4b5fd", s.brow > .3 ? 5 : 3, s.brow > .3 ? 18 : 6); path(BROW_R, false, s.brow > .3 ? "#ff9a33" : "#c4b5fd", s.brow > .3 ? 5 : 3, s.brow > .3 ? 18 : 6);
      const eyeCol = side => ((side === "l" ? f.bs.eyeBlinkLeft : f.bs.eyeBlinkRight) > .55 ? "#ffc933" : "#2dd4bf");
      path(EYE_L, true, eyeCol("l"), 3.5, 14); path(EYE_R, true, eyeCol("r"), 3.5, 14);
      path(LIPS, true, s.mouth > .4 ? "#ffc933" : "#ff6fb5", s.mouth > .4 ? 5 : 3, s.mouth > .4 ? 18 : 8);
      const n = P(1); g.shadowColor = "#ffc933"; g.shadowBlur = 24; g.fillStyle = "#ffd75e"; g.beginPath(); g.arc(n[0], n[1], 9, 0, 6.283); g.fill();   // the nose tip is the pointer
      g.shadowBlur = 0; g.strokeStyle = "rgba(255,255,255,.9)"; g.lineWidth = 2; g.beginPath(); g.arc(n[0], n[1], 15, 0, 6.283); g.stroke();
      if (f.hold > 0.02) { g.strokeStyle = "#2dd4bf"; g.lineWidth = 5; g.beginPath(); g.arc(n[0], n[1], 22, -Math.PI / 2, -Math.PI / 2 + 6.283 * f.hold); g.stroke(); }   // fills while you hold a gesture
      g.shadowBlur = 0;
    }
    function veil(html) { if (!root) return; veilEl.hidden = !html; if (html) veilEl.innerHTML = html; }
    function live(on, what) { if (tag) { tag.classList.toggle("live", on); tag.lastChild.textContent = on ? "I can see you" : "Looking for your " + (what || "hand") + "…"; } }
    const api = { mount, attach, draw, drawFace, toBox, toPct, veil, live, get layer() { return layer; }, get root() { return root; }, get ar() { return ar; } };
    return api;
  })();

  // ---------- coach: which finger is wrong? ----------
  const EXPECT = { point: "I---", two: "IM--", three: "IMR-", palm: "IMRP", horns: "I--P", up: "----", down: "----", fist: "----" };
  const FNAME = ["index", "middle", "ring", "pinky"];
  function diagnose(pose, fl, raw) {
    const ex = EXPECT[pose]; if (!ex || !fl) return "";
    for (let k = 0; k < 4; k++) if (ex[k] !== "-" && fl[k] === "-") return `Raise your ${FNAME[k]} finger`;
    for (let k = 0; k < 4; k++) if (ex[k] === "-" && fl[k] !== "-") return `Fold your ${FNAME[k]} finger down`;
    if (pose === "up") return raw === "fist" ? "Stick your thumb straight up" : "";
    if (pose === "down") return raw === "fist" ? "Point your thumb straight down" : "";
    return "";
  }

  // ---------- tiny animated gesture demos (welcome tour + Playground hints) ----------
  function demoHTML(a, e) {
    const hand = `<div class="dh">${e}</div>`;
    return ({ point: `<div class="tgt"></div><div class="trail"></div>${hand}`, pinch: `<div class="rip"></div>${hand}<div class="lab">Click! ✓</div>`, scroll: `<div class="lines">${"<i></i>".repeat(6)}</div>${hand}`,
      flick: `<div class="lab l">◀ Back</div><div class="lab r">Forward ▶</div>${hand}`, tabs: `<div class="strip"><i></i><i></i><i></i></div>${hand}`, thumb: `<div class="mag">🔍</div>${hand}`,
      palm: `<div class="rip"></div>${hand}<div class="lab">⏸ Paused</div>`, horns: `<div class="rip"></div>${hand}<div class="lab">↻ Refresh</div>` })[a] || hand;
  }

  return { $, clamp, store, stars, starsHTML, sfx, fx, cam, diagnose, demoHTML };
})();

/* Mars Jarvis – 3D-Punktgesicht
   Ein Gesicht aus ~2500 leuchtenden Punkten, perspektivisch in 3D gerendert (Canvas).
   Dreht den Kopf leicht, folgt Finger/Maus, blinzelt, Augen werden beim Zuhören hellblau,
   Kiefer und Lippen bewegen sich beim Sprechen synchron zu den Wörtern. */
(function () {
  const MJ = (window.MJ = window.MJ || {});
  const reduced = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const EYES = [[-0.29, 0.14], [0.29, 0.14]], ERX = 0.13, ERY = 0.05, MY = -0.5, MW = 0.2;

  let P = null, views = [], running = false;
  let amp = 0, pulse = 0, openS = 0;
  const look = { x: 0, y: 0 }, lookT = { x: 0, y: 0 };
  let lastPointer = 0, nextDrift = 0, blinkStart = -1e9, nextBlink = performance.now() + 2500;

  /* ---------- Kopfform ---------- */
  function halfW(y) {
    if (y >= 1 || y <= -1) return 0;
    let w = 0.78 * Math.pow(1 - y * y, y > 0 ? 0.3 : 0.22);
    if (y < -0.15) w *= 1 - 0.3 * Math.pow((-y - 0.15) / 0.85, 1.6);
    return w;
  }
  const g2 = (x, y, cx, cy, sx, sy) => Math.exp(-((x - cx) ** 2 / (2 * sx * sx) + (y - cy) ** 2 / (2 * sy * sy)));
  function shell(x, y) {
    const w = halfW(y) || 1e-3, u = x / w;
    return 0.62 * Math.sqrt(Math.max(0, 1 - u * u)) * Math.sqrt(Math.max(0, 1 - y * y * 0.55));
  }
  function depth(x, y) {
    let z = shell(x, y);
    z += 0.26 * g2(x, y, 0, -0.12, 0.06, 0.15);                                   // Nasenrücken
    z += 0.11 * g2(x, y, 0, -0.27, 0.06, 0.05);                                   // Nasenspitze
    z -= 0.09 * (g2(x, y, -0.29, 0.13, 0.12, 0.08) + g2(x, y, 0.29, 0.13, 0.12, 0.08)); // Augenhöhlen
    z += 0.09 * (g2(x, y, -0.27, 0.25, 0.18, 0.045) + g2(x, y, 0.27, 0.25, 0.18, 0.045)); // kräftiger Brauenbogen
    z += 0.04 * (g2(x, y, -0.5, -0.58, 0.1, 0.1) + g2(x, y, 0.5, -0.58, 0.1, 0.1)); // Kieferwinkel
    z += 0.05 * (g2(x, y, -0.4, -0.12, 0.12, 0.12) + g2(x, y, 0.4, -0.12, 0.12, 0.12)); // Wangen
    z += 0.05 * g2(x, y, 0, -0.5, 0.15, 0.06);                                    // Lippen
    z += 0.07 * g2(x, y, 0, -0.84, 0.2, 0.08);                                    // breites Kinn
    return z;
  }

  /* ---------- Gitter-Kopf: ganzer menschlicher Kopf als holografisches Drahtgitter ----------
     Koordinaten: x rechts, y oben, z zum Betrachter. Der Kopf entsteht aus Breiten-/Längenkreisen
     (wie ein 3D-Scan), das Gesicht bekommt Nase, Brauenbogen, Augenhöhlen, Wangen, Lippen, Kinn, Ohren. */
  const jawAt = (x, y) => Math.min(1, Math.max(0, (MY - 0.02 - y) / 0.09)) * Math.max(0, 1 - (Math.abs(x) / 0.44) ** 2);
  let G = null, mode = 'dots';
  const HB = 1.0, HC = 0.86; let HA = 0.74;                       // Halbachsen: Breite, Höhe, Tiefe
  const VAR = { jarvis: { jaw: 0.27, tri: false, eye: 0.9, ha: 0.76, nose: 1.1, brow: 1.7, lip: 0.85, square: true }, stella: { jaw: 0.44, tri: true, eye: 1.18, ha: 0.71, nose: 0.8, brow: 0.8, lip: 1.25 } };
  let V = VAR.jarvis;
  const narrow = (y) => {
    if (V.square) {                                            // männlich: breiter, kantiger Unterkiefer, breites Kinn
      if (y > 0.55) return 1 - 0.04 * (y - 0.55) / 0.45;
      if (y > -0.38) return 1;
      if (y > -0.52) return 1 - 0.06 * (-y - 0.38) / 0.14;           // Kieferwinkel
      return 0.94 - 0.46 * Math.min(1, (-y - 0.52) / 0.44);          // gerade, scharfe Linie zum Kinn
    }
    return y < -0.1 ? 1 - V.jaw * Math.pow(Math.min(1, (-y - 0.1) / 0.9), 1.45) : 1 - 0.06 * Math.max(0, y - 0.55) / 0.45;
  };
  function bumps(x, y) {                                       // Gesichtsrelief (nur vorne)
    return V.nose * (holoDeep > 1 ? 0.62 : 1) * (0.24 * g2(x, y, 0, -0.1, holoDeep > 1 ? (V.square ? 0.068 : 0.085) : 0.06, 0.16) + 0.1 * g2(x, y, 0, -0.26, holoDeep > 1 ? 0.1 : 0.075, 0.055))          // Nasenrücken, Spitze
      + 0.035 * (g2(x, y, -0.07, -0.3, 0.035, 0.03) + g2(x, y, 0.07, -0.3, 0.035, 0.03))           // Nasenflügel
      - 0.1 * (g2(x, y, -0.29, 0.13, 0.11, 0.075) + g2(x, y, 0.29, 0.13, 0.11, 0.075))             // Augenhöhlen
      + 0.035 * (g2(x, y, -0.29, 0.13, 0.07, 0.04) + g2(x, y, 0.29, 0.13, 0.07, 0.04))             // Augäpfel
      + 0.085 * V.brow * (g2(x, y, -0.27, 0.27, 0.17, 0.045) + g2(x, y, 0.27, 0.27, 0.17, 0.045))           // Brauenbogen
      + 0.06 * (g2(x, y, -0.42, -0.06, 0.11, 0.1) + g2(x, y, 0.42, -0.06, 0.11, 0.1))              // Wangenknochen
      - 0.03 * (g2(x, y, -0.36, -0.36, 0.1, 0.12) + g2(x, y, 0.36, -0.36, 0.1, 0.12))              // Wangen leicht eingefallen
      + V.lip * (0.05 * g2(x, y, 0, -0.44, 0.15, 0.035) + 0.045 * g2(x, y, 0, -0.56, 0.14, 0.035))           // Ober-/Unterlippe
      + 0.03 * g2(x, y, 0, -0.37, 0.03, 0.04)                                                       // Philtrum
      + (V.square ? 0.06 * g2(x, y, 0, -0.86, 0.13, 0.06) + 0.06 * (g2(x, y, -0.52, -0.52, 0.07, 0.07) + g2(x, y, 0.52, -0.52, 0.07, 0.07))  // markantes Kinn, Kieferwinkel
                  + 0.05 * (g2(x, y, -0.44, -0.02, 0.08, 0.06) + g2(x, y, 0.44, -0.02, 0.08, 0.06))                                                // hohe Wangenknochen
                  - 0.06 * (g2(x, y, -0.38, -0.36, 0.08, 0.13) + g2(x, y, 0.38, -0.36, 0.08, 0.13))                                              // hohle Wangen
                  - 0.035 * (g2(x, y, -0.29, 0.14, 0.1, 0.06) + g2(x, y, 0.29, 0.14, 0.1, 0.06))                                                 // tiefliegende Augen
        : 0.05 * g2(x, y, 0, -0.82, 0.16, 0.07));                                                  // Kinn
  }
  const wOf = (sphi) => (V.square && sphi < 0 ? Math.pow(1 - Math.pow(Math.abs(sphi), 3), 1 / 3) : Math.pow(Math.max(0, 1 - sphi * sphi), 0.41));
  function headPt(phi, lam) {                                  // phi: Breite (-pi/2..pi/2), lam: Länge (0 = vorne)
    const sphi = Math.sin(phi), y = HB * Math.sign(sphi) * Math.pow(Math.abs(sphi), 1.08), w = wOf(sphi) * narrow(y);
    let x = HA * w * Math.sin(lam), z = HC * w * Math.cos(lam);
    const front = Math.max(0, Math.cos(lam));
    if (z < 0) z *= 1.18 - 0.3 * Math.max(0, -y) + 0.06 * Math.max(0, y); // Hinterkopf ausladender, unten zum Nacken schmaler
    z += bumps(x, y) * 1.25 * holoDeep * front * front;
    if (V.square) {                                             // volles Haar oben, vorne über der Stirn
      const hairLine = 0.5 + 0.12 * Math.abs(Math.sin(lam)) - 0.15 * Math.max(0, -Math.cos(lam));
      const hv = Math.max(0, Math.min(1, (y - hairLine) / 0.25));
      if (hv > 0) { const wav = 0.035 * Math.sin(lam * 7 + y * 9) * Math.cos(lam * 3 - y * 5); const sc = 1 + hv * (0.11 + wav); x *= sc; z *= sc; }
    }
    if (z < 0 && y < -0.15) x *= 1 - 0.32 * Math.min(1, (-y - 0.15) / 0.75) * Math.min(1, -z / 0.5); // Nacken schmaler
    const side = Math.abs(Math.sin(lam)), sgn = Math.sign(Math.sin(lam)) || 1;   // Ohren
    const ear = g2(y, z, 0.06, -0.08, 0.11, 0.055) * side ** 8;
    x += sgn * 0.09 * ear;
    return { x, y, z };
  }
  function frontPt(x, y) {                                     // Punkt auf der Gesichtsfläche zu (x, y)
    const yy = Math.max(-1, Math.min(1, y / HB)), sphi = Math.sign(yy) * Math.pow(Math.abs(yy), 1 / 1.08);
    const phi = Math.asin(sphi), w = HA * wOf(sphi) * narrow(y);
    const lam = Math.asin(Math.max(-1, Math.min(1, x / Math.max(1e-3, w))));
    return headPt(phi, lam);
  }
  function buildMesh() {
    V = F ? VAR.stella : VAR.jarvis; HA = V.ha; holoDeep = 1;
    const NLAT = 54, NLON = 84, grid = [], neck = [];
    for (let i = 0; i <= NLAT; i++) {
      const phi = Math.PI / 2 - (i / NLAT) * (Math.PI / 2 + 1.22), row = [];
      for (let j = 0; j <= NLON; j++) {
        const lam = -Math.PI + (2 * Math.PI * j) / NLON, p = headPt(phi, lam);
        let hole = false;
        if (p.z > 0) {
          for (const [ex, ey] of EYES) if (((p.x - ex) / (ERX * 1.02)) ** 2 + ((p.y - ey) / (ERY * 1.25)) ** 2 < 1) hole = true;
          if (Math.abs(p.x) < MW * 0.9 && Math.abs(p.y - MY) < 0.02) hole = true;
        }
        p.j = p.z > 0 ? jawAt(p.x, p.y) : 0; p.hole = hole;
        row.push(p);
      }
      grid.push(row);
    }
    for (let i = 0; i <= 18; i++) {                            // Hals und Schultern (Vorderseite)
      const v = i / 18, sm = v < 0.18 ? 0 : Math.min(1, (v - 0.18) / 0.4), s2 = sm * sm * (3 - 2 * sm), row = [];
      for (let j = 0; j <= 32; j++) {
        const u = -1 + 2 * j / 32;
        row.push({ x: u * (0.31 + 0.78 * s2), y: -0.56 - 0.9 * v - 0.26 * s2 * u * u, z: -0.14 + (0.33 + 0.12 * s2) * Math.sqrt(Math.max(0, 1 - u * u * 0.95)), j: 0, fade: Math.max(0, 1 - Math.max(0, v - 0.5) / 0.5) ** 1.2 });
      }
      neck.push(row);
    }
    return { grid, neck };
  }

  /* ---------- Punkte erzeugen (einmal) ---------- */
  function build(female) {
    const pts = [];
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const jawW = (x, y) => Math.min(1, Math.max(0, (MY - 0.02 - y) / 0.09)) * Math.max(0, 1 - (Math.abs(x) / 0.44) ** 2);
    const step = 0.03;
    for (let y = -1; y <= 1; y += step) {
      for (let x = -0.8; x <= 0.8; x += step) {
        const jx = x + (rnd() - 0.5) * step * 0.85, jy = y + (rnd() - 0.5) * step * 0.85;
        if (Math.abs(jx) >= halfW(jy)) continue;
        let hole = false;
        for (const [ex, ey] of EYES) if (((jx - ex) / ERX) ** 2 + ((jy - ey) / ERY) ** 2 < 1.15) hole = true;
        if (Math.abs(jx) < MW * 0.96 && Math.abs(jy - MY) < 0.02) hole = true;
        if (!hole) pts.push({ x: jx, y: jy, z: depth(jx, jy), t: 0, j: jawW(jx, jy) });
        if (rnd() < 0.32) pts.push({ x: jx, y: jy, z: -shell(jx, jy) * 0.92, t: 9, j: 0 }); // Hinterkopf
        if (jy > 0.56 - 0.35 * jx * jx) {                                                  // kurze Haare
          pts.push({ x: jx + (rnd() - 0.5) * 0.02, y: jy + (rnd() - 0.5) * 0.02, z: depth(jx, jy) + 0.035, t: 11 });
          pts.push({ x: jx, y: jy, z: -shell(jx, jy) * 0.92 - 0.03, t: 11, back: 1 });
        }
        const lipZone = Math.abs(jx) < 0.25 && Math.abs(jy - MY) < 0.06;
        const beard = (jy < -0.3 && !lipZone && Math.abs(jx) < halfW(jy) * 0.97) || (jy > -0.46 && jy < -0.37 && Math.abs(jx) < 0.2);
        if (!female && beard && rnd() < 0.75) pts.push({ x: jx + (rnd() - 0.5) * 0.015, y: jy + (rnd() - 0.5) * 0.015, z: depth(jx, jy) + 0.015, t: 12, j: jawW(jx, jy) });
      }
    }
    EYES.forEach(([ex, ey], e) => {
      for (let k = 0; k <= 26; k++) {
        const a = (k / 26) * Math.PI, x = ex + ERX * Math.cos(a);
        pts.push({ x, y: ey + ERY * Math.sin(a) * 1.05, z: depth(x, ey) + 0.02, t: 1, e });
        pts.push({ x, y: ey - ERY * Math.sin(a) * 0.8, z: depth(x, ey) + 0.02, t: 2, e });
      }
      for (let k = 0; k < 14; k++) { const a = (k / 14) * Math.PI * 2; pts.push({ x: ex + 0.036 * Math.cos(a), y: ey + 0.036 * Math.sin(a), z: depth(ex, ey) + 0.03, t: 3, e }); }
      for (let k = 0; k < 6; k++) { const a = (k / 6) * Math.PI * 2; pts.push({ x: ex + 0.014 * Math.cos(a), y: ey + 0.014 * Math.sin(a), z: depth(ex, ey) + 0.035, t: 3, e }); }
      for (let row = 0; row < 2; row++) for (let k = 0; k <= 18; k++) {
        const f = k / 18, x = ex + (f - 0.5) * 0.32 * (e ? -1 : 1), inner = e ? 1 - f : f;
        const y = ey + 0.1 + 0.012 * Math.sin(f * Math.PI) - inner * 0.012 - row * 0.016;
        pts.push({ x, y, z: depth(x, y) + 0.025, t: 4 });
      }
    });
    for (let k = 0; k <= 14; k++) { const y = 0.06 - k * 0.022; pts.push({ x: 0, y, z: depth(0, y) + 0.01, t: 7 }); }
    for (let k = 0; k <= 10; k++) { const a = Math.PI * (0.15 + 0.7 * k / 10), x = 0.075 * Math.cos(a) * (k < 5 ? -1 : 1), y = -0.3 + 0.03 * Math.sin(a); pts.push({ x: (k < 5 ? -1 : 1) * Math.abs(0.03 + 0.05 * Math.sin(a)), y, z: depth(x, y) + 0.01, t: 7 }); }
    for (let k = 0; k <= 28; k++) {
      const x = -MW + (k / 28) * MW * 2, q = 1 - (x / MW) ** 2;
      pts.push({ x, y: MY + 0.018 + 0.016 * q + 0.008 * Math.cos(x * 28) * q, z: depth(x, MY) + 0.02, t: 5 });
      pts.push({ x, y: MY - 0.018 - 0.028 * q, z: depth(x, MY) + 0.02, t: 6, j: 1 });
    }
    for (let y = -0.88; y > -1.45; y -= 0.035) for (let a = 0; a < Math.PI * 2; a += 0.11) {      // Hals
      pts.push({ x: 0.36 * Math.cos(a + rnd() * 0.05), y: y + (rnd() - 0.5) * 0.02, z: 0.3 * Math.sin(a) - 0.12, t: 10 });
    }
    if (female) { // Stella: lange Haare seitlich und im Nacken
      for (let side = -1; side <= 1; side += 2) for (let k = 0; k < 330; k++) {
        const y = 0.62 - rnd() * 1.95, yy = Math.max(-0.9, Math.min(0.9, y));
        pts.push({ x: side * (halfW(yy) + 0.025 + rnd() * 0.13 + Math.max(0, -y) * 0.03), y, z: -0.02 - rnd() * 0.3, t: 11 });
      }
    }
    for (let k = 0; k < 46; k++) pts.push({ a: rnd() * Math.PI * 2, r: 1.0 + rnd() * 0.3, y: (rnd() - 0.5) * 1.6, sp: 0.00012 + rnd() * 0.00018, t: 8 }); // schwebende Teilchen
    return pts;
  }

  /* ---------- Leuchtpunkte als Sprites ---------- */
  function sprite(rgb) {
    const c = document.createElement('canvas'); c.width = c.height = 32;
    const x = c.getContext('2d'), g = x.createRadialGradient(16, 16, 0, 16, 16, 16);
    g.addColorStop(0, `rgba(255,255,255,1)`); g.addColorStop(0.22, `rgba(${rgb},1)`); g.addColorStop(0.55, `rgba(${rgb},.28)`); g.addColorStop(1, `rgba(${rgb},0)`);
    x.fillStyle = g; x.fillRect(0, 0, 32, 32); return c;
  }
  let SPR = null, F = false;
  const OPT = { motion: 1, scan: true, follow: true };
  /* Farbpalette: alle Gesichtsfarben werden aus einer Grundfarbe abgeleitet (heller → Richtung Weiß, dunkler → Richtung Schwarz) */
  let TH = [109, 184, 255], TH_H = 208;
  const lum = (r, g, b) => (r + g + b) / 765;
  function C(r, g, b) {
    const L = lum(r, g, b), b0 = lum(...TH);
    let out;
    if (L <= b0) { const k = L / b0; out = TH.map((v) => v * k); }
    else { const k = (L - b0) / (1 - b0); out = TH.map((v) => v + (255 - v) * k); }
    return out.map((v) => Math.round(Math.max(0, Math.min(255, v)))).join(',');
  }
  function makeSprites() { SPR = { c: sprite(C(109, 184, 255)), o: sprite(C(190, 220, 255)), w: sprite(C(240, 248, 255)) }; }
  function hueOf([r, g, b]) { r /= 255; g /= 255; b /= 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn; if (!d) return 0; let h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; return Math.round(h * 60 + 360) % 360; }

  /* ---------- Einbinden ---------- */
  function svg() { return '<div class="jf3"><canvas aria-label="3D-Gesicht von Jarvis" role="img"></canvas><div class="reactor-state jf-state">Bereit</div></div>'; }

  function refresh() {
    if (!P) P = build(F);
    if (!SPR) makeSprites();
    views.forEach((v) => v.ro && v.ro.disconnect());
    views = Array.from(document.querySelectorAll('.jf3 canvas')).map((cv) => {
      const v = { cv, ctx: cv.getContext('2d'), w: 0, h: 0, dpr: 1 };
      const fit = () => { const r = cv.getBoundingClientRect(); v.dpr = Math.min(window.devicePixelRatio || 1, 2); v.w = r.width; v.h = r.height; cv.width = Math.max(1, r.width * v.dpr); cv.height = Math.max(1, r.height * v.dpr); };
      v.ro = new ResizeObserver(fit); v.ro.observe(cv); fit();
      return v;
    });
    if (views.length && !running) { running = true; requestAnimationFrame(frame); }
  }

  function frame(now) {
    if (!views.length) { running = false; return; }
    if (!document.hidden) { step(now); for (const v of views) if (v.cv.offsetParent && v.w > 10) draw(v, now); }
    requestAnimationFrame(frame);
  }

  let lid = 1, st = 'idle';
  function step(now) {
    st = document.body.dataset.voice || 'idle';
    const speaking = st === 'speaking', alert = st === 'awake' || st === 'ptt';
    const tgt = speaking ? 0.3 + 0.35 * Math.abs(Math.sin(now * 0.017)) * Math.abs(Math.sin(now * 0.0071 + 1)) + pulse : 0;
    pulse *= 0.9;
    amp += (Math.min(tgt, 1.1) - amp) * (speaking ? 0.35 : 0.15);
    openS += ((speaking ? amp : alert ? 0.12 : 0) - openS) * 0.3;
    if (now - lastPointer > 2500 && now > nextDrift) {
      lookT.x = alert ? 0 : (Math.random() * 2 - 1) * 0.6 * Math.min(1, OPT.motion); lookT.y = alert ? 0 : (Math.random() * 2 - 1) * 0.35 * Math.min(1, OPT.motion);
      nextDrift = now + 1800 + Math.random() * 2800;
    }
    look.x += (lookT.x - look.x) * 0.06; look.y += (lookT.y - look.y) * 0.06;
    if (now > nextBlink) { blinkStart = now; nextBlink = now + 2200 + Math.random() * 4200; if (Math.random() < 0.18) nextBlink = now + 280; }
    const b = (now - blinkStart) / 180;
    lid = reduced ? 1 : Math.max(0.05, b >= 0 && b <= 1 ? Math.abs(1 - b * 2) : 1) * (alert ? 1.15 : 1);
  }

  function draw(v, now) {
    const { ctx, dpr } = v, W = v.w, H = v.h, cx = W / 2, cy = H * 0.5, R = Math.min(W, H) * 0.36;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.globalCompositeOperation = 'lighter';
    const speaking = st === 'speaking', alert = st === 'awake' || st === 'ptt';
    if (mode === 'holo') {
      const sway = reduced ? 0 : OPT.motion * Math.sin(now * 0.00045) * 0.12, yaw = (V.square ? -0.22 : 0) + sway + look.x * 0.25, pitch = -0.02 + look.y * 0.15;
      drawHolo(v, now, { cyw: Math.cos(yaw), syw: Math.sin(yaw), cp: Math.cos(pitch), sp: Math.sin(pitch), F: 3.2, speaking, alert });
      return;
    }

    // HUD-Ring aus Punkten
    const rr = Math.min(W, H) * 0.47, rot = reduced ? 0 : now * 0.00008;
    for (let k = 0; k < 96; k++) {
      const a = (k / 96) * Math.PI * 2 + rot, big = k % 8 === 0, s = big ? 3.2 : 1.8;
      ctx.globalAlpha = big ? 0.9 : 0.45;
      ctx.drawImage(SPR.c, cx + Math.cos(a) * rr - s * 2, cy + Math.sin(a) * rr - s * 2, s * 4, s * 4);
    }
    for (let k = 0; k < 2; k++) {
      for (let i = 0; i < 14; i++) {
        const a = -rot * 2.2 + k * Math.PI + i * 0.035, r2 = rr * 0.92;
        ctx.globalAlpha = 0.8; ctx.drawImage(SPR.o, cx + Math.cos(a) * r2 - 5, cy + Math.sin(a) * r2 - 5, 10, 10);
      }
    }

    const sway = reduced ? 0 : OPT.motion * Math.sin(now * 0.00045) * 0.18;
    const yaw = (mode === 'mesh' ? sway * 0.8 : mode === 'pts' ? (V.square ? -0.2 : 0) + sway * 0.7 : sway) + look.x * 0.3, pitch = -0.04 + look.y * 0.2 + (reduced ? 0 : Math.sin(now * 0.0006) * 0.03);
    const cyw = Math.cos(yaw), syw = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch), F = 3.2;
    const scanY = OPT.scan ? 1.3 - (((now * 0.00035) % 1) * 2.6) : 99;
    const browOff = alert ? 0.025 : speaking ? 0.008 * Math.sin(now * 0.006) : 0;
    const dot = R * 0.0135;

    if (mode === 'pts') { drawPtsHead(ctx, now, { cx, cy, R, cyw, syw, cp, sp, F, scanY, speaking, alert }); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; return; }
    if (mode === 'mesh') { drawMesh(ctx, now, { cx, cy, R, cyw, syw, cp, sp, F, scanY, speaking, alert }); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; return; }

    for (const p of P) {
      let x, y, z, a = 1, s = 1, spr = SPR.c;
      if (p.t === 8) {
        const an = p.a + now * p.sp;
        x = Math.cos(an) * p.r; z = Math.sin(an) * p.r * 0.8; y = p.y; a = 0.35; s = 0.8;
      } else {
        x = p.x; y = p.y; z = p.z;
        if (p.t === 1 || p.t === 2) { const ey = EYES[p.e][1]; y = ey + (y - ey) * lid; a = 1; s = 1.5; spr = alert ? SPR.o : SPR.w; }
        else if (p.t === 3) { const [ex, ey] = EYES[p.e]; x += look.x * 0.04; y = ey + (y - ey + look.y * 0.015) * Math.min(1, lid); z += 0.01; a = lid < 0.35 ? 0.1 : 1; s = 1.7; spr = alert ? SPR.o : speaking ? SPR.w : SPR.c; }
        else if (p.t === 4) { y += browOff; s = 1.4; spr = SPR.w; a = 0.8; }
        else if (p.t === 5) { y += openS * 0.012; s = 1.5; spr = speaking ? SPR.w : alert ? SPR.o : SPR.c; }
        else if (p.t === 6) { y -= openS * 0.1; s = 1.5; spr = speaking ? SPR.w : alert ? SPR.o : SPR.c; }
        else if (p.j && p.t !== 12) y -= openS * 0.1 * p.j;
        if (p.t === 7) { s = 1.2; a = 0.75; }
        if (p.t === 10) { a = 0.45 * Math.min(1, Math.max(0, (y + 1.45) / 0.45)); s = 0.9; }
        if (p.t === 11) { a = p.back ? 0.35 : 0.7; s = 0.85; }
        if (p.t === 12) { a = 0.5; s = 0.7; y -= openS * 0.1 * (p.j || 0); }
        if (p.t === 9) a = 0.3;
      }
      const x1 = x * cyw + z * syw, z1 = -x * syw + z * cyw;
      const y1 = y * cp - z1 * sp, z2 = y * sp + z1 * cp;
      const k = F / (F - z2);
      const sx = cx + x1 * R * k, sy = cy - y1 * R * k;
      let bri = 0.08 + 0.92 * Math.min(1, Math.max(0, (z2 + 0.45) / 1.15)) ** 1.6;
      if (p.t === 0) bri *= 0.75;
      bri += 0.6 * Math.exp(-((y - scanY) ** 2) / 0.003);
      const r = dot * k * s * (0.7 + 0.5 * Math.min(1, Math.max(0, (z2 + 0.6) / 1.2)));
      ctx.globalAlpha = Math.min(1, p.t >= 1 && p.t <= 7 ? Math.max(a * bri, a * 0.85) : a * bri);
      ctx.drawImage(spr, sx - r, sy - r, r * 2, r * 2);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  function drawMesh(ctx, now, o) {
    if (!G) G = buildMesh();
    const { cx, cy, R, cyw, syw, cp, sp, F, scanY, speaking, alert } = o;
    const RR = R * 0.78, ocy = cy - R * 0.12;
    const proj = (x, y, z) => {
      const x1 = x * cyw + z * syw, z1 = -x * syw + z * cyw;
      const y1 = y * cp - z1 * sp, z2 = y * sp + z1 * cp, k = F / (F - z2);
      return [cx + x1 * RR * k, ocy - y1 * RR * k, z2, k, y];
    };
    const B = 8, paths = Array.from({ length: B }, () => []);
    const project = (rows) => rows.map((r) => r.map((v) => { const y = v.y - (v.j ? openS * 0.1 * v.j : 0); const q = proj(v.x, y, v.z); q.hole = v.hole; q.fade = v.fade == null ? 1 : v.fade; return q; }));
    const P = project(G.grid), N = project(G.neck);
    const seen = new Set();
    const push = (a, b, key, light, fade) => {
      if (seen.has(key)) return; seen.add(key);
      let bri = (0.25 + 0.75 * light) * (0.35 + 0.65 * Math.min(1, Math.max(0, ((a[2] + b[2]) / 2 + 0.55) / 1.2)));
      bri += 0.5 * Math.exp(-(((a[4] + b[4]) / 2 - scanY) ** 2) / 0.004);
      bri *= fade;
      paths[Math.max(0, Math.min(B - 1, Math.floor(bri * B)))].push(a, b);
    };
    const quads = (Q, tag) => {
      for (let i = 0; i + 1 < Q.length; i++) for (let j = 0; j + 1 < Q[i].length; j++) {
        const a = Q[i][j], b = Q[i][j + 1], c = Q[i + 1][j + 1], d = Q[i + 1][j];
        if (a.hole || b.hole || c.hole || d.hole) continue;
        const area = (a[0] * b[1] - b[0] * a[1]) + (b[0] * c[1] - c[0] * b[1]) + (c[0] * d[1] - d[0] * c[1]) + (d[0] * a[1] - a[0] * d[1]);
        if (area <= 0) continue;                                // Rückseite: verdeckt
        const diag = Math.hypot(c[0] - a[0], c[1] - a[1]) * Math.hypot(d[0] - b[0], d[1] - b[1]) || 1;
        const light = Math.min(1, Math.max(0, area / diag)) ** 0.6;   // frontal = hell, schräg = dunkler
        const f = Math.min(a.fade, c.fade);
        push(a, b, tag + i + ',' + j + 'h', light, f); push(d, c, tag + (i + 1) + ',' + j + 'h', light, f);
        push(a, d, tag + i + ',' + j + 'v', light, f); push(b, c, tag + i + ',' + (j + 1) + 'v', light, f);
        if (V.tri && tag === 'g' && (i + j) % 1 === 0) push((i + j) % 2 ? a : b, (i + j) % 2 ? c : d, tag + i + ',' + j + 'd', light * 0.85, f);
      }
    };
    quads(N, 'n'); quads(P, 'g');
    const col = alert ? C(200,230,255) : C(125,195,255);
    for (const pass of [[3.4, 0.09], [1.0, 0.8]]) {
      ctx.lineWidth = pass[0] * Math.max(0.6, R / 260);
      for (let b = 0; b < B; b++) {
        const segs = paths[b]; if (!segs.length) continue;
        ctx.strokeStyle = `rgba(${col},${(((b + 1) / B) * pass[1]).toFixed(3)})`;
        ctx.beginPath();
        for (let s = 0; s < segs.length; s += 2) { ctx.moveTo(segs[s][0], segs[s][1]); ctx.lineTo(segs[s + 1][0], segs[s + 1][1]); }
        ctx.stroke();
      }
    }
    // Knotenpunkte (nur vorne)
    const dot = R * 0.0095;
    for (let i = 0; i < P.length; i++) for (let j = 0; j < P[i].length; j++) {
      const q = P[i][j]; if (q.hole || q[2] < 0.15) continue;
      ctx.globalAlpha = Math.min(1, (q[2] - 0.15) / 0.6) * 0.85; const r = dot * q[3];
      ctx.drawImage(SPR.c, q[0] - r * 2, q[1] - r * 2, r * 4, r * 4);
    }
    const line = (pts, rgb, a, w) => { ctx.globalAlpha = 1; ctx.strokeStyle = `rgba(${rgb},${a})`; ctx.lineWidth = w; ctx.beginPath(); pts.forEach((q, i) => (i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]))); ctx.stroke(); };
    const onFace = (x, y, dz) => { const p = frontPt(x, y); return proj(p.x, p.y, p.z + dz); };
    const lw = Math.max(1, R / 200);
    // Augenbrauen: drei feine Linien je Seite, heben sich beim Zuhören
    const browUp = alert ? 0.03 : speaking ? 0.008 * Math.sin(now * 0.006) : 0;
    for (const sg of [-1, 1]) for (let k = 0; k < 3; k++) {
      const pts = [];
      for (let t = 0; t <= 14; t++) { const u = t / 14, x = sg * (0.1 + u * 0.34), y = 0.255 + browUp + 0.045 * Math.sin(Math.PI * (0.25 + u * 0.75)) - u * 0.02 + k * 0.012; pts.push(onFace(x, y, 0.025)); }
      line(pts, alert ? C(225,242,255) : C(190,225,255), 0.75 - k * 0.18, lw * 1.3);
    }
    // Augen: Lidränder (mandelförmig) + Iris
    for (const [ex, ey] of EYES) {
      const up = [], lo = [];
      for (let t = 0; t <= 18; t++) { const u = -1 + (2 * t) / 18, x = ex + u * ERX, h = Math.sqrt(Math.max(0, 1 - u * u)); up.push(onFace(x, ey + ERY * 1.15 * h * lid, 0.012)); lo.push(onFace(x, ey - ERY * 0.8 * h * lid, 0.012)); }
      line(up, C(200,232,255), 0.6, lw); line(lo, C(170,215,255), 0.4, lw * 0.8);
      if (lid > 0.3) {
        const q = onFace(ex + look.x * 0.035, ey + look.y * 0.012, 0.03), r = R * 0.075 * V.eye * q[3];
        ctx.globalAlpha = 0.55; ctx.drawImage(SPR.c, q[0] - r * 1.6, q[1] - r * 1.6, r * 3.2, r * 3.2);   // Leuchten
        ctx.globalAlpha = 1; ctx.drawImage(alert ? SPR.w : SPR.o, q[0] - r * 0.55, q[1] - r * 0.55, r * 1.1, r * 1.1); // Iris
        ctx.strokeStyle = `rgba(${C(150,215,255)},0.9)`; ctx.lineWidth = lw; ctx.beginPath(); ctx.arc(q[0], q[1], r * 0.42, 0, Math.PI * 2); ctx.stroke();
      }
    }
    // Nase: Nasenflügel und Nasenspitze
    for (const sg of [-1, 1]) { const pts = []; for (let t = 0; t <= 10; t++) { const a = Math.PI * (0.15 + 0.85 * t / 10), x = sg * (0.03 + 0.06 * Math.sin(a)), y = -0.29 + 0.045 * Math.cos(a); pts.push(onFace(x, y, 0.02)); } line(pts, C(170,215,255), 0.8, lw); }
    { const pts = []; for (let t = 0; t <= 8; t++) { const x = -0.035 + 0.07 * t / 8; pts.push(onFace(x, -0.315 - 0.012 * Math.sin(Math.PI * t / 8), 0.02)); } line(pts, C(190,225,255), 0.7, lw); }
    // Lippen
    const lip = (dy, drop) => { const pts = []; for (let t = 0; t <= 20; t++) { const u = -1 + 2 * t / 20, x = u * MW, bow = dy > 0 ? 0.022 * Math.cos(u * Math.PI / 2) - 0.008 * Math.exp(-(u * u) / 0.02) + 0.006 * Math.exp(-((Math.abs(u) - 0.22) ** 2) / 0.01) : 0.026 * Math.cos(u * Math.PI / 2); pts.push(onFace(x, MY + (dy > 0 ? bow : -bow) - drop, 0.015)); } return pts; };
    line(lip(1, -0.003), speaking ? C(235,245,255) : C(175,218,255), 0.9, lw * 1.2);
    line(lip(-1, openS * 0.1), speaking ? C(235,245,255) : C(175,218,255), 0.8, lw * 1.2);
  }

  /* ---------- Punkte-Kopf: ganzer Kopf aus leuchtenden Punkten, mit Licht und Schatten ---------- */
  let PK = null;
  function buildPts() {
    V = F ? VAR.stella : VAR.jarvis; HA = V.ha; holoDeep = 1.4;
    const pts = [], NLAT = 96, NLON = 132, e = 0.004;
    let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i <= NLAT; i++) for (let j = 0; j < NLON; j++) {
      const phi = Math.PI / 2 - 0.04 - ((i + (rnd() - 0.5) * 0.7) / NLAT) * (Math.PI / 2 + 1.12);
      const lam = -Math.PI + ((j + (rnd() - 0.5) * 0.7) / NLON) * 2 * Math.PI;
      const p = headPt(phi, lam), a = headPt(phi + e, lam), b = headPt(phi, lam + e);
      const ux = a.x - p.x, uy = a.y - p.y, uz = a.z - p.z, vx = b.x - p.x, vy = b.y - p.y, vz = b.z - p.z;
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
      if (nx * p.x + ny * p.y + nz * (p.z + 0.1) < 0) { nx = -nx; ny = -ny; nz = -nz; }
      let hole = false;
      if (p.z > 0) for (const [ex, ey] of EYES) if (((p.x - ex) / ERX) ** 2 + ((p.y - ey) / (ERY * 1.1)) ** 2 < 1) hole = true;
      if (hole) continue;
      const hair = V.square && p.y > 0.5 + 0.12 * Math.abs(Math.sin(lam)) - 0.15 * Math.max(0, -Math.cos(lam)) + 0.03;
      pts.push({ x: p.x, y: p.y, z: p.z, nx, ny, nz, j: p.z > 0 ? jawAt(p.x, p.y) : 0, hair });
    }
    holoDeep = 1;
    return pts;
  }
  function drawPtsHead(ctx, now, o) {
    if (!PK) PK = buildPts();
    const { cx, cy, R, cyw, syw, cp, sp, F: FF, scanY, speaking, alert } = o;
    const RR = R * 0.95, oy = cy + R * 0.04;
    const L = [-0.3, 0.38, 0.87], dot = R * 0.0095;
    for (const p of PK) {
      const y = p.y - (p.j ? openS * 0.1 * p.j : 0);
      const x1 = p.x * cyw + p.z * syw, z1 = -p.x * syw + p.z * cyw, y1 = y * cp - z1 * sp, z2 = y * sp + z1 * cp;
      const nx1 = p.nx * cyw + p.nz * syw, nz1 = -p.nx * syw + p.nz * cyw, ny1 = p.ny * cp - nz1 * sp, nz2 = p.ny * sp + nz1 * cp;
      if (nz2 < -0.05) continue;                                      // Rückseite verdeckt
      const k = FF / (FF - z2), sx = cx + x1 * RR * k, sy = oy - y1 * RR * k;
      const sh = Math.max(0, nx1 * L[0] + ny1 * L[1] + nz2 * L[2]);
      let bri = 0.1 + 0.9 * sh ** 2.2;
      bri += 0.45 * Math.exp(-((p.y - scanY) ** 2) / 0.003);
      const rim = Math.max(0, 1 - nz2 * 4) * 0.15;                    // Kantenlicht an der Silhouette
      ctx.globalAlpha = Math.min(1, (p.hair ? 0.75 : 1) * (bri + rim));
      const r = dot * k * (p.hair ? 0.9 : 1) * (0.75 + 0.5 * sh);
      ctx.drawImage(SPR.c, sx - r * 2, sy - r * 2, r * 4, r * 4);
    }
    const fp = (x, y, dz) => { const p = frontPt(x, y); const z = p.z + dz; const x1 = p.x * cyw + z * syw, z1 = -p.x * syw + z * cyw, y1 = p.y * cp - z1 * sp, z2 = p.y * sp + z1 * cp, k = FF / (FF - z2); return [cx + x1 * RR * k, oy - y1 * RR * k, k]; };
    // Augen: Lidränder aus Punkten + leuchtende Iris
    for (const [ex, ey] of EYES) {
      for (let t = 0; t <= 26; t++) {
        const u = -1 + (2 * (t % 14)) / 13, up = t < 14, h = Math.sqrt(Math.max(0, 1 - u * u));
        const q = fp(ex + u * ERX * 0.92, ey + (up ? 1.0 : -0.7) * ERY * h * lid, 0.012), r = dot * 0.95 * q[2];
        ctx.globalAlpha = up ? 0.75 : 0.45; ctx.drawImage(SPR.w, q[0] - r * 2, q[1] - r * 2, r * 4, r * 4);
      }
      if (lid > 0.3) { const q = fp(ex + look.x * 0.03, ey + look.y * 0.01, 0.02), r = R * 0.03 * q[2]; ctx.globalAlpha = 1; ctx.drawImage(alert || speaking ? SPR.w : SPR.o, q[0] - r, q[1] - r, r * 2, r * 2); }
    }
    // Lippen aus Punkten
    for (const [dy, drop] of [[1, -0.003], [-1, openS * 0.1]]) for (let t = 0; t <= 22; t++) {
      const u = -1 + 2 * t / 22, bow = 0.018 * Math.cos(u * Math.PI / 2), q = fp(u * MW * 0.85, MY + dy * bow - drop, 0.015), r = dot * 0.9 * q[2];
      ctx.globalAlpha = speaking ? 0.95 : 0.55; ctx.drawImage(speaking ? SPR.w : SPR.o, q[0] - r * 2, q[1] - r * 2, r * 4, r * 4);
    }
  }

  /* ---------- Hologramm: kantiges Low-Poly-Gesicht über einem Projektor ---------- */
  let H = null, holoDeep = 1;
  function buildHolo() {
    V = F ? VAR.stella : VAR.jarvis; HA = V.ha;
    const NLAT = 36, NLON = 36, rows = []; holoDeep = 1.3;
    for (let i = 0; i <= NLAT; i++) {
      const phi = Math.PI / 2 - 0.12 - (i / NLAT) * (Math.PI / 2 + 1.1), row = [];
      for (let j = 0; j <= NLON; j++) {
        const lam = -1.75 + (3.5 * j) / NLON, p = headPt(phi, lam);
        p.j = p.z > 0 ? jawAt(p.x, p.y) : 0;
        let hole = false;
        for (const [ex, ey] of EYES) if (((p.x - ex) / (ERX * 0.95)) ** 2 + ((p.y - ey) / (ERY * 1.1)) ** 2 < 1) hole = true;
        p.eye = hole && p.z > 0; p.hair = V.square && p.y > 0.5 + 0.12 * Math.abs(Math.sin(lam)) - 0.15 * Math.max(0, -Math.cos(lam)) + 0.04;
        row.push(p);
      }
      rows.push(row);
    }
    holoDeep = 1;
    const tris = [];
    for (let i = 0; i < NLAT; i++) for (let j = 0; j < NLON; j++) {
      const a = [i, j], b = [i, j + 1], c = [i + 1, j + 1], d = [i + 1, j];
      if ((i + j) % 2) { tris.push([a, b, c], [a, c, d]); } else { tris.push([a, b, d], [b, c, d]); }
    }
    return { rows, tris };
  }
  function drawHolo(v, now, o) {
    if (!H) H = buildHolo();
    const { ctx } = v, W = v.w, Hh = v.h;
    const { cyw, syw, cp, sp, F: FF, speaking, alert } = o;
    const R = Math.min(W, Hh) * 0.36, cx = W / 2, cy = Hh * 0.43, RR = R * 0.86;
    // Projektor-Sockel und Lichtkegel
    const by = Hh * 0.9, bw = Math.min(W * 0.36, R * 1.15), bh = bw * 0.22;
    ctx.globalCompositeOperation = 'lighter';
    const cone = ctx.createLinearGradient(0, by, 0, cy - R * 0.6);
    cone.addColorStop(0, `rgba(${C(70,160,255)},0.22)`); cone.addColorStop(0.5, `rgba(${C(70,160,255)},0.05)`); cone.addColorStop(1, `rgba(${C(70,160,255)},0)`);
    ctx.fillStyle = cone; ctx.beginPath(); ctx.moveTo(cx - bw * 0.85, by); ctx.lineTo(cx - R * 0.6, cy + R * 0.2); ctx.lineTo(cx + R * 0.6, cy + R * 0.2); ctx.lineTo(cx + bw * 0.85, by); ctx.closePath(); ctx.fill();
    ctx.save(); ctx.translate(cx, by); ctx.scale(1, bh / bw);
    const disc = ctx.createRadialGradient(0, 0, 0, 0, 0, bw);
    disc.addColorStop(0, `rgba(${C(190,235,255)},0.9)`); disc.addColorStop(0.3, `rgba(${C(80,170,255)},0.6)`); disc.addColorStop(0.75, `rgba(${C(40,110,230)},0.25)`); disc.addColorStop(1, `rgba(${C(30,90,200)},0)`);
    ctx.fillStyle = disc; ctx.beginPath(); ctx.arc(0, 0, bw, 0, Math.PI * 2); ctx.fill();
    ctx.lineWidth = 2; const rot = reduced ? 0 : now * 0.0004;
    for (const [rr, al, dash] of [[0.95, 0.9, 0], [0.75, 0.7, 1], [0.55, 0.5, 1], [0.35, 0.6, 0]]) {
      ctx.strokeStyle = `rgba(140,210,255,${al})`; ctx.setLineDash(dash ? [bw * 0.08, bw * 0.05] : []); ctx.lineDashOffset = dash ? -rot * bw * (rr > 0.6 ? 1 : -1.5) : 0;
      ctx.beginPath(); ctx.arc(0, 0, bw * rr, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.setLineDash([]); ctx.restore();
    // Gesicht in eine Zwischenebene zeichnen (für Bildstörungen)
    if (!v.off) { v.off = document.createElement('canvas'); v.octx = v.off.getContext('2d'); }
    const off = v.off, oc = v.octx;
    if (off.width !== v.cv.width || off.height !== v.cv.height) { off.width = v.cv.width; off.height = v.cv.height; }
    oc.setTransform(v.dpr, 0, 0, v.dpr, 0, 0); oc.clearRect(0, 0, W, Hh);
    const bob = reduced ? 0 : Math.sin(now * 0.0012) * R * 0.02;
    const P = H.rows.map((r) => r.map((p) => {
      const y = p.y - (p.j ? openS * 0.1 * p.j : 0);
      const x1 = p.x * cyw + p.z * syw, z1 = -p.x * syw + p.z * cyw;
      const y1 = y * cp - z1 * sp, z2 = y * sp + z1 * cp, k = FF / (FF - z2);
      return { X: x1, Y: y1, Z: z2, sx: cx + x1 * RR * k, sy: cy + bob - y1 * RR * k, eye: p.eye, hair: p.hair, y };
    }));
    const L = [-0.22, 0.38, 0.9], ll = Math.hypot(...L); L[0] /= ll; L[1] /= ll; L[2] /= ll;
    const list = [];
    for (const t of H.tris) {
      const A = P[t[0][0]][t[0][1]], B = P[t[1][0]][t[1][1]], C = P[t[2][0]][t[2][1]];
      const ux = B.X - A.X, uy = B.Y - A.Y, uz = B.Z - A.Z, vx = C.X - A.X, vy = C.Y - A.Y, vz = C.Z - A.Z;
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
      if (nz < 0) { nx = -nx; ny = -ny; nz = -nz; }
      const area = (B.sx - A.sx) * (C.sy - A.sy) - (C.sx - A.sx) * (B.sy - A.sy);
      list.push({ A, B, C, z: (A.Z + B.Z + C.Z) / 3, sh: Math.max(0, nx * L[0] + ny * L[1] + nz * L[2]), eye: A.eye && B.eye && C.eye, hair: A.hair && B.hair && C.hair, ym: (A.y + B.y + C.y) / 3, back: area > 0 });
    }
    list.sort((a, b) => a.z - b.z);
    for (const t of list) {
      if (t.back && t.z < 0) continue;
      const fadeB = Math.min(1, Math.max(0, (t.ym + 0.98) / 0.3));            // unten auflösen
      let l = 6 + 80 * t.sh ** 2.8, a = 0.92 * fadeB;
      if (t.hair) l = 4 + 46 * t.sh ** 3;
      oc.fillStyle = `hsla(${TH_H - 8 * t.sh},${88 - 30 * t.sh ** 3}%,${l}%,${a})`;
      oc.strokeStyle = oc.fillStyle; oc.lineWidth = 0.6;
      oc.beginPath(); oc.moveTo(t.A.sx, t.A.sy); oc.lineTo(t.B.sx, t.B.sy); oc.lineTo(t.C.sx, t.C.sy); oc.closePath(); oc.fill(); oc.stroke();
    }
    // Augen: mandelförmig dunkel, Iris leuchtet
    const fp = (x, y, dz) => { const p = frontPt(x, y); const z = p.z + dz; const x1 = p.x * cyw + z * syw, z1 = -p.x * syw + z * cyw, y1 = p.y * cp - z1 * sp, z2 = p.y * sp + z1 * cp, k = FF / (FF - z2); return [cx + x1 * RR * k, cy + bob - y1 * RR * k, k]; };
    for (const [ex, ey] of EYES) {
      oc.beginPath();
      for (let tt = 0; tt <= 24; tt++) { const u = -1 + (2 * (tt % 13)) / 12, up = tt <= 12; const x = ex + (up ? u : -u) * ERX * 0.95, h = Math.sqrt(Math.max(0, 1 - u * u)); const q = fp(x, ey + (up ? 1.1 : -0.75) * ERY * h * lid, 0.01); tt ? oc.lineTo(q[0], q[1]) : oc.moveTo(q[0], q[1]); }
      oc.closePath(); oc.fillStyle = `rgba(${C(4,14,34)},0.9)`; oc.fill();
      if (lid > 0.3) { const q = fp(ex + look.x * 0.03, ey + look.y * 0.01, 0.02), r = R * 0.028 * q[2]; const g = oc.createRadialGradient(q[0], q[1], 0, q[0], q[1], r * 1.6); g.addColorStop(0, alert || speaking ? `rgba(${C(230,248,255)},1)` : `rgba(${C(150,215,255)},0.95)`); g.addColorStop(0.5, `rgba(${C(70,160,255)},0.6)`); g.addColorStop(1, `rgba(${C(40,110,230)},0)`); oc.fillStyle = g; oc.beginPath(); oc.arc(q[0], q[1], r * 1.6, 0, Math.PI * 2); oc.fill(); }
    }
    // Mund
    const mouth = []; for (let tt = 0; tt <= 10; tt++) { const x = -MW + (2 * MW * tt) / 10, p = frontPt(x, MY - openS * 0.05); const x1 = p.x * cyw + p.z * syw, z1 = -p.x * syw + p.z * cyw, y1 = p.y * cp - z1 * sp, z2 = p.y * sp + z1 * cp, k = FF / (FF - z2); mouth.push([cx + x1 * RR * k, cy + bob - y1 * RR * k]); }
    oc.strokeStyle = `rgba(${C(10,30,70)},0.85)`; oc.lineWidth = Math.max(1.5, R / 90) + openS * R * 0.06; oc.lineCap = 'round';
    oc.beginPath(); mouth.forEach((q, i) => (i ? oc.lineTo(q[0], q[1]) : oc.moveTo(q[0], q[1]))); oc.stroke();
    // Scanlinien
    oc.globalCompositeOperation = 'destination-out'; oc.fillStyle = `rgba(${C(0,0,0)},0.28)`;
    const sl = Math.max(2, R / 70);
    for (let yy = (now * 0.03) % (sl * 2); yy < Hh; yy += sl * 2) oc.fillRect(0, yy, W, sl * 0.8);
    oc.globalCompositeOperation = 'source-over';
    // Auf die Bühne – mit gelegentlichen Bildstörungen (Streifen verrutschen)
    ctx.globalCompositeOperation = 'lighter';
    const glitch = !reduced && OPT.motion > 0 && (now % 3400 < 160 || (speaking && Math.random() < 0.04));
    const flick = 0.82 + 0.12 * Math.sin(now * 0.05) * (Math.random() < 0.1 ? 1 : 0.2);
    ctx.globalAlpha = flick;
    if (!glitch) ctx.drawImage(off, 0, 0, off.width, off.height, 0, 0, W, Hh);
    else {
      const bands = 9, top = cy - R * 1.2, hgt = R * 2.4;
      for (let b = 0; b < bands; b++) {
        const y0 = top + (hgt * b) / bands, hh = hgt / bands, dx = (Math.random() < 0.45 ? (Math.random() - 0.5) * R * 0.25 : 0);
        ctx.drawImage(off, 0, y0 * v.dpr, off.width, hh * v.dpr, dx, y0, W, hh);
      }
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }

  function onPointer(e) {
    if (!OPT.follow) return;
    const vw = window.innerWidth || 1, vh = window.innerHeight || 1;
    lookT.x = Math.max(-1, Math.min(1, (e.clientX / vw) * 2 - 1));
    lookT.y = -Math.max(-1, Math.min(1, (e.clientY / vh) * 2 - 1));
    lastPointer = performance.now();
  }
  window.addEventListener('pointermove', onPointer, { passive: true });
  window.addEventListener('pointerdown', onPointer, { passive: true });

  MJ.Face = { setOptions: (o) => { Object.assign(OPT, o || {}); if (!OPT.follow) { lookT.x = 0; lookT.y = 0; } if (isNaN(OPT.motion)) OPT.motion = 1; }, setTheme: (rgb) => { if (Array.isArray(rgb) && rgb.length === 3) { TH = rgb.slice(); TH_H = hueOf(TH); makeSprites(); } }, setMode: (m) => { mode = m === 'mesh' || m === 'holo' || m === 'pts' ? m : 'dots'; }, svg, refresh, setFemale: (b) => { b = !!b; if (b !== F) { F = b; P = null; G = null; H = null; PK = null; } }, word: () => { pulse = Math.min(0.6, pulse + 0.45); } };
})();

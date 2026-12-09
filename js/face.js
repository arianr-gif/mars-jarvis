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

  /* ---------- Gitter-Kopf (Drahtgitter wie ein holografischer Scan) ---------- */
  const jawAt = (x, y) => Math.min(1, Math.max(0, (MY - 0.02 - y) / 0.09)) * Math.max(0, 1 - (Math.abs(x) / 0.44) ** 2);
  let G = null, mode = 'dots';
  function buildMesh() {
    const NY = 36, NU = 24, front = [], back = [];
    for (let i = 0; i <= NY; i++) {
      const y = 0.985 - 1.97 * i / NY, w = halfW(y), rf = [], rb = [];
      for (let j = 0; j <= NU; j++) {
        const u = -1 + 2 * j / NU, x = u * w * 0.985;
        let hole = false;
        for (const [ex, ey] of EYES) if (((x - ex) / (ERX * 1.05)) ** 2 + ((y - ey) / (ERY * 1.3)) ** 2 < 1) hole = true;
        if (Math.abs(x) < MW * 0.92 && Math.abs(y - MY) < 0.022) hole = true;
        rf.push(hole ? null : { x, y, z: depth(x, y), j: jawAt(x, y) });
        rb.push({ x, y, z: -shell(x, y) * 0.92, j: 0 });
      }
      front.push(rf); back.push(rb);
    }
    return { front, back };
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

  /* ---------- Einbinden ---------- */
  function svg() { return '<div class="jf3"><canvas aria-label="3D-Gesicht von Jarvis" role="img"></canvas><div class="reactor-state jf-state">Bereit</div></div>'; }

  function refresh() {
    if (!P) P = build(F);
    if (!SPR) SPR = { c: sprite('109,184,255'), o: sprite('190,220,255'), w: sprite('240,248,255') };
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
      lookT.x = alert ? 0 : (Math.random() * 2 - 1) * 0.6; lookT.y = alert ? 0 : (Math.random() * 2 - 1) * 0.35;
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

    const sway = reduced ? 0 : Math.sin(now * 0.00045) * 0.18;
    const yaw = (mode === 'mesh' ? 0.32 + sway * 0.7 : sway) + look.x * 0.3, pitch = -0.04 + look.y * 0.2 + (reduced ? 0 : Math.sin(now * 0.0006) * 0.03);
    const cyw = Math.cos(yaw), syw = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch), F = 3.2;
    const scanY = 1.3 - (((now * 0.00035) % 1) * 2.6);
    const browOff = alert ? 0.025 : speaking ? 0.008 * Math.sin(now * 0.006) : 0;
    const dot = R * 0.0135;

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
    const proj = (x, y, z) => {
      const x1 = x * cyw + z * syw, z1 = -x * syw + z * cyw;
      const y1 = y * cp - z1 * sp, z2 = y * sp + z1 * cp, k = F / (F - z2);
      return [cx + x1 * R * k, cy - y1 * R * k, z2, k];
    };
    const B = 7, paths = Array.from({ length: B }, () => []);
    const vert = (v) => { if (!v) return null; const y = v.y - (v.j ? openS * 0.1 * v.j : 0); const q = proj(v.x, y, v.z); q.push(y); return q; };
    const bucket = (a, b) => {
      let bri = 0.06 + 0.94 * Math.min(1, Math.max(0, ((a[2] + b[2]) / 2 + 0.5) / 1.15)) ** 1.8;
      bri += 0.55 * Math.exp(-(((a[4] + b[4]) / 2 - scanY) ** 2) / 0.004);
      return Math.max(0, Math.min(B - 1, Math.floor(bri * B)));
    };
    const addGrid = (rows, step) => {
      const P2 = rows.map((r) => r.map(vert));
      for (let i = 0; i < P2.length; i++) for (let j = 0; j < P2[i].length; j++) {
        const a = P2[i][j]; if (!a) continue;
        if (j + 1 < P2[i].length && P2[i][j + 1] && (step === 1 || i % step === 0)) { const b = P2[i][j + 1]; paths[bucket(a, b)].push(a, b); }
        if (i + 1 < P2.length && P2[i + 1][j] && (step === 1 || j % step === 0)) { const b = P2[i + 1][j]; paths[bucket(a, b)].push(a, b); }
      }
      return P2;
    };
    addGrid(G.back, 2);
    const PF = addGrid(G.front, 1);
    const col = alert ? '190,225,255' : '120,190,255';
    for (const pass of [[3.2, 0.10], [1.1, 0.75]]) {
      ctx.lineWidth = pass[0] * Math.max(0.6, R / 260);
      for (let b = 0; b < B; b++) {
        const segs = paths[b]; if (!segs.length) continue;
        ctx.strokeStyle = `rgba(${col},${(((b + 1) / B) * pass[1]).toFixed(3)})`;
        ctx.beginPath();
        for (let s = 0; s < segs.length; s += 2) { ctx.moveTo(segs[s][0], segs[s][1]); ctx.lineTo(segs[s + 1][0], segs[s + 1][1]); }
        ctx.stroke();
      }
    }
    // leuchtende Knotenpunkte
    const dot = R * 0.012;
    for (const row of PF) for (const q of row) {
      if (!q) continue;
      const bri = Math.min(1, Math.max(0, (q[2] + 0.2) / 0.9)) ** 2;
      if (bri < 0.25) continue;
      ctx.globalAlpha = bri * 0.9; const r = dot * q[3];
      ctx.drawImage(SPR.c, q[0] - r * 2, q[1] - r * 2, r * 4, r * 4);
    }
    // Augen: helle Lidränder + Iris
    for (const [ex, ey] of EYES) {
      const pts = [];
      for (let t = 0; t <= 24; t++) { const a = (t / 24) * Math.PI * 2, x = ex + Math.cos(a) * ERX, y = ey + Math.sin(a) * ERY * lid; pts.push(proj(x, y, depth(x, y) + 0.01)); }
      ctx.globalAlpha = 1; ctx.strokeStyle = `rgba(${alert ? '220,240,255' : '170,215,255'},0.7)`; ctx.lineWidth = Math.max(1, R / 220);
      ctx.beginPath(); pts.forEach((q, i) => (i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]))); ctx.stroke();
      if (lid > 0.35) { const q = proj(ex + look.x * 0.04, ey + look.y * 0.015, depth(ex, ey) + 0.02), r = R * 0.036 * q[3]; ctx.globalAlpha = 0.95; ctx.drawImage(speaking ? SPR.w : alert ? SPR.o : SPR.w, q[0] - r, q[1] - r, r * 2, r * 2); }
    }
    // Lippen
    const lip = (dy, drop) => { const pts = []; for (let t = 0; t <= 16; t++) { const x = -MW + (2 * MW * t) / 16, cur = 0.02 * Math.cos((x / MW) * Math.PI / 2); const y = MY + dy * cur - drop; pts.push(proj(x, y, depth(x, y) + 0.015)); } return pts; };
    ctx.strokeStyle = `rgba(${speaking ? '235,245,255' : '170,215,255'},0.95)`; ctx.lineWidth = Math.max(1.2, R / 170);
    for (const pts of [lip(1, -0.004), lip(-1, openS * 0.1)]) { ctx.beginPath(); pts.forEach((q, i) => (i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]))); ctx.stroke(); }
  }

  function onPointer(e) {
    const vw = window.innerWidth || 1, vh = window.innerHeight || 1;
    lookT.x = Math.max(-1, Math.min(1, (e.clientX / vw) * 2 - 1));
    lookT.y = -Math.max(-1, Math.min(1, (e.clientY / vh) * 2 - 1));
    lastPointer = performance.now();
  }
  window.addEventListener('pointermove', onPointer, { passive: true });
  window.addEventListener('pointerdown', onPointer, { passive: true });

  MJ.Face = { setMode: (m) => { mode = m === 'mesh' ? 'mesh' : 'dots'; }, svg, refresh, setFemale: (b) => { b = !!b; if (b !== F) { F = b; P = null; } }, word: () => { pulse = Math.min(0.6, pulse + 0.45); } };
})();

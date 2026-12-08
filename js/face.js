/* Mars Jarvis – Hologramm-Gesicht
   Blinzelt, folgt Finger/Maus mit den Augen, leuchtet beim Zuhören,
   bewegt beim Sprechen den Mund (Equalizer, synchron zu den gesprochenen Wörtern). */
(function () {
  const MJ = (window.MJ = window.MJ || {});
  let fid = 0, faces = [], running = false;
  let amp = 0, pulse = 0;
  const look = { x: 0, y: 0 }, lookT = { x: 0, y: 0 };
  let lastPointer = 0, nextDrift = 0;
  let blinkStart = 0, nextBlink = performance.now() + 2500;
  const BARS = 13, PROFILE = Array.from({ length: BARS }, (_, i) => Math.sin(((i + 0.5) / BARS) * Math.PI) ** 0.8);
  const reduced = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  function svg() {
    const g = 'jf' + (++fid);
    const head = 'M200 66 C276 66 312 128 310 196 C308 252 290 298 258 332 C238 352 220 362 200 362 C180 362 162 352 142 332 C110 298 92 252 90 196 C88 128 124 66 200 66 Z';
    const ticks = Array.from({ length: 24 }, (_, i) => {
      const a = (i * 15 * Math.PI) / 180, r1 = i % 2 ? 186 : 180, r2 = 194;
      return `<line x1="${(200 + Math.cos(a) * r1).toFixed(1)}" y1="${(200 + Math.sin(a) * r1).toFixed(1)}" x2="${(200 + Math.cos(a) * r2).toFixed(1)}" y2="${(200 + Math.sin(a) * r2).toFixed(1)}"/>`;
    }).join('');
    const bars = Array.from({ length: BARS }, (_, i) => `<rect class="f-bar" x="${(200 - (BARS * 9) / 2 + i * 9 + 1.5).toFixed(1)}" y="296" width="6" height="4" rx="3"/>`).join('');
    const eye = (cx, side) => `
      <g transform="translate(${cx} 200)">
        <path d="M-34 0 Q0 -22 34 0 Q0 22 -34 0Z" fill="url(#${g}eg)" stroke="#5fe4ff" stroke-opacity=".5" stroke-width="1"/>
        <g class="f-lid" data-side="${side}">
          <clipPath id="${g}c${side}"><path d="M-34 0 Q0 -22 34 0 Q0 22 -34 0Z"/></clipPath>
          <g clip-path="url(#${g}c${side})">
            <g class="f-iris-g">
              <circle class="f-iris" r="12"/>
              <circle r="12" fill="none" stroke="#e8fbff" stroke-opacity=".5" stroke-dasharray="2 3"/>
              <circle r="5" fill="#02121c"/>
              <circle cx="4" cy="-4" r="2.4" fill="#fff" fill-opacity=".9"/>
            </g>
          </g>
          <path d="M-34 0 Q0 -22 34 0" fill="none" stroke="#bff6ff" stroke-width="2" stroke-linecap="round"/>
        </g>
      </g>`;
    return `<svg class="jface" viewBox="0 0 400 400" role="img" aria-label="Gesicht von Jarvis">
      <defs>
        <radialGradient id="${g}bg" cx="50%" cy="42%" r="60%"><stop offset="0" stop-color="#5fe4ff" stop-opacity=".22"/><stop offset=".7" stop-color="#5fe4ff" stop-opacity=".05"/><stop offset="1" stop-color="#5fe4ff" stop-opacity="0"/></radialGradient>
        <radialGradient id="${g}eg"><stop offset="0" stop-color="#0b3346"/><stop offset="1" stop-color="#03141e"/></radialGradient>
        <pattern id="${g}sl" width="4" height="4" patternUnits="userSpaceOnUse"><rect width="4" height="1.2" fill="#5fe4ff" fill-opacity=".14"/></pattern>
        <clipPath id="${g}hc"><path d="${head}"/></clipPath>
        <filter id="${g}gl" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="3.5" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
      </defs>
      <g class="r r1" fill="none" stroke="#5fe4ff" stroke-opacity=".7" stroke-width="2">${ticks}<circle cx="200" cy="200" r="196" stroke-opacity=".25" stroke-width="1"/></g>
      <g class="r r2" fill="none"><circle class="acc" cx="200" cy="200" r="172" stroke="#ff6a3d" stroke-width="3" stroke-dasharray="36 230" stroke-linecap="round"/>
        <circle cx="200" cy="200" r="172" stroke="#5fe4ff" stroke-opacity=".35" stroke-width="1.5" stroke-dasharray="4 8"/></g>
      <circle class="f-aura" cx="200" cy="205" r="160" fill="url(#${g}bg)"/>
      <g class="f-head" filter="url(#${g}gl)">
        <g clip-path="url(#${g}hc)">
          <rect x="80" y="60" width="240" height="310" fill="#04202e" fill-opacity=".55"/>
          <rect class="f-scan" x="80" y="60" width="240" height="310" fill="url(#${g}sl)"/>
          <g fill="none" stroke="#5fe4ff" stroke-opacity=".18" stroke-width="1">
            <path d="M200 66 C150 120 140 270 200 362"/><path d="M200 66 C250 120 260 270 200 362"/>
            <path d="M200 66 C115 130 110 260 175 352"/><path d="M200 66 C285 130 290 260 225 352"/>
            <path d="M92 150 Q200 128 308 150"/><path d="M90 250 Q200 272 310 250"/>
          </g>
        </g>
        <path d="${head}" fill="none" stroke="#5fe4ff" stroke-width="2.2" stroke-opacity=".9"/>
        <path class="f-brow" d="M122 166 Q156 148 186 162" fill="none" stroke="#bff6ff" stroke-width="3" stroke-linecap="round"/>
        <path class="f-brow" d="M278 166 Q244 148 214 162" fill="none" stroke="#bff6ff" stroke-width="3" stroke-linecap="round"/>
        ${eye(156, 'l')}${eye(244, 'r')}
        <path d="M200 214 L190 262 Q200 268 210 262" fill="none" stroke="#5fe4ff" stroke-opacity=".55" stroke-width="1.6" stroke-linejoin="round"/>
        <path d="M120 236 Q132 266 156 280" fill="none" stroke="#5fe4ff" stroke-opacity=".22"/><path d="M280 236 Q268 266 244 280" fill="none" stroke="#5fe4ff" stroke-opacity=".22"/>
        <g class="f-mouth" fill="#5fe4ff">${bars}</g>
      </g>
      <text class="reactor-state" x="200" y="392" text-anchor="middle">Bereit</text>
    </svg>`;
  }

  function collect() {
    faces = Array.from(document.querySelectorAll('.jface')).map((el) => ({
      el,
      lids: el.querySelectorAll('.f-lid'),
      irises: el.querySelectorAll('.f-iris-g'),
      bars: el.querySelectorAll('.f-bar'),
      brows: el.querySelectorAll('.f-brow'),
      aura: el.querySelector('.f-aura')
    }));
    if (faces.length && !running) { running = true; requestAnimationFrame(frame); }
  }

  function frame(now) {
    if (!faces.length) { running = false; return; }
    if (!document.hidden) draw(now);
    requestAnimationFrame(frame);
  }

  function draw(now) {
    const st = document.body.dataset.voice || 'idle';
    const speaking = st === 'speaking', alert = st === 'awake' || st === 'ptt', listening = st === 'listening';

    // Mund: Sprechen = Grundbewegung + Wortimpulse
    let tgt = 0;
    if (speaking) tgt = 0.35 + 0.3 * Math.abs(Math.sin(now * 0.017)) * Math.abs(Math.sin(now * 0.0071 + 1)) + pulse;
    pulse *= 0.9;
    amp += (Math.min(tgt, 1.2) - amp) * (speaking ? 0.35 : 0.15);

    // Blick: folgt Finger/Maus, sonst langsames Umherschauen
    if (now - lastPointer > 2500 && now > nextDrift) {
      lookT.x = alert ? 0 : (Math.random() * 2 - 1) * 0.7;
      lookT.y = alert ? 0 : (Math.random() * 2 - 1) * 0.4;
      nextDrift = now + 1800 + Math.random() * 2800;
    }
    look.x += (lookT.x - look.x) * 0.12; look.y += (lookT.y - look.y) * 0.12;

    // Blinzeln
    if (now > nextBlink) { blinkStart = now; nextBlink = now + 2200 + Math.random() * 4200; if (Math.random() < 0.18) nextBlink = now + 260; }
    const b = (now - blinkStart) / 170;
    let lid = b >= 0 && b <= 1 ? Math.abs(1 - b * 2) : 1;
    lid = Math.max(0.06, lid) * (alert ? 1.12 : 1);
    if (reduced) lid = 1;

    const ix = (look.x * 11).toFixed(2), iy = (look.y * 5).toFixed(2);
    const browY = alert ? -5 : listening ? -2 : speaking ? -1.5 * Math.sin(now * 0.006) : 0;
    for (const f of faces) {
      f.lids.forEach((l) => l.setAttribute('transform', `scale(1 ${lid.toFixed(3)})`));
      f.irises.forEach((i) => i.setAttribute('transform', `translate(${ix} ${iy})`));
      f.brows.forEach((br) => br.setAttribute('transform', `translate(0 ${browY.toFixed(2)})`));
      f.bars.forEach((r, i) => {
        const jitter = speaking ? 0.55 + 0.45 * Math.sin(now * 0.03 + i * 1.7) : 1;
        const idle = listening || alert ? 3 + 2.5 * Math.abs(Math.sin(now * 0.004 + i * 0.5)) : 3;
        const h = Math.max(idle, amp * 46 * PROFILE[i] * jitter);
        r.setAttribute('height', h.toFixed(1));
        r.setAttribute('y', (298 - h / 2).toFixed(1));
      });
      if (f.aura) f.aura.setAttribute('r', (160 + (speaking ? amp * 10 : alert ? 8 : 0)).toFixed(1));
    }
  }

  function onPointer(e) {
    const vw = window.innerWidth || 1, vh = window.innerHeight || 1;
    lookT.x = Math.max(-1, Math.min(1, (e.clientX / vw) * 2 - 1));
    lookT.y = Math.max(-1, Math.min(1, (e.clientY / vh) * 2 - 1));
    lastPointer = performance.now();
  }
  window.addEventListener('pointermove', onPointer, { passive: true });
  window.addEventListener('pointerdown', onPointer, { passive: true });

  MJ.Face = { svg, refresh: collect, word: () => { pulse = Math.min(0.6, pulse + 0.45); } };
})();

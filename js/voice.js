/* Mars Jarvis – Sprachsystem (Web Speech API)
   - Aktivierungswort „Jarvis“ mit Dauer-Zuhören
   - Halten zum Sprechen (Push-to-talk) bzw. kurz tippen = einmal zuhören
   - Sprachausgabe (SpeechSynthesis), Stummschalten
   Während Jarvis spricht, pausiert das Mikrofon, damit er sich nicht selbst hört. */
(function () {
  const MJ = (window.MJ = window.MJ || {});
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const synth = window.speechSynthesis || null;
  const S = () => MJ.Memory.settings();

  let rec = null;              // aktive Erkennung (hat ._role = 'wake' | 'ptt')
  let wakeOn = false;          // Dauer-Zuhören gewünscht
  let speaking = false;
  let awakeUntil = 0, awakeTimer = null;
  let ptt = null;              // { held, tap, buffer, started, timer }
  let restarts = [];
  let state = 'idle';
  const L = { state: new Set(), cmd: new Set(), transcript: new Set(), error: new Set(), wake: new Set(), word: new Set() };
  const fire = (k, ...a) => L[k].forEach((f) => f(...a));

  /* ---------- Zustand ---------- */
  function update() {
    const s = speaking ? 'speaking' : ptt ? 'ptt' : Date.now() < awakeUntil ? 'awake' : rec && rec._role === 'wake' ? 'listening' : 'idle';
    if (s !== state) { state = s; fire('state', s); }
  }

  /* ---------- Aktivierungswort ---------- */
  function wakeWords() {
    const w = (S().wakeWord || 'jarvis').toLowerCase().trim();
    const list = new Set([w]);
    if (w === 'jarvis') ['jarvis', 'jervis', 'javis', 'jarwis', 'charvis', 'dschawis', 'tschawis', 'jarvi'].forEach((x) => list.add(x));
    return [...list];
  }
  function findWake(text) {
    const t = text.toLowerCase();
    let best = null;
    for (const w of wakeWords()) {
      const re = new RegExp(`(^|[\\s,.!?;:„"'])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=$|[\\s,.!?;:“"'])`, 'u');
      const m = re.exec(t);
      if (m) { const start = m.index + m[1].length; if (!best || start < best.start) best = { start, end: start + w.length }; }
    }
    return best;
  }
  const stripWake = (text) => { const w = findWake(text); return w && w.start < 3 ? text.slice(w.end).replace(/^[\s,.:;!?-]+/, '') : text; };

  function setAwake(ms = 8000) {
    awakeUntil = Date.now() + ms;
    clearTimeout(awakeTimer);
    awakeTimer = setTimeout(() => { awakeUntil = 0; update(); }, ms + 50);
    update();
  }
  const clearAwake = () => { awakeUntil = 0; clearTimeout(awakeTimer); update(); };

  /* ---------- Erkennung ---------- */
  function makeRec(role) {
    const r = new SR();
    r._role = role;
    r.lang = S().lang || 'de-DE';
    r.continuous = true;
    r.interimResults = true;
    r.maxAlternatives = 1;

    r.onresult = (e) => {
      if (rec !== r) return;
      let interim = '', final = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const t = e.results[i][0].transcript;
        e.results[i].isFinal ? (final += t) : (interim += t);
      }
      if (interim) fire('transcript', (ptt ? ptt.buffer + ' ' : '') + interim, false);
      if (final.trim()) role === 'ptt' ? onPttFinal(final.trim()) : onWakeFinal(final.trim());
    };
    r.onerror = (e) => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
        wakeOn = false; fire('wake', false);
        fire('error', 'Kein Mikrofonzugriff. Erlaube das Mikrofon für diese Seite (Safari: aA-Menü → Website-Einstellungen → Mikrofon) und aktiviere Siri & Diktieren in den iPad-Einstellungen.');
      } else if (e.error === 'network') { wakeOn = false; fire('wake', false); fire('error', navigator.onLine === false ? 'Kein Internet – die Spracherkennung braucht eine Verbindung.' : 'Dieser Browser hat keinen Spracherkennungsdienst (z. B. Brave, Opera GX oder der Browser in der Claude-App). Öffne Jarvis am PC in Microsoft Edge oder Google Chrome, am iPad in Safari.'); }
      else if (e.error === 'audio-capture') fire('error', 'Kein Mikrofon gefunden.');
    };
    r.onend = () => {
      if (rec !== r) return;
      rec = null;
      if (role === 'ptt') finishPtt();
      else if (wakeOn && !speaking && !ptt) scheduleRestart();
      update();
    };
    return r;
  }

  function startRec(role) {
    if (!SR) return false;
    if (rec) { const old = rec; rec = null; try { old.abort(); } catch (e) {} }
    const r = makeRec(role);
    rec = r;
    try { r.start(); } catch (e) { rec = null; return false; }
    update();
    return true;
  }

  function scheduleRestart() {
    const now = Date.now();
    restarts = restarts.filter((t) => now - t < 12000);
    restarts.push(now);
    if (restarts.length > 6) {
      wakeOn = false; fire('wake', false);
      fire('error', 'Zuhören pausiert. Tippe auf „Zuhören“, um weiterzumachen.');
      return;
    }
    setTimeout(() => { if (wakeOn && !rec && !speaking && !ptt) startRec('wake'); }, 300);
  }

  function onWakeFinal(text) {
    const w = findWake(text);
    if (w) {
      const rest = text.slice(w.end).replace(/^[\s,.:;!?-]+/, '').trim();
      if (rest) { clearAwake(); dispatch(rest); }
      else { setAwake(); fire('transcript', text, true); speak(S().lang.startsWith('en') ? 'Yes?' : 'Ja?'); }
    } else if (Date.now() < awakeUntil) {
      clearAwake();
      dispatch(text);
    } else {
      fire('transcript', text, true, 'ignored');
    }
  }

  function dispatch(text) {
    fire('transcript', text, true);
    fire('cmd', text);
  }

  /* ---------- Dauer-Zuhören ---------- */
  function startWake() {
    if (!SR) { fire('error', 'Dieser Browser unterstützt keine Spracherkennung. Nutze Safari auf dem iPad oder Chrome.'); return false; }
    wakeOn = true; restarts = [];
    fire('wake', true);
    if (!speaking && !ptt) startRec('wake');
    return true;
  }
  function stopWake() {
    wakeOn = false;
    fire('wake', false);
    clearAwake();
    if (rec && rec._role === 'wake') { const r = rec; rec = null; try { r.abort(); } catch (e) {} }
    update();
  }

  /* ---------- Halten zum Sprechen ---------- */
  function pttDown() {
    if (!SR) { fire('error', 'Spracherkennung wird hier nicht unterstützt.'); return; }
    stopSpeaking();
    ptt = { held: true, tap: false, buffer: '', started: Date.now(), timer: null };
    fire('transcript', 'Ich höre …', false);
    if (!startRec('ptt')) { ptt = null; fire('error', 'Mikrofon konnte nicht gestartet werden.'); }
    update();
  }
  function pttUp() {
    if (!ptt || !ptt.held) return;
    ptt.held = false;
    if (Date.now() - ptt.started < 350 && !ptt.buffer) {
      // Kurz getippt: weiter zuhören bis zum ersten fertigen Satz (max. 8 s)
      ptt.tap = true;
      ptt.timer = setTimeout(() => { if (rec && rec._role === 'ptt') rec.stop(); }, 8000);
    } else if (rec && rec._role === 'ptt') {
      setTimeout(() => { if (rec && rec._role === 'ptt') rec.stop(); }, 250);
    }
  }
  function onPttFinal(text) {
    if (!ptt) return;
    ptt.buffer = (ptt.buffer + ' ' + text).trim();
    fire('transcript', ptt.buffer, false);
    if (ptt.tap && rec) rec.stop();
  }
  function finishPtt() {
    const p = ptt;
    ptt = null;
    if (!p) return;
    clearTimeout(p.timer);
    const text = stripWake(p.buffer.trim()).trim();
    if (text) dispatch(text);
    else fire('transcript', 'Nichts verstanden – versuch es noch einmal.', true, 'ignored');
    if (wakeOn && !speaking) setTimeout(() => { if (wakeOn && !rec && !speaking && !ptt) startRec('wake'); }, 400);
  }

  /* ---------- Sprachausgabe ---------- */
  function voices() { return synth ? synth.getVoices() : []; }
  /* Männliche Stimmen: iPad (Markus, Yannick, Martin, Viktor …), Windows/Edge (Conrad, Killian, Stefan …) */
  function maleRe(base, lang) {
    if (base === 'de') return /conrad|killian|stefan|markus|yannick|martin|viktor|florian|ralf|hans|jonas|kasper|bernd|christoph|male|männlich/i;
    if (lang === 'en-gb') return /ryan|thomas|daniel|arthur|george|oliver|alfie|elliot|male/i;
    return /guy|christopher|eric|davis|andrew|brian|roger|steffan|aaron|alex|fred|tom|evan|nathan|male/i;
  }
  const isMale = (v) => !!v && maleRe(v.lang.slice(0, 2).toLowerCase(), v.lang.toLowerCase().replace('_', '-')).test(v.name);
  function pickVoice(want) {
    const all = voices();
    if (!all.length) return null;
    const s = S();
    const setLang = (s.lang || 'de-DE').toLowerCase();
    // Gewählte Stimme nur, wenn sie zur Sprache der Antwort passt
    if (s.voiceURI) { const v = all.find((x) => x.voiceURI === s.voiceURI); if (v && (!want || v.lang.toLowerCase().startsWith(want))) return v; }
    const lang = want && !setLang.startsWith(want) ? (want === 'en' ? 'en-gb' : 'de-de') : setLang;
    const base = lang.slice(0, 2);
    const fav = maleRe(base, lang);
    const same = all.filter((v) => v.lang.toLowerCase().replace('_', '-') === lang);
    const fam = all.filter((v) => v.lang.toLowerCase().startsWith(base));
    return same.find((v) => fav.test(v.name)) || fam.find((v) => fav.test(v.name)) || same[0] || fam[0] || null;
  }

  function speak(text, want) {
    return new Promise((resolve) => {
      const s = S();
      if (!synth || !text || !s.speak || s.muted) return resolve();
      // Mikrofon pausieren, damit Jarvis sich nicht selbst hört
      if (rec && rec._role === 'wake') { const r = rec; rec = null; try { r.abort(); } catch (e) {} }
      synth.cancel();
      const u = new SpeechSynthesisUtterance(text);
      const v = pickVoice(want);
      if (v) { u.voice = v; u.lang = v.lang; } else u.lang = want === 'en' ? 'en-GB' : want === 'de' ? 'de-DE' : (s.lang || 'de-DE');
      u.rate = Number(s.rate) || 1;
      u.pitch = (Number(s.pitch) || 1) * (v && !isMale(v) && !s.voiceURI ? 0.78 : 1); // keine Männerstimme da → tiefer
      speaking = true; update();
      let done = false;
      const fin = () => {
        if (done) return; done = true; speaking = false; update();
        if (wakeOn && !ptt) setTimeout(() => { if (wakeOn && !rec && !speaking && !ptt) startRec('wake'); }, 350);
        resolve();
      };
      u.onend = fin; u.onerror = fin;
      u.onboundary = () => fire('word');
      setTimeout(fin, Math.min(40000, 2500 + text.length * 95)); // Sicherheitsnetz
      setTimeout(() => synth.speak(u), 30);
    });
  }
  function stopSpeaking() { if (synth) synth.cancel(); if (speaking) { speaking = false; update(); } }

  /* iPad: Sprachausgabe muss einmal durch einen Tipp „entsperrt“ werden */
  let unlocked = false;
  function unlock() {
    if (unlocked || !synth) return;
    unlocked = true;
    try { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; synth.speak(u); } catch (e) {}
  }

  /* Sprache gewechselt → Erkennung neu starten */
  function restartIfListening() { if (wakeOn) { stopWake(); startWake(); } }

  MJ.Voice = {
    supported: !!SR, ttsSupported: !!synth,
    startWake, stopWake, isWake: () => wakeOn, toggleWake: () => (wakeOn ? stopWake() : startWake(), wakeOn),
    pttDown, pttUp, speak, stopSpeaking, voices, pickVoice, unlock, setAwake, restartIfListening,
    state: () => state,
    on: (k, f) => L[k] && L[k].add(f)
  };
  if (synth && 'onvoiceschanged' in synth) synth.onvoiceschanged = () => fire('state', state);
})();

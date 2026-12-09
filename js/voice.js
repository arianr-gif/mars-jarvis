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
    const s = speaking ? 'speaking' : thinking ? 'processing' : ptt ? 'ptt' : Date.now() < awakeUntil ? 'awake' : rec && rec._role === 'wake' ? 'listening' : 'idle';
    if (s !== state) { state = s; fire('state', s); }
  }

  /* ---------- Aktivierungswort ---------- */
  const STELLA = ['stella', 'stela', 'stelle', 'estella'];
  const whoIs = (word) => (STELLA.includes(String(word).toLowerCase()) ? 'stella' : 'jarvis');
  function wakeWords() {
    const w = (S().wakeWord || 'jarvis').toLowerCase().trim();
    const list = new Set([w]);
    if (w === 'jarvis') ['jarvis', 'jervis', 'javis', 'jarwis', 'charvis', 'dschawis', 'tschawis', 'jarvi'].forEach((x) => list.add(x));
    STELLA.forEach((x) => list.add(x));
    return [...list];
  }
  function findWake(text) {
    const t = text.toLowerCase();
    let best = null;
    for (const w of wakeWords()) {
      const re = new RegExp(`(^|[\\s,.!?;:„"'])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=$|[\\s,.!?;:“"'])`, 'u');
      const m = re.exec(t);
      if (m) { const start = m.index + m[1].length; if (!best || start < best.start) best = { start, end: start + w.length, word: w }; }
    }
    return best;
  }
  const stripWake = (text) => { const w = findWake(text); return w && w.start < 3 ? text.slice(w.end).replace(/^[\s,.:;!?-]+/, '') : text; };

  function chime() {
    if (S().chime === false) return;
    try { const c = ctx(); if (!c) return; const t = c.currentTime, o = c.createOscillator(), g = c.createGain(); o.type = 'sine'; o.frequency.setValueAtTime(660, t); o.frequency.linearRampToValueAtTime(990, t + 0.12); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.12, t + 0.02); g.gain.exponentialRampToValueAtTime(0.001, t + 0.22); o.connect(g).connect(c.destination); o.start(t); o.stop(t + 0.24); } catch (e) {}
  }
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
      chime();
      if (rest) { clearAwake(); dispatch(rest, whoIs(w.word)); }
      else { setAwake(); fire('transcript', text, true); speak(S().lang.startsWith('en') ? 'Yes?' : 'Ja?'); }
    } else if (Date.now() < awakeUntil) {
      clearAwake();
      dispatch(text);
    } else {
      fire('transcript', text, true, 'ignored');
    }
  }

  function dispatch(text, who) {
    fire('transcript', text, true);
    fire('cmd', text, who);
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
    const fw = findWake(p.buffer.trim());
    const text = stripWake(p.buffer.trim()).trim();
    if (text) dispatch(text, fw && fw.start < 3 ? whoIs(fw.word) : undefined);
    else fire('transcript', 'Nichts verstanden – versuch es noch einmal.', true, 'ignored');
    if (wakeOn && !speaking) setTimeout(() => { if (wakeOn && !rec && !speaking && !ptt) startRec('wake'); }, 400);
  }

  /* ---------- Sprachausgabe ---------- */
  const persona = () => (S().persona === 'stella' ? 'stella' : 'jarvis');
  function voices() { return synth ? synth.getVoices() : []; }
  /* Männliche Stimmen: iPad (Markus, Yannick, Martin, Viktor …), Windows/Edge (Conrad, Killian, Stefan …) */
  function maleRe(base, lang) {
    if (base === 'de') return /conrad|killian|stefan|markus|yannick|martin|viktor|florian|ralf|hans|jonas|kasper|bernd|christoph|male|männlich/i;
    if (lang === 'en-gb') return /ryan|thomas|daniel|arthur|george|oliver|alfie|elliot|male/i;
    return /guy|christopher|eric|davis|andrew|brian|roger|steffan|aaron|alex|fred|tom|evan|nathan|male/i;
  }
  /* Weibliche Stimmen (Stella): iPad (Anna, Petra, Helena, Marlene …), Windows/Edge (Katja, Amala, Hedda …) */
  function femaleRe(base, lang) {
    if (base === 'de') return /katja|amala|hedda|vicki|petra|anna|marlene|helena|sabine|ingrid|elke|nicole|maja|female|weiblich/i;
    if (lang === 'en-gb') return /sonia|libby|maisie|hazel|serena|kate|susan|female/i;
    return /jenny|aria|zira|samantha|ava|allison|susan|karen|moira|tessa|female/i;
  }
  const isMale = (v) => !!v && maleRe(v.lang.slice(0, 2).toLowerCase(), v.lang.toLowerCase().replace('_', '-')).test(v.name);
  function pickVoice(want) {
    const all = voices();
    if (!all.length) return null;
    const s = S();
    const setLang = (s.lang || 'de-DE').toLowerCase();
    // Gewählte Stimme nur, wenn sie zur Sprache der Antwort passt
    if (s.voiceURI && persona() === 'jarvis') { const v = all.find((x) => x.voiceURI === s.voiceURI); if (v && (!want || v.lang.toLowerCase().startsWith(want))) return v; }
    const lang = want && !setLang.startsWith(want) ? (want === 'en' ? 'en-gb' : 'de-de') : setLang;
    const base = lang.slice(0, 2);
    const fav = persona() === 'stella' ? femaleRe(base, lang) : maleRe(base, lang);
    const same = all.filter((v) => v.lang.toLowerCase().replace('_', '-') === lang);
    const fam = all.filter((v) => v.lang.toLowerCase().startsWith(base));
    // Beste Gratis-Stimmen zuerst: „Natural/Online“ (Edge auf Windows) klingen fast wie echte Menschen
    const nat = (v) => /natural|online|neural/i.test(v.name);
    return same.find((v) => fav.test(v.name) && nat(v)) || fam.find((v) => fav.test(v.name) && nat(v)) ||
      same.find((v) => fav.test(v.name)) || fam.find((v) => fav.test(v.name)) || same.find(nat) || fam.find(nat) || same[0] || fam[0] || null;
  }

  /* ---------- Sprechwarteschlange: satzweise, flüssig, unterbrechbar ---------- */
  let Q = [], playing = false, waiters = [], gen = 0, curSrc = null, thinking = false, actx = null;
  let ttsFailUntil = 0, ttsWarned = false, lastBoundary = 0;
  const GEMINI_TTS = 'gemini-3.1-flash-tts-preview';
  const wantsGemini = () => S().engine !== 'device' && !!(MJ.AI && MJ.AI.getKey('gemini')); // „auto“ = Gemini-Stimme, sobald ein Schlüssel da ist
  const useGemini = () => wantsGemini() && Date.now() > ttsFailUntil;
  const canSpeak = () => !!synth || wantsGemini();

  function ctx() { if (!actx) { const A = window.AudioContext || window.webkitAudioContext; if (A) { try { actx = new A(); } catch (e) {} } } return actx; }

  /* Markdown & Co. entfernen – nur Sprechbares bleibt */
  function cleanSpeech(t) {
    return String(t || '').replace(/```[\s\S]*?```/g, ' ').replace(/`([^`]*)`/g, '$1').replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/https?:\/\/\S+/g, '').replace(/^\s*[-•*]\s+/gm, '').replace(/[*_~]+/g, '').replace(/[#>|]+/g, ' ').replace(/\s+/g, ' ').trim();
  }

  async function geminiAudio(text) {
    const ac = new AbortController();
    const to = setTimeout(() => ac.abort(), 14000);
    let j;
    try {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_TTS}:generateContent`, {
        method: 'POST', signal: ac.signal,
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': MJ.AI.getKey('gemini') },
        body: JSON.stringify({
          contents: [{ parts: [{ text }] }],
          generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: persona() === 'stella' ? (S().stellaVoice || 'Sulafat') : (S().geminiVoice || 'Charon') } } } }
        })
      });
      if (!res.ok) { const e = new Error('tts ' + res.status); e.status = res.status; throw e; }
      j = await res.json();
    } finally { clearTimeout(to); }
    const parts = (j.candidates && j.candidates[0] && j.candidates[0].content && j.candidates[0].content.parts) || [];
    const p = parts.find((x) => x.inlineData && x.inlineData.data);
    if (!p) throw new Error('tts leer');
    const bin = atob(p.inlineData.data);
    const c = ctx();
    if (!c) throw new Error('kein Audio');
    const mime = String(p.inlineData.mimeType || '').toLowerCase();
    if (!/l16|pcm/.test(mime)) { // z. B. audio/wav → vom Browser dekodieren lassen
      const u8 = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
      return await c.decodeAudioData(u8.buffer);
    }
    const rate = Number((/rate=(\d+)/.exec(mime) || [])[1]) || 24000; // 16-Bit-PCM, mono
    const n = bin.length >> 1;
    const buf = c.createBuffer(1, n, rate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < n; i++) { let v = bin.charCodeAt(2 * i) | (bin.charCodeAt(2 * i + 1) << 8); if (v & 0x8000) v -= 0x10000; ch[i] = v / 32768; }
    return buf;
  }

  function playBuffer(buf) {
    return new Promise((resolve) => {
      const c = ctx();
      try { c.resume(); } catch (e) {}
      const src = c.createBufferSource();
      src.buffer = buf; src.connect(c.destination);
      curSrc = src;
      const t = setInterval(() => fire('word'), 170);
      let done = false;
      const fin = () => { if (done) return; done = true; clearInterval(t); if (curSrc === src) curSrc = null; resolve(); };
      src.onended = fin;
      setTimeout(fin, buf.duration * 1000 + 1500);
      src.start();
    });
  }

  function deviceSay(text, want) {
    return new Promise((resolve) => {
      if (!synth) return resolve();
      const s = S();
      const u = new SpeechSynthesisUtterance(text);
      const v = pickVoice(want);
      if (v) { u.voice = v; u.lang = v.lang; } else u.lang = want === 'en' ? 'en-GB' : want === 'de' ? 'de-DE' : (s.lang || 'de-DE');
      if (persona() === 'stella') {
        u.rate = (Number(s.rate) || 1) * 0.92; // langsam, samtig
        u.pitch = v && femaleRe(v.lang.slice(0, 2).toLowerCase(), v.lang.toLowerCase().replace('_', '-')).test(v.name) ? 1.02 : 1.3;
      } else {
        u.rate = Number(s.rate) || 1;
        u.pitch = (Number(s.pitch) || 1) * (v && !isMale(v) && !s.voiceURI ? 0.78 : 1); // keine Männerstimme da → tiefer
      }
      let done = false;
      const t = setInterval(() => { if (Date.now() - lastBoundary > 420) fire('word'); }, 180); // Lippen auch ohne Wortereignisse
      const fin = () => { if (done) return; done = true; clearInterval(t); resolve(); };
      u.onend = fin; u.onerror = fin;
      u.onboundary = () => { lastBoundary = Date.now(); fire('word'); };
      setTimeout(fin, Math.min(40000, 2500 + text.length * 95)); // Sicherheitsnetz
      setTimeout(() => synth.speak(u), 20);
    });
  }

  function noteTtsFail(e) {
    ttsFailUntil = Date.now() + (e && e.status === 429 ? 900000 : 90000); // Limit erreicht: 15 Min Gerätestimme, sonst kurz
    if (!ttsWarned) {
      ttsWarned = true;
      fire('error', e && e.status === 429 ? 'Die Gemini-Stimme hat ihr Limit erreicht – Jarvis nimmt kurz die Gerätestimme.' : 'Die Gemini-Stimme ist gerade nicht erreichbar – Jarvis nimmt die Gerätestimme.');
    }
  }

  async function playItem(it) {
    if (it.audio) {
      try { const buf = await it.audio; if (it.gen !== gen) return; await playBuffer(buf); return; }
      catch (e) { if (it.gen !== gen) return; noteTtsFail(e); }
    }
    if (it.gen !== gen) return;
    await deviceSay(it.text, it.want);
  }

  function flushWaiters() { const w = waiters; waiters = []; w.forEach((f) => f()); }
  const idle = () => new Promise((res) => (!playing && !Q.length ? res() : waiters.push(res)));

  async function pump() {
    if (playing) return;
    playing = true;
    const my = gen;
    if (rec && rec._role === 'wake') { const r = rec; rec = null; try { r.abort(); } catch (e) {} } // Mikrofon aus, damit Jarvis sich nicht selbst hört
    speaking = true; update();
    while (Q.length && my === gen) await playItem(Q.shift());
    if (my !== gen) return; // inzwischen abgebrochen oder neu gestartet
    playing = false; speaking = false; update();
    if (wakeOn && !ptt) setTimeout(() => { if (wakeOn && !rec && !speaking && !ptt) startRec('wake'); }, 350);
    flushWaiters();
  }

  function enqueue(text, want) {
    const t = cleanSpeech(text);
    if (!t) return;
    const it = { text: t, want, gen };
    if (useGemini()) { it.audio = geminiAudio(t); it.audio.catch(() => {}); } // schon während des Vorgängers vorladen
    Q.push(it);
    pump();
  }

  function cancelAll() {
    gen++; Q = []; playing = false;
    if (synth) synth.cancel();
    if (curSrc) { try { curSrc.stop(); } catch (e) {} curSrc = null; }
    if (speaking) { speaking = false; update(); }
    flushWaiters();
  }

  /* Ganzen Text sprechen (ersetzt, was gerade läuft) */
  function speak(text, want) {
    const s = S();
    if (!text || !s.speak || s.muted || !canSpeak()) return Promise.resolve();
    cancelAll();
    enqueue(text, want);
    return idle();
  }

  /* Wo endet der erste sprechfertige Satz im Puffer? */
  const ABBR = /(?:\b\d{1,2}|\bz\.\s?B|\bd\.\s?h|\bu\.\s?a|\bca|\bbzw|\busw|\betc|\bvgl|\bNr|\bDr|\bggf|\bSt|\bProf)\.$/i;
  function findCut(buf, minLen) {
    const re = /([.!?…]+["”»)]*|\n+)(?=\s)/g;
    let m;
    while ((m = re.exec(buf))) {
      const end = m.index + m[0].length;
      if (end < minLen) continue;
      if (/^[.]/.test(m[0]) && ABBR.test(buf.slice(0, end))) continue;
      return end;
    }
    if (buf.length > 220) {
      let i = buf.lastIndexOf(', ', 200);
      if (i < 60) i = buf.lastIndexOf(' ', 200);
      if (i > 0) return i + 1;
    }
    return 0;
  }

  /* Antwort während des Entstehens sprechen: Sätze sofort, sobald sie fertig sind */
  function speakStream(want) {
    const s = S();
    cancelAll();
    const g = gen;
    const off = !s.speak || s.muted || !canSpeak();
    const minLen = useGemini() ? 70 : 18;
    let buf = '';
    const drain = (final) => {
      for (;;) {
        const cut = findCut(buf, minLen);
        if (cut <= 0) break;
        const piece = buf.slice(0, cut); buf = buf.slice(cut);
        enqueue(piece, want);
      }
      if (final && buf.trim()) { enqueue(buf, want); buf = ''; }
    };
    return {
      add(c) { if (off || g !== gen) return; buf += c; drain(false); },
      end() { if (off || g !== gen) return Promise.resolve(); drain(true); return idle(); },
      cancelled: () => g !== gen,
      cancel() { if (g === gen) cancelAll(); }
    };
  }

  function stopSpeaking() { cancelAll(); }
  function setThinking(b) { thinking = !!b; update(); }

  /* iPad: Sprachausgabe & Audio müssen einmal durch einen Tipp „entsperrt“ werden */
  let unlocked = false;
  function unlock() {
    const c = ctx();
    if (c) { try { c.resume(); } catch (e) {} }
    if (unlocked) return;
    unlocked = true;
    if (synth) { try { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; synth.speak(u); } catch (e) {} }
    if (c) { try { const b = c.createBuffer(1, 1, 22050), s = c.createBufferSource(); s.buffer = b; s.connect(c.destination); s.start(0); } catch (e) {} }
  }

  /* Sprache gewechselt → Erkennung neu starten */
  function restartIfListening() { if (wakeOn) { stopWake(); startWake(); } }

  MJ.Voice = {
    supported: !!SR, ttsSupported: !!synth, isSpeaking: () => speaking,
    startWake, stopWake, isWake: () => wakeOn, toggleWake: () => (wakeOn ? stopWake() : startWake(), wakeOn),
    pttDown, pttUp, isMale, persona, speak, speakStream, setThinking, stopSpeaking, voices, pickVoice, unlock, setAwake, restartIfListening,
    state: () => state,
    on: (k, f) => L[k] && L[k].add(f)
  };
  if (synth && 'onvoiceschanged' in synth) synth.onvoiceschanged = () => fire('state', state);
})();

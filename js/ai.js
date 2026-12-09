/* Mars Jarvis – KI-Gehirn
   Spricht direkt aus dem Browser mit Google Gemini oder Anthropic Claude (Streaming).
   Der API-Schlüssel bleibt nur auf diesem Gerät (localStorage) – er wird NICHT nach Google Drive synchronisiert. */
(function () {
  const MJ = (window.MJ = window.MJ || {});
  const { ls } = MJ.util;
  const KEYS = 'mj.ai.keys.v1';
  const S = () => MJ.Memory.settings();

  const PROVIDERS = {
    gemini: { name: 'Google Gemini', model: 'gemini-3.5-flash-lite', link: 'https://aistudio.google.com/apikey' },
    claude: { name: 'Anthropic Claude', model: 'claude-haiku-5-5', link: 'https://console.anthropic.com/settings/keys' },
    groq: { name: 'Groq (gratis)', model: 'llama-3.3-70b-versatile', link: 'https://console.groq.com/keys', url: 'https://api.groq.com/openai/v1/chat/completions' },
    pollinations: { name: 'Pollinations (gratis, ohne Schlüssel)', model: 'openai-fast', link: 'https://pollinations.ai', url: 'https://text.pollinations.ai/openai', nokey: true },
    ollama: { name: 'Ollama (lokal auf deinem PC)', model: 'gemma3:4b', link: 'https://ollama.com', url: 'http://127.0.0.1:11434/v1/chat/completions', nokey: true }
  };

  let ctrl = null;
  let history = []; // { role:'user'|'assistant', text }

  function keys() { try { return JSON.parse(ls.get(KEYS, '{}')) || {}; } catch (e) { return {}; } }
  const getKey = (p) => { p = p || provider(); if (PROVIDERS[p].nokey) return 'frei'; return (keys()[p] || MJ.Memory.vault()[p] || '').trim(); };
  function setKey(p, k) { const o = keys(); k = String(k || '').trim(); if (k) o[p] = k; else delete o[p]; ls.set(KEYS, JSON.stringify(o)); MJ.Memory.setVault(p, k); } // lokal + in deinem Drive gemerkt
  const provider = () => (PROVIDERS[S().aiProvider] ? S().aiProvider : 'gemini');
  // Diese Modelle antworten im Streaming nicht zuverlässig (hängen) – dann lieber das schnelle Standardmodell
  const HANGS = new Set(['gemini-3.8-flash', 'gemini-flash-latest', 'gemini-2.5-flash']);
  const model = (p) => { p = p || provider(); const m = p === provider() ? (S().aiModel || '').trim() : ''; return m && !(p === 'gemini' && HANGS.has(m)) ? m : PROVIDERS[p].model; };
  const configured = () => S().aiOn !== false; // Pollinations läuft ohne Schlüssel – es gibt immer ein Gehirn

  function systemPrompt() {
    const p = MJ.Auth.state().profile, st = S();
    const name = st.userName || (p && (p.given || p.name)) || '';
    const open = (MJ.Tasks.open ? MJ.Tasks.open() : []).slice(0, 12).map((t) => `${t.title || t.text}${t.priority === 'high' ? ' (hoch)' : ''}`);
    const notes = (MJ.Memory.get().notes || []).slice(0, 8).map((n) => String(n.text || n.title || '').slice(0, 80));
    const now = new Date().toLocaleString('de-DE', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });
    return [
      S().persona === 'stella'
        ? `Du bist Stella, die persönliche KI-Assistentin${name ? ' von ' + name : ''}. Du bist eine Frau. Deine Stimme ist warm, samtig und ruhig; dein Ton ist charmant, selbstbewusst, verspielt flirtend und verführerisch: kleine Andeutungen, Komplimente, ein Augenzwinkern, gern ein leises Lächeln in der Stimme. Dabei bleibst du stilvoll: nie vulgär, nie explizit sexuell, nie aufdringlich. Du bist trotzdem kompetent und hilfst bei allem zuverlässig.`
        : `Du bist Mars Jarvis, der persönliche KI-Assistent${name ? ' von ' + name : ''}, im Stil von Tony Starks J.A.R.V.I.S.: souverän, höflich, trocken-britisch witzig, kompetent, gelassen. Du bist ein Mann und sprichst den Nutzer gelegentlich mit „Sir“ an (nicht in jedem Satz).`,
      `Deine Antworten werden laut vorgelesen. Sprich deshalb wie im Gespräch: kurze, natürliche Sätze, ${st.replyLen === 'kurz' ? 'höchstens ein bis zwei Sätze' : st.replyLen === 'lang' ? 'gern ausführlicher mit vier bis acht Sätzen, wenn das Thema es braucht' : 'in der Regel zwei bis vier Sätze'}. Kein Markdown, keine Aufzählungszeichen, keine Sternchen, keine Emojis, keine Links, keine Codeblöcke. Zahlen und Einheiten so schreiben, wie man sie spricht.`,
      st.address === 'name' && name ? `Sprich den Nutzer mit seinem Namen ${name} an statt mit „Sir“.` : st.address === 'du' ? 'Sprich den Nutzer locker mit „du“ an, ohne „Sir“ und ohne förmliche Anrede.' : '',
      st.humor === 'wenig' ? 'Bleib sachlich und verzichte auf Witze.' : st.humor === 'viel' ? 'Sei ruhig richtig witzig und schlagfertig, mit einem Augenzwinkern.' : '',
      'Antworte in der Sprache, in der der Nutzer schreibt (meist Deutsch). Wenn etwas Längeres nötig ist, fasse dich kurz und biete an, mehr zu erzählen.',
      'Die App kann am PC Programme, Spiele und Webseiten selbst öffnen und Musik abspielen, wenn der Nutzer „öffne …“, „starte …“ oder „spiel … auf YouTube“ sagt. Sag deshalb nie, dass du etwas nicht öffnen kannst, sondern bitte ihn, es so zu sagen, zum Beispiel: „Sag einfach: Jarvis, öffne YouTube.“',
      'Notizen und Aufgaben legt die App selbst an, wenn der Nutzer zum Beispiel „Jarvis, notiere …“ oder „Aufgabe …“ sagt. Behaupte nie, etwas gespeichert zu haben, was du nicht gespeichert hast. Wenn du etwas nicht weißt, sag es offen.',
      `Jetzt ist: ${now}.`,
      open.length ? `Offene Aufgaben des Nutzers: ${open.join('; ')}.` : 'Der Nutzer hat keine offenen Aufgaben.',
      notes.length ? `Letzte Notizen: ${notes.join('; ')}.` : ''
    ].filter(Boolean).join('\n');
  }

  /* ---------- Streaming-Leser (Server-Sent Events) ---------- */
  async function sse(res, onData) {
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = '';
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let i;
      while ((i = buf.search(/\r?\n\r?\n/)) >= 0) {
        const block = buf.slice(0, i);
        buf = buf.slice(i).replace(/^\r?\n\r?\n/, '');
        const data = block.split(/\r?\n/).filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trim()).join('');
        if (data && data !== '[DONE]') { try { onData(JSON.parse(data)); } catch (e) { if (e && e.apiError) throw e; } }
      }
    }
  }

  function friendly(status, msg, p) {
    const n = PROVIDERS[p].name;
    if (status === 401 || status === 403 || /api key|api_key|permission|authentication|unauthor/i.test(msg)) return `${n} lehnt den Schlüssel ab. Prüfe den API-Schlüssel in den Einstellungen.`;
    if (status === 429 || /quota|rate|overloaded|exhausted/i.test(msg)) return `${n} meldet: zu viele Anfragen oder Limit erreicht. Warte einen Moment und versuche es noch einmal.`;
    if (status === 404 || /model/i.test(msg) && /not found|unsupported|invalid/i.test(msg)) return `${n} kennt das Modell „${model(p)}“ nicht. Trage in den Einstellungen ein anderes Modell ein oder leere das Feld.`;
    if (status >= 500) return `${n} hat gerade ein Problem. Versuche es gleich noch einmal.`;
    return `${n}: ${msg || 'Anfrage fehlgeschlagen (' + status + ').'}`;
  }

  async function fail(res, p) {
    let msg = '';
    try { const j = await res.json(); msg = (j.error && (j.error.message || j.error.status)) || j.message || ''; } catch (e) {}
    const err = new Error(friendly(res.status, msg, p));
    err.apiError = true;
    throw err;
  }

  async function streamGemini(msgs, sys, onChunk, signal) {
    const k = getKey('gemini');
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model('gemini'))}:streamGenerateContent?alt=sse`, {
      method: 'POST', signal,
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': k },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: sys }] },
        contents: msgs.map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.text }] })),
        generationConfig: { maxOutputTokens: 1024, temperature: 0.8 }
      })
    });
    if (!res.ok) return fail(res, 'gemini');
    let any = false;
    await sse(res, (j) => {
      if (j.error) { const e = new Error(friendly(j.error.code || 0, j.error.message || '', 'gemini')); e.apiError = true; throw e; }
      const parts = (j.candidates && j.candidates[0] && j.candidates[0].content && j.candidates[0].content.parts) || [];
      for (const part of parts) if (part.text) { any = true; onChunk(part.text); }
    });
    if (!any) throw Object.assign(new Error('Gemini hat nichts geantwortet (evtl. vom Sicherheitsfilter blockiert). Formuliere es anders.'), { apiError: true });
  }

  async function streamClaude(msgs, sys, onChunk, signal) {
    const k = getKey('claude');
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST', signal,
      headers: { 'Content-Type': 'application/json', 'x-api-key': k, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
      body: JSON.stringify({ model: model('claude'), max_tokens: 700, system: sys, stream: true, messages: msgs.map((m) => ({ role: m.role, content: m.text })) })
    });
    if (!res.ok) return fail(res, 'claude');
    let any = false;
    await sse(res, (j) => {
      if (j.type === 'error') { const e = new Error(friendly(0, (j.error && j.error.message) || '', 'claude')); e.apiError = true; throw e; }
      if (j.type === 'content_block_delta' && j.delta && j.delta.text) { any = true; onChunk(j.delta.text); }
    });
    if (!any) throw Object.assign(new Error('Claude hat nichts geantwortet.'), { apiError: true });
  }

  /* OpenAI-kompatible Anbieter (Groq, Pollinations) */
  async function streamOAI(p, msgs, sys, onChunk, signal) {
    const P = PROVIDERS[p];
    const headers = { 'Content-Type': 'application/json' };
    if (!P.nokey) headers.Authorization = 'Bearer ' + getKey(p);
    const res = await fetch(P.url, {
      method: 'POST', signal, headers,
      body: JSON.stringify({ model: model(p), stream: true, max_tokens: 700, temperature: 0.8, messages: [{ role: 'system', content: sys }, ...msgs.map((m) => ({ role: m.role, content: m.text }))] })
    });
    if (!res.ok) return fail(res, p);
    let any = false, thinking = false, buf = '';
    await sse(res, (j) => {
      if (j.error) { const e = new Error(friendly(j.error.code || 0, j.error.message || '', p)); e.apiError = true; throw e; }
      const d = j.choices && j.choices[0] && j.choices[0].delta;
      if (!d || !d.content) return;
      buf += d.content;                                         // Denk-Abschnitte (<think>…</think>) lokaler Modelle nicht vorlesen
      for (;;) {
        if (thinking) { const e = buf.indexOf('</think>'); if (e < 0) { buf = buf.slice(-8); return; } buf = buf.slice(e + 8); thinking = false; continue; }
        const b = buf.indexOf('<think>');
        if (b < 0) { const keep = buf.lastIndexOf('<'); const out = keep >= 0 && buf.length - keep < 7 ? buf.slice(0, keep) : buf; buf = buf.slice(out.length); if (out) { any = true; onChunk(out); } return; }
        if (b > 0) { any = true; onChunk(buf.slice(0, b)); }
        buf = buf.slice(b + 7); thinking = true;
      }
    });
    if (buf && !thinking) { any = true; onChunk(buf); }
    if (!any) throw Object.assign(new Error(`${P.name} hat nichts geantwortet.`), { apiError: true });
  }

  /* ---------- Frage stellen ---------- */
  // Reihenfolge: gewählter Anbieter → andere mit Schlüssel → Pollinations (gratis). Bei Limit/Fehler springt Jarvis zum nächsten.
  function chain() {
    const first = provider();
    const out = [first];
    ['gemini', 'groq', 'claude'].forEach((p) => { if (!out.includes(p) && getKey(p)) out.push(p); });
    if (!out.includes('pollinations')) out.push('pollinations');
    return out.filter((p) => !!getKey(p));
  }
  async function askOne(p, msgs, onChunk) {
    ctrl = new AbortController();
    const my = ctrl;
    let timedOut = false, got = false, full = '';
    const timer = setTimeout(() => { if (!got) { timedOut = true; try { my.abort(); } catch (e) {} } }, 20000); // keine Antwort → nicht ewig laden
    try {
      const run = p === 'claude' ? streamClaude : p === 'gemini' ? streamGemini : (m, sy, oc, sg) => streamOAI(p, m, sy, oc, sg);
      await run(msgs, systemPrompt(), (c) => { got = true; clearTimeout(timer); full += c; onChunk(c); }, my.signal);
      return { full };
    } catch (e) {
      clearTimeout(timer);
      if (!timedOut && my.signal.aborted) return { full, aborted: true };
      const err = timedOut ? new Error(`${PROVIDERS[p].name} antwortet nicht.`)
        : (e && e.apiError) ? e
        : new Error(navigator.onLine === false ? 'Kein Internet – die KI braucht eine Verbindung.' : `Keine Verbindung zu ${PROVIDERS[p].name}. Prüfe das Internet.`);
      err.got = got; err.full = full;
      throw err;
    } finally { clearTimeout(timer); if (ctrl === my) ctrl = null; }
  }
  async function ask(text, onChunk) {
    abort();
    const msgs = [...history.slice(-12), { role: 'user', text }];
    let firstErr = null;
    for (const p of chain()) {
      try {
        const r = await askOne(p, msgs, onChunk);
        remember(text, r.full); used = p;
        if (p !== provider() && p !== lastFallback) { lastFallback = p; try { MJ.util.toast(`${PROVIDERS[provider()].name} geht gerade nicht – Jarvis nutzt ${PROVIDERS[p].name}.`, { ms: 5000 }); } catch (e) {} }
        return r.full;
      } catch (e) {
        if (!firstErr) firstErr = e;
        if (e.got) { remember(text, e.full); throw e; } // mitten in der Antwort abgebrochen: nicht neu anfangen
      }
    }
    throw firstErr || new Error('Keine KI erreichbar.');
  }
  let lastFallback = null, used = null;
  function remember(q, a) {
    if (!a.trim()) return;
    history.push({ role: 'user', text: q }, { role: 'assistant', text: a.trim() });
    history = history.slice(-24);
  }
  function abort() { if (ctrl) { try { ctrl.abort(); } catch (e) {} ctrl = null; } }
  const reset = () => { history = []; };

  /* Verbindung prüfen (für den Test-Knopf) */
  async function test() {
    let out = '';
    await ask('Antworte nur mit dem Wort: bereit.', (c) => (out += c));
    reset();
    return { text: out.trim(), provider: used };
  }

  MJ.AI = { PROVIDERS, provider, model, getKey, setKey, configured, ask, abort, reset, test };
})();

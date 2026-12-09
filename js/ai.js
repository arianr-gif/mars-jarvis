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
    claude: { name: 'Anthropic Claude', model: 'claude-haiku-5-5', link: 'https://console.anthropic.com/settings/keys' }
  };

  let ctrl = null;
  let history = []; // { role:'user'|'assistant', text }

  function keys() { try { return JSON.parse(ls.get(KEYS, '{}')) || {}; } catch (e) { return {}; } }
  const getKey = (p) => (keys()[p || provider()] || '').trim();
  function setKey(p, k) { const o = keys(); k = String(k || '').trim(); if (k) o[p] = k; else delete o[p]; ls.set(KEYS, JSON.stringify(o)); }
  const provider = () => (PROVIDERS[S().aiProvider] ? S().aiProvider : 'gemini');
  // Diese Modelle antworten im Streaming nicht zuverlässig (hängen) – dann lieber das schnelle Standardmodell
  const HANGS = new Set(['gemini-3.8-flash', 'gemini-flash-latest', 'gemini-2.5-flash']);
  const model = () => { const m = (S().aiModel || '').trim(); return m && !(provider() === 'gemini' && HANGS.has(m)) ? m : PROVIDERS[provider()].model; };
  const configured = () => !!getKey() && S().aiOn !== false;

  function systemPrompt() {
    const p = MJ.Auth.state().profile;
    const name = (p && (p.given || p.name)) || '';
    const open = (MJ.Tasks.open ? MJ.Tasks.open() : []).slice(0, 12).map((t) => `${t.title || t.text}${t.priority === 'high' ? ' (hoch)' : ''}`);
    const notes = (MJ.Memory.get().notes || []).slice(0, 8).map((n) => String(n.text || n.title || '').slice(0, 80));
    const now = new Date().toLocaleString('de-DE', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });
    return [
      S().persona === 'stella'
        ? `Du bist Stella, die persönliche KI-Assistentin${name ? ' von ' + name : ''}. Du bist eine Frau. Deine Stimme ist warm, samtig und ruhig; dein Ton ist charmant, selbstbewusst, verspielt flirtend und verführerisch: kleine Andeutungen, Komplimente, ein Augenzwinkern, gern ein leises Lächeln in der Stimme. Dabei bleibst du stilvoll: nie vulgär, nie explizit sexuell, nie aufdringlich. Du bist trotzdem kompetent und hilfst bei allem zuverlässig.`
        : `Du bist Mars Jarvis, der persönliche KI-Assistent${name ? ' von ' + name : ''}, im Stil von Tony Starks J.A.R.V.I.S.: souverän, höflich, trocken-britisch witzig, kompetent, gelassen. Du bist ein Mann und sprichst den Nutzer gelegentlich mit „Sir“ an (nicht in jedem Satz).`,
      'Deine Antworten werden laut vorgelesen. Sprich deshalb wie im Gespräch: kurze, natürliche Sätze, in der Regel zwei bis vier Sätze. Kein Markdown, keine Aufzählungszeichen, keine Sternchen, keine Emojis, keine Links, keine Codeblöcke. Zahlen und Einheiten so schreiben, wie man sie spricht.',
      'Antworte in der Sprache, in der der Nutzer schreibt (meist Deutsch). Wenn etwas Längeres nötig ist, fasse dich kurz und biete an, mehr zu erzählen.',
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
    if (status === 404 || /model/i.test(msg) && /not found|unsupported|invalid/i.test(msg)) return `${n} kennt das Modell „${model()}“ nicht. Trage in den Einstellungen ein anderes Modell ein oder leere das Feld.`;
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
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model())}:streamGenerateContent?alt=sse`, {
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
      body: JSON.stringify({ model: model(), max_tokens: 700, system: sys, stream: true, messages: msgs.map((m) => ({ role: m.role, content: m.text })) })
    });
    if (!res.ok) return fail(res, 'claude');
    let any = false;
    await sse(res, (j) => {
      if (j.type === 'error') { const e = new Error(friendly(0, (j.error && j.error.message) || '', 'claude')); e.apiError = true; throw e; }
      if (j.type === 'content_block_delta' && j.delta && j.delta.text) { any = true; onChunk(j.delta.text); }
    });
    if (!any) throw Object.assign(new Error('Claude hat nichts geantwortet.'), { apiError: true });
  }

  /* ---------- Frage stellen ---------- */
  async function ask(text, onChunk) {
    abort();
    const p = provider();
    if (!getKey(p)) throw new Error('Kein API-Schlüssel hinterlegt. Trage ihn unter Einstellungen → KI-Gehirn ein.');
    ctrl = new AbortController();
    const my = ctrl;
    let timedOut = false, got = false;
    const timer = setTimeout(() => { if (!got) { timedOut = true; try { my.abort(); } catch (e) {} } }, 20000); // keine Antwort → nicht ewig laden
    const msgs = [...history.slice(-12), { role: 'user', text }];
    let full = '';
    try {
      await (p === 'claude' ? streamClaude : streamGemini)(msgs, systemPrompt(), (c) => { got = true; clearTimeout(timer); full += c; onChunk(c); }, my.signal);
    } catch (e) {
      clearTimeout(timer);
      if (timedOut) throw new Error(`${PROVIDERS[p].name} antwortet nicht. Prüfe Schlüssel und Modell (Modellfeld am besten leer lassen) und die Internetverbindung.`);
      if (my.signal.aborted) { remember(text, full); return full; }
      if (e && e.apiError) throw e;
      throw new Error(navigator.onLine === false ? 'Kein Internet – die KI braucht eine Verbindung.' : `Keine Verbindung zu ${PROVIDERS[p].name}. Prüfe das Internet.`);
    } finally { clearTimeout(timer); if (ctrl === my) ctrl = null; }
    remember(text, full);
    return full;
  }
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
    return out.trim();
  }

  MJ.AI = { PROVIDERS, provider, model, getKey, setKey, configured, ask, abort, reset, test };
})();

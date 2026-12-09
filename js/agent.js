/* Mars Jarvis – Verbindung zu JARVIS X (Bildschirm-Agent auf diesem PC, http://127.0.0.1:47801)
   JARVIS X sieht den Bildschirm, klickt, tippt und benutzt Programme. Er fragt vor jedem Klick nach –
   die Rückfrage erscheint hier in Jarvis (Ja/Nein, auch per Stimme). Schlüssel = der des PC-Helfers. */
(function () {
  const MJ = (window.MJ = window.MJ || {});
  const BASE = 'http://127.0.0.1:47801';
  let alive = false, checked = 0, pending = null;

  async function call(path, body, ms) {
    const ac = new AbortController();
    const to = setTimeout(() => ac.abort(), ms || 5000);
    try {
      const r = await fetch(BASE + path, {
        method: body ? 'POST' : 'GET', signal: ac.signal,
        headers: { 'X-Jarvis-Token': MJ.Helper.token(), ...(body ? { 'Content-Type': 'application/json' } : {}) },
        body: body ? JSON.stringify(body) : undefined
      });
      if (r.status === 401 || r.status === 403) throw Object.assign(new Error('JARVIS X lehnt den Schlüssel ab. Trag unter Einstellungen → PC-Helfer den Schlüssel aus token.txt ein.'), { auth: true });
      return await r.json();
    } catch (e) {
      if (e.auth) throw e;
      throw new Error('JARVIS X läuft nicht. Starte ihn mit dem Symbol „JARVIS X“ auf dem Desktop.');
    } finally { clearTimeout(to); }
  }

  async function available(force) {
    if (!MJ.Helper.configured() || MJ.Memory.settings().agentOn === false) return false;
    if (!force && Date.now() - checked < 20000) return alive;
    checked = Date.now();
    try { alive = !!(await call('/ping', null, 1500)).ok; } catch (e) { alive = false; }
    return alive;
  }

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  /* Aufgabe ausführen. onQuestion(text) → Promise<boolean>. Ergebnis: { reply, error } */
  async function run(text, onQuestion) {
    const start = await call('/ask', { text }, 8000);
    if (!start.ok) throw new Error('JARVIS X hat die Aufgabe nicht angenommen.');
    const id = start.id, t0 = Date.now();
    let lastQ = '';
    while (Date.now() - t0 < 6 * 60000) {
      await sleep(700);
      let j;
      try { j = await call('/job?id=' + id, null, 4000); } catch (e) { continue; }
      if (j.status === 'done') { checked = Date.now(); alive = true; return { reply: j.reply || 'Erledigt.', error: j.error || '' }; }
      if (j.status === 'ask' && j.question && j.question !== lastQ) {
        lastQ = j.question;
        pending = { id };
        let yes = false;
        try { yes = !!(await onQuestion(j.question)); } finally { pending = null; }
        try { await call('/answer', { id, yes }, 4000); } catch (e) {}
      }
      if (j.status === 'running') lastQ = '';
    }
    return { reply: 'JARVIS X braucht zu lange. Ich habe aufgehört zu warten.', error: 'timeout' };
  }

  /* Kopplung: JARVIS X zeigt am PC „Jarvis verbinden? Ja/Nein“ und gibt nach Ja den Schlüssel heraus */
  async function pair() {
    let r;
    try {
      const res = await fetch(BASE + '/pair', { method: 'GET' , signal: AbortSignal.timeout ? AbortSignal.timeout(120000) : undefined });
      r = await res.json();
    } catch (e) { throw new Error('JARVIS X läuft nicht. Starte ihn mit dem Desktop-Symbol „JARVIS X“ und versuch es nochmal.'); }
    if (r.ok && r.token) { MJ.Helper.setToken(r.token); checked = 0; return true; }
    throw new Error(r.error === 'denied' ? 'Am PC wurde „Nein“ geklickt.' : r.error === 'busy' ? 'Am PC ist schon ein Bestätigungsfenster offen.' : 'Verbinden hat nicht geklappt.');
  }

  MJ.Agent = { pair, available, run, ping: () => call('/ping', null, 2000), pending: () => pending };
})();

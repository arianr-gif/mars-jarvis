/* Mars Jarvis – Start und Verdrahtung aller Module */
(function () {
  const MJ = window.MJ;
  const { $, $$, toast, modal, esc } = MJ.util;
  const { Memory, Notes, Tasks, Voice, Auth, UI, Commands, AI, Helper, Agent, Tools } = MJ;
  const S = () => Memory.settings();
  const VIEWS = ['home', 'notes', 'tasks', 'memory', 'voice', 'settings'];

  /* ---------- Navigation ---------- */
  function show(view, { push = true } = {}) {
    if (!VIEWS.includes(view)) view = 'home';
    $$('.view').forEach((v) => v.classList.toggle('active', v.id === 'view-' + view));
    $$('.nav-btn').forEach((b) => (b.dataset.view === view ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')));
    const sec = $('#view-' + view);
    $('#viewTitle').textContent = sec.dataset.title;
    $('#topSub').textContent = sec.dataset.sub;
    $('#main').scrollTop = 0;
    if (push && location.hash !== '#' + view) history.replaceState(null, '', '#' + view);
  }
  $$('.nav-btn').forEach((b) => b.addEventListener('click', () => show(b.dataset.view)));
  document.addEventListener('click', (e) => { const g = e.target.closest('[data-go]'); if (g) show(g.dataset.go); });
  window.addEventListener('hashchange', () => show(location.hash.slice(1), { push: false }));

  /* ---------- Rendern ---------- */
  function renderAll() {
    const d = Memory.get();
    UI.home(d); UI.notes(); UI.tasks(); UI.memory(d); UI.history(d); UI.account();
  }
  Memory.on(renderAll);
  // Schlüssel, die bisher nur auf diesem Gerät lagen, einmalig ins Gedächtnis übernehmen (damit sie überall gemerkt werden)
  function migrateKeys() {
    try {
      const v = Memory.vault(), loc = JSON.parse(localStorage.getItem('mj.ai.keys.v1') || '{}') || {};
      Object.keys(loc).forEach((p) => { if (loc[p] && !v[p]) Memory.setVault(p, loc[p]); });
      const h = (JSON.parse(localStorage.getItem('mj.helper.v1') || '{}') || {}).token;
      if (h && !v.helper) Memory.setVault('helper', h);
    } catch (e) {}
  }
  Memory.on(() => setTimeout(migrateKeys, 0));
  setTimeout(migrateKeys, 3000);
  Memory.onStatus((s) => { UI.sync(s); UI.memory(Memory.get()); });

  /* ---------- Befehle ausführen (Sprache oder getippt) ---------- */
  let replyTimer = null;
  function execute(raw, source = 'typed', who, noCustom) {
    const text = String(raw || '').trim();
    if (!text) return;
    // „Stella, …“ / „Jarvis, …“ schaltet die Persönlichkeit um
    const nm = text.match(/^(?:(?:hey|hallo|ok|okay)\s+)?(stella|jarvis)\b/i);
    const want = who || (nm && nm[1].toLowerCase());
    if (want && want !== (S().persona || 'jarvis')) setPersona(want, { quiet: true });
    if (Agent.pending() && /^(?:ja|jo|jep|ok|okay|mach|mach das|klar|sicher|gerne|yes|nein|no|nö|stopp|stop|abbrechen|lass es)\b/i.test(text.replace(/^(?:jarvis|stella)[\s,]*/i, ''))) {
      const yes = !/^(?:nein|no|nö|stopp|stop|abbrechen|lass es)/i.test(text.replace(/^(?:jarvis|stella)[\s,]*/i, ''));
      $(yes ? '#modalOk' : '#modalCancel').click();
      return;
    }
    const cc = noCustom ? null : matchCustom(text);
    if (cc) return runCustom(cc, text, source);
    const r = Commands.run(text);
    if (r.action === 'timer') { const t = Tools.add(r.secs, r.label, r.remind ? 'remind' : 'timer'); return say(text, source, r.remind ? `Okay, ich erinnere dich in ${fmtSecs(r.secs)}${r.label ? ' an ' + r.label : ''}.` : `Timer läuft: ${fmtSecs(r.secs)}${r.label ? ' für ' + r.label : ''}.`, r.lang); }
    if (r.action === 'alarm') { Tools.alarmAt(r.h, r.mi); return say(text, source, `Wecker gestellt auf ${String(r.h).padStart(2, '0')}:${String(r.mi).padStart(2, '0')} Uhr. Lass Jarvis dafür geöffnet.`, r.lang); }
    if (r.action === 'timer_stop') { const was = Tools.isRinging(); const n = Tools.clear(); return say(text, source, was ? 'Ausgeschaltet.' : n ? `${n} ${n === 1 ? 'Timer' : 'Timer'} gelöscht.` : 'Es läuft gerade kein Timer.', r.lang); }
    if (r.action === 'timer_list') { const l = Tools.list(); return say(text, source, l.length ? l.map((t) => `${t.label || (t.kind === 'alarm' ? 'Wecker' : 'Timer')}: noch ${fmtSecs((t.end - Date.now()) / 1000)}`).join('. ') + '.' : 'Es läuft kein Timer.', r.lang); }
    if (r.action === 'weather') return weatherFlow(text, source, r);
    if (r.action === 'web') { const w = window.open(r.url, '_blank', 'noopener'); if (!w) toast(r.reply, { type: 'ok', action: { label: 'Öffnen', fn: () => window.open(r.url, '_blank', 'noopener') }, ms: 9000 }); return say(text, source, r.reply, r.lang); }
    if (r.action === 'repeat') { return lastReply ? Voice.speak(lastReply, r.lang) : say(text, source, 'Ich habe noch nichts gesagt.', r.lang); }
    if (r.action === 'rate') { const v = Math.max(0.6, Math.min(1.4, (Number(S().rate) || 1) + r.dir * 0.15)); setS({ rate: r.dir ? v : 1 }); return say(text, source, r.dir > 0 ? 'Ich spreche jetzt schneller.' : r.dir < 0 ? 'Ich spreche jetzt langsamer.' : 'Ich spreche wieder normal.', r.lang); }
    if (r.action === 'theme') { const map = { blau: 'blau', gold: 'gold', rot: 'rot', grün: 'gruen', gruen: 'gruen', matrix: 'gruen', lila: 'lila', neon: 'lila', weiß: 'eis', weiss: 'eis', eis: 'eis', türkis: 'tuerkis', tuerkis: 'tuerkis' }; setS({ theme: map[r.theme] || 'blau' }); applyTheme(); return say(text, source, 'Farben umgestellt.', r.lang); }
    if (r.action === 'avatar') { const map = { kreis: 'reactor', ring: 'reactor', punkt: 'face', punkte: 'face', punktgesicht: 'face', hologramm: 'holo', holo: 'holo', kopf: 'pts', punktekopf: 'pts', 'punkte-kopf': 'pts', gitter: 'mesh' }; setS({ avatar: map[r.avatar] || 'pts' }); mountAvatar(); markAvatar(); return say(text, source, 'Gesicht gewechselt.', r.lang); }
    if (r.action === 'open') return openFlow(text, source, r);
    if (r.action === 'pc') return pcFlow(text, source, r);
    if (r.action === 'close') return closeFlow(text, source, r);
    if (r.action === 'shortcut') return shortcutFlow(text, source, r);
    if (r.unknown && Agent.pending()) return; // Antwort auf eine Rückfrage läuft über den Dialog
    if (r.unknown && wantsAgent(text)) return agentFlow(text, source, r.lang);
    if (r.unknown && AI.configured()) return askAI(text, source, r.lang);
    if (r.unknown && !aiHinted) { aiHinted = true; r.reply += r.lang === 'en' ? ' Connect an AI in settings and I will answer anything.' : ' Verbinde unter Einstellungen eine KI, dann antworte ich auf alles.'; }
    Memory.addMemory('conversations', { role: 'user', text, source });
    Memory.addMemory('conversations', { role: 'jarvis', text: r.reply });

    if (r.view) show(r.view);
    if (typeof r.search === 'string') { $('#noteSearch').value = r.search; UI.notes(); }
    if (r.action === 'mute') setMuted(true);
    if (r.action === 'unmute') setMuted(false);
    if (r.action === 'stopWake') Voice.stopWake();
    if (r.action === 'sync') syncNow();
    if (r.action && r.action.startsWith('persona:')) setPersona(r.action.slice(8), { quiet: true });

    const tr = $('#transcript');
    tr.classList.remove('interim');
    tr.innerHTML = `<span class="you">„${esc(text)}“</span><span class="jr">${esc(r.reply)}</span>`;
    clearTimeout(replyTimer);

    const onVoiceView = $('#view-voice').classList.contains('active');
    if (r.undo) toast(r.reply, { type: 'ok', action: { label: 'Rückgängig', fn: () => { r.undo(); toast('Rückgängig gemacht.'); } } });
    else if (!onVoiceView || S().muted || !S().speak) toast(r.reply, { type: r.unknown ? '' : 'ok' });

    // Bei Rückfragen („Was soll ich notieren?“) danach ohne Aktivierungswort weiterhören
    lastReply = r.reply;
    Voice.speak(r.reply, r.lang).then(() => { if (r.follow && Voice.isWake()) Voice.setAwake(awakeMs()); });
  }

  let lastReply = '';
  const awakeMs = () => Math.max(0, Number(S().awakeSec ?? 12)) * 1000;
  const fmtSecs = (s) => { s = Math.max(0, Math.round(s)); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60; return [h && `${h} ${h === 1 ? 'Stunde' : 'Stunden'}`, m && `${m} ${m === 1 ? 'Minute' : 'Minuten'}`, x && !h && `${x} ${x === 1 ? 'Sekunde' : 'Sekunden'}`].filter(Boolean).join(' und ') || 'wenigen Sekunden'; };
  MJ.App = { ringing: () => Tools.isRinging() };

  async function weatherFlow(text, source, r) {
    const tr = $('#transcript'); tr.classList.remove('interim'); tr.innerHTML = `<span class="you">„${esc(text)}“</span><span class="jr">Ich schaue nach …</span>`;
    try { say(text, source, await Tools.weather(r.city, r.day), r.lang); }
    catch (e) { say(text, source, e.message && /Ort/.test(e.message) ? e.message : 'Ich komme gerade nicht an die Wetterdaten.', r.lang, true); }
  }

  /* ---------- Eigene Befehle: Auslöser → Aktion ---------- */
  const normT = (t) => String(t || '').toLowerCase().replace(/[^\p{L}\p{N} ]/gu, ' ').replace(/\s+/g, ' ').trim();
  function matchCustom(text) {
    const list = S().customCmds || []; if (!list.length) return null;
    const t = normT(Commands.prep(text));
    return list.find((c) => c.trigger && (c.mode === 'contains' ? t.includes(normT(c.trigger)) : t === normT(c.trigger))) || null;
  }
  function runCustom(c, text, source) {
    const v = String(c.value || '').trim();
    if (c.type === 'say') return say(text, source, v || 'Okay.', 'de');
    if (c.type === 'web') { const url = /^https?:\/\//.test(v) ? v : 'https://' + v; const w = window.open(url, '_blank', 'noopener'); if (!w) toast('Öffnen', { action: { label: 'Öffnen', fn: () => window.open(url, '_blank', 'noopener') }, ms: 9000 }); return say(text, source, 'Erledigt.', 'de'); }
    if (c.type === 'app') return openFlow(text, source, { target: v, lang: 'de' });
    if (c.type === 'note') { Notes.create(v || text); return say(text, source, 'Notiert.', 'de'); }
    if (c.type === 'chain') { const steps = v.split(/\s*;\s*|\n+/).filter(Boolean); steps.forEach((st, i) => setTimeout(() => execute(st, source, undefined, true), i * 2200)); return; }
    return say(text, source, 'Dieser eigene Befehl ist unvollständig.', 'de', true);
  }

  /* ---------- Kurzbefehle (iPad/iPhone) und PC-Aktionen ---------- */
  function say(text, source, reply, lang, isErr) {
    Memory.addMemory('conversations', { role: 'user', text, source });
    Memory.addMemory('conversations', { role: 'jarvis', text: reply });
    lastReply = reply;
    const tr = $('#transcript'); tr.classList.remove('interim');
    tr.innerHTML = `<span class="you">„${esc(text)}“</span><span class="jr">${esc(reply)}</span>`;
    if (!$('#view-voice').classList.contains('active') || S().muted || !S().speak) toast(reply, { type: isErr ? 'err' : 'ok' });
    Voice.speak(reply, lang);
  }
  // Ein Webseitenaufruf darf nur nach einer Berührung die Kurzbefehle-App starten → Knopf zum Antippen
  function offerShortcut(name, label) {
    toast(label, { type: 'ok', ms: 12000, action: { label: 'Starten', fn: () => { location.href = Helper.shortcutUrl(name); } } });
  }
  function shortcutFlow(text, source, r) {
    const name = r.target;
    offerShortcut(name, `Kurzbefehl „${name}“`);
    say(text, source, r.lang === 'en' ? `Tap Start to run the shortcut ${name}.` : `Tippe auf Starten, dann läuft der Kurzbefehl ${name}.`, r.lang);
  }
  const PC_REPLY = {
    screenshot: ['Screenshot gespeichert. Du findest ihn im Ordner Bilder, Jarvis-Screenshots.', 'Screenshot saved in Pictures, Jarvis-Screenshots.'],
    volume_up: ['Lauter.', 'Louder.'], volume_down: ['Leiser.', 'Quieter.'], mute: ['Ton am PC umgeschaltet.', 'PC sound toggled.'],
    play_pause: ['Okay.', 'Okay.'], next: ['Nächster Titel.', 'Next track.'], prev: ['Vorheriger Titel.', 'Previous track.'],
    lock: ['Bildschirm wird gesperrt.', 'Locking the screen.'], desktop: ['Desktop.', 'Desktop.']
  };
  function pcReply(act, res, r) {
    const en = r.lang === 'en';
    if (act === 'music') { const sv = r.args.service === 'youtube' ? 'YouTube' : 'Spotify'; if (res.played) return en ? `Playing ${r.args.query} on YouTube.` : `Ich spiele ${r.args.query} auf YouTube.`; return en ? `Searching ${r.args.query} on ${sv}. Tap play there.` : `Ich suche ${r.args.query} auf ${sv}. Tipp dort auf Play.`; }
    if (act === 'updates') {
      const n = res.count || 0;
      if (!n) return en ? 'No new updates found.' : 'Keine neuen Updates gefunden. Windows ist auf dem neuesten Stand.';
      const t = (res.titles || []).slice(0, 3).map((x) => String(x).replace(/\s*\(KB\d+\)/g, '')).join('; ');
      return en ? `${n} updates available: ${t}.` : `Es ${n === 1 ? 'ist ein Update' : 'sind ' + n + ' Updates'} verfügbar: ${t}. Sag „öffne Updates“, um sie zu installieren.`;
    }
    if (act === 'headset') {
      const hs = res.headsets || [];
      if (hs.length) return en ? `Your headset is connected: ${hs[0]}.` : `Ja, dein Headset ist verbunden: ${hs[0]}.`;
      const d = (res.devices || []).slice(0, 3).join(', ');
      return en ? `I cannot find a headset. Active audio devices: ${d || 'none'}.` : `Ich finde kein Headset. Aktive Audiogeräte: ${d || 'keine'}.`;
    }
    return PC_REPLY[act][en ? 1 : 0];
  }
  async function pcFlow(text, source, r) {
    const act = r.pc;
    let err = '';
    if (Helper.configured()) {
      try {
        const res = await Helper.doAction(act, r.args, act === 'updates' ? 60000 : act === 'music' ? 20000 : undefined);
        if (res && res.ok) return say(text, source, pcReply(act, res, r), r.lang);
        err = res && res.unknown ? 'Dieser PC-Helfer ist veraltet. Lade ihn in den Einstellungen neu herunter und starte ihn neu.' : 'Das hat nicht geklappt.';
      } catch (e) { err = e.message; }
    }
    if (act === 'music') { // ohne PC-Helfer (oder am Handy): Suche als Webseite bzw. Spotify-App öffnen
      const q = encodeURIComponent(r.args.query), yt = r.args.service === 'youtube';
      const url = Helper.isIOS && !yt ? `spotify:search:${q}` : yt ? `https://www.youtube.com/results?search_query=${q}` : `https://open.spotify.com/search/${q}`;
      const label = `${r.args.query} auf ${yt ? 'YouTube' : 'Spotify'}`;
      const opened = Helper.isIOS ? null : window.open(url, '_blank', 'noopener');
      if (!opened) toast(label, { type: 'ok', ms: 12000, action: { label: 'Öffnen', fn: () => { if (Helper.isIOS) location.href = url; else window.open(url, '_blank', 'noopener'); } } });
      return say(text, source, `Ich suche ${r.args.query} auf ${yt ? 'YouTube' : 'Spotify'}. Tipp dort auf Play.`, r.lang);
    }
    if (Helper.isIOS && PC_SHORTCUT[act]) { // Handy: über Kurzbefehl, z. B. „Jarvis Screenshot“
      const nm = 'Jarvis ' + PC_SHORTCUT[act];
      offerShortcut(nm, `Kurzbefehl „${nm}“`);
      return say(text, source, `Tippe auf Starten, dann läuft der Kurzbefehl ${nm}. Den legst du einmal in der Kurzbefehle-App an.`, r.lang);
    }
    say(text, source, err || 'Dafür brauche ich den PC-Helfer. Verbinde ihn in den Einstellungen.', r.lang, true);
  }
  const PC_SHORTCUT = { screenshot: 'Screenshot', volume_up: 'Lauter', volume_down: 'Leiser', mute: 'Stumm', play_pause: 'Pause', next: 'Weiter', prev: 'Zurück', lock: 'Sperren', desktop: 'Home' };
  async function closeFlow(text, source, r) {
    const name = r.target;
    if (!Helper.configured()) return say(text, source, 'Zum Schließen brauche ich den PC-Helfer. Verbinde ihn in den Einstellungen.', r.lang, true);
    try {
      const res = await Helper.close(name);
      if (res.ok) return say(text, source, `Ich habe ${res.label} geschlossen.`, r.lang);
      if (res.notrunning) return say(text, source, `${res.label} läuft gerade nicht.`, r.lang);
      if (res.noprocess) return say(text, source, `Für ${res.label} ist in der Liste noch kein Prozessname eingetragen. Trag in apps.json bei diesem Eintrag "process" ein.`, r.lang, true);
      if (res.unknown) return AI.configured() ? askAI(text, source, r.lang) : say(text, source, 'Das kenne ich nicht. Trag es in der Liste apps.json des PC-Helfers ein.', r.lang, true);
      say(text, source, 'Das hat nicht geklappt.', r.lang, true);
    } catch (e) { say(text, source, e.message, r.lang, true); }
  }

  /* ---------- Programme / Seiten öffnen (PC-Helfer, sonst Webseite) ---------- */
  async function openFlow(text, source, r) {
    const en = r.lang === 'en', name = r.target;
    let reply = '', helperErr = '', done = false;
    if (Helper.configured()) {
      try {
        const res = await Helper.open(name);
        if (res.ok) { reply = en ? `Opening ${res.label}.` : `Ich öffne ${res.label}.`; done = true; }
      } catch (e) { helperErr = e.message; }
    }
    if (!done) {
      const w = Helper.webUrl(name);
      if (w) {
        const opened = window.open(w.url, '_blank', 'noopener');
        if (!opened) toast(`${w.label} öffnen`, { type: 'ok', action: { label: 'Öffnen', fn: () => window.open(w.url, '_blank', 'noopener') }, ms: 9000 });
        reply = en ? `Opening ${w.label}.` : `Ich öffne ${w.label}.`;
      } else if (Helper.isIOS && !Helper.configured()) { // Handy: Kurzbefehl „Öffne <Name>“ (Aktion „App öffnen“)
        const nm = 'Öffne ' + cap(name);
        offerShortcut(nm, `Kurzbefehl „${nm}“`);
        reply = `Tippe auf Starten, dann öffnet der Kurzbefehl ${nm} die App. Den legst du einmal in der Kurzbefehle-App an.`;
      } else if (!helperErr && AI.configured()) {
        return askAI(text, source, r.lang); // kein Programm gemeint → ganz normal die KI fragen
      } else {
        reply = helperErr || (en ? 'I do not know that program. Connect the PC helper in settings or add it to its apps list.' : 'Das kenne ich nicht. Verbinde den PC-Helfer in den Einstellungen oder trag es in dessen Liste apps.json ein.');
      }
    }
    Memory.addMemory('conversations', { role: 'user', text, source });
    Memory.addMemory('conversations', { role: 'jarvis', text: reply });
    const tr = $('#transcript'); tr.classList.remove('interim');
    tr.innerHTML = `<span class="you">„${esc(text)}“</span><span class="jr">${esc(reply)}</span>`;
    if (!$('#view-voice').classList.contains('active') || S().muted || !S().speak) toast(reply, { type: helperErr && !done ? 'err' : 'ok' });
    Voice.speak(reply, r.lang);
  }

  /* ---------- Persönlichkeit: Jarvis / Stella ---------- */
  function applyPersona() {
    const st = S().persona === 'stella';
    document.body.dataset.persona = st ? 'stella' : 'jarvis';
    $('#personaBtn').textContent = st ? 'Stella' : 'Jarvis';
    if (MJ.Face) MJ.Face.setFemale(st);
  }
  function setPersona(p, { quiet } = {}) {
    p = p === 'stella' ? 'stella' : 'jarvis';
    if ((S().persona || 'jarvis') === p && quiet) return;
    Voice.stopSpeaking(); AI.abort(); AI.reset();
    setS({ persona: p });
    applyPersona(); mountAvatar(); fillAI(); fillVoices();
    if (!quiet) { toast(p === 'stella' ? 'Stella ist jetzt aktiv.' : 'Jarvis ist wieder da.', { type: 'ok' }); Voice.unlock(); Voice.speak(p === 'stella' ? 'Hallo, hier ist Stella. Schön, dass du da bist.' : 'Jarvis hier. Zu Diensten, Sir.', 'de'); }
  }
  $('#personaBtn').addEventListener('click', () => setPersona(S().persona === 'stella' ? 'jarvis' : 'stella'));
  $('#setPersona').addEventListener('change', (e) => setPersona(e.target.value));

  /* ---------- KI-Antwort (Streaming + satzweise sprechen) ---------- */
  let aiHinted = false;
  /* ---------- JARVIS X: Aufgaben am Bildschirm ---------- */
  const AGENT_RX = /\b(bildschirm|screen|klick\w*|tipp\w*|eintipp\w*|schreib\w* (?:in|ins|im|bei)|fenster|datei\w*|ordner|download\w*|pc|computer|laptop|cpu|ram|arbeitsspeicher|akku|festplatte|speicherplatz|timer|wecker|lautstärke|siehst|steht da|fehlermeldung|programm\w*|einstellung\w*|powershell|ipconfig|ausgelastet|auslastung|internet ?verbindung|wlan|bluetooth|mach (?:mir )?(?:das|den|die|es) (?:auf|zu|an|aus)|such\w* (?:nach|auf|in|im)|jarvis x)\b/i;
  function wantsAgent(text) { return AGENT_RX.test(text) && agentReady; }
  let agentReady = false;
  async function refreshAgent() { agentReady = await Agent.available(); }
  refreshAgent(); setInterval(refreshAgent, 30000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshAgent(); });

  async function agentFlow(text, source, lang) {
    Memory.addMemory('conversations', { role: 'user', text, source });
    const tr = $('#transcript'); tr.classList.remove('interim');
    const you = `<span class="you">„${esc(text)}“</span>`;
    tr.innerHTML = you + '<span class="jr">JARVIS X arbeitet …</span>';
    Voice.setThinking(true);
    let res;
    try {
      res = await Agent.run(text, async (q) => {
        Voice.setThinking(false);
        const nice = q.replace(/^Darf ich:\s*/i, 'Darf ich ').replace(/\?*$/, '?');
        tr.innerHTML = you + `<span class="jr">${esc(nice)}</span>`;
        Voice.speak(nice + ' Ja oder nein?', lang);
        if (source === 'voice' && Voice.isWake()) Voice.setAwake(20000);
        const ok = await MJ.util.modal({ title: 'JARVIS X fragt', message: nice, value: null, okLabel: 'Ja, mach' });
        Voice.stopSpeaking();
        Voice.setThinking(true);
        tr.innerHTML = you + '<span class="jr">JARVIS X arbeitet …</span>';
        return ok === true;
      });
    } catch (e) { res = { reply: e.message, error: 'down' }; agentReady = false; }
    Voice.setThinking(false);
    if (res.error && res.error !== 'timeout' && AI.configured()) {
      if (res.error === 'limit') toast('JARVIS X ist im Gemini-Limit – ich antworte ohne Bildschirmsteuerung.', { ms: 6000 });
      return askAI(text, source, lang, true);
    }
    Memory.addMemory('conversations', { role: 'jarvis', text: res.reply });
    tr.innerHTML = you + `<span class="jr">${esc(res.reply)}</span>`;
    if (!$('#view-voice').classList.contains('active') || S().muted || !S().speak) toast(res.reply.slice(0, 220), { type: res.error ? 'err' : 'ok', ms: 6000 });
    Voice.speak(res.reply, lang);
  }

  async function askAI(text, source, lang, logged) {
    if (!logged) Memory.addMemory('conversations', { role: 'user', text, source });
    const tr = $('#transcript');
    tr.classList.remove('interim');
    const you = `<span class="you">„${esc(text)}“</span>`;
    tr.innerHTML = you + '<span class="jr">…</span>';
    clearTimeout(replyTimer);
    Voice.setThinking(true);
    const st = Voice.speakStream(lang);
    let full = '', first = true;
    try {
      await AI.ask(text, (c) => {
        if (st.cancelled()) { AI.abort(); return; }
        if (first) { first = false; Voice.setThinking(false); }
        full += c; st.add(c);
        tr.innerHTML = you + `<span class="jr">${esc(full)}</span>`;
      });
      Voice.setThinking(false);
      const onVoiceView = $('#view-voice').classList.contains('active');
      if (!onVoiceView && full.trim()) toast(full.trim().slice(0, 220), { type: 'ok', ms: 6000 });
      await st.end();
      if (source === 'voice' && Voice.isWake() && !st.cancelled() && awakeMs()) Voice.setAwake(awakeMs()); // Gespräch: ohne Aktivierungswort weiterreden
    } catch (e) {
      Voice.setThinking(false);
      st.cancel();
      full = e.message;
      tr.innerHTML = you + `<span class="jr">${esc(full)}</span>`;
      toast(full, { type: 'err', ms: 8000 });
      Voice.speak(full, lang);
    }
    if (full.trim()) { Memory.addMemory('conversations', { role: 'jarvis', text: full.trim() }); lastReply = full.trim(); }
  }

  $('#cmdFormHome').addEventListener('submit', (e) => { e.preventDefault(); const i = $('#cmdHome'); execute(i.value); i.value = ''; });
  $('#cmdFormVoice').addEventListener('submit', (e) => { e.preventDefault(); const i = $('#cmdVoice'); execute(i.value); i.value = ''; });

  /* ---------- Sprache ---------- */
  Voice.on('state', UI.voiceState);
  Voice.on('cmd', (t, who) => execute(t, 'voice', who));
  Voice.on('transcript', (t, final, kind) => {
    const tr = $('#transcript');
    tr.classList.toggle('interim', !final || kind === 'ignored');
    tr.textContent = kind === 'ignored' && final && !/^Nichts/.test(t) ? `„${t}“ – sag zuerst „${S().wakeWord}“.` : t;
  });
  Voice.on('error', (m) => { toast(m, { type: 'err', ms: 6500 }); const w = $('#voiceSupport'); w.textContent = m; w.hidden = false; });
  Voice.on('wake', (on) => {
    $('#listenBtn').setAttribute('aria-pressed', on);
    $('#listenToggle').setAttribute('aria-pressed', on);
    $('#listenToggle').textContent = on ? 'Zuhören: An' : 'Zuhören: Aus';
  });
  const toggleWake = () => { Voice.unlock(); const on = Voice.toggleWake(); if (on) toast(`Ich höre zu. Sag „${cap(S().wakeWord)}“ und deinen Befehl.`); };
  $('#listenBtn').addEventListener('click', toggleWake);
  $('#listenToggle').addEventListener('click', toggleWake);

  // Halten zum Sprechen – Zeiger wird festgehalten, damit Loslassen auch außerhalb des Knopfs zählt
  $$('[data-ptt]').forEach((b) => {
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault(); Voice.unlock();
      try { b.setPointerCapture(e.pointerId); } catch (x) {}
      b.classList.add('active'); Voice.pttDown();
    });
    const up = () => { if (b.classList.contains('active')) { b.classList.remove('active'); Voice.pttUp(); } };
    b.addEventListener('pointerup', up);
    b.addEventListener('pointercancel', up);
    b.addEventListener('contextmenu', (e) => e.preventDefault());
  });
  document.addEventListener('keydown', (e) => { // Leertaste auf Tastatur (iPad Magic Keyboard) = Halten zum Sprechen in der Konsole
    if (e.code === 'Space' && !e.repeat && $('#view-voice').classList.contains('active') && !/input|textarea|select/i.test(document.activeElement.tagName)) { e.preventDefault(); $('#pttBtn').classList.add('active'); Voice.pttDown(); }
  });
  document.addEventListener('keyup', (e) => { if (e.code === 'Space' && $('#pttBtn').classList.contains('active')) { $('#pttBtn').classList.remove('active'); Voice.pttUp(); } });

  function setMuted(m) {
    Memory.editMemory('settings', null, { muted: m });
    if (m) Voice.stopSpeaking();
    syncMuteUI();
  }
  function syncMuteUI() {
    const m = !!S().muted;
    $('#muteBtn').setAttribute('aria-pressed', m);
    $('#muteToggle').setAttribute('aria-pressed', m);
    $('#muteToggle').textContent = m ? 'Stimme: Stumm' : 'Stimme: An';
  }
  $('#muteBtn').addEventListener('click', () => setMuted(!S().muted));
  $('#muteToggle').addEventListener('click', () => setMuted(!S().muted));

  // Erster Tipp: Sprachausgabe entsperren, optional Zuhören starten
  let firstTap = true;
  document.addEventListener('pointerdown', () => {
    Voice.unlock();
    if (firstTap) {
      firstTap = false;
      if (S().autoListen && Voice.supported && !Voice.isWake()) setTimeout(() => Voice.startWake(), 100);
      if (S().greetOnStart && !S().muted) { const h = new Date().getHours(), nm = S().userName || (Auth.state().profile && Auth.state().profile.given) || ''; setTimeout(() => Voice.speak(`${h < 11 ? 'Guten Morgen' : h < 18 ? 'Guten Tag' : 'Guten Abend'}${nm ? ', ' + nm : ''}. Alle Systeme laufen.`, 'de'), 300); }
    }
  }, { capture: true });

  /* ---------- Notizen ---------- */
  $('#noteForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const i = $('#noteInput');
    if (Notes.create(i.value)) { i.value = ''; toast('Notiz gespeichert.', { type: 'ok' }); }
  });
  $('#noteInput').addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) $('#noteForm').requestSubmit(); });
  $('#noteSearch').addEventListener('input', () => UI.notes());
  $('#noteList').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-act]'); if (!b) return;
    const id = b.closest('[data-id]').dataset.id;
    const n = Memory.get().notes.find((x) => x.id === id); if (!n) return;
    if (b.dataset.act === 'edit') {
      const v = await modal({ title: 'Notiz bearbeiten', value: n.text });
      if (v !== null && v.trim()) { Notes.edit(id, v); toast('Notiz aktualisiert.', { type: 'ok' }); }
    } else {
      const undo = Notes.remove(id);
      toast('Notiz gelöscht.', { action: { label: 'Rückgängig', fn: undo } });
    }
  });

  /* ---------- Aufgaben ---------- */
  let newPrio = 'medium';
  $('#prioSeg').addEventListener('click', (e) => {
    const b = e.target.closest('[data-p]'); if (!b) return;
    newPrio = b.dataset.p;
    $$('#prioSeg button').forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-checked', x === b); });
  });
  $('#taskForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const i = $('#taskInput');
    if (Tasks.add(i.value, newPrio)) { i.value = ''; toast('Aufgabe hinzugefügt.', { type: 'ok' }); }
  });
  $('#taskFilter').addEventListener('click', (e) => {
    const b = e.target.closest('[data-f]'); if (!b) return;
    $$('#taskFilter button').forEach((x) => x.classList.toggle('on', x === b));
    UI.setTaskFilter(b.dataset.f); UI.tasks();
  });
  $('#taskList').addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]'); if (!b || b.dataset.act === 'prio') return;
    const id = b.closest('[data-id]').dataset.id;
    const t = Memory.get().tasks.find((x) => x.id === id); if (!t) return;
    if (b.dataset.act === 'toggle') Tasks.complete(id, !t.done);
    if (b.dataset.act === 'del') { const undo = Tasks.remove(id); toast('Aufgabe gelöscht.', { action: { label: 'Rückgängig', fn: undo } }); }
  });
  $('#taskList').addEventListener('change', (e) => {
    const s = e.target.closest('[data-act=prio]'); if (!s) return;
    Tasks.setPriority(s.closest('[data-id]').dataset.id, s.value);
  });

  /* ---------- Gedächtnis ---------- */
  async function syncNow() {
    if (!Auth.valid()) { toast('Erst mit Google anmelden (Einstellungen).', { type: 'err' }); return; }
    try { await Memory.saveMemory(); toast('Gedächtnis in Google Drive gespeichert.', { type: 'ok' }); }
    catch (e) { toast(e.message, { type: 'err' }); }
  }
  $('#memSave').addEventListener('click', syncNow);
  $('#memLoad').addEventListener('click', async () => {
    if (!Auth.valid()) return toast('Erst mit Google anmelden (Einstellungen).', { type: 'err' });
    try { await Memory.loadMemory(); toast('Gedächtnis aus Drive geladen.', { type: 'ok' }); } catch (e) { toast(e.message, { type: 'err' }); }
  });
  $('#memDownload').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(Memory.get(), Memory.hideVault, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `jarvis-data-${new Date().toLocaleDateString('sv-SE')}.json`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  });
  $('#memJson').addEventListener('input', () => { UI.setMemEditing(true); $('#memJsonMsg').textContent = 'Ungespeicherte Änderungen'; });
  $('#memRevert').addEventListener('click', () => { UI.setMemEditing(false); UI.memory(Memory.get()); });
  $('#memApply').addEventListener('click', () => {
    let obj;
    try { obj = JSON.parse($('#memJson').value); } catch (e) { $('#memJsonMsg').textContent = 'Ungültiges JSON: ' + e.message; return; }
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) { $('#memJsonMsg').textContent = 'Die oberste Ebene muss ein Objekt sein.'; return; }
    UI.setMemEditing(false);
    Memory.replaceMemory(obj);
    syncMuteUI(); fillSettings(); mountAvatar();
    toast('Gedächtnis übernommen.', { type: 'ok' });
  });
  $('#resForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const i = $('#resInput'), v = i.value.trim();
    if (!v) return;
    Memory.addMemory('research', { topic: v, status: 'offen' }, { atStart: true });
    i.value = '';
  });
  $('#resList').addEventListener('click', (e) => {
    const b = e.target.closest('[data-act=del]'); if (!b) return;
    const undo = Memory.deleteMemory('research', b.closest('[data-id]').dataset.id);
    toast('Thema gelöscht.', { action: { label: 'Rückgängig', fn: undo } });
  });
  $('#clearHist').addEventListener('click', async () => {
    const ok = await modal({ title: 'Verlauf leeren?', value: null, message: 'Alle gespeicherten Befehle und Antworten werden aus jarvis-data.json entfernt.', okLabel: 'Leeren' });
    if (ok) Memory.clearCollection('conversations');
  });

  /* ---------- Google-Konto ---------- */
  async function connect() {
    try {
      await Auth.connect();
      UI.account();
      await Memory.loadMemory();
      syncMuteUI(); fillSettings();
      toast('Mit Google Drive verbunden. Gedächtnis geladen.', { type: 'ok' });
    } catch (e) { toast(e.message, { type: 'err', ms: 6000 }); UI.account(); }
  }
  $('#connectBtn').addEventListener('click', connect);
  $('#syncPill').addEventListener('click', () => { const s = Memory.status(); if (s === 'expired' || s === 'local') { Auth.state().hasClientId ? connect() : show('settings'); } });
  $('#syncPill').style.cursor = 'pointer';
  $('#disconnectBtn').addEventListener('click', () => { Auth.disconnect(); UI.sync('local'); renderAll(); toast('Abgemeldet. Daten bleiben in deinem Drive.'); });
  Auth.on(() => { UI.account(); UI.home(Memory.get()); });

  /* ---------- Einstellungen ---------- */
  const cap = (s) => String(s || '').charAt(0).toUpperCase() + String(s || '').slice(1);
  const setS = (patch) => Memory.editMemory('settings', null, patch);
  function fillVoices() {
    const sel = $('#setVoice'), cur = S().voiceURI || '';
    const base = (S().lang || 'de').slice(0, 2);
    const vs = Voice.voices().filter((v) => v.lang.toLowerCase().startsWith(base));
    const auto = Voice.pickVoice();
    sel.innerHTML = `<option value="">Automatisch${auto ? ' (' + esc(auto.name) + ')' : ''}</option>` +
      vs.slice().sort((a, b) => Voice.isMale(b) - Voice.isMale(a)).map((v) => `<option value="${esc(v.voiceURI)}" ${v.voiceURI === cur ? 'selected' : ''}>${esc(v.name)}${Voice.isMale(v) ? ' · männlich' : ''} · ${esc(v.lang)}</option>`).join('');
  }
  function fillSettings() {
    const s = S();
    $('#setAvatar').value = s.avatar || 'pts'; markAvatar();
    $('#setWake').value = s.wakeWord;
    $('#setLang').value = s.lang;
    $('#setRate').value = s.rate; $('#rateOut').textContent = Number(s.rate).toFixed(2);
    $('#setPitch').value = s.pitch; $('#pitchOut').textContent = Number(s.pitch).toFixed(2);
    $('#setSpeak').checked = !!s.speak;
    $('#setAuto').checked = !!s.autoListen;
    $('#clientId').value = Auth.clientId();
    fillAI(); fillHelper();
    fillVoices();
  }
  function fillAI() {
    const s = S(), p = AI.provider();
    $('#aiOn').checked = s.aiOn !== false;
    $('#aiProvider').value = p;
    $('#aiModel').value = s.aiModel || '';
    $('#aiModel').placeholder = AI.PROVIDERS[p].model;
    $('#aiKey').value = '';
    const nk = !!AI.PROVIDERS[p].nokey;
    $('#aiKey').placeholder = nk ? 'Kein Schlüssel nötig' : AI.getKey(p) ? '✓ Schlüssel gespeichert (zum Ändern neu einfügen)' : 'Schlüssel hier einfügen';
    $('#aiKey').disabled = nk;
    const a = $('#aiGet'); a.href = AI.PROVIDERS[p].link; a.textContent = AI.PROVIDERS[p].link.replace('https://', '');
    $('#setEngine').value = ['device', 'gemini'].includes(s.engine) ? s.engine : 'auto';
    $('#setGVoice').value = s.geminiVoice || 'Charon';
    const st = s.persona === 'stella', gem = s.engine !== 'device' && !!AI.getKey('gemini');
    $('#setPersona').value = st ? 'stella' : 'jarvis';
    $('#setSVoice').value = s.stellaVoice || 'Sulafat';
    $('#gvWrap').hidden = !(gem && !st);
    $('#svWrap').hidden = !(gem && st);
    $('#devVoiceWrap').hidden = st;
  }
  $('#aiOn').addEventListener('change', (e) => setS({ aiOn: e.target.checked }));
  $('#aiProvider').addEventListener('change', (e) => { setS({ aiProvider: e.target.value, aiModel: '' }); AI.reset(); fillAI(); });
  $('#aiModel').addEventListener('change', (e) => setS({ aiModel: e.target.value.trim() }));
  $('#aiKey').addEventListener('change', (e) => {
    const k = e.target.value.trim();
    if (!k) return;
    AI.setKey(AI.provider(), k); fillAI(); toast('Schlüssel gespeichert – Jarvis merkt ihn sich, auch auf deinen anderen Geräten (über dein Google Drive).', { type: 'ok', ms: 6000 });
  });
  $('#aiForget').addEventListener('click', () => { AI.setKey(AI.provider(), ''); AI.reset(); fillAI(); toast('Schlüssel von diesem Gerät gelöscht.'); });
  $('#aiTest').addEventListener('click', async () => {
    const k = $('#aiKey').value.trim();
    if (k) AI.setKey(AI.provider(), k);
    fillAI();
    if (!AI.getKey()) { toast('Bitte zuerst den API-Schlüssel einfügen – oder wähle „Pollinations“, das braucht keinen.', { type: 'err', ms: 7000 }); return; }
    const b = $('#aiTest'); b.disabled = true; b.textContent = 'Teste …';
    try { const r = await AI.test(); const u = AI.PROVIDERS[r.provider || AI.provider()].name; toast(r.provider && r.provider !== AI.provider() ? `${AI.PROVIDERS[AI.provider()].name} geht gerade nicht – Jarvis weicht auf ${u} aus und antwortet.` : `${u} ist verbunden. Frag Jarvis jetzt etwas!`, { type: 'ok', ms: 6000 }); }
    catch (e) { toast(e.message, { type: 'err', ms: 8000 }); }
    b.disabled = false; b.textContent = 'Verbindung testen';
  });
  $('#setEngine').addEventListener('change', (e) => {
    setS({ engine: e.target.value }); fillAI();
    if (e.target.value === 'gemini' && !AI.getKey('gemini')) toast('Für die Gemini-Stimme brauchst du einen Gemini-Schlüssel: Anbieter „Google Gemini“ wählen und Schlüssel einfügen.', { ms: 8000 });
  });
  $('#setSVoice').addEventListener('change', (e) => setS({ stellaVoice: e.target.value }));
  $('#setGVoice').addEventListener('change', (e) => setS({ geminiVoice: e.target.value }));

  /* PC-Helfer */
  const hpStatus = (m, ok) => { const e = $('#hpStatus'); e.textContent = m; e.style.color = ok ? 'var(--ok)' : ''; };
  function fillHelper() { $('#hpToken').value = ''; $('#hpToken').placeholder = Helper.configured() ? '✓ Schlüssel gespeichert (zum Ändern neu einfügen)' : 'Schlüssel aus dem schwarzen Fenster'; }
  $('#hpToken').addEventListener('change', (e) => { if (e.target.value.trim()) { Helper.setToken(e.target.value); fillHelper(); toast('Schlüssel gespeichert – Jarvis merkt ihn sich, auch auf deinen anderen Geräten (über dein Google Drive).', { type: 'ok', ms: 6000 }); } });
  $('#hpForget').addEventListener('click', () => { Helper.setToken(''); fillHelper(); hpStatus('', false); toast('PC-Helfer-Schlüssel entfernt.'); });
  $('#hpPair').addEventListener('click', async () => {
    const b = $('#hpPair'); b.disabled = true;
    hpStatus('Schau auf deinen PC: Dort fragt ein Fenster „Jarvis verbinden?“ – klick auf Ja.', false);
    try { await Agent.pair(); fillHelper(); $('#hpTest').click(); toast('Verbunden! Jarvis hat sich den Schlüssel geholt und merkt ihn sich.', { type: 'ok', ms: 6000 }); }
    catch (e) { hpStatus(e.message, false); }
    b.disabled = false;
  });
  $('#hpTest').addEventListener('click', async () => {
    const k = $('#hpToken').value.trim(); if (k) Helper.setToken(k); fillHelper();
    if (!Helper.configured()) { hpStatus('Bitte zuerst den Schlüssel einfügen.', false); return; }
    hpStatus('Teste …', false);
    let msg = '', good = false;
    try { await Helper.ping(); const a = await Helper.apps(); msg = `PC-Helfer verbunden. Bekannte Einträge: ${(a.apps || []).map((x) => x.label).join(', ')}.`; good = true; }
    catch (e) { msg = e.message; }
    agentReady = await Agent.available(true);
    msg += agentReady ? ' JARVIS X (Bildschirm-Steuerung) ist verbunden.' : ' JARVIS X läuft nicht (optional: Desktop-Symbol „JARVIS X“ starten).';
    hpStatus(msg, good || agentReady);
  });

  $('#setWake').addEventListener('change', (e) => {
    const w = e.target.value.trim().toLowerCase().replace(/[^\p{L}\p{N} ]/gu, '');
    if (!w) { e.target.value = S().wakeWord; return; }
    setS({ wakeWord: w }); toast(`Aktivierungswort: „${cap(w)}“`);
  });
  $('#setLang').addEventListener('change', (e) => { setS({ lang: e.target.value, voiceURI: '' }); fillVoices(); Voice.restartIfListening(); });
  $('#setVoice').addEventListener('change', (e) => setS({ voiceURI: e.target.value }));
  $('#setRate').addEventListener('input', (e) => ($('#rateOut').textContent = Number(e.target.value).toFixed(2)));
  $('#setRate').addEventListener('change', (e) => setS({ rate: Number(e.target.value) }));
  $('#setPitch').addEventListener('input', (e) => ($('#pitchOut').textContent = Number(e.target.value).toFixed(2)));
  $('#setPitch').addEventListener('change', (e) => setS({ pitch: Number(e.target.value) }));
  $('#setSpeak').addEventListener('change', (e) => setS({ speak: e.target.checked }));
  $('#setAuto').addEventListener('change', (e) => setS({ autoListen: e.target.checked }));
  $('#testVoice').addEventListener('click', () => {
    Voice.unlock();
    if (S().muted) setMuted(false);
    const v = Voice.pickVoice();
    { const h = new Date().getHours(); Voice.speak((S().lang || 'de').startsWith('en') ? `${h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'}. Mars Jarvis is online and all systems are running.` : `${h < 11 ? 'Guten Morgen' : h < 18 ? 'Guten Tag' : 'Guten Abend'}. Mars Jarvis ist online, alle Systeme laufen.`); }
    if (v && !Voice.isMale(v)) toast('Auf diesem Gerät ist keine männliche Stimme installiert – Jarvis spricht deshalb tiefer. Am iPad: Einstellungen → Bedienungshilfen → Gesprochene Inhalte → Stimmen → Deutsch → „Markus“ oder „Yannick“ laden.', { ms: 9000 });
  });
  $('#clientId').addEventListener('change', (e) => { Auth.setClientId(e.target.value); UI.account(); toast('Client-ID gespeichert.', { type: 'ok' }); });
  $('#originCode').textContent = location.origin;
  $('#copyOrigin').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(location.origin); toast('Kopiert.'); } catch (e) { toast('Kopieren nicht möglich – bitte markieren.'); }
  });
  $('#clearCache').addEventListener('click', async () => {
    const ok = await modal({ title: 'Lokale Kopie löschen?', value: null, okLabel: 'Löschen',
      message: Auth.valid() ? 'Die Kopie auf diesem Gerät wird entfernt und danach neu aus Google Drive geladen.' : 'Achtung: Du bist nicht mit Google verbunden. Nicht synchronisierte Notizen und Aufgaben gehen verloren.' });
    if (!ok) return;
    Memory.clearLocal();
    if (Auth.valid()) Memory.loadMemory().catch((e) => toast(e.message, { type: 'err' }));
    fillSettings(); syncMuteUI();
  });

  /* Einstellungen: Reiter */
  function showSetTab(t) {
    if (!document.querySelector(`[data-stab-panel="${t}"]`)) t = 'look';
    document.querySelectorAll('.stab').forEach((b) => b.classList.toggle('on', b.dataset.stab === t));
    document.querySelectorAll('[data-stab-panel]').forEach((p) => p.classList.toggle('on', p.dataset.stabPanel === t));
    try { localStorage.setItem('mj.settab', t); } catch (e) {}
  }
  document.querySelectorAll('.stab').forEach((b) => b.addEventListener('click', () => showSetTab(b.dataset.stab)));
  showSetTab((() => { try { return localStorage.getItem('mj.settab') || 'look'; } catch (e) { return 'look'; } })());

  /* ---------- Start ---------- */
  function mountAvatar() {
    const face = S().avatar !== 'reactor' && MJ.Face;
    if (MJ.Face && MJ.Face.setMode) MJ.Face.setMode(['mesh', 'holo', 'pts'].includes(S().avatar) ? S().avatar : 'dots');
    ['#reactorHome', '#reactorVoice'].forEach((id) => { $(id).innerHTML = face ? MJ.Face.svg() : UI.reactorSVG(); $(id).classList.toggle('has-face', !!face); });
    if (MJ.Face) { MJ.Face.setFemale(S().persona === 'stella'); MJ.Face.refresh(); }
    UI.voiceState(Voice.state());
  }
  if (!S().ptsShown) { setS({ meshShown: true, holoShown: true, ptsShown: true, avatar: 'pts' }); } // neuen Punkte-Kopf einmal aktivieren
  mountAvatar(); applyPersona();
  Voice.on('word', () => MJ.Face && MJ.Face.word());
  function markAvatar() { const v = S().avatar || 'pts'; document.querySelectorAll('#avatarPick .ap').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.av === v))); }
  $('#setAvatar').addEventListener('change', (e) => { setS({ avatar: e.target.value }); mountAvatar(); markAvatar(); });
  document.querySelectorAll('#avatarPick .ap').forEach((b) => b.addEventListener('click', () => { const sel = $('#setAvatar'); sel.value = b.dataset.av; sel.dispatchEvent(new Event('change')); }));
  markAvatar();
  /* Farbpalette für ganz Jarvis */
  const THEMES = {blau:[109,184,255],gold:[255,190,90],gruen:[90,255,150],lila:[190,130,255],eis:[205,240,255],rot:[255,95,105],tuerkis:[80,240,225]};
  const hex2rgb = (h) => { const m = String(h || '').match(/^#?([0-9a-f]{6})$/i); if (!m) return null; const n = parseInt(m[1], 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
  const mixHex = (h, k) => { const c = hex2rgb(h) || [109, 184, 255]; return '#' + c.map((v) => Math.round(v + (255 - v) * k).toString(16).padStart(2, '0')).join(''); };
  const darkHex = (h, k) => { const c = hex2rgb(h) || [77, 163, 255]; return '#' + c.map((v) => Math.round(v * k).toString(16).padStart(2, '0')).join(''); };
  function applyTheme() {
    const t = S().theme === 'eigen' || THEMES[S().theme] ? S().theme : 'blau';
    document.body.dataset.theme = t;
    const st = document.body.style, cc = S().customColors || {};
    ['--cyan', '--cyan2', '--lilac', '--dim', '--mute', '--face-hex', '--face-hi'].forEach((v) => st.removeProperty(v));
    if (t === 'eigen') {
      const face = cc.face || '#6db8ff', acc = cc.accent || '#4da3ff', info = cc.info || '#cbbfff';
      st.setProperty('--cyan', acc); st.setProperty('--cyan2', darkHex(acc, 0.78)); st.setProperty('--lilac', info);
      st.setProperty('--dim', mixHex(info, 0.35)); st.setProperty('--mute', darkHex(info, 0.75)); st.setProperty('--face-hex', face); st.setProperty('--face-hi', mixHex(face, 0.7));
      if (MJ.Face && MJ.Face.setTheme) MJ.Face.setTheme(hex2rgb(face));
      $('#cFace').value = face; $('#cAccent').value = acc; $('#cInfo').value = info;
    } else if (MJ.Face && MJ.Face.setTheme) MJ.Face.setTheme(THEMES[t]);
    $('#customColors').hidden = t !== 'eigen';
    const sw = $('#customSwatch'); if (sw) { const b = sw.querySelectorAll('b'); b[1].style.background = cc.face || '#6db8ff'; b[2].style.background = cc.accent || '#4da3ff'; b[3].style.background = cc.info || '#cbbfff'; }
    document.querySelectorAll('#themePick .tp').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.theme === t)));
    const mc = document.querySelector('meta[name=theme-color]'); if (mc) mc.content = '#040405';
  }
  document.querySelectorAll('#themePick .tp').forEach((b) => b.addEventListener('click', () => { setS({ theme: b.dataset.theme }); applyTheme(); }));
  ['cFace', 'cAccent', 'cInfo'].forEach((id) => $('#' + id).addEventListener('input', () => { setS({ theme: 'eigen', customColors: { face: $('#cFace').value, accent: $('#cAccent').value, info: $('#cInfo').value } }); applyTheme(); }));
  $('#cReset').addEventListener('click', () => { setS({ customColors: {} }); applyTheme(); });
  applyTheme();

  /* ---------- Allgemeine Einstellungen (data-set="…") ---------- */
  const DEF = {};
  document.querySelectorAll('[data-set]').forEach((el) => { const k = el.dataset.set; DEF[k] = el.type === 'checkbox' ? el.dataset.def === '1' : el.dataset.num ? Number(el.dataset.def) : (el.dataset.def ?? ''); });
  const G = (k) => (S()[k] === undefined ? DEF[k] : S()[k]);
  MJ.Set = { get: G };
  const OUT = { awakeSec: (v) => (Number(v) ? v + ' s' : 'aus'), faceSize: (v) => v + ' %', alarmVol: (v) => Math.round(v * 100) + ' %' };
  function fillGeneric() {
    document.querySelectorAll('[data-set]').forEach((el) => {
      const k = el.dataset.set, v = G(k);
      if (el.type === 'checkbox') el.checked = !!v; else el.value = v == null ? '' : v;
      const o = document.querySelector(`[data-out="${k}"]`); if (o && OUT[k]) o.textContent = OUT[k](v);
    });
  }
  document.querySelectorAll('[data-set]').forEach((el) => {
    const k = el.dataset.set;
    const val = () => (el.type === 'checkbox' ? el.checked : el.dataset.num ? Number(el.value) : el.value.trim());
    el.addEventListener(el.type === 'range' ? 'input' : 'change', () => { const o = document.querySelector(`[data-out="${k}"]`); if (o && OUT[k]) o.textContent = OUT[k](val()); });
    el.addEventListener('change', () => { setS({ [k]: val() }); applyGeneric(); });
  });
  function applyGeneric() {
    const w = { clock: 'homeClock', tasks: 'homeTasks', notes: 'homeNotes', stats: 'homeStats', log: 'homeLog' };
    for (const [id, k] of Object.entries(w)) document.querySelectorAll(`[data-w="${id}"]`).forEach((el) => { el.hidden = !G(k); });
    const bl = document.querySelector('[data-w="bl"]'); if (bl) bl.hidden = !G('homeClock') && !G('homeTasks') && !G('homeNotes') && !Tools.list().length;
    document.documentElement.style.setProperty('--face-scale', String((Number(G('faceSize')) || 100) / 100));
    if (MJ.Face && MJ.Face.setOptions) MJ.Face.setOptions({ motion: Number(G('faceMotion')), scan: !!G('faceScan'), follow: !!G('faceFollow') });
  }
  fillGeneric(); applyGeneric();
  Memory.on(() => { fillGeneric(); applyGeneric(); });

  /* ---------- Eigene Befehle bearbeiten ---------- */
  const CC_LABEL = { say: 'antwortet', web: 'öffnet Webseite', app: 'öffnet am PC', note: 'speichert Notiz', chain: 'führt aus' };
  const CC_PH = { say: ['Antwort', 'z. B. „Gaming-Modus aktiviert, Sir.“'], web: ['Webseite', 'z. B. youtube.com/feed/subscriptions'], app: ['Programm oder Spiel', 'z. B. Steam'], note: ['Notiz-Text', 'z. B. Training um 18 Uhr'], chain: ['Befehle (mit ; trennen)', 'z. B. öffne Steam; spiel Musik von Ado'] };
  function renderCC() {
    const l = S().customCmds || [];
    $('#ccList').innerHTML = l.length ? l.map((c) => `<li data-id="${esc(c.id)}"><div class="t"><b>„${esc(c.trigger)}“</b>${c.mode === 'contains' ? ' <small style="display:inline">(enthält)</small>' : ''}<small>→ ${esc(CC_LABEL[c.type] || c.type)}: ${esc(c.value || '')}</small></div><button class="mini-btn del" data-act="del" title="Löschen" aria-label="Befehl löschen">✕</button></li>`).join('') : '<li class="empty">Noch keine eigenen Befehle.</li>';
  }
  $('#ccType').addEventListener('change', (e) => { const [l, ph] = CC_PH[e.target.value]; $('#ccValueLbl').firstChild.textContent = l; $('#ccValue').placeholder = ph; });
  $('#ccAdd').addEventListener('click', () => {
    const trigger = Commands.prep($('#ccTrigger').value).trim(), value = $('#ccValue').value.trim(), type = $('#ccType').value;
    if (!trigger) return toast('Bitte einen Auslöser eingeben.', { type: 'err' });
    if (!value && type !== 'say') return toast('Bitte angeben, was passieren soll.', { type: 'err' });
    const l = (S().customCmds || []).filter((c) => normT(c.trigger) !== normT(trigger));
    l.push({ id: Math.random().toString(36).slice(2, 9), trigger, type, value, mode: $('#ccContains').checked ? 'contains' : 'exact' });
    setS({ customCmds: l }); $('#ccTrigger').value = ''; $('#ccValue').value = ''; renderCC();
    toast(`Neuer Befehl: „${trigger}“`, { type: 'ok' });
  });
  $('#ccList').addEventListener('click', (e) => { const b = e.target.closest('[data-act=del]'); if (!b) return; const id = b.closest('[data-id]').dataset.id; setS({ customCmds: (S().customCmds || []).filter((c) => c.id !== id) }); renderCC(); });
  renderCC();
  Memory.on(renderCC);

  /* ---------- Timer-Anzeige ---------- */
  function renderTimers() {
    const l = Tools.list(), chip = $('#timerChip'), ring = Tools.isRinging();
    chip.hidden = !l.length && !ring; chip.classList.toggle('ring', ring);
    if (ring) chip.textContent = '⏰ Aus';
    else if (l.length) chip.textContent = `⏱ ${Tools.fmt(l[0].end - Date.now())}${l.length > 1 ? ' +' + (l.length - 1) : ''}`;
    const ht = $('#homeTimers'); ht.hidden = !l.length;
    ht.innerHTML = l.slice(0, 3).map((t) => `<div class="tm"><span>${esc(t.label || (t.kind === 'alarm' ? 'Wecker' : 'Timer'))}</span><b>${t.kind === 'alarm' ? new Date(t.end).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }) : Tools.fmt(t.end - Date.now())}</b></div>`).join('');
    $('#timerInfo').textContent = l.length ? `${l.length} ${l.length === 1 ? 'Timer läuft' : 'Timer laufen'}.` : 'Kein Timer aktiv.';
  }
  Tools.on(renderTimers); renderTimers();
  $('#timerChip').addEventListener('click', () => { if (Tools.isRinging()) Tools.stopRing(); else { const l = Tools.list(); toast(l.map((t) => `${t.label || 'Timer'}: ${Tools.fmt(t.end - Date.now())}`).join(' · '), { action: { label: 'Alle löschen', fn: () => Tools.clear() }, ms: 7000 }); } renderTimers(); });
  $('#timerClear').addEventListener('click', () => { const n = Tools.clear(); toast(n ? `${n} Timer gelöscht.` : 'Es lief kein Timer.'); });
  $('#notifyBtn').addEventListener('click', async () => { if (!('Notification' in window)) return toast('Dieser Browser kann keine Mitteilungen.', { type: 'err' }); const p = await Notification.requestPermission(); toast(p === 'granted' ? 'Mitteilungen sind erlaubt.' : 'Mitteilungen wurden nicht erlaubt.', { type: p === 'granted' ? 'ok' : 'err' }); });

  Memory.on(() => { const want = S().theme === 'eigen' || THEMES[S().theme] ? S().theme : 'blau'; if ((document.body.dataset.theme || 'blau') !== want || want === 'eigen') applyTheme(); });
  const isBrave = !!navigator.brave;
  if (isBrave) {
    const w = $('#voiceSupport');
    w.hidden = false;
    w.textContent = 'Du nutzt Brave – Brave hat keine Spracherkennung. Zum Sprechen am PC Jarvis in Microsoft Edge oder Google Chrome öffnen. Getippte Befehle und Jarvis’ Stimme funktionieren auch hier.';
  }
  if (!Voice.supported && !isBrave) {
    const w = $('#voiceSupport');
    w.hidden = false;
    w.textContent = 'Spracherkennung ist in diesem Browser nicht verfügbar. Auf dem iPad: Safari verwenden und unter Einstellungen → Siri „Diktieren“ aktivieren. Getippte Befehle funktionieren immer.';
  }
  Voice.on('state', () => { if ($('#setVoice').options.length <= 1 && Voice.voices().length) fillVoices(); });
  setTimeout(fillVoices, 600);

  show(location.hash.slice(1) || 'home', { push: false });
  fillSettings(); syncMuteUI(); renderAll();
  UI.voiceState('idle');
  UI.clock(); setInterval(() => UI.clock(), 1000); setInterval(() => { if ($('#view-home').classList.contains('active')) UI.home(Memory.get()); }, 15000);

  // Verbindung wiederherstellen (Token aus dieser Sitzung) oder Hinweis zeigen
  const back = Auth.returnResult();
  if (back && !back.ok && back.msg) toast(back.msg, { type: 'err', ms: 7000 });
  if (Auth.valid()) {
    Auth.ready.then(() => { UI.account(); UI.home(Memory.get()); });
    Memory.loadMemory()
      .then(() => { syncMuteUI(); fillSettings(); applyPersona(); mountAvatar(); if (back && back.ok && !back.silent) toast('Mit Google Drive verbunden. Gedächtnis geladen.', { type: 'ok' }); })
      .catch((e) => toast(e.message, { type: 'err' }));
  } else UI.sync(Auth.state().wasConnected ? 'expired' : 'local');

  // Als App installieren (PWA): eigenes Fenster am PC, eigenes Symbol
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  let installEv = null;
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEv = e; });
  window.addEventListener('appinstalled', () => { installEv = null; toast('Jarvis ist als App installiert. Du findest ihn im Startmenü.', { type: 'ok', ms: 6000 }); });
  $('#pwaInstall').addEventListener('click', async () => {
    if (window.matchMedia('(display-mode: standalone)').matches) { toast('Du bist schon in der App.', { type: 'ok' }); return; }
    if (installEv) { installEv.prompt(); try { await installEv.userChoice; } catch (e) {} installEv = null; return; }
    toast('Dein Browser bietet das gerade nicht per Knopf an. Nimm das Menü „…“ → „Apps“ → „Diese Website als App installieren“.', { ms: 9000 });
  });

  // Selbst-Update: Gibt es online eine neuere Version, lädt Jarvis sich neu (auch in der Desktop-App)
  const myVer = ((document.querySelector('script[src*="js/app.js"]') || {}).src || '').replace(/.*[?&]v=(\d+).*/, '$1');
  async function checkUpdate() {
    try {
      const t = await (await fetch('index.html?u=' + Date.now(), { cache: 'no-store' })).text();
      const m = t.match(/js\/app\.js\?v=(\d+)/);
      if (m && myVer && m[1] !== myVer && !Voice.isSpeaking()) {
        if (Memory.info().dirty && Auth.valid()) { try { await Memory.saveMemory(); } catch (e) {} }
        location.reload();
      }
    } catch (e) {}
  }
  setTimeout(checkUpdate, 4000);
  setInterval(() => { if (document.hidden) checkUpdate(); }, 10 * 60000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) checkUpdate(); });

  // Sicherheitsnetz: ausstehende Änderungen regelmäßig und beim Verlassen speichern
  setInterval(() => { if (Memory.info().dirty && Auth.valid()) Memory.saveMemory().catch(() => {}); }, 60000);
  document.addEventListener('visibilitychange', () => { if (document.hidden && Memory.info().dirty && Auth.valid()) Memory.saveMemory().catch(() => {}); });
})();

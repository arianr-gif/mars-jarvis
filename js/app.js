/* Mars Jarvis – Start und Verdrahtung aller Module */
(function () {
  const MJ = window.MJ;
  const { $, $$, toast, modal, esc } = MJ.util;
  const { Memory, Notes, Tasks, Voice, Auth, UI, Commands } = MJ;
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
  Memory.onStatus((s) => { UI.sync(s); UI.memory(Memory.get()); });

  /* ---------- Befehle ausführen (Sprache oder getippt) ---------- */
  let replyTimer = null;
  function execute(raw, source = 'typed') {
    const text = String(raw || '').trim();
    if (!text) return;
    const r = Commands.run(text);
    Memory.addMemory('conversations', { role: 'user', text, source });
    Memory.addMemory('conversations', { role: 'jarvis', text: r.reply });

    if (r.view) show(r.view);
    if (typeof r.search === 'string') { $('#noteSearch').value = r.search; UI.notes(); }
    if (r.action === 'mute') setMuted(true);
    if (r.action === 'unmute') setMuted(false);
    if (r.action === 'stopWake') Voice.stopWake();
    if (r.action === 'sync') syncNow();

    const tr = $('#transcript');
    tr.classList.remove('interim');
    tr.innerHTML = `<span class="you">„${esc(text)}“</span><span class="jr">${esc(r.reply)}</span>`;
    clearTimeout(replyTimer);

    const onVoiceView = $('#view-voice').classList.contains('active');
    if (r.undo) toast(r.reply, { type: 'ok', action: { label: 'Rückgängig', fn: () => { r.undo(); toast('Rückgängig gemacht.'); } } });
    else if (!onVoiceView || S().muted || !S().speak) toast(r.reply, { type: r.unknown ? '' : 'ok' });

    // Bei Rückfragen („Was soll ich notieren?“) danach ohne Aktivierungswort weiterhören
    Voice.speak(r.reply, r.lang).then(() => { if (r.follow && Voice.isWake()) Voice.setAwake(12000); });
  }

  $('#cmdFormHome').addEventListener('submit', (e) => { e.preventDefault(); const i = $('#cmdHome'); execute(i.value); i.value = ''; });
  $('#cmdFormVoice').addEventListener('submit', (e) => { e.preventDefault(); const i = $('#cmdVoice'); execute(i.value); i.value = ''; });

  /* ---------- Sprache ---------- */
  Voice.on('state', UI.voiceState);
  Voice.on('cmd', (t) => execute(t, 'voice'));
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
    if (firstTap) { firstTap = false; if (S().autoListen && Voice.supported && !Voice.isWake()) setTimeout(() => Voice.startWake(), 100); }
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
    const blob = new Blob([JSON.stringify(Memory.get(), null, 2)], { type: 'application/json' });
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
    $('#setAvatar').value = s.avatar || 'face';
    $('#setWake').value = s.wakeWord;
    $('#setLang').value = s.lang;
    $('#setRate').value = s.rate; $('#rateOut').textContent = Number(s.rate).toFixed(2);
    $('#setPitch').value = s.pitch; $('#pitchOut').textContent = Number(s.pitch).toFixed(2);
    $('#setSpeak').checked = !!s.speak;
    $('#setAuto').checked = !!s.autoListen;
    $('#clientId').value = Auth.clientId();
    fillVoices();
  }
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
    Voice.speak((S().lang || 'de').startsWith('en') ? 'Good evening. Mars Jarvis is online and all systems are running.' : 'Guten Abend. Mars Jarvis ist online, alle Systeme laufen.');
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

  /* ---------- Start ---------- */
  function mountAvatar() {
    const face = S().avatar !== 'reactor' && MJ.Face;
    ['#reactorHome', '#reactorVoice'].forEach((id) => { $(id).innerHTML = face ? MJ.Face.svg() : UI.reactorSVG(); $(id).classList.toggle('has-face', !!face); });
    if (MJ.Face) MJ.Face.refresh();
    UI.voiceState(Voice.state());
  }
  mountAvatar();
  Voice.on('word', () => MJ.Face && MJ.Face.word());
  $('#setAvatar').addEventListener('change', (e) => { setS({ avatar: e.target.value }); mountAvatar(); });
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
  UI.clock(); setInterval(() => { UI.clock(); if ($('#view-home').classList.contains('active')) UI.home(Memory.get()); }, 15000);

  // Verbindung wiederherstellen (Token aus dieser Sitzung) oder Hinweis zeigen
  const back = Auth.returnResult();
  if (back && !back.ok) toast(back.msg, { type: 'err', ms: 7000 });
  if (Auth.valid()) {
    Auth.ready.then(() => { UI.account(); UI.home(Memory.get()); });
    Memory.loadMemory()
      .then(() => { syncMuteUI(); fillSettings(); mountAvatar(); if (back && back.ok) toast('Mit Google Drive verbunden. Gedächtnis geladen.', { type: 'ok' }); })
      .catch((e) => toast(e.message, { type: 'err' }));
  } else UI.sync(Auth.state().wasConnected ? 'expired' : 'local');

  // Sicherheitsnetz: ausstehende Änderungen regelmäßig und beim Verlassen speichern
  setInterval(() => { if (Memory.info().dirty && Auth.valid()) Memory.saveMemory().catch(() => {}); }, 60000);
  document.addEventListener('visibilitychange', () => { if (document.hidden && Memory.info().dirty && Auth.valid()) Memory.saveMemory().catch(() => {}); });
})();

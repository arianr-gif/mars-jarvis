/* Mars Jarvis – Darstellung (HUD-Reaktor, Listen, Statusanzeigen) */
(function () {
  const MJ = (window.MJ = window.MJ || {});
  const { $, esc, ago, fmtTime, highlight } = MJ.util;

  const IC = {
    edit: '<svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4"/></svg>',
    del: '<svg viewBox="0 0 24 24"><path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13M10 11v5.5M14 11v5.5"/></svg>',
    check: '<svg viewBox="0 0 24 24"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>'
  };

  /* ---------- Arc-Reaktor-HUD ---------- */
  let rid = 0;
  function reactorSVG() {
    const g = 'rg' + (++rid);
    const ticks = Array.from({ length: 12 }, (_, i) => {
      const a = (i * 30 * Math.PI) / 180, x1 = 200 + Math.cos(a) * 172, y1 = 200 + Math.sin(a) * 172, x2 = 200 + Math.cos(a) * 196, y2 = 200 + Math.sin(a) * 196;
      return `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}"/>`;
    }).join('');
    return `<svg viewBox="0 0 400 400" role="img" aria-label="Jarvis-Statusanzeige">
      <defs>
        <radialGradient id="${g}c" cx="50%" cy="45%" r="55%"><stop offset="0" stop-color="#ffffff"/><stop offset=".25" stop-color="var(--face-hi)"/><stop offset=".6" stop-color="var(--cyan2)"/><stop offset="1" stop-color="#06224a"/></radialGradient>
        <radialGradient id="${g}g"><stop offset=".55" stop-color="var(--face-hex)" stop-opacity=".55"/><stop offset="1" stop-color="var(--face-hex)" stop-opacity="0"/></radialGradient>
        <radialGradient id="${g}h"><stop offset=".6" stop-color="var(--face-hex)" stop-opacity="0"/><stop offset=".95" stop-color="var(--face-hex)" stop-opacity=".12"/><stop offset="1" stop-color="var(--face-hex)" stop-opacity="0"/></radialGradient>
      </defs>
      <circle cx="200" cy="200" r="198" fill="url(#${g}h)"/>
      <g class="r r1" fill="none" stroke="var(--face-hex)">
        <circle cx="200" cy="200" r="188" stroke-opacity=".35" stroke-width="1"/>
        <circle cx="200" cy="200" r="180" stroke-opacity=".6" stroke-width="9" stroke-dasharray="1.2 8.2"/>
        <g stroke-width="2" stroke-opacity=".8">${ticks}</g>
      </g>
      <g class="r r2" fill="none">
        <circle cx="200" cy="200" r="158" stroke="var(--face-hex)" stroke-opacity=".75" stroke-width="3" stroke-dasharray="70 18 12 18" stroke-linecap="round"/>
        <circle class="acc" cx="200" cy="200" r="148" stroke="#ffffff" stroke-width="4" stroke-dasharray="40 192" stroke-linecap="round"/>
      </g>
      <g class="r r3" fill="none">
        <circle cx="200" cy="200" r="126" stroke="var(--face-hex)" stroke-opacity=".28" stroke-width="18" stroke-dasharray="30 6"/>
        <circle cx="200" cy="200" r="126" stroke="var(--face-hi)" stroke-opacity=".7" stroke-width="2" stroke-dasharray="30 6"/>
      </g>
      <g class="r r4" fill="none">
        <circle cx="200" cy="200" r="100" stroke="var(--face-hex)" stroke-opacity=".6" stroke-width="1.5" stroke-dasharray="3 5"/>
        <circle class="acc" cx="200" cy="200" r="94" stroke="#ffffff" stroke-opacity=".9" stroke-width="3" stroke-dasharray="22 120 8 140" stroke-linecap="round"/>
      </g>
      <circle class="core-glow" cx="200" cy="200" r="92" fill="url(#${g}g)"/>
      <circle class="core" cx="200" cy="200" r="66" fill="url(#${g}c)" stroke="var(--face-hi)" stroke-opacity=".6"/>
      <circle cx="200" cy="200" r="58" fill="#021521" fill-opacity=".55"/>
      <text class="reactor-label" x="200" y="198" text-anchor="middle">JARVIS</text>
      <text class="reactor-state" x="200" y="222" text-anchor="middle">Bereit</text>
    </svg>`;
  }

  const STATE_TXT = { idle: 'Bereit', listening: 'Hört zu', awake: 'Aktiv', ptt: 'Ich höre', speaking: 'Spricht', processing: 'Denkt' };
  const MIC_TXT = { idle: 'Mikrofon aus', listening: 'Wartet auf „Jarvis“', awake: 'Ich höre …', ptt: 'Ich höre …', speaking: 'Jarvis spricht' };

  function voiceState(s) {
    document.body.dataset.voice = s;
    document.querySelectorAll('.reactor-state').forEach((t) => (t.textContent = STATE_TXT[s] || 'Bereit'));
    $('#vState').textContent = STATE_TXT[s] || 'Bereit';
    const wake = (MJ.Memory.settings().wakeWord || 'jarvis');
    $('#micText').textContent = s === 'listening' ? `Wartet auf „${wake.charAt(0).toUpperCase() + wake.slice(1)}“ oder „Stella“` : MIC_TXT[s] || '';
  }

  /* ---------- Start ---------- */
  function greetWord() { const h = new Date().getHours(); return h < 5 ? 'Gute Nacht' : h < 11 ? 'Guten Morgen' : h < 18 ? 'Guten Tag' : 'Guten Abend'; }
  function clock() {
    const d = new Date();
    const st = MJ.Memory.settings();
    $('#clock').textContent = d.toLocaleTimeString(st.clock12 ? 'en-US' : 'de-DE', { hour: '2-digit', minute: '2-digit', ...(st.clockSec ? { second: '2-digit' } : {}), hour12: !!st.clock12 });
    $('#dateLine').textContent = d.toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  }
  function home(d) {
    const p = MJ.Auth.state().profile;
    const name = MJ.Memory.settings().userName || (p && (p.given || p.name));
    $('#greeting').textContent = `${greetWord()}${name ? ', ' + name : ''}.`;
    const open = MJ.Tasks.open(), hi = open.filter((t) => t.priority === 'high');
    $('#briefing').textContent = open.length
      ? `${open.length} offene ${open.length === 1 ? 'Aufgabe' : 'Aufgaben'}${hi.length ? `, davon ${hi.length} mit hoher Priorität` : ''}. ${d.notes.length} ${d.notes.length === 1 ? 'Notiz' : 'Notizen'} im Gedächtnis.`
      : `Keine offenen Aufgaben. ${d.notes.length} ${d.notes.length === 1 ? 'Notiz' : 'Notizen'} im Gedächtnis.`;
    $('#stNotes').textContent = d.notes.length;
    $('#stTasks').textContent = open.length;
    $('#stHigh').textContent = hi.length;
    const notes = MJ.Notes.list().slice(0, 5);
    $('#homeNotes').innerHTML = notes.length ? notes.map((n) => `<li class="hn c-${esc(n.color || 'none')}"><span class="txt">${n.pinned ? '📌 ' : ''}${esc(MJ.Notes.speakable(n.text))}</span><time>${esc(ago(n.created))}</time></li>`).join('')
      : '<li class="empty">Noch keine Notizen. Sag „Jarvis, notiere …“</li>';
    const tasks = open.slice(0, 5);
    $('#homeTasks').innerHTML = tasks.length ? tasks.map((t) => `<li><i class="pdot p-${esc(t.priority)}"></i><span class="txt">${esc(t.title)}</span></li>`).join('')
      : '<li class="empty">Alles erledigt.</li>';
    const conv = d.conversations.slice(-6).reverse();
    $('#homeLog').innerHTML = conv.length ? conv.map((c) => `<li class="${c.role === 'user' ? 'u' : 'j'}">${c.role === 'user' ? '› ' : ''}${esc(c.text)}</li>`).join('')
      : '<li class="empty">Noch keine Befehle.</li>';
  }

  /* ---------- Notizen ---------- */
  const nf = { tag: '', pinned: false, color: '' };
  function noteFilter(f) { Object.assign(nf, f); notes(); }
  function notes() {
    const q = $('#noteSearch').value.trim();
    const all = MJ.Notes.list(), list = MJ.Notes.search(q, nf.tag, nf.pinned, nf.color);
    $('#noteCount').textContent = list.length === all.length ? `${all.length}` : `${list.length} von ${all.length}`;
    const tags = MJ.Notes.allTags().slice(0, 14), cols = Object.keys(MJ.Notes.COLORS).filter(Boolean);
    $('#noteFilter').innerHTML = `<button class="chip ${!nf.tag && !nf.pinned && !nf.color ? 'on' : ''}" data-f="all">Alle</button><button class="chip ${nf.pinned ? 'on' : ''}" data-f="pin">📌 Angeheftet</button>`
      + cols.map((c) => `<button class="chip dot c-${c} ${nf.color === c ? 'on' : ''}" data-f="color" data-v="${c}" title="${MJ.Notes.COLORS[c]}"></button>`).join('')
      + tags.map((t) => `<button class="chip ${nf.tag === t ? 'on' : ''}" data-f="tag" data-v="${esc(t)}">#${esc(t)}</button>`).join('');
    $('#noteList').innerHTML = list.length ? list.map((n) => {
      const pr = MJ.Notes.progress(n.text);
      return `
      <li class="card ncard c-${esc(n.color || 'none')} ${n.pinned ? 'pinned' : ''}" data-id="${esc(n.id)}">
        <div class="body">${MJ.Notes.render(n.text, q)}<span class="meta">${n.pinned ? '📌 ' : ''}${esc(ago(n.created))}${n.updated && n.updated - n.created > 2000 ? ' · bearbeitet ' + esc(ago(n.updated)) : ''}${pr ? ` · ☑ ${pr.done}/${pr.all}` : ''}</span></div>
        <div class="acts">
          <button class="mini-btn" data-act="pin" title="${n.pinned ? 'Lösen' : 'Anheften'}" aria-label="Anheften">📌</button>
          <button class="mini-btn" data-act="color" title="Farbe ändern" aria-label="Farbe ändern">🎨</button>
          <button class="mini-btn" data-act="read" title="Vorlesen" aria-label="Vorlesen">🔊</button>
          <button class="mini-btn" data-act="copy" title="Kopieren" aria-label="Kopieren">⧉</button>
          <button class="mini-btn" data-act="edit" title="Bearbeiten" aria-label="Notiz bearbeiten">${IC.edit}</button>
          <button class="mini-btn del" data-act="del" title="Löschen" aria-label="Notiz löschen">${IC.del}</button>
        </div>
      </li>`; }).join('')
      : `<li class="empty">${q || nf.tag || nf.pinned || nf.color ? 'Keine Notiz passt zu diesem Filter.' : 'Noch keine Notizen – schreib links eine oder sag „Jarvis, notiere …“.'}</li>`;
  }

  /* ---------- Aufgaben ---------- */
  let taskFilter = 'open';
  const setTaskFilter = (f) => (taskFilter = f);
  function tasks() {
    const list = MJ.Tasks.sorted(taskFilter);
    const open = MJ.Tasks.open().length, total = MJ.Tasks.all().length;
    $('#taskCount').textContent = `${open} offen · ${total} gesamt`;
    $('#taskList').innerHTML = list.length ? list.map((t, i) => `
      <li class="task p-${esc(t.priority)}-row ${t.done ? 'done' : ''}" data-id="${esc(t.id)}">
        <button class="check" data-act="toggle" aria-label="${t.done ? 'Wieder öffnen' : 'Erledigen'}">${IC.check}</button>
        <div class="ttl">${esc(t.title)}<small>${t.done ? 'erledigt ' + esc(ago(t.completed)) : (taskFilter === 'open' ? `Nr. ${i + 1} · ` : '') + 'angelegt ' + esc(ago(t.created))}</small></div>
        <select data-act="prio" aria-label="Priorität">${['high', 'medium', 'low'].map((p) => `<option value="${p}" ${t.priority === p ? 'selected' : ''}>${MJ.Tasks.LABEL[p]}</option>`).join('')}</select>
        <button class="mini-btn del" data-act="del" aria-label="Aufgabe löschen">${IC.del}</button>
      </li>`).join('')
      : `<li class="empty">${taskFilter === 'done' ? 'Noch nichts erledigt.' : 'Keine offenen Aufgaben. Sag „Jarvis, neue Aufgabe …“.'}</li>`;
  }

  /* ---------- Gedächtnis ---------- */
  let memEditing = false;
  const setMemEditing = (v) => (memEditing = v);
  function memory(d) {
    const info = MJ.Memory.info();
    const connected = MJ.Auth.valid();
    $('#memLoc').textContent = connected ? 'Google Drive (Mein Drive)' + (info.dirty ? ' · ungespeicherte Änderungen' : '') : 'Nur dieses Gerät';
    $('#memId').textContent = info.fileId || '—';
    $('#memSync').textContent = info.lastSync ? `${ago(info.lastSync)} (${fmtTime(info.lastSync)})` : 'Nie';
    $('#memSize').textContent = info.bytes < 1024 ? `${info.bytes} Byte` : `${(info.bytes / 1024).toFixed(1)} KB`;
    const C = [['notes', 'Notizen'], ['tasks', 'Aufgaben'], ['research', 'Recherche'], ['conversations', 'Gespräche'], ['settings', 'Einstellungen']];
    $('#memColl').innerHTML = C.map(([k, l]) => `<div><b>${k === 'settings' ? Object.keys(d.settings).length : d[k].length}</b><span>${l}</span></div>`).join('');
    $('#resList').innerHTML = d.research.length ? d.research.map((r) => `
      <li class="card" data-id="${esc(r.id)}"><div class="body">${esc(r.topic || r.text || '')}<span class="meta">${esc(r.status || 'offen')} · ${esc(ago(r.created))}</span></div>
      <div class="acts"><button class="mini-btn del" data-act="del" aria-label="Thema löschen">${IC.del}</button></div></li>`).join('')
      : '<li class="empty">Noch keine Themen. Sag „Jarvis, recherchiere später Mars-Kolonien“.</li>';
    if (!memEditing) { $('#memJson').value = JSON.stringify(d, MJ.Memory.hideVault, 2); $('#memJsonMsg').textContent = ''; }
  }

  /* ---------- Verlauf ---------- */
  function history(d) {
    const c = d.conversations;
    const items = [];
    for (let i = c.length - 1; i >= 0; i--) {
      const e = c[i];
      if (e.role === 'jarvis' && c[i - 1] && c[i - 1].role === 'user') { items.push({ u: c[i - 1], j: e }); i--; }
      else items.push(e.role === 'user' ? { u: e } : { j: e });
      if (items.length >= 60) break;
    }
    $('#history').innerHTML = items.length ? items.map((p) => `<li>${p.u ? `<div class="u">${esc(p.u.text)}</div>` : ''}${p.j ? `<div class="j">${esc(p.j.text)}</div>` : ''}<time>${esc(fmtTime((p.u || p.j).created))} · ${esc(ago((p.u || p.j).created))}${p.u && p.u.source === 'voice' ? ' · Sprache' : p.u ? ' · getippt' : ''}</time></li>`).join('')
      : '<li class="empty">Noch keine Befehle. Halte den Knopf gedrückt und sprich.</li>';
  }

  /* ---------- Sync & Konto ---------- */
  const SYNC = { local: 'Nur lokal', saving: 'Speichert …', loading: 'Lädt …', synced: 'Mit Drive synchron', error: 'Sync-Fehler', expired: 'Neu verbinden' };
  function sync(s) {
    const pill = $('#syncPill');
    pill.dataset.s = s;
    $('#syncText').textContent = SYNC[s] || s;
    pill.title = s === 'error' ? MJ.Memory.info().statusMsg : SYNC[s];
    $('#stDrive').textContent = s === 'synced' ? 'Drive ✓' : s === 'expired' ? 'Abgelaufen' : s === 'error' ? 'Fehler' : s === 'local' ? 'Lokal' : '…';
  }
  function account() {
    const st = MJ.Auth.state();
    const p = st.profile;
    $('#who').textContent = st.connected && p ? p.email : st.expired ? 'Sitzung abgelaufen' : 'Nicht verbunden';
    $('#acctName').textContent = st.connected ? (p && p.name) || 'Verbunden' : st.expired ? 'Sitzung abgelaufen' : 'Nicht angemeldet';
    $('#acctMail').textContent = st.connected ? (p && p.email) || 'Google Drive verbunden' : st.expired ? 'Tippe auf „Mit Google anmelden“' : 'Daten liegen nur auf diesem Gerät';
    const av = $('#acctAvatar');
    if (st.connected && p && p.picture && /^https:\/\//.test(p.picture)) { av.textContent = ''; av.style.backgroundImage = `url("${p.picture.replace(/"/g, '')}")`; }
    else { av.style.backgroundImage = ''; av.textContent = p && p.name ? p.name.charAt(0).toUpperCase() : '?'; }
    $('#connectBtn').textContent = st.connected ? 'Verbunden ✓' : st.expired || st.wasConnected ? 'Erneut verbinden' : 'Mit Google anmelden';
    $('#connectBtn').disabled = st.connected;
    $('#disconnectBtn').disabled = !st.connected && !st.expired;
  }

  MJ.UI = { reactorSVG, voiceState, clock, home, notes, noteFilter, tasks, memory, history, sync, account, setTaskFilter, setMemEditing, IC };
})();

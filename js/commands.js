/* Mars Jarvis – Befehlsverarbeitung (Deutsch + Englisch)
   run(text) → { reply, view?, search?, undo?, follow?, action? } */
(function () {
  const MJ = (window.MJ = window.MJ || {});
  const S = () => MJ.Memory.settings();
  let cur = 'de'; // Sprache des aktuellen Befehls: Antwort kommt in derselben Sprache
  const en = () => cur === 'en';
  const EN_START = /^(?:add|at|ad|and|save|take|create|make|new|show|read|list|open|display|search|find|look|delete|remove|edit|change|update|complete|finish|check|tick|mark|done|set|remind|research|help|hello|good|thanks|thank|what|who|how|stop|sync|synchronize|mute|unmute|be|note|remember|go|the|task|report|cancel|never)\b/i;
  const T = (de, eng) => (en() ? eng : de);
  const L = '(?![\\p{L}])'; // Wortgrenze, die auch Umlaute kennt
  const rx = (src, f = 'iu') => new RegExp(src.replace(/\$W/g, L), f);

  let pending = null; // z. B. { type:'note' } nach „Notiz speichern“ ohne Inhalt

  /* ---------- Hilfen ---------- */
  const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
  const clean = (s) => String(s || '').trim().replace(/^[\s,.:;!?-]+|[\s,.;!?]+$/g, '').replace(/\s+(?:hinzu|bitte)$/i, '').trim();
  const NUM = { eins: 1, ein: 1, erste: 1, ersten: 1, one: 1, first: 1, zwei: 2, zweite: 2, zweiten: 2, two: 2, second: 2, drei: 3, dritte: 3, dritten: 3, three: 3, third: 3,
    vier: 4, vierte: 4, four: 4, fourth: 4, fünf: 5, fünfte: 5, five: 5, fifth: 5, sechs: 6, six: 6, sieben: 7, seven: 7, acht: 8, eight: 8, neun: 9, nine: 9, zehn: 10, ten: 10 };
  function numify(q) {
    const t = q.toLowerCase().replace(/^(?:die\s+|the\s+)?(?:aufgabe\s+|task\s+)?(?:nummer\s+|number\s+|nr\.?\s+)?/, '').trim();
    if (/^\d+$/.test(t)) return t;
    if (NUM[t]) return String(NUM[t]);
    const m = t.match(/^(\S+)\s+(?:aufgabe|task)$/); if (m && NUM[m[1]]) return String(NUM[m[1]]);
    return q;
  }
  function prio(word) {
    const w = String(word || '').toLowerCase();
    if (/^(hoch|hohe|hoher|hohen|wichtig|wichtige|dringend|dringende|high|urgent|important)$/.test(w)) return 'high';
    if (/^(niedrig|niedrige|niedriger|niedrigen|gering|low)$/.test(w)) return 'low';
    if (/^(mittel|mittlere|mittlerer|normal|normale|normaler|medium)$/.test(w)) return 'medium';
    return null;
  }
  /* Priorität am Ende des Satzes erkennen: „… mit hoher Priorität“, „… priority high“, „… wichtig“ */
  function splitPriority(text) {
    const pats = [
      /[\s,]+(?:mit\s+)?(hoher|hohe|hoch|mittlerer|mittel|normaler|niedriger|niedrige|niedrig)\s+priorität$/iu,
      /[\s,]+priorität\s+(hoch|mittel|normal|niedrig)$/iu,
      /[\s,]+(?:with\s+)?(high|medium|low)\s+priority$/i,
      /[\s,]+priority\s+(high|medium|low)$/i,
      /[\s,-]+(?:ist\s+|it'?s\s+)?(wichtig|dringend|urgent|important)$/iu
    ];
    for (const p of pats) { const m = text.match(p); if (m) return { text: text.slice(0, m.index).trim(), priority: prio(m[1]) }; }
    return { text, priority: null };
  }
  const PL = () => (en() ? { high: 'high', medium: 'medium', low: 'low' } : { high: 'hoher', medium: 'mittlerer', low: 'niedriger' });
  const list3 = (arr) => arr.slice(0, 3).map((s, i) => `${i + 1}. ${s}`).join('. ');

  /* ---------- Aktionen ---------- */
  function addNote(text) {
    const t = cap(clean(text));
    if (!t) { pending = { type: 'note', lang: cur, until: Date.now() + 30000 }; return { reply: T('Was soll ich notieren?', 'What should the note say?'), follow: true }; }
    MJ.Notes.create(t);
    return { reply: T('Ich habe deine Notiz gespeichert.', 'I have saved your note.'), detail: t };
  }
  function addTask(text, p0) {
    const sp = splitPriority(clean(text));
    const priority = p0 || sp.priority || 'medium';
    const t = cap(clean(sp.text));
    if (!t) { pending = { type: 'task', priority, lang: cur, until: Date.now() + 30000 }; return { reply: T('Wie lautet die Aufgabe?', 'What is the task?'), follow: true }; }
    MJ.Tasks.add(t, priority);
    return { reply: T(`Aufgabe hinzugefügt: ${t}, mit ${PL()[priority]} Priorität.`, `Task added: ${t}, ${PL()[priority]} priority.`) };
  }
  function showNotes() {
    const n = MJ.Notes.list();
    if (!n.length) return { reply: T('Du hast noch keine Notizen.', 'You have no notes yet.'), view: 'notes' };
    const head = T(n.length === 1 ? 'Du hast eine Notiz' : `Du hast ${n.length} Notizen`, n.length === 1 ? 'You have one note' : `You have ${n.length} notes`);
    return { reply: `${head}. ${T('Die neuesten', 'The latest')}: ${list3(n.map((x) => x.text))}.`, view: 'notes', search: '' };
  }
  function searchNotes(q) {
    const query = clean(q);
    const r = MJ.Notes.search(query);
    if (!r.length) return { reply: T(`Ich habe keine Notiz zu „${query}“ gefunden.`, `I found no note about ${query}.`), view: 'notes', search: query };
    return { reply: T(`${r.length === 1 ? 'Eine Notiz' : r.length + ' Notizen'} zu „${query}“: ${list3(r.map((x) => x.text))}.`, `${r.length} note${r.length > 1 ? 's' : ''} about ${query}: ${list3(r.map((x) => x.text))}.`), view: 'notes', search: query };
  }
  function deleteNote(q) {
    const n = q === 'last' ? MJ.Notes.latest() : MJ.Notes.find(clean(q));
    if (!n) return { reply: T('Diese Notiz habe ich nicht gefunden.', 'I could not find that note.') };
    const undo = MJ.Notes.remove(n.id);
    return { reply: T(`Notiz gelöscht: ${n.text}.`, `Deleted note: ${n.text}.`), undo };
  }
  function editLastNote(text, append) {
    const n = MJ.Notes.latest();
    if (!n) return { reply: T('Es gibt noch keine Notiz zum Ändern.', 'There is no note to edit yet.') };
    const t = clean(text);
    MJ.Notes.edit(n.id, append ? `${n.text} ${t}` : cap(t));
    return { reply: T('Ich habe die letzte Notiz aktualisiert.', 'I have updated your last note.'), view: 'notes' };
  }
  function showTasks() {
    const o = MJ.Tasks.open();
    if (!o.length) return { reply: T('Keine offenen Aufgaben. Gute Arbeit.', 'No open tasks. Well done.'), view: 'tasks' };
    const hi = o.filter((t) => t.priority === 'high').length;
    const head = T(`Du hast ${o.length} offene ${o.length === 1 ? 'Aufgabe' : 'Aufgaben'}${hi ? `, ${hi} mit hoher Priorität` : ''}`, `You have ${o.length} open task${o.length > 1 ? 's' : ''}${hi ? `, ${hi} high priority` : ''}`);
    return { reply: `${head}. ${list3(o.map((t) => t.title))}.`, view: 'tasks' };
  }
  function completeTask(q) {
    const t = MJ.Tasks.find(numify(clean(q)), { onlyOpen: true }) || MJ.Tasks.find(numify(clean(q)));
    if (!t) return { reply: T(`Ich finde keine Aufgabe „${clean(q)}“.`, `I can't find a task called ${clean(q)}.`) };
    if (t.done) return { reply: T(`„${t.title}“ ist bereits erledigt.`, `${t.title} is already done.`) };
    MJ.Tasks.complete(t.id, true);
    const left = MJ.Tasks.open().length;
    return { reply: T(`Erledigt: ${t.title}. Noch ${left} offen.`, `Done: ${t.title}. ${left} left.`), undo: () => MJ.Tasks.complete(t.id, false) };
  }
  function deleteTask(q) {
    const t = MJ.Tasks.find(numify(clean(q)));
    if (!t) return { reply: T(`Ich finde keine Aufgabe „${clean(q)}“.`, `I can't find a task called ${clean(q)}.`) };
    const undo = MJ.Tasks.remove(t.id);
    return { reply: T(`Aufgabe gelöscht: ${t.title}.`, `Deleted task: ${t.title}.`), undo };
  }
  function setTaskPriority(q, word) {
    const p = prio(word);
    const t = MJ.Tasks.find(numify(clean(q)));
    if (!t || !p) return { reply: T('Welche Aufgabe meinst du?', 'Which task do you mean?') };
    MJ.Tasks.setPriority(t.id, p);
    const PA = { high: 'hohe', medium: 'mittlere', low: 'niedrige' };
    return { reply: T(`${t.title} hat jetzt ${PA[p]} Priorität.`, `${t.title} is now ${PL()[p]} priority.`) };
  }
  function clearDone() {
    const done = MJ.Tasks.all().filter((t) => t.done);
    done.forEach((t) => MJ.Tasks.remove(t.id));
    return { reply: T(`${done.length} erledigte Aufgaben entfernt.`, `Removed ${done.length} completed tasks.`) };
  }
  const VIEWS = { start: 'home', startseite: 'home', home: 'home', notizen: 'notes', notes: 'notes', aufgaben: 'tasks', tasks: 'tasks', gedächtnis: 'memory', speicher: 'memory', memory: 'memory',
    sprachkonsole: 'voice', konsole: 'voice', console: 'voice', voice: 'voice', 'voice console': 'voice', einstellungen: 'settings', settings: 'settings' };
  const VNAME = { home: ['Start', 'home'], notes: ['Notizen', 'notes'], tasks: ['Aufgaben', 'tasks'], memory: ['Gedächtnis', 'memory'], voice: ['Sprachkonsole', 'voice console'], settings: ['Einstellungen', 'settings'] };
  function nav(word) { const v = VIEWS[word.toLowerCase()]; return v ? { reply: T(`${VNAME[v][0]} geöffnet.`, `Opening ${VNAME[v][1]}.`), view: v } : null; }
  function status() {
    const o = MJ.Tasks.open(), hi = o.filter((t) => t.priority === 'high').length, n = MJ.Notes.list().length;
    const drive = MJ.Auth.valid();
    return { reply: T(`Alle Systeme laufen. ${n} Notizen, ${o.length} offene Aufgaben${hi ? `, davon ${hi} dringend` : ''}. Gedächtnis ${drive ? 'mit Google Drive synchronisiert' : 'nur lokal'}.`,
      `All systems running. ${n} notes, ${o.length} open tasks${hi ? `, ${hi} urgent` : ''}. Memory ${drive ? 'synced with Google Drive' : 'local only'}.`) };
  }

  /* ---------- Befehlstabelle (Reihenfolge zählt) ---------- */
  const RULES = [
    // System
    [rx('^(?:hilfe|was kannst du(?: alles)?(?: tun)?|help|what can you do)$'), () => ({ reply: T('Ich kann Notizen speichern, zeigen, suchen und löschen, Aufgaben mit Priorität verwalten und alles in deinem Google Drive sichern. Sag zum Beispiel: Jarvis, notiere Blockchain-Idee.', 'I can save, show, search and delete notes, manage tasks with priorities, and store everything in your Google Drive. Try: Jarvis, add note blockchain idea.'), view: 'voice' })],
    [rx('^(?:hallo|hi|hey|servus|moin|guten (?:morgen|tag|abend)|hello|good (?:morning|afternoon|evening))$'), () => ({ reply: T(`${greet()}${name() ? ', ' + name() : ''}. Wie kann ich helfen?`, `${greetEn()}${name() ? ', ' + name() : ''}. How can I help?`) })],
    [rx('(?:wer|was) bist du|who are you'), () => ({ reply: T('Ich bin Mars Jarvis, dein persönliches KI-Betriebssystem. Phase eins ist online.', 'I am Mars Jarvis, your personal AI operating system. Phase one is online.') })],
    [rx('^(?:danke|vielen dank|dankeschön|thanks|thank you)'), () => ({ reply: T('Gern geschehen.', 'You are welcome.') })],
    [rx('wie spät|uhrzeit|what time'), () => ({ reply: T(`Es ist ${new Date().toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })} Uhr.`, `It is ${new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}.`) })],
    [rx('welche[rs]? (?:tag|datum)|den wievielten|what(?:\'s| is) (?:the )?date|what day'), () => ({ reply: T(`Heute ist ${new Date().toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}.`, `Today is ${new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}.`) })],
    [rx('^(?:status|systemstatus|bericht|lagebericht|wie geht(?:\'s| es dir)|how are you|report)$'), status],
    [rx('^(?:stumm|sei (?:still|leise)|ruhe|mute|be quiet)$'), () => ({ reply: T('Stumm geschaltet.', 'Muted.'), action: 'mute' })],
    [rx('^(?:ton an|stimme an|sprich wieder|unmute|laut)$'), () => ({ reply: T('Ich spreche wieder.', 'Voice is back on.'), action: 'unmute' })],
    [rx('^(?:hör auf zu(?:zu)? ?hören|nicht mehr zuhören|stop listening|schlaf(?:en)?|gute nacht|good night)$'), () => ({ reply: T('Ich höre nicht mehr zu. Tippe auf Zuhören, um mich zu wecken.', 'I have stopped listening.'), action: 'stopWake' })],
    [rx('^(?:synchronisier(?:e|en)?|sync(?:hronize)?|speicher(?:e|n)? (?:alles|das gedächtnis)|save (?:memory|everything))$'), () => ({ reply: T('Gedächtnis wird synchronisiert.', 'Syncing memory.'), action: 'sync' })],

    // Notizen: zeigen / suchen / löschen / ändern
    [rx('^(?:zeig(?:e)?|lies|öffne|liste)(?: mir)?(?: (?:meine|die|alle))*\\s+notizen(?: vor| an| auf)?$'), showNotes],
    [rx('^(?:meine )?notizen(?: (?:anzeigen|zeigen|vorlesen|öffnen))?$'), showNotes],
    [rx('^was (?:sind|steht in) meine[n]? notizen$'), showNotes],
    [rx('^(?:show|read|list|open|display)(?: me)?(?: (?:my|all|the))* notes?$'), showNotes],
    [rx('^(?:such(?:e)?|finde?|durchsuche)(?: in)?(?: (?:meinen|meine|den|die))? notiz(?:en)?\\s+(?:nach |zu |über |mit )?(.+)$'), (m) => searchNotes(m[1])],
    [rx('^notizen (?:über|zu|mit|zum thema) (.+)$'), (m) => searchNotes(m[1])],
    [rx('^(?:search|find|look for)(?: in)?(?: my)? notes? (?:for |about )?(.+)$'), (m) => searchNotes(m[1])],
    [rx('^(?:lösch(?:e)?|entfern(?:e)?)(?: die)? (?:letzte|neueste) notiz$'), () => deleteNote('last')],
    [rx('^(?:delete|remove)(?: the)? (?:last|latest) note$'), () => deleteNote('last')],
    [rx('^(?:lösch(?:e)?|entfern(?:e)?)(?: die)? notiz$W\\s+(?:über |zu |mit )?(.+)$'), (m) => deleteNote(m[1])],
    [rx('^(?:delete|remove)(?: the)? note (?:about )?(.+)$'), (m) => deleteNote(m[1])],
    [rx('^(?:änder(?:e)?|bearbeite|aktualisiere)(?: die)? (?:letzte|neueste) notiz (?:zu|in|auf) (.+)$'), (m) => editLastNote(m[1])],
    [rx('^(?:edit|change|update)(?: the)? (?:last|latest) note to (.+)$'), (m) => editLastNote(m[1])],
    [rx('^(?:ergänze|füge)(?: zur| der)? letzten notiz (.+?)(?: hinzu)?$'), (m) => editLastNote(m[1], true)],

    // Aufgaben: zeigen / erledigen / löschen / Priorität
    [rx('^(?:zeig(?:e)?|lies|öffne|liste)(?: mir)?(?: (?:meine|die|alle|offenen))*\\s+aufgaben(?: vor| an| auf)?$'), showTasks],
    [rx('^(?:meine )?(?:offenen )?aufgaben(?: (?:anzeigen|zeigen|vorlesen))?$'), showTasks],
    [rx('^(?:was steht (?:heute )?an|was muss ich (?:heute )?(?:noch )?(?:tun|machen|erledigen)|welche aufgaben habe ich)$'), showTasks],
    [rx('^(?:show|read|list|open)(?: me)?(?: (?:my|all|the|open))* (?:tasks?|to-?dos?)$'), showTasks],
    [rx('^what(?:\'s| is| are) (?:on )?my (?:tasks|to-?do(?: list)?|agenda)$'), showTasks],
    [rx('^(?:lösch(?:e)?|entfern(?:e)?)(?: alle)? erledigten aufgaben$'), clearDone],
    [rx('^(?:setz(?:e)?|stell(?:e)?|änder(?:e)?)(?: die)?(?: priorität (?:von|der aufgabe))?(?: aufgabe)? (.+?) auf (hoch|hohe|mittel|mittlere|niedrig|niedrige|normal|normale|wichtig|dringend)(?: priorität)?$'), (m) => setTaskPriority(m[1], m[2])],
    [rx('^(?:set|make|change)(?: the)?(?: priority of)?(?: task)? (.+?) (?:to )?(high|medium|low|normal|urgent)(?: priority)?$'), (m) => setTaskPriority(m[1], m[2])],
    [rx('^(?:lösch(?:e)?|entfern(?:e)?)(?: die)? aufgabe$W\\s+(.+)$'), (m) => deleteTask(m[1])],
    [rx('^(?:delete|remove)(?: the)? (?:task|to-?do) (.+)$'), (m) => deleteTask(m[1])],
    [rx('^(?:markiere)(?: die)?(?: aufgabe)? (.+?) als erledigt$'), (m) => completeTask(m[1])],
    [rx('^(?:erledige|hake)(?: die)?(?: aufgabe)? (.+?)(?: ab)?$'), (m) => completeTask(m[1])],
    [rx('^schließe(?: die)? aufgabe (.+?)(?: ab)?$'), (m) => completeTask(m[1])],
    [rx('^(?:die )?(?:aufgabe )?(.+?) ist (?:erledigt|fertig)$'), (m) => completeTask(m[1])],
    [rx('^(?:ich )?hab(?:e)? (.+?) erledigt$'), (m) => completeTask(m[1])],
    [rx('^(?:complete|finish|check off|tick off|mark|done)(?: the)?(?: task)? (.+?)(?: as (?:done|completed?))?$'), (m) => completeTask(m[1])],
    [rx('^(?:the )?(?:task )?(.+?) is (?:done|finished|complete)$'), (m) => completeTask(m[1])],

    // Recherche-Themen (Struktur für spätere Phasen)
    [rx('^(?:recherchiere(?: später)?|merke zur recherche|research(?: later)?)\\s+(.+)$'), (m) => { MJ.Memory.addMemory('research', { topic: cap(clean(m[1])), status: 'offen' }, { atStart: true }); return { reply: T('Thema für die Recherche vorgemerkt.', 'Research topic saved.') }; }],

    // Notiz anlegen
    [rx('^(?:speicher(?:e|n)?|füg(?:e)?|leg(?:e)?|erstell(?:e)?|mach(?:e)?|schreib(?:e)?)(?: eine?| die)?(?: neue)? notiz$W(?: an| hinzu)?\\s*[:,-]?\\s*(.*)$'), (m) => addNote(m[1])],
    [rx('^(?:neue )?notiz$W\\s*(?:speichern|hinzufügen|anlegen|erstellen|machen|aufnehmen)?\\s*[:,-]?\\s*(.*)$'), (m) => addNote(m[1])],
    [rx('^(?:notiere|notier|merk(?:e)? dir)$W\\s*[:,-]?\\s*(?:dass )?(.*)$'), (m) => addNote(m[1])],
    [rx('^(?:add|at|ad|and|save|take|create|make|new)(?: a| the)?(?: new)? note$W\\s*[:,-]?\\s*(?:that |about )?(.*)$'), (m) => addNote(m[1])],
    [rx('^(?:note|remember)$W\\s*[:,-]?\\s*(?:that )?(.*)$'), (m) => addNote(m[1])],

    // Aufgabe anlegen
    [rx('^(?:füg(?:e)?|leg(?:e)?|erstell(?:e)?|mach(?:e)?|schreib(?:e)?)(?: eine?)?(?: neue)?(?: (wichtige|dringende))? aufgabe$W(?: an| hinzu)?\\s*[:,-]?\\s*(.*)$'), (m) => addTask(m[2], prio(m[1]))],
    [rx('^(?:neue )?(?:(wichtige|dringende) )?aufgabe$W\\s*(?:hinzufügen|anlegen|erstellen)?\\s*[:,-]?\\s*(.*)$'), (m) => addTask(m[2], prio(m[1]))],
    [rx('^(?:add|at|ad|and|create|make|new)(?: a| an)?(?: new)?(?: (high|medium|low|urgent|important)(?: priority)?)? (?:task|to-?do)$W\\s*[:,-]?\\s*(?:to )?(.*)$'), (m) => addTask(m[2], prio(m[1]))],
    [rx('^(?:remind me to|erinnere mich(?: daran)?,?|ich muss(?: noch)?)\\s+(.+)$'), (m) => addTask(m[1].replace(/\s+zu$/i, ''))],

    // Persönlichkeit wechseln
    [/^(?:wechsle|wechsel|schalte|geh|gehe)(?:\s+(?:zu|zur|auf|zu))?\s+(stella|jarvis)$/i, (m) => ({ action: 'persona:' + m[1].toLowerCase(), reply: m[1].toLowerCase() === 'stella' ? T('Hallo, hier ist Stella. Schön, dass du da bist.', 'Hello, this is Stella. Lovely to have you here.') : T('Jarvis hier. Zu Diensten, Sir.', 'Jarvis here. At your service, sir.') })],

    // Navigation
    [rx('^(?:öffne|geh(?:e)? zu(?:r|m)?|zeig(?:e)?|wechsle zu(?:r|m)?)(?: die| den| das)? (start(?:seite)?|home|notizen|aufgaben|gedächtnis|speicher|sprachkonsole|konsole|einstellungen)$'), (m) => nav(m[1])],
    [rx('^(?:open|go to|show)(?: the)? (home|notes|tasks|memory|voice console|voice|console|settings)$'), (m) => nav(m[1])],

    // Handy: Kurzbefehl starten
    [rx('^(?:starte |führe |fuehre |run )?(?:kurzbefehl|shortcut)(?: aus)? (.+)$'), (m) => ({ action: 'shortcut', target: clean(m[1]), reply: '' })],

    // PC steuern (feste Liste im PC-Helfer)
    [rx('^(?:(?:mach|mache|nimm|erstelle|take|make)(?: (?:einen|ein|mir|a|bitte))* )?(?:screenshot|bildschirmfoto|bildschirmaufnahme)(?: bitte)?$'), () => ({ action: 'pc', pc: 'screenshot', reply: '' })],
    [rx('^(?:lauter|mach (?:es |den ton )?lauter|lautstärke (?:hoch|erhöhen)|volume up|louder)$'), () => ({ action: 'pc', pc: 'volume_up', reply: '' })],
    [rx('^(?:leiser|mach (?:es |den ton )?leiser|lautstärke (?:runter|verringern|senken)|volume down|quieter)$'), () => ({ action: 'pc', pc: 'volume_down', reply: '' })],
    [rx('^(?:pc|computer|rechner)(?: ton)? (?:stumm|aus)(?:schalten)?$'), () => ({ action: 'pc', pc: 'mute', reply: '' })],
    [rx('^(?:pause|pausiere|pausieren|musik (?:pause|pausieren)|pausiere (?:die |das )?(?:musik|video)|(?:musik|video) (?:weiter|fortsetzen|abspielen)|abspielen|fortsetzen)$'), () => ({ action: 'pc', pc: 'play_pause', reply: '' })],
    [rx('^(?:nächster|nächstes|naechster|naechstes|nächsten|skip|überspringe?)(?: (?:song|lied|titel|track))?$'), () => ({ action: 'pc', pc: 'next', reply: '' })],
    [rx('^(?:vorheriger|vorheriges|vorherigen|letzter|letztes)(?: (?:song|lied|titel|track))$'), () => ({ action: 'pc', pc: 'prev', reply: '' })],
    [rx('^(?:sperr(?:e)?|lock)(?: (?:den |the )?(?:pc|computer|bildschirm|rechner|screen))?$'), () => ({ action: 'pc', pc: 'lock', reply: '' })],
    [rx('^(?:zeig(?:e)?(?: mir)? (?:den )?desktop|show (?:the )?desktop)$'), () => ({ action: 'pc', pc: 'desktop', reply: '' })],

    // Musik suchen/abspielen (Spotify, YouTube), Updates, Headset
    [rx('^(?:spiel(?:e)?|play|such(?:e)?|search)(?: (?:mir|bitte|doch))* (.+?) (?:auf|in|bei|on|at) (spotify|youtube|you tube)$'), (m) => ({ action: 'pc', pc: 'music', args: { service: /you/i.test(m[2]) ? 'youtube' : 'spotify', query: clean(m[1]).replace(/^(?:die |das |den |den song |das lied |musik von |musik )/i, '') || clean(m[1]) }, reply: '' })],
    [rx('^(?:spiel(?:e)?|play)(?: (?:mir|bitte|doch))* (?:musik|die musik|das lied|den song|lied|song)(?: von)? (.+)$'), (m) => ({ action: 'pc', pc: 'music', args: { service: 'youtube', query: clean(m[1]) }, reply: '' })],
    [rx('^(?:prüf(?:e)?|pruef(?:e)?|schau|guck|check|such)\\w*(?: mal)?(?: nach)?(?: ob)?(?: es)?(?: neue| meine)? updates?(?: da (?:sind)?| gibt| verfügbar)?$'), () => ({ action: 'pc', pc: 'updates', reply: '' })],
    [rx('^(?:gibt es|sind)(?: neue| meine)? updates?(?: da| verfügbar)?$'), () => ({ action: 'pc', pc: 'updates', reply: '' })],
    [rx('^(?:check|are there)(?: for)?(?: new)? updates?$'), () => ({ action: 'pc', pc: 'updates', reply: '' })],
    [rx('^(?:ist|sind)(?: mein| meine)? (?:headset|kopfhörer|kopfhoerer|bluetooth[- ]?kopfhörer)(?: verbunden| da| angeschlossen)?(?: ist| sind)?$'), () => ({ action: 'pc', pc: 'headset', reply: '' })],
    [rx('^(?:prüf(?:e)?|pruef(?:e)?|schau|guck|check)\\w*(?: mal)?(?: ob)?(?: mein| meine)? (?:headset|kopfhörer)(?: verbunden| da| angeschlossen)?(?: ist| sind)?$'), () => ({ action: 'pc', pc: 'headset', reply: '' })],
    [rx('^(?:is my|check my) headset(?: connected)?$'), () => ({ action: 'pc', pc: 'headset', reply: '' })],

    // Programm oder Spiel schließen (nur Einträge mit „process“ in der Liste des PC-Helfers)
    [rx('^(?:schließe|schliesse|schließ|beende|close|quit|kill)(?: (?:das|die|den|mir|the|spiel|programm|app))* (.+)$'), (m) => ({ action: 'close', target: clean(m[1]), reply: '' })],

    // Programme, Spiele und Webseiten öffnen (über den PC-Helfer oder als Webseite)
    [rx('^(?:mir |mal |bitte )*(?:das |die |den |mein(?:e|en)? )?(.+?) (?:öffnen|oeffnen|starten|aufmachen|anmachen|zocken)$'), (m) => ({ action: 'open', target: clean(m[1]), reply: '' })],
    [rx('^(?:mach|mache)(?: (?:mir|mal|bitte))* (?:das |die |den )?(.+?) (?:auf|an)$'), (m) => ({ action: 'open', target: clean(m[1]), reply: '' })],
    [rx('^(?:geh|gehe) (?:auf|zu|in) (.+)$'), (m) => ({ action: 'open', target: clean(m[1]), reply: '' })],
    [rx('^(?:öffne|oeffne|starte|start|spiele?|open|launch|play)(?: (?:mir|das|die|den|the|spiel))* (.+?)(?: (?:spielen|starten|öffnen|auf))?$'), (m) => ({ action: 'open', target: clean(m[1]), reply: '' })]
  ];

  function name() { const p = MJ.Auth.state().profile; return p && (p.given || p.name) || ''; }
  function greet() { const h = new Date().getHours(); return h < 5 ? 'Hallo' : h < 11 ? 'Guten Morgen' : h < 18 ? 'Guten Tag' : 'Guten Abend'; }
  function greetEn() { const h = new Date().getHours(); return h < 5 ? 'Hello' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'; }

  function prep(text) {
    let t = String(text || '').trim();
    // Aktivierungswort und Füllwörter am Anfang entfernen (auch bei getippten Befehlen)
    const w = (S().wakeWord || 'jarvis').toLowerCase();
    t = t.replace(new RegExp(`^(?:(?:hey|hallo|ok|okay)\\s+)?(?:${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}|jarvis|stella)[\\s,.:;!?-]*`, 'i'), '');
    t = t.replace(/^(?:bitte|please|kannst du|könntest du|kannst du mal|can you|could you)\s+/i, '').replace(/^(?:mal|bitte)\s+/i, '').replace(/\s+(?:bitte|please)$/i, '');
    return t.replace(/[.!?。]+$/, '').trim();
  }

  function run(input) {
    const text = prep(input);
    cur = EN_START.test(text) ? 'en' : ((S().lang || 'de').startsWith('en') ? 'en' : 'de');
    if (!text) return { lang: (S().lang || 'de').slice(0, 2), reply: (S().lang || 'de').startsWith('en') ? 'Yes? I am listening.' : 'Ja? Ich höre.', follow: true };

    if (pending && Date.now() < pending.until) {
      const p = pending; pending = null;
      if (/^(?:abbrechen|vergiss es|nichts|cancel|never ?mind|nothing)$/i.test(text)) return { lang: cur, reply: T('Abgebrochen.', 'Cancelled.') };
      cur = p.lang || cur;
      if (p.type === 'note') return { lang: cur, ...addNote(text) };
      if (p.type === 'task') return { lang: cur, ...addTask(text, p.priority) };
    }
    pending = null;

    for (const [re, fn] of RULES) {
      const m = text.match(re);
      if (m) { const r = fn(m); if (r) return { lang: cur, ...r }; }
    }
    return { lang: cur, reply: T('Dafür habe ich noch keinen Befehl. Sag „Hilfe“, um zu hören, was ich kann.', 'I do not have a command for that yet. Say help to hear what I can do.'), unknown: true };
  }

  MJ.Commands = { run, prep, _rules: RULES };
})();

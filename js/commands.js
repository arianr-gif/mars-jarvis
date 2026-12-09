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

  /* ---------- Zahlen in Worten & Dauer ---------- */
  const WN = { ein: 1, eine: 1, einen: 1, einer: 1, eins: 1, zwei: 2, drei: 3, vier: 4, fünf: 5, sechs: 6, sieben: 7, acht: 8, neun: 9, zehn: 10, elf: 11, zwölf: 12, fünfzehn: 15, zwanzig: 20, dreißig: 30, vierzig: 40, fünfzig: 50, sechzig: 60, neunzig: 90, hundert: 100, halbe: 0.5, halben: 0.5, anderthalb: 1.5, eineinhalb: 1.5, a: 1, an: 1, one: 1, two: 2, three: 3, five: 5, ten: 10, fifteen: 15, twenty: 20, thirty: 30 };
  const toNum = (w) => { w = String(w || '').toLowerCase().replace(',', '.'); return /^\d+(\.\d+)?$/.test(w) ? Number(w) : WN[w] != null ? WN[w] : NaN; };
  const UNIT = (u) => (/^(sek|sec|s$)/i.test(u) ? 1 : /^(std|stunde|hour|h$)/i.test(u) ? 3600 : 60);
  function durationOf(numW, unitW, extra) {
    let n = toNum(numW); if (isNaN(n)) return 0;
    let secs = n * UNIT(unitW);
    if (extra && /halb|half/i.test(extra)) secs += UNIT(unitW) / 2;
    return Math.round(secs);
  }
  const fmtDur = (s) => { s = Math.max(0, Math.round(s)); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60; return [h && `${h} ${h === 1 ? 'Stunde' : 'Stunden'}`, m && `${m} ${m === 1 ? 'Minute' : 'Minuten'}`, x && !h && `${x} ${x === 1 ? 'Sekunde' : 'Sekunden'}`].filter(Boolean).join(' und ') || '0 Sekunden'; };

  /* Rechnen: sicherer kleiner Parser (+ − × ÷ ^ Klammern, Wurzel, Prozent) */
  function calc(expr) {
    let e = ' ' + expr.toLowerCase() + ' ';
    e = e.replace(/(\d+(?:[.,]\d+)?)\s*prozent von\s*(\d+(?:[.,]\d+)?)/g, '($1/100*$2)').replace(/(\d+(?:[.,]\d+)?)\s*% von\s*(\d+(?:[.,]\d+)?)/g, '($1/100*$2)');
    e = e.replace(/(?:quadrat)?wurzel (?:aus |von )?(\d+(?:[.,]\d+)?)/g, 'sqrt($1)').replace(/(\d+(?:[.,]\d+)?) zum quadrat/g, '($1^2)').replace(/(\d+(?:[.,]\d+)?) hoch (\d+)/g, '($1^$2)');
    e = e.replace(/ plus | und /g, '+').replace(/ minus | weniger /g, '-').replace(/ mal | x | times /g, '*').replace(/ geteilt durch | durch | geteilt | divided by /g, '/').replace(/×/g, '*').replace(/÷/g, '/');
    e = e.replace(/(\d),(\d)/g, '$1.$2').replace(/\s+/g, '');
    if (!/^[\d+\-*/^().sqrt]+$/.test(e) || !/\d/.test(e)) return null;
    let i = 0;
    const peek = () => e[i], num = () => { const m = e.slice(i).match(/^\d+(?:\.\d+)?/); if (!m) throw 0; i += m[0].length; return Number(m[0]); };
    const atom = () => { if (e.startsWith('sqrt(', i)) { i += 5; const v = add(); if (e[i++] !== ')') throw 0; return Math.sqrt(v); } if (peek() === '(') { i++; const v = add(); if (e[i++] !== ')') throw 0; return v; } if (peek() === '-') { i++; return -atom(); } return num(); };
    const pow = () => { let b = atom(); while (peek() === '^') { i++; b = Math.pow(b, atom()); } return b; };
    const mul = () => { let v = pow(); while (peek() === '*' || peek() === '/') { const o = e[i++], r = pow(); v = o === '*' ? v * r : v / r; } return v; };
    const add = () => { let v = mul(); while (peek() === '+' || peek() === '-') { const o = e[i++], r = mul(); v = o === '+' ? v + r : v - r; } return v; };
    try { const v = add(); if (i !== e.length || !isFinite(v)) return null; return Math.round(v * 1e6) / 1e6; } catch (x) { return null; }
  }
  const sayNum = (v) => String(v).replace('.', ',');

  /* Tage bis … */
  function daysUntil(what) {
    const now = new Date(), y = now.getFullYear(), w = what.toLowerCase();
    const MAP = { weihnachten: [11, 24], heiligabend: [11, 24], silvester: [11, 31], neujahr: [0, 1], 'neues jahr': [0, 1], halloween: [9, 31], valentinstag: [1, 14] };
    let d = null;
    for (const k in MAP) if (w.includes(k)) { d = new Date(y, MAP[k][0], MAP[k][1]); if (d < new Date(y, now.getMonth(), now.getDate())) d = new Date(y + 1, MAP[k][0], MAP[k][1]); }
    const m = w.match(/(\d{1,2})\.\s?(\d{1,2})\.?(?:\s?(\d{4}))?/);
    if (!d && m) { d = new Date(m[3] ? +m[3] : y, +m[2] - 1, +m[1]); if (!m[3] && d < now) d.setFullYear(y + 1); }
    if (!d) return null;
    return Math.round((d - new Date(y, now.getMonth(), now.getDate())) / 86400000);
  }

  const JOKES = ['Warum können Geister so schlecht lügen? Weil man durch sie hindurchsieht.', 'Treffen sich zwei Magneten. Sagt der eine: Was soll ich heute bloß anziehen?', 'Was macht ein Pirat am Computer? Er drückt die Enter-Taste.', 'Ich wollte einen Witz über Zeitreisen erzählen. Aber euch hat er nicht gefallen.', 'Warum ist der Mathematiker traurig? Er hat zu viele Probleme.', 'Was sagt ein Bit zum anderen? Wir sehen uns im Bus.', 'Warum nehmen Programmierer ihre Brille ab? Weil sie nicht C sharp sehen können.'];

  /* ---------- Datum/Uhrzeit aus Sprache ---------- */
  const WD = { sonntag: 0, montag: 1, dienstag: 2, mittwoch: 3, donnerstag: 4, freitag: 5, samstag: 6 };
  function parseWhen(raw) {
    let t = ' ' + raw + ' ', d = new Date(), hasDay = false, h = null, mi = 0, dur = 60;
    const cut = (re) => { const m = t.match(re); if (m) t = t.replace(m[0], ' '); return m; };
    let m;
    if ((m = cut(/\s(?:für\s)?(\d+(?:[.,]5)?)\s?(stunden?|std|minuten?|min)\s/i))) dur = Math.round(parseFloat(m[1].replace(',', '.')) * (/^st/i.test(m[2]) ? 60 : 1));
    if ((m = cut(/\s(?:um|ab|gegen)\s(\d{1,2})(?:[:.](\d{2}))?(?:\s?uhr)?(?:\s(morgens|vormittags|nachmittags|abends|nachts))?\s/i))) { h = +m[1]; mi = +(m[2] || 0); if (/nachmittags|abends/i.test(m[3] || '') && h < 12) h += 12; }
    else if ((m = cut(/\s(\d{1,2})[:.](\d{2})(?:\s?uhr)?\s/i)) || (m = cut(/\s(\d{1,2})\suhr\s/i))) { h = +m[1]; mi = +(m[2] || 0); }
    if ((m = cut(/\s(?:am\s)?(\d{1,2})\.\s?(\d{1,2})\.(?:\s?(\d{2,4}))?\s/))) { const y = m[3] ? (m[3].length === 2 ? 2000 + +m[3] : +m[3]) : d.getFullYear(); d = new Date(y, +m[2] - 1, +m[1]); if (!m[3] && d < new Date(new Date().toDateString())) d.setFullYear(y + 1); hasDay = true; }
    else if ((m = cut(/\s(übermorgen|morgen|heute)\s/i))) { d.setDate(d.getDate() + (/über/i.test(m[1]) ? 2 : /morgen/i.test(m[1]) ? 1 : 0)); hasDay = true; }
    else if ((m = cut(/\s(?:am\s|nächsten\s|kommenden\s)?(montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonntag)\s/i))) { const w = WD[m[1].toLowerCase()]; let add = (w - d.getDay() + 7) % 7; if (!add) add = 7; d.setDate(d.getDate() + add); hasDay = true; }
    const title = cap(clean(t.replace(/\s(?:am|um|für|den|die|das|einen|einen termin|termin)\s*$/i, ' ').replace(/^\s*(?:für|zum|zur|beim|einen|termin)\s+/i, ''))).replace(/\s{2,}/g, ' ');
    if (!hasDay && h == null) return null;
    const start = new Date(d.getFullYear(), d.getMonth(), d.getDate(), h == null ? 0 : h, mi);
    return { title, start: +start, allDay: h == null, minutes: dur };
  }

  /* ---------- Einkaufsliste (als Aufgaben mit 🛒) ---------- */
  const SHOP = '🛒 ';
  const shopItems = () => MJ.Tasks.open().filter((t) => String(t.title || '').startsWith(SHOP));
  function shopAdd(raw) {
    const items = clean(raw).split(/\s*(?:,|\bund\b|\bsowie\b)\s*/i).map((x) => cap(clean(x))).filter(Boolean);
    if (!items.length) return { reply: T('Was soll auf die Einkaufsliste?', 'What should I add?') };
    items.forEach((it) => MJ.Tasks.add ? MJ.Tasks.add(SHOP + it, 'low') : MJ.Tasks.create(SHOP + it, 'low'));
    return { reply: T(`${items.join(', ')} ${items.length === 1 ? 'steht' : 'stehen'} auf der Einkaufsliste.`, `Added ${items.join(', ')} to the shopping list.`) };
  }
  function shopList() {
    const it = shopItems().map((t) => t.title.slice(SHOP.length));
    return { reply: it.length ? T(`Auf der Einkaufsliste: ${it.join(', ')}.`, `On the list: ${it.join(', ')}.`) : T('Die Einkaufsliste ist leer.', 'The shopping list is empty.') };
  }
  function shopClear() {
    const it = shopItems(); it.forEach((t) => MJ.Tasks.complete ? MJ.Tasks.complete(t.id) : null);
    return { reply: it.length ? T(`Einkaufsliste geleert, ${it.length} ${it.length === 1 ? 'Eintrag' : 'Einträge'} abgehakt.`, 'Shopping list cleared.') : T('Die Einkaufsliste war schon leer.', 'It was already empty.') };
  }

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
    // ---- Timer, Wecker, Erinnerungen ----
    [rx('^(?:stell(?:e)?|setz(?:e)?|start(?:e)?|mach(?:e)?)(?: (?:mir|bitte|mal|einen|den|nen))* (?:timer|wecker|countdown|eieruhr)(?: (?:auf|für|von|über))? (\\S+)(?: (?:und )?(halb|einhalb))? (sekunden?|sek|minuten?|min|stunden?|std)(?:\\s+(?:für|namens|mit dem namen|wegen)\\s+(.+))?$'), (m) => { const s = durationOf(m[1], m[3], m[2]); return s ? { action: 'timer', secs: s, label: clean(m[4] || ''), reply: '' } : null; }],
    [rx('^(?:timer|countdown)(?: auf| für)? (\\S+) (sekunden?|minuten?|stunden?|sek|min|std)(?:\\s+(?:für\\s+)?(.+))?$'), (m) => { const s = durationOf(m[1], m[2]); return s ? { action: 'timer', secs: s, label: clean(m[3] || ''), reply: '' } : null; }],
    [rx('^(?:set (?:a )?timer (?:for )?)(\\S+) (seconds?|minutes?|hours?)(?: for (.+))?$'), (m) => { const s = durationOf(m[1], m[2]); return s ? { action: 'timer', secs: s, label: clean(m[3] || ''), reply: '' } : null; }],
    [rx('^erinner(?:e)? mich in (\\S+)(?: (?:und )?(halb|einhalb))? (sekunden?|minuten?|stunden?|sek|min|std)(?: (?:an|daran,?|dass|zu))?\\s*(.*)$'), (m) => { const s = durationOf(m[1], m[3], m[2]); return s ? { action: 'timer', secs: s, label: clean(m[4] || ''), remind: true, reply: '' } : null; }],
    [rx('^(?:weck(?:e)? mich|stell(?:e)? (?:mir )?(?:einen |den )?wecker|wecker)(?: (?:um|für|auf))? (\\d{1,2})(?:[:.](\\d{2}))?(?: uhr)?(?: (\\d{1,2}))?$'), (m) => { const h = +m[1], mi = +(m[2] || m[3] || 0); if (h > 23 || mi > 59) return null; return { action: 'alarm', h, mi, reply: '' }; }],
    [rx('^(?:stopp?(?:e)?|beende|lösch(?:e)?|abbrechen|brich(?: den| alle)? .* ab|cancel|stop)(?: (?:den|die|alle|meine|the|all))? (?:timer|wecker|erinnerungen?|alarm|timers)(?: ab)?$'), () => ({ action: 'timer_stop', reply: '' })],
    [rx('^(?:aus|stopp?|ruhe|ok(?:ay)?|danke)$'), () => (MJ.App && MJ.App.ringing && MJ.App.ringing() ? { action: 'timer_stop', reply: '' } : null)],
    [rx('^(?:wie lange (?:noch|läuft (?:der|mein) timer(?: noch)?)|(?:welche|meine) (?:timer|wecker|erinnerungen)|timer status|how long (?:is )?left)$'), () => ({ action: 'timer_list', reply: '' })],
    // ---- Mails ----
    [rx('^(?:hab(?:e)? ich|gibt es|sind)(?: (?:neue|ungelesene))? (?:e-?mails?|mails?|nachrichten in gmail)(?: (?:bekommen|da))?$|^(?:neue|ungelesene) (?:e-?mails?|mails?)$|^(?:check|prüf(?:e)?) (?:meine )?(?:e-?mails?|mails?)$|^(?:any )?new (?:e-?)?mails?$'), () => ({ action: 'mail', reply: '' })],
    [rx('^(?:lies|lese)(?: mir)?(?: meine| die)?(?: neuen| ungelesenen| letzten)? (?:e-?mails?|mails?)(?: vor)?$|^read (?:my )?(?:e-?)?mails?$'), () => ({ action: 'mail', read: true, reply: '' })],
    [rx('^wie ?viele? (?:ungelesene |neue )?(?:e-?mails?|mails?)(?: hab(?:e)? ich)?$'), () => ({ action: 'mail', reply: '' })],
    // ---- Kalender ----
    [rx('^(?:was|welche termine?)(?: steht| stehen| habe ich| hab ich)?(?: heute| morgen| übermorgen)? (?:im kalender|an terminen|termine)(?: heute| morgen| übermorgen)?$|^(?:welche|meine) termine(?: habe ich)?(?: heute| morgen| übermorgen| diese woche)?$|^(?:hab(?:e)? ich|habe ich) (?:heute |morgen |übermorgen )?(?:einen )?termine?(?: heute| morgen| übermorgen)?$|^termine(?: heute| morgen| übermorgen)?$|^kalender(?: heute| morgen)?$'), (m) => ({ action: 'cal', offset: /übermorgen/i.test(m[0]) ? 2 : /morgen/i.test(m[0]) ? 1 : 0, reply: '' })],
    [rx('^(?:was ist |wann ist )?(?:mein )?nächste[rn]? termin$|^what(?:\'s| is) my next (?:event|appointment)$'), () => ({ action: 'cal', next: true, reply: '' })],
    [rx('^(?:trag(?:e)?(?: mir)?(?: einen)?(?: neuen)? termin(?: ein)?|neuer termin|termin (?:eintragen|anlegen|erstellen)|erstell(?:e)?(?: einen)? termin|leg(?:e)?(?: einen)? termin an|plane?(?: einen termin)?)\\s*[:,-]?\\s+(.+?)(?: ein)?$'), (m) => { const w = parseWhen(m[1]); return w ? { action: 'cal_add', ...w, title: w.title || 'Termin', reply: '' } : { reply: T('Wann soll der Termin sein? Sag zum Beispiel: Termin Zahnarzt morgen um 15 Uhr.', 'When?') }; }],
    [rx('^termin (.+)$'), (m) => { const w = parseWhen(m[1]); return w && w.title ? { action: 'cal_add', ...w, reply: '' } : null; }],
    // ---- Wetter ----
    [rx('^(?:wie (?:ist|wird)|was sagt|zeig(?:e)?(?: mir)?) (?:das |der )?wetter(?:bericht)?(?: (heute|morgen|übermorgen))?(?: (?:in|für) (.+?))?(?: (heute|morgen|übermorgen))?$'), (m) => ({ action: 'weather', day: m[1] || m[3] || 'heute', city: clean(m[2] || ''), reply: '' })],
    [rx('^wetter(?: (heute|morgen))?(?: (?:in|für) (.+?))?(?: (heute|morgen))?$'), (m) => ({ action: 'weather', day: m[1] || m[3] || 'heute', city: clean(m[2] || ''), reply: '' })],
    [rx('^(?:wird es|regnet es|schneit es|ist es) (?:heute |morgen )?(?:regnen|schneien|kalt|warm|sonnig)?(?: heute| morgen)?(?: in (.+))?$'), (m) => ({ action: 'weather', day: /morgen/.test(m[0]) ? 'morgen' : 'heute', city: clean(m[1] || ''), reply: '' })],
    [rx('^(?:brauche ich|soll ich) (?:heute |morgen )?(?:einen |eine )?(?:regenschirm|jacke|schirm)(?: mitnehmen)?(?: heute| morgen)?$'), (m) => ({ action: 'weather', day: /morgen/.test(m[0]) ? 'morgen' : 'heute', city: '', reply: '' })],
    [rx("^(?:what'?s|how is) the weather(?: (today|tomorrow))?(?: in (.+?))?$"), (m) => ({ action: 'weather', day: m[1] === 'tomorrow' ? 'morgen' : 'heute', city: clean(m[2] || ''), reply: '' })],
    // ---- Rechnen ----
    [rx('^(?:was (?:ist|sind|ergibt|macht)|wie ?viel (?:ist|sind|macht)|rechne(?: mal)?(?: aus)?|berechne|what is|calculate)\\s+(.+?)(?: aus)?$'), (m) => { const v = calc(m[1]); return v == null ? null : { reply: T(`${m[1].replace(/\*/g, ' mal ')} ergibt ${sayNum(v)}.`, `That is ${v}.`) }; }],
    [rx('^(?:(?:quadrat)?wurzel (?:aus|von) \\d+(?:[.,]\\d+)?|\\d+(?:[.,]\\d+)? (?:hoch \\d+|zum quadrat|prozent von \\d+(?:[.,]\\d+)?))$'), (m) => { const v = calc(m[0]); return v == null ? null : { reply: `${sayNum(v)}.` }; }],
    [rx('^([\\d(][\\d\\s+\\-*/^().,×÷x]*\\d\\)?)\\s*=?$'), (m) => { const v = calc(m[1]); return v == null ? null : { reply: `${sayNum(v)}.` }; }],
    // ---- Tage bis ----
    [rx('^wie ?viele? tage (?:sind es )?(?:noch )?bis (?:zu[mr]? )?(.+)$'), (m) => { const d = daysUntil(m[1]); return d == null ? null : { reply: d === 0 ? T(`${cap(m[1])} ist heute!`, 'That is today!') : T(`Noch ${d} ${d === 1 ? 'Tag' : 'Tage'} bis ${cap(m[1])}.`, `${d} days to go.`) }; }],
    // ---- Zufall & Spaß ----
    [rx('^(?:erzähl(?:e)?|sag)(?: mir)? (?:einen|nen|noch einen) witz$|^witz$|^tell me a joke$'), () => ({ reply: JOKES[Math.floor(Math.random() * JOKES.length)] })],
    [rx('^(?:wirf|werf(?:e)?) (?:eine )?münze$|^kopf oder zahl$|^flip a coin$'), () => ({ reply: Math.random() < 0.5 ? T('Kopf.', 'Heads.') : T('Zahl.', 'Tails.') })],
    [rx('^(?:würfel(?:e|n)?|wirf (?:einen )?würfel|roll (?:a )?die)$'), () => ({ reply: T(`Eine ${1 + Math.floor(Math.random() * 6)}.`, `You rolled a ${1 + Math.floor(Math.random() * 6)}.`) })],
    [rx('^(?:nenn(?:e)? mir |gib mir )?(?:eine )?zufallszahl(?: (?:zwischen|von) (\\d+) (?:und|bis) (\\d+))?$'), (m) => { const a = +(m[1] || 1), b = +(m[2] || 100), lo = Math.min(a, b), hi = Math.max(a, b); return { reply: `${lo + Math.floor(Math.random() * (hi - lo + 1))}.` }; }],
    // ---- Einkaufsliste ----
    [rx('^(?:setz(?:e)?|schreib(?:e)?|pack(?:e)?|füg(?:e)?|tu|leg(?:e)?)(?: mir)? (.+?) (?:auf|zu|zur) (?:die |meine |der |meiner )?einkaufsliste(?: hinzu| drauf)?$'), (m) => shopAdd(m[1])],
    [rx('^(?:einkaufsliste|einkaufen)\\s*[:,]?\\s+(.+)$'), (m) => shopAdd(m[1])],
    [rx('^(?:was steht auf (?:der|meiner) einkaufsliste|(?:zeig(?:e)?|lies)(?: mir)? (?:die |meine )?einkaufsliste(?: vor)?|einkaufsliste)$'), () => shopList()],
    [rx('^(?:lösch(?:e)?|leere?|räum(?:e)?)(?: die| meine)? einkaufsliste(?: leer| auf)?$|^einkaufsliste (?:leeren|löschen)$'), () => shopClear()],
    // ---- Web-Suche ----
    [rx('^(?:google(?: mal)?|such(?:e)?(?: mal)? (?:im internet|online|bei google|im netz) nach|google nach|search (?:the web |google )?for)\\s+(.+)$'), (m) => { const q = clean(m[1]).replace(/^nach\s+/i, ''); return { action: 'web', url: 'https://www.google.com/search?q=' + encodeURIComponent(q), reply: T(`Ich suche nach ${q}.`, `Searching for ${q}.`) }; }],
    [rx('^(?:such(?:e)?|schau)(?: mal)? (?:auf|in der) wikipedia (?:nach )?(.+)$|^wikipedia (.+)$'), (m) => { const q = clean(m[1] || m[2]); return { action: 'web', url: 'https://de.wikipedia.org/wiki/Spezial:Suche?search=' + encodeURIComponent(q), reply: `Ich schaue auf Wikipedia nach ${q}.` }; }],
    // ---- Jarvis selbst einstellen ----
    [rx('^(?:wiederhole?(?: das)?|was hast du gesagt|sag das nochmal|noch ?mal|repeat(?: that)?)$'), () => ({ action: 'repeat', reply: '' })],
    [rx('^(?:sprich|rede) (schneller|langsamer|normal)$|^(?:speak|talk) (faster|slower)$'), (m) => ({ action: 'rate', dir: /schneller|faster/.test(m[0]) ? 1 : /langsamer|slower/.test(m[0]) ? -1 : 0, reply: '' })],
    [rx('^(?:(?:wechsle|änder(?:e)?|stell(?:e)?|setz(?:e)?)(?: die)? (?:farbe|farben|farbpalette|design)(?: auf| zu)?|farbe|design) (blau|gold|rot|grün|gruen|matrix|lila|neon|weiß|weiss|eis|türkis|tuerkis)$'), (m) => ({ action: 'theme', theme: m[1], reply: '' })],
    [rx('^(?:(?:wechsle|änder(?:e)?|zeig(?:e)?|nimm)(?: das)? gesicht(?: auf| zu)?|gesicht) (kreis|ring|punkte?|punktgesicht|hologramm|holo|kopf|punkte-?kopf|gitter)$'), (m) => ({ action: 'avatar', avatar: m[1], reply: '' })],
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
    [rx('^(?:lies|lese)(?: mir)?(?: (?:die|meine))? (?:letzte|neueste) notiz(?: vor)?$|^read (?:my )?(?:last|latest) note$'), () => { const n = MJ.Notes.latest(); return { reply: n ? T('Deine letzte Notiz: ', 'Your last note: ') + MJ.Notes.speakable(n.text) : T('Du hast noch keine Notizen.', 'You have no notes yet.') }; }],
    [rx('^(?:lies|lese)(?: mir)?(?: die)? notiz (?:über |zu |mit |zum thema )?(.+?)(?: vor)?$'), (m) => { const n = MJ.Notes.find(m[1]); return { reply: n ? MJ.Notes.speakable(n.text) : T(`Ich finde keine Notiz zu ${clean(m[1])}.`, 'Note not found.') }; }],
    [rx('^(?:(?:mach|erstell|leg)(?:e)?(?: mir)? (?:eine )?(?:neue )?checkliste|neue checkliste|checkliste)(?: (?:für|namens|zu|mit dem namen))? (.+?)(?:\\s*[:,]\\s*|\\s+mit\\s+)(.+)$'), (m) => { const items = m[2].split(/\s*(?:,|\bund\b)\s*/i).map((x) => cap(clean(x))).filter(Boolean); MJ.Notes.create(`# ${cap(clean(m[1]))}\n` + items.map((x) => `- [ ] ${x}`).join('\n')); return { reply: T(`Checkliste ${cap(clean(m[1]))} mit ${items.length} Punkten angelegt.`, 'Checklist created.') }; }],
    [rx('^(?:hefte|pinne)(?: die)?(?: (letzte|neueste))? notiz(?: (?:über |zu )?(.+?))? an$'), (m) => { const n = m[2] ? MJ.Notes.find(m[2]) : MJ.Notes.latest(); if (!n) return { reply: T('Ich finde die Notiz nicht.', 'Note not found.') }; MJ.Notes.set(n.id, { pinned: true }); return { reply: T('Notiz angeheftet.', 'Note pinned.') }; }],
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

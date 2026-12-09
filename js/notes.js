/* Mars Jarvis – Notizsystem: erstellen, bearbeiten, löschen, suchen,
   anheften, Farben, Checklisten (- [ ] / - [x]), #Tags, einfache Formatierung */
(function () {
  const MJ = (window.MJ = window.MJ || {});
  const M = () => MJ.Memory;
  const { norm, bestMatch, esc } = MJ.util;

  const COLORS = { '': 'Keine', blue: 'Blau', green: 'Grün', yellow: 'Gelb', red: 'Rot', purple: 'Lila', orange: 'Orange' };
  const list = () => M().get().notes.slice().sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || (b.created || 0) - (a.created || 0));

  function create(text, extra) {
    const t = String(text || '').trim();
    if (!t) return null;
    return M().addMemory('notes', { text: t, ...(extra || {}) }, { atStart: true });
  }
  const edit = (id, text) => { const t = String(text || '').trim(); return t ? M().editMemory('notes', id, { text: t }) : null; };
  const set = (id, patch) => M().editMemory('notes', id, patch);
  const remove = (id) => M().deleteMemory('notes', id);
  const get = (id) => M().get().notes.find((n) => n.id === id);
  const togglePin = (id) => { const n = get(id); return n ? set(id, { pinned: !n.pinned }) : null; };

  /* Checkliste: Zeile i umschalten */
  function toggleCheck(id, line) {
    const n = get(id); if (!n) return;
    const ls = n.text.split('\n');
    if (ls[line] == null) return;
    ls[line] = /^\s*[-*] \[[xX]\]/.test(ls[line]) ? ls[line].replace(/\[[xX]\]/, '[ ]') : ls[line].replace(/\[ \]/, '[x]');
    set(id, { text: ls.join('\n') });
  }
  const tagsOf = (t) => Array.from(new Set((String(t).match(/(^|\s)#([\p{L}\p{N}_-]{2,30})/gu) || []).map((x) => x.trim().slice(1).toLowerCase())));
  const allTags = () => { const c = {}; list().forEach((n) => tagsOf(n.text).forEach((t) => (c[t] = (c[t] || 0) + 1))); return Object.entries(c).sort((a, b) => b[1] - a[1]).map(([t]) => t); };
  const progress = (t) => { const all = (t.match(/^\s*[-*] \[[ xX]\]/gm) || []).length, done = (t.match(/^\s*[-*] \[[xX]\]/gm) || []).length; return all ? { all, done } : null; };

  /* Darstellung: sicher (erst escapen), dann kleine Formatierung */
  function inline(s) {
    return s.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/(^|[^*])\*(?!\s)(.+?)\*(?!\*)/g, '$1<i>$2</i>').replace(/~~(.+?)~~/g, '<s>$1</s>')
      .replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" target="_blank" rel="noopener">$1</a>')
      .replace(/(^|\s)#([\p{L}\p{N}_-]{2,30})/gu, '$1<span class="tag" data-tag="$2">#$2</span>');
  }
  function render(text, q) {
    const words = norm(q || '').split(' ').filter(Boolean);
    const hl = (h) => (words.length ? words.reduce((acc, w) => acc.replace(new RegExp(`(${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})(?![^<]*>)`, 'gi'), '<mark>$1</mark>'), h) : h);
    return String(text).split('\n').map((ln, i) => {
      const e = esc(ln);
      let m;
      if ((m = e.match(/^\s*[-*] \[([ xX])\] ?(.*)$/))) { const on = m[1] !== ' '; return `<label class="chk${on ? ' on' : ''}" data-line="${i}"><input type="checkbox" ${on ? 'checked' : ''} data-line="${i}"><span>${hl(inline(m[2]))}</span></label>`; }
      if ((m = e.match(/^#{1,3} (.+)$/))) return `<div class="nh">${hl(inline(m[1]))}</div>`;
      if ((m = e.match(/^\s*[-*•] (.+)$/))) return `<div class="nli">${hl(inline(m[1]))}</div>`;
      return e.trim() ? `<div>${hl(inline(e))}</div>` : '<div class="gap"></div>';
    }).join('');
  }
  /* Klartext zum Vorlesen */
  const speakable = (t) => String(t).replace(/^\s*[-*] \[[xX]\] ?(.*)$/gm, '$1, erledigt.').replace(/^\s*[-*] \[ \] ?(.*)$/gm, '$1.').replace(/^#{1,3} /gm, '').replace(/[*_~#]/g, '').replace(/\n+/g, ' ');

  function search(q, tag, onlyPinned, color) {
    const words = norm(q || '').split(' ').filter(Boolean);
    return list().filter((n) => {
      if (onlyPinned && !n.pinned) return false;
      if (color && (n.color || '') !== color) return false;
      if (tag && !tagsOf(n.text).includes(tag)) return false;
      const t = norm(n.text); return words.every((w) => t.includes(w));
    });
  }

  const latest = () => M().get().notes.slice().sort((a, b) => (b.created || 0) - (a.created || 0))[0] || null;
  const find = (q) => bestMatch(list(), q, (n) => n.text);

  MJ.Notes = { list, create, edit, set, remove, get, togglePin, toggleCheck, tagsOf, allTags, progress, render, speakable, search, latest, find, COLORS };
})();

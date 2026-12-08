/* Mars Jarvis – Notizsystem: erstellen, bearbeiten, löschen, suchen */
(function () {
  const MJ = (window.MJ = window.MJ || {});
  const M = () => MJ.Memory;
  const { norm, bestMatch } = MJ.util;

  const list = () => M().get().notes.slice().sort((a, b) => (b.created || 0) - (a.created || 0));

  function create(text) {
    const t = String(text || '').trim();
    if (!t) return null;
    return M().addMemory('notes', { text: t }, { atStart: true });
  }
  const edit = (id, text) => { const t = String(text || '').trim(); return t ? M().editMemory('notes', id, { text: t }) : null; };
  const remove = (id) => M().deleteMemory('notes', id);

  function search(q) {
    const words = norm(q).split(' ').filter(Boolean);
    if (!words.length) return list();
    return list().filter((n) => { const t = norm(n.text); return words.every((w) => t.includes(w)); });
  }

  const latest = () => list()[0] || null;
  const find = (q) => bestMatch(list(), q, (n) => n.text);

  MJ.Notes = { list, create, edit, remove, search, latest, find };
})();

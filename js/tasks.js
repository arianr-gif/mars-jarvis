/* Mars Jarvis – Aufgabensystem: hinzufügen, erledigen, löschen, Priorität */
(function () {
  const MJ = (window.MJ = window.MJ || {});
  const M = () => MJ.Memory;
  const { bestMatch } = MJ.util;
  const RANK = { high: 0, medium: 1, low: 2 };
  const LABEL = { high: 'Hoch', medium: 'Mittel', low: 'Niedrig' };

  const all = () => M().get().tasks;
  function sorted(filter = 'all') {
    let t = all().slice();
    if (filter === 'open') t = t.filter((x) => !x.done);
    if (filter === 'done') t = t.filter((x) => x.done);
    return t.sort((a, b) => (a.done - b.done) || (RANK[a.priority] ?? 1) - (RANK[b.priority] ?? 1) || (b.created || 0) - (a.created || 0));
  }
  const open = () => sorted('open');

  function add(title, priority = 'medium') {
    const t = String(title || '').trim();
    if (!t) return null;
    return M().addMemory('tasks', { title: t, priority: RANK[priority] !== undefined ? priority : 'medium', done: false, completed: null });
  }
  const complete = (id, done = true) => M().editMemory('tasks', id, { done, completed: done ? Date.now() : null });
  const remove = (id) => M().deleteMemory('tasks', id);
  const setPriority = (id, p) => (RANK[p] !== undefined ? M().editMemory('tasks', id, { priority: p }) : null);

  /* Findet eine Aufgabe per Nummer („Aufgabe 2“) oder unscharfem Titel */
  function find(q, { onlyOpen = false } = {}) {
    const pool = onlyOpen ? open() : sorted('all');
    const n = parseInt(q, 10);
    if (String(n) === String(q).trim() && n >= 1 && n <= open().length) return open()[n - 1];
    return bestMatch(pool, q, (t) => t.title);
  }

  MJ.Tasks = { all, sorted, open, add, complete, remove, setPriority, find, LABEL, RANK };
})();

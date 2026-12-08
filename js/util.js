/* Mars Jarvis – Hilfsfunktionen (DOM, Escaping, Zeit, Toasts, Dialog) */
(function () {
  const MJ = (window.MJ = window.MJ || {});
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

  const ls = {
    get(k, d = null) { try { const v = localStorage.getItem(k); return v === null ? d : v; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} },
    del(k) { try { localStorage.removeItem(k); } catch (e) {} }
  };

  function ago(ts) {
    if (!ts) return '';
    const s = Math.round((Date.now() - ts) / 1000);
    if (s < 45) return 'gerade eben';
    if (s < 3600) return `vor ${Math.round(s / 60)} Min.`;
    if (s < 86400) return `vor ${Math.round(s / 3600)} Std.`;
    if (s < 86400 * 7) { const d = Math.round(s / 86400); return d === 1 ? 'gestern' : `vor ${d} Tagen`; }
    return new Date(ts).toLocaleDateString('de-DE', { day: 'numeric', month: 'short', year: 'numeric' });
  }
  const fmtTime = (ts) => new Date(ts).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });

  function highlight(text, q) {
    const safe = esc(text);
    if (!q) return safe;
    const words = q.trim().split(/\s+/).filter(Boolean).map((w) => esc(w).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    if (!words.length) return safe;
    return safe.replace(new RegExp(`(${words.join('|')})`, 'gi'), '<mark>$1</mark>');
  }

  /* Toast mit optionaler Aktion (z. B. „Rückgängig“) */
  function toast(msg, opt = {}) {
    const box = $('#toasts');
    if (!box) return;
    Array.from(box.children).forEach((c) => { if (c.firstChild && c.firstChild.textContent === msg) c.remove(); });
    const el = document.createElement('div');
    el.className = 'toast ' + (opt.type || '');
    const span = document.createElement('span');
    span.textContent = msg;
    el.appendChild(span);
    if (opt.action) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = opt.action.label;
      b.onclick = () => { opt.action.fn(); el.remove(); };
      el.appendChild(b);
    }
    box.appendChild(el);
    while (box.children.length > 3) box.firstChild.remove();
    setTimeout(() => el.remove(), opt.ms || (opt.action ? 7000 : 3800));
  }

  /* Einfacher Dialog: gibt Promise mit Wert des Feldes zurück (oder null) */
  function modal({ title, value = '', okLabel = 'Speichern', multiline = true, message = '' }) {
    return new Promise((resolve) => {
      const m = $('#modal');
      $('#modalTitle').textContent = title;
      const body = $('#modalBody');
      body.innerHTML = '';
      let field = null;
      if (message) { const p = document.createElement('p'); p.className = 'dim'; p.textContent = message; body.appendChild(p); }
      if (value !== null) {
        field = document.createElement(multiline ? 'textarea' : 'input');
        if (!multiline) field.type = 'text';
        field.value = value;
        body.appendChild(field);
      }
      $('#modalOk').textContent = okLabel;
      m.hidden = false;
      setTimeout(() => field && field.focus(), 50);
      const done = (v) => { m.hidden = true; $('#modalOk').onclick = $('#modalCancel').onclick = null; m.onclick = null; resolve(v); };
      $('#modalOk').onclick = () => done(field ? field.value : true);
      $('#modalCancel').onclick = () => done(null);
      m.onclick = (e) => { if (e.target === m) done(null); };
    });
  }

  /* Text normalisieren für Vergleiche (Umlaute bleiben erhalten) */
  const norm = (s) => String(s || '').toLowerCase().normalize('NFKC').replace(/[„“”"'’.,!?;:()\-–]+/g, ' ').replace(/\s+/g, ' ').trim();

  /* Unscharfe Suche: bester Treffer anhand Wortüberlappung */
  function bestMatch(items, query, getText) {
    const q = norm(query);
    if (!q) return null;
    const qWords = q.split(' ').filter((w) => w.length > 1);
    let best = null, bestScore = 0;
    for (const it of items) {
      const t = norm(getText(it));
      let score = 0;
      if (t === q) score = 100;
      else if (t.includes(q)) score = 60 + q.length / Math.max(t.length, 1) * 20;
      else {
        const tw = t.split(' ');
        let hit = 0;
        for (const w of qWords) if (tw.some((x) => x.startsWith(w) || w.startsWith(x) && x.length > 2)) hit++;
        score = qWords.length ? (hit / qWords.length) * 50 : 0;
      }
      if (score > bestScore) { bestScore = score; best = it; }
    }
    return bestScore >= 25 ? best : null;
  }

  MJ.util = { $, $$, esc, uid, ls, ago, fmtTime, highlight, toast, modal, norm, bestMatch };
})();

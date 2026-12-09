/* Mars Jarvis – Kalender: iCloud/ICS-Kalender lesen (über den PC-Helfer, wegen Browser-Sperren)
   plus Google Kalender, zusammengeführt. Letzter Stand wird im Gedächtnis gemerkt (auch fürs iPad). */
(function () {
  const MJ = (window.MJ = window.MJ || {});
  const S = () => MJ.Memory.settings();

  /* ---------- ICS lesen ---------- */
  function parseDate(v, params) {
    if (!v) return null;
    const m = v.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?$/);
    if (!m) return null;
    if (!m[4]) return { d: new Date(+m[1], +m[2] - 1, +m[3]), allDay: true };
    if (m[7]) return { d: new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6])), allDay: false };
    return { d: new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]), allDay: false };   // TZID: als Ortszeit
  }
  function parse(text) {
    const lines = String(text).replace(/\r\n[ \t]/g, '').replace(/\n[ \t]/g, '').split(/\r?\n/);
    const evs = []; let cur = null;
    for (const ln of lines) {
      if (ln === 'BEGIN:VEVENT') { cur = { ex: [] }; continue; }
      if (ln === 'END:VEVENT') { if (cur && cur.start) evs.push(cur); cur = null; continue; }
      if (!cur) continue;
      const i = ln.indexOf(':'); if (i < 0) continue;
      const head = ln.slice(0, i), val = ln.slice(i + 1), [name, ...ps] = head.split(';');
      const params = Object.fromEntries(ps.map((p) => p.split('=')));
      const un = (s) => s.replace(/\\n/gi, ' ').replace(/\\([,;\\])/g, '$1');
      if (name === 'DTSTART') { const p = parseDate(val, params); if (p) { cur.start = p.d; cur.allDay = p.allDay; } }
      else if (name === 'DTEND') { const p = parseDate(val, params); if (p) cur.end = p.d; }
      else if (name === 'DURATION') { const m = val.match(/P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?)?/); if (m) cur.dur = (((+m[1] || 0) * 7 + (+m[2] || 0)) * 86400 + (+m[3] || 0) * 3600 + (+m[4] || 0) * 60) * 1000; }
      else if (name === 'SUMMARY') cur.title = un(val);
      else if (name === 'LOCATION') cur.where = un(val);
      else if (name === 'RRULE') cur.rrule = Object.fromEntries(val.split(';').map((p) => p.split('=')));
      else if (name === 'EXDATE') val.split(',').forEach((x) => { const p = parseDate(x, params); if (p) cur.ex.push(p.d.getTime()); });
      else if (name === 'RECURRENCE-ID') cur.recId = true;
      else if (name === 'STATUS' && val === 'CANCELLED') cur.cancelled = true;
    }
    return evs.filter((e) => !e.cancelled);
  }
  const DAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
  function occurrences(evs, from, to) {
    const out = [];
    for (const e of evs) {
      const dur = e.end ? e.end - e.start : e.dur || (e.allDay ? 86400000 : 3600000);
      const push = (d) => { if (d < to && d.getTime() + dur > from.getTime() && !e.ex.includes(d.getTime())) out.push({ title: e.title || '(ohne Titel)', start: new Date(d), end: new Date(d.getTime() + dur), allDay: e.allDay, where: e.where || '', src: 'apple' }); };
      if (!e.rrule || e.recId) { push(e.start); continue; }
      const r = e.rrule, iv = Math.max(1, +r.INTERVAL || 1), until = r.UNTIL ? (parseDate(r.UNTIL) || {}).d : null, count = +r.COUNT || 0;
      const byday = r.BYDAY ? r.BYDAY.split(',') : null;
      let n = 0, guard = 0, d = new Date(e.start);
      const stop = (x) => (until && x > until) || (count && n >= count) || x >= to || guard++ > 2000;
      if (r.FREQ === 'WEEKLY' && byday) {
        const wk = new Date(d); wk.setDate(wk.getDate() - wk.getDay());       // Wochenanfang (So)
        for (;;) {
          for (let k = 0; k < 7; k++) {
            const x = new Date(wk); x.setDate(wk.getDate() + k); x.setHours(e.start.getHours(), e.start.getMinutes(), e.start.getSeconds(), 0);
            if (x < e.start || !byday.includes(DAYS[x.getDay()])) continue;
            if (stop(x)) { k = 99; break; }
            n++; push(x);
          }
          if (stop(wk) || (until && wk > until) || (count && n >= count)) break;
          wk.setDate(wk.getDate() + 7 * iv); if (wk >= to) break;
        }
        continue;
      }
      while (!stop(d)) {
        if (r.FREQ === 'MONTHLY' && byday && /^-?\d/.test(byday[0])) {           // z. B. 2MO = zweiter Montag
          const m = byday[0].match(/^(-?\d)(\w\w)$/), want = DAYS.indexOf(m[2]), nth = +m[1];
          const first = new Date(d.getFullYear(), d.getMonth(), 1, e.start.getHours(), e.start.getMinutes());
          let x;
          if (nth > 0) { x = new Date(first); x.setDate(1 + ((want - first.getDay() + 7) % 7) + (nth - 1) * 7); }
          else { x = new Date(d.getFullYear(), d.getMonth() + 1, 0, e.start.getHours(), e.start.getMinutes()); x.setDate(x.getDate() - ((x.getDay() - want + 7) % 7)); }
          if (x >= e.start && x.getMonth() === first.getMonth()) { n++; push(x); }
        } else { n++; push(d); }
        if (r.FREQ === 'DAILY') d.setDate(d.getDate() + iv);
        else if (r.FREQ === 'WEEKLY') d.setDate(d.getDate() + 7 * iv);
        else if (r.FREQ === 'MONTHLY') d.setMonth(d.getMonth() + iv);
        else if (r.FREQ === 'YEARLY') d.setFullYear(d.getFullYear() + iv);
        else break;
      }
    }
    return out;
  }

  /* ---------- Zusammenführen ---------- */
  const urls = () => (MJ.Memory.vault().ics || '').split(/\s+/).filter(Boolean);
  async function load(days = 14) {
    const from = new Date(); from.setHours(0, 0, 0, 0);
    const to = new Date(from.getTime() + days * 86400000);
    let all = [], errs = [], fresh = false;
    if (urls().length && MJ.Helper.configured()) {
      for (const u of urls()) {
        try { const t = await MJ.Helper.ics(u); all = all.concat(occurrences(parse(t), from, to)); fresh = true; }
        catch (e) { errs.push(e.message); }
      }
    }
    if (MJ.Google && MJ.Google.ready('cal')) { try { all = all.concat(await MJ.Google.events(from, to)); fresh = true; } catch (e) { errs.push(e.message); } }
    all.sort((a, b) => a.start - b.start);
    if (fresh) MJ.Memory.editMemory('settings', null, { calCache: { at: Date.now(), items: all.slice(0, 80).map((e) => ({ ...e, start: +e.start, end: +e.end })) } });
    else {
      const c = S().calCache;
      if (c && c.items) all = c.items.map((e) => ({ ...e, start: new Date(e.start), end: new Date(e.end) })).filter((e) => e.end > from);
    }
    return { items: all, errs, fresh, configured: urls().length > 0 || (MJ.Google && MJ.Google.ready('cal')) };
  }
  const sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  const fmt = (e) => (e.allDay ? 'ganztägig' : e.start.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }));

  MJ.Cal = { parse, occurrences, load, sameDay, fmt, urls };
})();

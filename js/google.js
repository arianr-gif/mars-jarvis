/* Mars Jarvis – Gmail (nur lesen) und Google Kalender über die Google-APIs.
   Braucht die Zusatzrechte (Einstellungen → Konto & Daten → „Gmail & Kalender verbinden“). */
(function () {
  const MJ = (window.MJ = window.MJ || {});
  const A = () => MJ.Auth;

  async function api(url, opt = {}) {
    const t = A().getToken();
    const r = await fetch(url, { ...opt, headers: { Authorization: 'Bearer ' + t, ...(opt.body ? { 'Content-Type': 'application/json' } : {}), ...(opt.headers || {}) } });
    if (r.status === 401) { A().invalidate(); throw new Error('Google-Sitzung abgelaufen – bitte neu anmelden.'); }
    if (r.status === 403) { const j = await r.json().catch(() => ({})); const m = (j.error && j.error.message) || ''; throw new Error(/has not been used|is disabled|not been enabled/i.test(m) ? 'Die Gmail- bzw. Kalender-API ist in deinem Google-Cloud-Projekt noch nicht aktiviert.' : 'Google erlaubt das noch nicht. Verbinde Gmail & Kalender in den Einstellungen.'); }
    if (!r.ok) throw new Error('Google meldet einen Fehler (' + r.status + ').');
    return r.status === 204 ? {} : r.json();
  }
  const ready = (what) => A().valid() && A().has(what === 'mail' ? 'gmail' : 'calendar');

  /* ---------- Gmail ---------- */
  async function unread(max = 5) {
    const l = await api(`https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=${max}&q=${encodeURIComponent('is:unread in:inbox')}`);
    const ids = (l.messages || []).map((m) => m.id);
    const msgs = await Promise.all(ids.map((id) => api(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${id}?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Date`)));
    const H = (m, n) => ((m.payload && m.payload.headers) || []).find((h) => h.name === n)?.value || '';
    return { total: l.resultSizeEstimate || ids.length, items: msgs.map((m) => ({ id: m.id, from: H(m, 'From').replace(/<.*?>/, '').replace(/"/g, '').trim() || H(m, 'From'), subject: H(m, 'Subject') || '(ohne Betreff)', snippet: (m.snippet || '').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&'), date: Number(m.internalDate) || 0 })) };
  }

  /* ---------- Kalender ---------- */
  async function events(from, to) {
    const q = new URLSearchParams({ timeMin: from.toISOString(), timeMax: to.toISOString(), singleEvents: 'true', orderBy: 'startTime', maxResults: '50' });
    const j = await api('https://www.googleapis.com/calendar/v3/calendars/primary/events?' + q);
    return (j.items || []).map((e) => {
      const allDay = !!(e.start && e.start.date);
      return { title: e.summary || '(ohne Titel)', start: new Date(allDay ? e.start.date + 'T00:00:00' : e.start.dateTime), end: new Date(allDay ? e.end.date + 'T00:00:00' : e.end.dateTime), allDay, where: e.location || '', src: 'google' };
    });
  }
  async function addEvent(title, start, minutes = 60, allDay = false) {
    const pad = (n) => String(n).padStart(2, '0'), day = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Berlin';
    const end = new Date(start.getTime() + minutes * 60000);
    const body = allDay ? { summary: title, start: { date: day(start) }, end: { date: day(new Date(start.getTime() + 86400000)) } } : { summary: title, start: { dateTime: start.toISOString(), timeZone: tz }, end: { dateTime: end.toISOString(), timeZone: tz } };
    return api('https://www.googleapis.com/calendar/v3/calendars/primary/events', { method: 'POST', body: JSON.stringify(body) });
  }

  MJ.Google = { ready, unread, events, addEvent };
})();

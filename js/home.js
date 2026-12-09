/* Mars Jarvis – frei gestaltbare Startseite: Widgets in drei Spalten, verschieben, ein-/ausblenden,
   Gesicht-Position und Hintergrund. Layout liegt in den Einstellungen (synchronisiert über Drive). */
(function () {
  const MJ = (window.MJ = window.MJ || {});
  const { $, $$, esc, toast } = MJ.util;
  const S = () => MJ.Memory.settings();
  const setS = (p) => MJ.Memory.editMemory('settings', null, p);

  const DEFAULT = { L: ['clock', 'timers', 'tasks', 'notes'], C: ['cmd'], R: ['weather', 'calendar', 'mail', 'stats', 'log'], face: 'center', bg: 'grid', bgUrl: '' };
  const layout = () => { const l = S().home; if (!l || !Array.isArray(l.L)) return JSON.parse(JSON.stringify(DEFAULT)); return { ...JSON.parse(JSON.stringify(DEFAULT)), ...JSON.parse(JSON.stringify(l)) }; };
  const save = (l) => setS({ home: l });
  const ALL = () => $$('#widgetStore [data-widget], .hcol [data-widget]').map((w) => w.dataset.widget);
  const node = (id) => document.querySelector(`[data-widget="${id}"]`);
  let editing = false;

  function apply() {
    const l = layout(), placed = new Set();
    const st = $('#stage'); if (!st) return;
    st.dataset.face = l.face || 'center';
    ['L', 'C', 'R'].forEach((c) => {
      const col = $('#col' + c);
      (l[c] || []).forEach((id) => { const n = node(id); if (n && !placed.has(id)) { col.appendChild(n); placed.add(id); } });
    });
    $$('[data-widget]').forEach((n) => { if (!placed.has(n.dataset.widget)) $('#widgetStore').appendChild(n); });
    document.body.dataset.bg = l.bg || 'grid';
    document.documentElement.style.setProperty('--bg-img', l.bg === 'image' && l.bgUrl ? `url("${String(l.bgUrl).replace(/"/g, '')}")` : 'none');
    if (editing) decorate();
    fillBar();
    refreshTimersVisibility();
  }
  function refreshTimersVisibility() {
    const n = node('timers'); if (!n) return;
    const has = MJ.Tools && MJ.Tools.list().length > 0;
    n.classList.toggle('auto-hide', !has && !editing);
  }

  /* ---------- Bearbeiten ---------- */
  function decorate() {
    $$('.hcol [data-widget]').forEach((w) => {
      if (w.querySelector(':scope > .wtools')) return;
      const t = document.createElement('div'); t.className = 'wtools';
      t.innerHTML = `<span>${esc(w.dataset.name || w.dataset.widget)}</span><button data-m="left" title="Nach links">◀</button><button data-m="up" title="Nach oben">▲</button><button data-m="down" title="Nach unten">▼</button><button data-m="right" title="Nach rechts">▶</button><button data-m="hide" title="Ausblenden">✕</button>`;
      w.prepend(t);
    });
  }
  function undecorate() { $$('.wtools').forEach((t) => t.remove()); }
  function move(id, how) {
    const l = layout(); const cols = ['L', 'C', 'R'];
    let c = cols.find((k) => l[k].includes(id)); if (!c) return;
    const arr = l[c], i = arr.indexOf(id);
    if (how === 'up' && i > 0) [arr[i - 1], arr[i]] = [arr[i], arr[i - 1]];
    else if (how === 'down' && i < arr.length - 1) [arr[i + 1], arr[i]] = [arr[i], arr[i + 1]];
    else if (how === 'left' || how === 'right') { const ni = cols.indexOf(c) + (how === 'left' ? -1 : 1); if (ni >= 0 && ni < 3) { arr.splice(i, 1); l[cols[ni]].push(id); } }
    else if (how === 'hide') arr.splice(i, 1);
    save(l); apply();
  }
  function fillBar() {
    const l = layout(), used = new Set([...l.L, ...l.C, ...l.R]);
    const opts = $$('[data-widget]').filter((n) => !used.has(n.dataset.widget)).map((n) => `<option value="${esc(n.dataset.widget)}">${esc(n.dataset.name || n.dataset.widget)}</option>`).join('');
    $('#wAdd').innerHTML = '<option value="">– wählen –</option>' + opts;
    $('#hFace').value = l.face || 'center'; $('#hBg').value = l.bg || 'grid';
    $('#hBgUrl').hidden = l.bg !== 'image'; $('#hBgUrl').value = l.bgUrl || '';
  }
  function setEditing(on) {
    editing = on;
    document.body.classList.toggle('home-edit', on);
    $('#homeBar').hidden = !on;
    if (on) decorate(); else undecorate();
    refreshTimersVisibility();
  }

  function wire() {
    $('#homeEdit').addEventListener('click', () => setEditing(!editing));
    $('#hDone').addEventListener('click', () => { setEditing(false); toast('Startseite gespeichert.', { type: 'ok' }); });
    $('#hReset').addEventListener('click', () => { save(JSON.parse(JSON.stringify(DEFAULT))); apply(); });
    $('#wAdd').addEventListener('change', (e) => { const id = e.target.value; if (!id) return; const l = layout(); (l.R.length <= l.L.length ? l.R : l.L).push(id); save(l); apply(); });
    $('#hFace').addEventListener('change', (e) => { const l = layout(); l.face = e.target.value; save(l); apply(); });
    $('#hBg').addEventListener('change', (e) => { const l = layout(); l.bg = e.target.value; save(l); apply(); });
    $('#hBgUrl').addEventListener('change', (e) => { const l = layout(); l.bgUrl = e.target.value.trim(); save(l); apply(); });
    $('#stage').addEventListener('click', (e) => { const b = e.target.closest('.wtools [data-m]'); if (!b) return; e.preventDefault(); move(b.closest('[data-widget]').dataset.widget, b.dataset.m); });
    MJ.Memory.on(() => { if (!editing) apply(); });
    if (MJ.Tools) MJ.Tools.on(refreshTimersVisibility);
    apply();
  }

  /* ---------- Widget-Inhalte ---------- */
  async function weather() {
    const box = $('#wWeather'); if (!box || !document.body.contains(box) || box.closest('#widgetStore')) return;
    const city = S().weatherCity || 'Schweinfurt';
    $('#wWeatherCity').textContent = city;
    try {
      const g = await (await fetch('https://geocoding-api.open-meteo.com/v1/search?count=1&language=de&name=' + encodeURIComponent(city))).json();
      const p = g.results && g.results[0]; if (!p) throw 0;
      const q = new URLSearchParams({ latitude: p.latitude, longitude: p.longitude, timezone: 'auto', forecast_days: 4, current: 'temperature_2m,apparent_temperature,weather_code', daily: 'temperature_2m_max,temperature_2m_min,weather_code,precipitation_probability_max' });
      const j = await (await fetch('https://api.open-meteo.com/v1/forecast?' + q)).json();
      const ic = (c) => (c === 0 ? '☀️' : c <= 2 ? '🌤' : c === 3 ? '☁️' : c <= 48 ? '🌫' : c <= 67 || (c >= 80 && c <= 82) ? '🌧' : c <= 77 || c >= 85 && c <= 86 ? '🌨' : '⛈');
      const d = j.daily, days = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
      box.innerHTML = `<div class="wnow"><span class="wi">${ic(j.current.weather_code)}</span><b>${Math.round(j.current.temperature_2m)}°</b><span class="hint">gefühlt ${Math.round(j.current.apparent_temperature)}°</span></div>
        <div class="wdays">${d.time.slice(0, 4).map((t, i) => `<div><span>${i ? days[new Date(t).getDay()] : 'Heute'}</span><span class="wi">${ic(d.weather_code[i])}</span><b>${Math.round(d.temperature_2m_max[i])}°</b><small>${Math.round(d.temperature_2m_min[i])}° · ${d.precipitation_probability_max[i] || 0}%</small></div>`).join('')}</div>`;
    } catch (e) { box.innerHTML = '<span class="hint">Wetter gerade nicht erreichbar.</span>'; }
  }
  async function calendar() {
    const ul = $('#wCal'); if (!ul || ul.closest('#widgetStore')) return;
    try {
      const r = await MJ.Cal.load(7);
      if (!r.configured && !r.items.length) { ul.innerHTML = '<li class="empty">Noch kein Kalender verbunden. Tippe oben auf „Kalender“.</li>'; return; }
      const now = new Date(), items = r.items.filter((e) => e.end > now).slice(0, 6);
      const dl = (d) => (MJ.Cal.sameDay(d, now) ? 'Heute' : MJ.Cal.sameDay(d, new Date(now.getTime() + 86400000)) ? 'Morgen' : d.toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'numeric' }));
      ul.innerHTML = items.length ? items.map((e) => `<li><span class="txt"><b>${esc(e.title)}</b>${e.where ? ' · ' + esc(e.where) : ''}</span><time>${dl(e.start)} ${MJ.Cal.fmt(e)}</time></li>`).join('') : '<li class="empty">Keine Termine in den nächsten 7 Tagen.</li>';
    } catch (e) { ul.innerHTML = `<li class="empty">${esc(e.message)}</li>`; }
  }
  async function mail() {
    const ul = $('#wMail'); if (!ul || ul.closest('#widgetStore')) return;
    if (!MJ.Google.ready('mail')) { ul.innerHTML = '<li class="empty">Gmail ist nicht verbunden. Einstellungen → Konto & Daten → „Gmail & Kalender verbinden“.</li>'; $('#wMailCount').textContent = ''; return; }
    try {
      const r = await MJ.Google.unread(5);
      $('#wMailCount').textContent = r.total ? `${r.total} ungelesen` : '';
      ul.innerHTML = r.items.length ? r.items.map((m) => `<li><span class="txt"><b>${esc(m.from)}</b> · ${esc(m.subject)}</span><time>${esc(MJ.util.ago(m.date))}</time></li>`).join('') : '<li class="empty">Keine ungelesenen Mails. 🎉</li>';
    } catch (e) { ul.innerHTML = `<li class="empty">${esc(e.message)}</li>`; }
  }
  function shop() {
    const ul = $('#wShop'); if (!ul) return;
    const items = MJ.Tasks.open().filter((t) => String(t.title).startsWith('🛒 '));
    ul.innerHTML = items.length ? items.map((t) => `<li class="shopi" data-id="${esc(t.id)}"><label><input type="checkbox"> <span class="txt">${esc(t.title.slice(3))}</span></label></li>`).join('') : '<li class="empty">Leer.</li>';
  }
  function quick() {
    const box = $('#wQuick'); if (!box) return;
    const l = S().customCmds || [];
    box.innerHTML = l.length ? l.map((c) => `<button class="btn" data-run="${esc(c.trigger)}">${esc(c.trigger)}</button>`).join('') : '<span class="hint">Leg unter Einstellungen → Befehle & Werkzeuge eigene Befehle an – sie erscheinen hier als Knöpfe.</span>';
  }
  function bigclock() { const b = $('#bigClock'); if (b) b.textContent = new Date().toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }); }

  function refreshSlow() { weather(); calendar(); mail(); }
  function refreshFast() { shop(); quick(); bigclock(); }

  MJ.Home = { wire, apply, refreshSlow, refreshFast, setEditing, layout };
})();

/* Mars Jarvis – Werkzeuge: Timer/Wecker/Erinnerungen und Wetter
   Timer bleiben auch nach dem Neuladen erhalten (localStorage). Wetter von Open-Meteo (kostenlos, ohne Schlüssel). */
(function () {
  const MJ = (window.MJ = window.MJ || {});
  const KEY = 'mj.timers.v1';
  const S = () => MJ.Memory.settings();
  let timers = load(), ringing = null, ringTimer = null, actx = null;
  const L = new Set();

  function load() { try { return JSON.parse(localStorage.getItem(KEY) || '[]').filter((t) => t && t.end); } catch (e) { return []; } }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(timers)); } catch (e) {} L.forEach((f) => f(timers)); }
  const uid = () => Math.random().toString(36).slice(2, 9);

  function add(secs, label, kind) {
    const t = { id: uid(), end: Date.now() + secs * 1000, label: label || '', kind: kind || 'timer', secs };
    timers.push(t); timers.sort((a, b) => a.end - b.end); save();
    if ('Notification' in window && Notification.permission === 'default' && S().notify !== false) { try { Notification.requestPermission(); } catch (e) {} }
    return t;
  }
  function alarmAt(h, mi) {
    const d = new Date(); d.setHours(h, mi, 0, 0); if (d <= new Date()) d.setDate(d.getDate() + 1);
    const t = { id: uid(), end: d.getTime(), label: 'Wecker', kind: 'alarm' };
    timers.push(t); timers.sort((a, b) => a.end - b.end); save();
    return t;
  }
  function clear() { const n = timers.length; timers = []; save(); stopRing(); return n; }
  const list = () => timers.slice();

  function beep() {
    try {
      const A = window.AudioContext || window.webkitAudioContext; if (!A) return;
      actx = actx || new A();
      const now = actx.currentTime;
      [0, 0.18, 0.36].forEach((dt, i) => {
        const o = actx.createOscillator(), g = actx.createGain();
        o.type = 'sine'; o.frequency.value = i === 2 ? 1175 : 880;
        g.gain.setValueAtTime(0, now + dt); g.gain.linearRampToValueAtTime(0.25 * (S().alarmVol ?? 1), now + dt + 0.02); g.gain.exponentialRampToValueAtTime(0.001, now + dt + 0.16);
        o.connect(g).connect(actx.destination); o.start(now + dt); o.stop(now + dt + 0.18);
      });
    } catch (e) {}
  }
  function stopRing() { if (ringTimer) clearInterval(ringTimer); ringTimer = null; ringing = null; L.forEach((f) => f(timers)); }

  function fire(t) {
    ringing = t;
    const msg = t.kind === 'alarm' ? 'Guten Morgen! Dein Wecker klingelt.' : t.kind === 'remind' ? `Erinnerung: ${t.label || 'deine Erinnerung'}.` : `Dein Timer${t.label ? ' für ' + t.label : ''} ist abgelaufen.`;
    beep(); let n = 0; if (ringTimer) clearInterval(ringTimer);
    ringTimer = setInterval(() => { if (++n > 12) return stopRing(); beep(); }, 2500);
    if (MJ.Voice) MJ.Voice.speak(msg + ' Sag „stopp“, um ihn auszuschalten.', 'de');
    if (MJ.util) MJ.util.toast(msg, { type: 'ok', ms: 30000, action: { label: 'Aus', fn: stopRing } });
    if ('Notification' in window && Notification.permission === 'granted' && document.hidden) { try { new Notification('Jarvis', { body: msg, icon: 'icons/icon-192.png' }); } catch (e) {} }
  }
  setInterval(() => {
    const now = Date.now(), due = timers.filter((t) => t.end <= now);
    if (!due.length) { L.forEach((f) => f(timers)); return; }
    timers = timers.filter((t) => t.end > now); save();
    due.forEach(fire);
  }, 1000);

  /* ---------- Wetter ---------- */
  const WC = { 0: 'klar', 1: 'überwiegend klar', 2: 'teils bewölkt', 3: 'bedeckt', 45: 'neblig', 48: 'neblig mit Reif', 51: 'leichter Nieselregen', 53: 'Nieselregen', 55: 'starker Nieselregen', 56: 'gefrierender Niesel', 57: 'gefrierender Niesel', 61: 'leichter Regen', 63: 'Regen', 65: 'starker Regen', 66: 'gefrierender Regen', 67: 'gefrierender Regen', 71: 'leichter Schneefall', 73: 'Schneefall', 75: 'starker Schneefall', 77: 'Schneegriesel', 80: 'Regenschauer', 81: 'Regenschauer', 82: 'heftige Schauer', 85: 'Schneeschauer', 86: 'starke Schneeschauer', 95: 'Gewitter', 96: 'Gewitter mit Hagel', 99: 'Gewitter mit Hagel' };
  const geoCache = {};
  async function geo(city) {
    const k = city.toLowerCase(); if (geoCache[k]) return geoCache[k];
    const r = await fetch('https://geocoding-api.open-meteo.com/v1/search?count=1&language=de&name=' + encodeURIComponent(city));
    const j = await r.json(); const g = j.results && j.results[0];
    if (!g) throw new Error(`Ich finde keinen Ort namens ${city}.`);
    return (geoCache[k] = { lat: g.latitude, lon: g.longitude, name: g.name });
  }
  async function weather(city, day) {
    const g = await geo(city || S().weatherCity || 'Schweinfurt');
    const q = new URLSearchParams({ latitude: g.lat, longitude: g.lon, timezone: 'auto', forecast_days: 3, current: 'temperature_2m,apparent_temperature,weather_code,wind_speed_10m', daily: 'temperature_2m_max,temperature_2m_min,precipitation_probability_max,weather_code' });
    const j = await (await fetch('https://api.open-meteo.com/v1/forecast?' + q)).json();
    const i = day === 'morgen' ? 1 : day === 'übermorgen' ? 2 : 0, d = j.daily;
    const hi = Math.round(d.temperature_2m_max[i]), lo = Math.round(d.temperature_2m_min[i]), rain = d.precipitation_probability_max[i] || 0, desc = WC[d.weather_code[i]] || 'wechselhaft';
    let txt;
    if (i === 0) { const c = j.current; txt = `In ${g.name} sind es gerade ${Math.round(c.temperature_2m)} Grad, gefühlt ${Math.round(c.apparent_temperature)}. Heute ${desc}, zwischen ${lo} und ${hi} Grad, Regenrisiko ${rain} Prozent.`; }
    else txt = `${i === 1 ? 'Morgen' : 'Übermorgen'} in ${g.name}: ${desc}, zwischen ${lo} und ${hi} Grad, Regenrisiko ${rain} Prozent.`;
    const tips = [];
    if (lo <= 0) tips.push('es kann glatt werden'); if (hi <= 5) tips.push('zieh dich warm an'); if (rain >= 50) tips.push('nimm einen Regenschirm mit');
    if (tips.length) txt += ' Tipp: ' + tips.join(', ') + '.';
    return txt;
  }

  MJ.Tools = { add, alarmAt, clear, list, weather, stopRing, isRinging: () => !!ringing, on: (f) => L.add(f), fmt: (ms) => { const s = Math.max(0, Math.round(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0'); } };
})();

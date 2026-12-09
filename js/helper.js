/* Mars Jarvis – PC-Helfer-Anbindung
   Spricht mit dem kleinen Windows-Programm „Jarvis PC-Helfer“ auf DIESEM PC (127.0.0.1), das nur Einträge aus seiner
   apps.json öffnet. Der Schlüssel bleibt nur auf diesem Gerät (localStorage), wird nicht nach Google Drive synchronisiert. */
(function () {
  const MJ = (window.MJ = window.MJ || {});
  const { ls } = MJ.util;
  const KEY = 'mj.helper.v1';
  const cfg = () => { try { return JSON.parse(ls.get(KEY, '{}')) || {}; } catch (e) { return {}; } };
  const token = () => (cfg().token || MJ.Memory.vault().helper || '').trim();
  const base = () => `http://127.0.0.1:${cfg().port || 47800}`;
  const norm = (s) => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

  function setToken(t) { const c = cfg(); c.token = String(t || '').trim(); ls.set(KEY, JSON.stringify(c)); MJ.Memory.setVault('helper', c.token); }

  async function call(path, body, ms) {
    const ac = new AbortController();
    const to = setTimeout(() => ac.abort(), ms || 5000);
    try {
      const r = await fetch(base() + path, {
        method: body ? 'POST' : 'GET', signal: ac.signal,
        headers: { 'X-Jarvis-Token': token(), ...(body ? { 'Content-Type': 'application/json' } : {}) },
        body: body ? JSON.stringify(body) : undefined
      });
      if (r.status === 401 || r.status === 403) throw Object.assign(new Error('Der PC-Helfer lehnt den Schlüssel ab. Prüfe den Schlüssel in den Einstellungen.'), { auth: true });
      return await r.json();
    } catch (e) {
      if (e.auth) throw e;
      throw new Error('Der PC-Helfer ist nicht erreichbar. Läuft er auf diesem PC (START.bat)? Öffne Jarvis am PC in Edge oder Chrome, nicht am iPad.');
    } finally { clearTimeout(to); }
  }

  /* Bekannte Webseiten – Ersatz, wenn der PC-Helfer nicht läuft */
  const WEB = {
    youtube: ['YouTube', 'https://www.youtube.com'], google: ['Google', 'https://www.google.com'], gmail: ['Gmail', 'https://mail.google.com'],
    maps: ['Google Maps', 'https://maps.google.com'], karten: ['Google Maps', 'https://maps.google.com'], drive: ['Google Drive', 'https://drive.google.com'],
    wikipedia: ['Wikipedia', 'https://de.wikipedia.org'], netflix: ['Netflix', 'https://www.netflix.com'], twitch: ['Twitch', 'https://www.twitch.tv'],
    spotify: ['Spotify', 'https://open.spotify.com'], roblox: ['Roblox', 'https://www.roblox.com/home'], discord: ['Discord', 'https://discord.com/app'],
    github: ['GitHub', 'https://github.com'], whatsapp: ['WhatsApp', 'https://web.whatsapp.com'], amazon: ['Amazon', 'https://www.amazon.de'],
    ebay: ['eBay', 'https://www.ebay.de'], instagram: ['Instagram', 'https://www.instagram.com'], tiktok: ['TikTok', 'https://www.tiktok.com']
  };
  function webUrl(name) {
    const n = norm(name);
    if (WEB[n]) return { label: WEB[n][0], url: WEB[n][1] };
    const d = String(name || '').trim().toLowerCase().replace(/\s+/g, '');
    if (/^[a-z0-9-]+(\.[a-z0-9-]+)+(\/\S*)?$/.test(d)) return { label: d, url: 'https://' + d };
    return null;
  }

  MJ.Helper = {
    configured: () => !!token(), token,
    setToken, webUrl,
    ping: () => call('/ping'),
    apps: () => call('/apps'),
    open: (name) => call('/open', { name }, 15000),
    doAction: (action, args, ms) => call('/do', { action, ...(args || {}) }, ms),
    close: (name) => call('/close', { name }, 15000),
    ics: async (url) => { const r = await call('/ics', { url }, 20000); if (!r.ok) throw new Error(r.error === 'host' ? 'Diese Kalender-Adresse ist nicht erlaubt.' : 'Kalender konnte nicht geladen werden.'); return r.text; },
    isIOS: /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1),
    shortcutUrl: (name) => 'shortcuts://run-shortcut?name=' + encodeURIComponent(name)
  };
})();

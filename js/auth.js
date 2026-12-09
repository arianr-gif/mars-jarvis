/* Mars Jarvis – Google-Anmeldung (Google Identity Services, OAuth 2.0 Token-Client)
   Kein Backend: Der Browser bekommt ein Zugriffstoken (ca. 1 Std. gültig) für drive.file. */
(function () {
  const MJ = (window.MJ = window.MJ || {});
  const { ls } = MJ.util;
  const CFG = window.MJ_CONFIG;
  const SS_KEY = 'mj.token';

  let client = null, clientFor = '', token = null, expiresAt = 0, profile = null, pending = null;
  const listeners = new Set();
  const emit = () => listeners.forEach((f) => f(state()));

  // Token aus der aktuellen Sitzung wiederherstellen (überlebt ein Neuladen der Seite)
  try {
    const s = JSON.parse(sessionStorage.getItem(SS_KEY) || 'null');
    if (s && s.expiresAt > Date.now()) { token = s.token; expiresAt = s.expiresAt; profile = s.profile || null; }
  } catch (e) {}

  function clientId() { return (ls.get('mj.clientId') || CFG.GOOGLE_CLIENT_ID || '').trim(); }
  function setClientId(id) { ls.set('mj.clientId', (id || '').trim()); client = null; }
  const gisReady = () => !!(window.google && google.accounts && google.accounts.oauth2);

  function ensureClient() {
    const id = clientId();
    if (!id) throw new Error('Bitte zuerst die OAuth-Client-ID in den Einstellungen eintragen.');
    if (!gisReady()) throw new Error('Google-Bibliothek lädt noch – bitte gleich nochmal tippen.');
    if (client && clientFor === id) return client;
    client = google.accounts.oauth2.initTokenClient({
      client_id: id,
      scope: CFG.SCOPES,
      callback: onToken,
      error_callback: (err) => {
        const msg = err && err.type === 'popup_closed' ? 'Anmeldefenster geschlossen.' :
                    err && err.type === 'popup_failed_to_open' ? 'Pop-up blockiert – bitte Pop-ups für diese Seite erlauben.' : 'Anmeldung fehlgeschlagen.';
        if (pending) { pending.rej(new Error(msg)); pending = null; }
      }
    });
    clientFor = id;
    return client;
  }

  async function onToken(resp) {
    if (!resp || resp.error) {
      if (pending) { pending.rej(new Error(resp && resp.error_description || 'Zugriff verweigert.')); pending = null; }
      return;
    }
    if (!google.accounts.oauth2.hasGrantedAllScopes(resp, 'https://www.googleapis.com/auth/drive.file')) {
      if (pending) { pending.rej(new Error('Ohne Drive-Zugriff kann Jarvis nichts speichern. Bitte Häkchen bei Google Drive setzen.')); pending = null; }
      return;
    }
    token = resp.access_token;
    expiresAt = Date.now() + (Number(resp.expires_in || 3600) - 60) * 1000;
    ls.set('mj.wasConnected', '1');
    try { await fetchProfile(); } catch (e) {}
    persist();
    emit();
    if (pending) { pending.res(token); pending = null; }
  }

  async function fetchProfile() {
    const r = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', { headers: { Authorization: 'Bearer ' + token } });
    if (r.ok) { const p = await r.json(); profile = { name: p.name || '', given: p.given_name || '', email: p.email || '', picture: p.picture || '' }; }
  }

  function persist() {
    try { sessionStorage.setItem(SS_KEY, JSON.stringify({ token, expiresAt, profile })); } catch (e) {}
  }

  /* Anmeldung per Weiterleitung (kein Pop-up): funktioniert auch als iPad-Home-Bildschirm-App */
  const REDIRECT = location.origin + location.pathname.replace(/index\.html$/, '');
  function connect() {
    return new Promise((res, rej) => {
      const id = clientId();
      if (!id) return rej(new Error('Bitte zuerst die OAuth-Client-ID in den Einstellungen eintragen.'));
      const nonce = Math.random().toString(36).slice(2) + Date.now().toString(36);
      try { sessionStorage.setItem('mj.oauthState', nonce); sessionStorage.setItem('mj.returnView', location.hash.slice(1) || 'home'); } catch (e) {}
      const p = new URLSearchParams({ client_id: id, redirect_uri: REDIRECT, response_type: 'token', scope: CFG.SCOPES, include_granted_scopes: 'true', state: nonce });
      if (!ls.get('mj.wasConnected')) p.set('prompt', 'consent select_account');
      location.assign('https://accounts.google.com/o/oauth2/v2/auth?' + p.toString());
    });
  }

  /* Rückkehr von Google: Token aus der Adresse lesen und Adresse aufräumen */
  let returnResult = null;
  (function handleReturn() {
    const h = location.hash.slice(1);
    if (!/(^|&)(access_token|error)=/.test(h)) return;
    const q = new URLSearchParams(h);
    let saved = null, view = 'home';
    try { saved = sessionStorage.getItem('mj.oauthState'); view = sessionStorage.getItem('mj.returnView') || 'settings'; sessionStorage.removeItem('mj.oauthState'); } catch (e) {}
    history.replaceState(null, '', location.pathname + location.search + '#' + view);
    if (q.get('error')) { returnResult = { ok: false, msg: q.get('error') === 'access_denied' ? 'Anmeldung abgebrochen.' : 'Google-Anmeldung fehlgeschlagen: ' + q.get('error') }; return; }
    if (saved && q.get('state') !== saved) { returnResult = { ok: false, msg: 'Anmeldung abgelehnt (Sicherheitsprüfung).' }; return; }
    if (!(q.get('scope') || '').includes('drive.file')) { returnResult = { ok: false, msg: 'Ohne Drive-Zugriff kann Jarvis nichts speichern. Bitte bei der Anmeldung das Häkchen bei Google Drive setzen.' }; return; }
    token = q.get('access_token');
    expiresAt = Date.now() + (Number(q.get('expires_in') || 3600) - 60) * 1000;
    ls.set('mj.wasConnected', '1');
    persist();
    returnResult = { ok: true };
  })();
  const ready = (async () => { if (returnResult && returnResult.ok) { try { await fetchProfile(); persist(); } catch (e) {} } })();

  function disconnect() {
    const t = token;
    token = null; expiresAt = 0; profile = null;
    try { sessionStorage.removeItem(SS_KEY); } catch (e) {}
    ls.del('mj.wasConnected');
    if (t) fetch('https://oauth2.googleapis.com/revoke?token=' + encodeURIComponent(t), { method: 'POST' }).catch(() => {});
    emit();
  }

  const valid = () => !!token && Date.now() < expiresAt;
  function getToken() {
    if (valid()) return token;
    throw Object.assign(new Error('Google-Sitzung abgelaufen – bitte erneut verbinden.'), { code: 'expired' });
  }
  function invalidate() { expiresAt = 0; persist(); emit(); }

  function state() {
    return { connected: valid(), expired: !!token && !valid(), wasConnected: !!ls.get('mj.wasConnected'), profile, hasClientId: !!clientId() };
  }

  MJ.Auth = { returnResult: () => returnResult, ready, connect, disconnect, getToken, valid, invalidate, state, clientId, setClientId, on: (f) => listeners.add(f) };
})();

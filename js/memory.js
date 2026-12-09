/* Mars Jarvis – Gedächtnissystem
   Struktur von jarvis-data.json:
   { version, updatedAt, notes:[], tasks:[], research:[], settings:{}, conversations:[] }
   Funktionen: loadMemory, saveMemory, addMemory, editMemory, deleteMemory (+ replaceMemory für den Editor)
   Google Drive ist die dauerhafte Ablage; der Browser hält nur eine Arbeitskopie (offline-fähig). */
(function () {
  const MJ = (window.MJ = window.MJ || {});
  const { uid, ls } = MJ.util;
  const CFG = window.MJ_CONFIG;
  const CACHE = 'mj.cache.v1';
  const COLLECTIONS = ['notes', 'tasks', 'research', 'conversations'];

  const defaultSettings = () => ({ wakeWord: 'jarvis', lang: 'de-DE', voiceURI: '', rate: 1, pitch: 0.9, speak: true, autoListen: false, muted: false, avatar: 'face', aiOn: true, aiProvider: 'pollinations', aiModel: '', engine: 'auto', geminiVoice: 'Charon', persona: 'jarvis', stellaVoice: 'Sulafat' });
  const blank = () => ({ version: 1, updatedAt: 0, notes: [], tasks: [], research: [], settings: defaultSettings(), conversations: [] });

  let data = blank(), dirty = false, fileId = null, lastSync = 0, timer = null, status = 'local', statusMsg = '';
  const listeners = new Set(), statusListeners = new Set();

  function normalize(d) {
    const b = blank();
    if (!d || typeof d !== 'object') return b;
    for (const k of COLLECTIONS) b[k] = Array.isArray(d[k]) ? d[k].filter((x) => x && typeof x === 'object') : [];
    for (const k of COLLECTIONS) b[k].forEach((x) => { if (!x.id) x.id = uid(); });
    b.settings = { ...b.settings, ...(d.settings && typeof d.settings === 'object' ? d.settings : {}) };
    b.updatedAt = Number(d.updatedAt) || 0;
    b.version = d.version || 1;
    return b;
  }

  (function readCache() {
    try {
      const c = JSON.parse(ls.get(CACHE) || 'null');
      if (c) { data = normalize(c.data); dirty = !!c.dirty; fileId = c.fileId || null; lastSync = c.lastSync || 0; }
    } catch (e) {}
  })();

  const writeCache = () => ls.set(CACHE, JSON.stringify({ data, dirty, fileId, lastSync }));
  const emit = () => listeners.forEach((f) => f(data));
  function setStatus(s, msg = '') { status = s; statusMsg = msg; statusListeners.forEach((f) => f(s, msg)); }

  function touch() {
    data.updatedAt = Date.now();
    dirty = true;
    if (data.conversations.length > CFG.MAX_CONVERSATIONS) data.conversations = data.conversations.slice(-CFG.MAX_CONVERSATIONS);
    writeCache();
    emit();
    clearTimeout(timer);
    timer = setTimeout(() => saveMemory().catch(() => {}), CFG.SAVE_DELAY_MS);
  }

  /* ---------- Drive-Synchronisation ---------- */
  async function saveMemory() {
    clearTimeout(timer);
    if (!MJ.Drive.ready()) {
      setStatus(MJ.Auth.state().expired ? 'expired' : 'local');
      return false;
    }
    setStatus('saving');
    try {
      fileId = await MJ.Drive.write(fileId, data);
      dirty = false; lastSync = Date.now();
      writeCache();
      setStatus('synced');
      emit();
      return true;
    } catch (e) {
      setStatus(e.code === 'expired' ? 'expired' : 'error', e.message);
      throw e;
    }
  }

  async function loadMemory() {
    if (!MJ.Drive.ready()) throw new Error('Nicht mit Google Drive verbunden.');
    setStatus('loading');
    try {
      const res = await MJ.Drive.read();
      if (!res) {
        // Erste Verbindung: jarvis-data.json anlegen mit allem, was lokal schon da ist
        if (!data.updatedAt) data.updatedAt = Date.now();
        fileId = await MJ.Drive.write(null, data);
      } else {
        fileId = res.id;
        const remote = normalize(res.data);
        if (dirty && data.updatedAt > remote.updatedAt) {
          await MJ.Drive.write(fileId, data); // lokale, neuere Änderungen hochladen
        } else {
          data = remote;
        }
      }
      dirty = false; lastSync = Date.now();
      writeCache();
      setStatus('synced');
      emit();
      return data;
    } catch (e) {
      setStatus(e.code === 'expired' ? 'expired' : 'error', e.message);
      throw e;
    }
  }

  /* ---------- CRUD ---------- */
  function addMemory(coll, item, { atStart = false } = {}) {
    if (!COLLECTIONS.includes(coll)) throw new Error('Unbekannte Sammlung: ' + coll);
    const now = Date.now();
    const rec = { id: uid(), created: now, updated: now, ...item };
    atStart ? data[coll].unshift(rec) : data[coll].push(rec);
    touch();
    return rec;
  }

  function editMemory(coll, id, patch) {
    if (coll === 'settings') { data.settings = { ...data.settings, ...patch }; touch(); return data.settings; }
    const rec = data[coll] && data[coll].find((x) => x.id === id);
    if (!rec) return null;
    Object.assign(rec, patch, { updated: Date.now() });
    touch();
    return rec;
  }

  /* Gibt eine Funktion zum Rückgängigmachen zurück */
  function deleteMemory(coll, id) {
    const arr = data[coll];
    if (!arr) return null;
    const i = arr.findIndex((x) => x.id === id);
    if (i < 0) return null;
    const [rec] = arr.splice(i, 1);
    touch();
    return () => { data[coll].splice(Math.min(i, data[coll].length), 0, rec); touch(); };
  }

  function clearCollection(coll) { data[coll] = []; touch(); }

  function replaceMemory(obj) { const keep = data.updatedAt, vault = data.settings.vault; data = normalize(obj); data.updatedAt = keep; if (!data.settings.vault || typeof data.settings.vault !== 'object') data.settings.vault = vault; touch(); }
  const hideVault = (k, v) => (k === 'vault' ? '(versteckt)' : v);
  function vault() { const v = data.settings.vault; return v && typeof v === 'object' ? v : {}; }
  function setVault(k, val) { const v = { ...vault() }; if (val) v[k] = val; else delete v[k]; data.settings = { ...data.settings, vault: v }; touch(); }

  function clearLocal() { ls.del(CACHE); data = blank(); dirty = false; fileId = null; lastSync = 0; emit(); setStatus(MJ.Drive.ready() ? 'synced' : 'local'); }

  MJ.Memory = {
    loadMemory, saveMemory, addMemory, editMemory, deleteMemory, replaceMemory, clearCollection, clearLocal,
    get: () => data,
    settings: () => data.settings, vault, setVault, hideVault,
    info: () => ({ fileId, lastSync, dirty, status, statusMsg, bytes: new Blob([JSON.stringify(data)]).size }),
    on: (f) => listeners.add(f),
    onStatus: (f) => statusListeners.add(f),
    status: () => status
  };
})();

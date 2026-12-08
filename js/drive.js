/* Mars Jarvis – Google Drive REST (v3) direkt per fetch, ohne gapi-Bibliothek */
(function () {
  const MJ = (window.MJ = window.MJ || {});
  const API = 'https://www.googleapis.com/drive/v3';
  const UP = 'https://www.googleapis.com/upload/drive/v3';
  const NAME = window.MJ_CONFIG.DATA_FILE_NAME;

  async function req(url, opts = {}) {
    const token = MJ.Auth.getToken(); // wirft, wenn abgelaufen
    const r = await fetch(url, { ...opts, headers: { ...(opts.headers || {}), Authorization: 'Bearer ' + token } });
    if (r.status === 401) {
      MJ.Auth.invalidate();
      throw Object.assign(new Error('Google-Sitzung abgelaufen – bitte erneut verbinden.'), { code: 'expired' });
    }
    if (!r.ok) {
      let detail = '';
      try { const j = await r.json(); detail = j.error && j.error.message || ''; } catch (e) {}
      throw Object.assign(new Error(`Drive-Fehler ${r.status}${detail ? ': ' + detail : ''}`), { status: r.status });
    }
    return r;
  }

  /* Sucht jarvis-data.json (mit drive.file sieht Jarvis nur seine eigenen Dateien) */
  async function find() {
    const q = encodeURIComponent(`name='${NAME}' and trashed=false`);
    const r = await req(`${API}/files?q=${q}&spaces=drive&orderBy=modifiedTime desc&fields=files(id,name,modifiedTime,size)`);
    const j = await r.json();
    return (j.files && j.files[0]) || null;
  }

  /* Liest die Datei → { id, data, modifiedTime } oder null, wenn es sie noch nicht gibt */
  async function read() {
    const f = await find();
    if (!f) return null;
    const r = await req(`${API}/files/${encodeURIComponent(f.id)}?alt=media`);
    let data = null;
    try { data = JSON.parse(await r.text()); } catch (e) { data = null; }
    return { id: f.id, data, modifiedTime: f.modifiedTime };
  }

  /* Schreibt die Datei; legt sie an, wenn id fehlt oder die Datei gelöscht wurde. Gibt die id zurück. */
  async function write(id, data) {
    const body = JSON.stringify(data, null, 2);
    if (id) {
      try {
        await req(`${UP}/files/${encodeURIComponent(id)}?uploadType=media&fields=id`, {
          method: 'PATCH', headers: { 'Content-Type': 'application/json; charset=UTF-8' }, body
        });
        return id;
      } catch (e) {
        if (e.status !== 404) throw e; // Datei existiert nicht mehr → neu anlegen
      }
    }
    const boundary = 'mjb' + Date.now();
    const meta = { name: NAME, mimeType: 'application/json', description: 'Gedächtnis von Mars Jarvis' };
    const multipart =
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n` +
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${body}\r\n--${boundary}--`;
    const r = await req(`${UP}/files?uploadType=multipart&fields=id`, {
      method: 'POST', headers: { 'Content-Type': `multipart/related; boundary=${boundary}` }, body: multipart
    });
    return (await r.json()).id;
  }

  MJ.Drive = { find, read, write, ready: () => MJ.Auth.valid() };
})();

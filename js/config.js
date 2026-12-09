/* Mars Jarvis – Konfiguration
   Trage hier deine OAuth-Client-ID ein ODER füge sie in der App unter
   „Einstellungen → Google-Konto & Drive“ ein (wird dann im Browser gemerkt). */
window.MJ_CONFIG = {
  GOOGLE_CLIENT_ID: '767902118791-jagdgeqtt9310b9c2i6ks90rgv79bk91.apps.googleusercontent.com',                // z. B. '1234567890-abc.apps.googleusercontent.com'
  DATA_FILE_NAME: 'jarvis-data.json',  // Gedächtnisdatei in Google Drive
  SCOPES: 'https://www.googleapis.com/auth/drive.file openid email profile',
  SAVE_DELAY_MS: 1200,                 // Verzögerung, bevor Änderungen nach Drive geschrieben werden
  MAX_CONVERSATIONS: 300               // so viele Verlaufseinträge werden behalten
};

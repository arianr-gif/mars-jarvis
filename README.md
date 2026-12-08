# Mars Jarvis – Phase 1

Browserbasiertes persönliches KI-Betriebssystem. Reines HTML, CSS und Vanilla-JavaScript –
kein Backend, keine Datenbank, kein Framework. Alles Dauerhafte liegt in **jarvis-data.json** in deinem Google Drive.

## Ordner

```
index.html          Oberfläche (Start, Notizen, Aufgaben, Gedächtnis, Sprachkonsole, Einstellungen)
css/style.css       HUD-Design, Glas-Panels, Animationen, iPad-Layouts
js/config.js        Client-ID (optional hier eintragen), Dateiname, Drive-Bereich
js/util.js          Hilfsfunktionen, Toasts, Dialog, unscharfe Suche
js/auth.js          Google-Anmeldung (Google Identity Services, OAuth-Token)
js/drive.js         Google Drive REST: Datei finden, lesen, anlegen, schreiben
js/memory.js        Gedächtnis: loadMemory, saveMemory, addMemory, editMemory, deleteMemory
js/notes.js         Notizen: erstellen, bearbeiten, löschen, suchen
js/tasks.js         Aufgaben: hinzufügen, erledigen, löschen, Priorität
js/voice.js         Spracherkennung, Aktivierungswort „Jarvis“, Halten zum Sprechen, Sprachausgabe
js/commands.js      Befehle auf Deutsch und Englisch
js/ui.js, js/app.js Darstellung und Verdrahtung
```

## Einrichtung (ca. 15 Minuten, geht komplett auf dem iPad)

Google-Anmeldung und Mikrofon funktionieren nur auf einer echten **https-Adresse**. Am einfachsten ist GitHub Pages (kostenlos).

### 1. Online stellen (GitHub Pages)
1. Auf github.com ein Konto anlegen, oben rechts **+ → New repository**, Name z. B. `mars-jarvis`, **Public**, erstellen.
2. **Add file → Upload files** und alle Dateien und Ordner aus dieser ZIP hochladen (index.html muss ganz oben liegen). **Commit changes**.
3. **Settings → Pages → Branch: main / (root) → Save**. Nach 1–2 Minuten läuft Jarvis unter
   `https://DEIN-NAME.github.io/mars-jarvis/`.

### 2. Google-Cloud-Projekt
1. console.cloud.google.com öffnen, neues Projekt „Mars Jarvis“ anlegen.
2. **APIs & Dienste → Bibliothek → „Google Drive API“ → Aktivieren**.
3. **OAuth-Zustimmungsbildschirm** (Google Auth Platform): Typ **Extern**, App-Name „Mars Jarvis“, deine E-Mail eintragen.
   Unter **Zielgruppe / Testnutzer** deine eigene Gmail-Adresse hinzufügen.
4. **Anmeldedaten → Anmeldedaten erstellen → OAuth-Client-ID → Webanwendung**.
   Bei **Autorisierte JavaScript-Ursprünge**: `https://DEIN-NAME.github.io` (ohne Pfad, ohne Schrägstrich am Ende).
   Die genaue Adresse zeigt Jarvis dir auch unter Einstellungen an.
5. Die **Client-ID** kopieren (endet auf `.apps.googleusercontent.com`).

### 3. Jarvis verbinden
1. Jarvis in **Safari** öffnen → **Einstellungen** → Client-ID einfügen.
2. **Mit Google anmelden** → Konto wählen → Häkchen bei Google Drive setzen.
   (Solange die App im Testmodus ist, zeigt Google den Hinweis „nicht überprüft“ – auf **Weiter** tippen, es ist deine eigene App.)
3. Jarvis legt **jarvis-data.json** in „Meine Ablage“ an. Notizen, die du vorher schon lokal angelegt hast, werden mit hochgeladen.

### 4. Stimme auf dem iPad
- iPad-Einstellungen → **Siri** (bzw. Apple Intelligence & Siri) → **Diktieren aktivieren** (Safari nutzt die Spracherkennung von Apple).
- Beim ersten Tippen auf das Mikrofon den Zugriff **erlauben**.
- **Halten zum Sprechen** ist auf dem iPad am zuverlässigsten. Das Dauer-Zuhören („Zuhören: An“) startet sich nach Pausen selbst neu,
  läuft aber nur, solange Safari im Vordergrund und der Bildschirm an ist.
- Optional: Teilen → **Zum Home-Bildschirm**. Falls Mikrofon oder Anmeldung dort nicht funktionieren, Jarvis im normalen Safari-Tab nutzen.

## Befehle (mit „Jarvis, …“ davor oder per Halten-zum-Sprechen ohne)

| Was | Deutsch | Englisch |
|---|---|---|
| Notiz speichern | „notiere Blockchain-Idee“, „neue Notiz …“, „merk dir …“ | „add note blockchain idea“ |
| Notizen zeigen | „zeig meine Notizen“ | „show notes“ |
| Notizen suchen | „suche in Notizen nach Krypto“ | „search notes for crypto“ |
| Notiz ändern | „ändere die letzte Notiz zu …“ | „change the last note to …“ |
| Notiz löschen | „lösche die letzte Notiz“, „lösche Notiz Krypto“ | „delete the last note“ |
| Aufgabe anlegen | „neue Aufgabe Steuern machen mit hoher Priorität“ | „add task buy milk with low priority“ |
| Aufgabe erledigen | „erledige Steuern“, „Aufgabe 2 ist erledigt“ | „complete task milk“ |
| Priorität | „setze Steuern auf niedrige Priorität“ | „set milk to high priority“ |
| Aufgabe löschen | „lösche Aufgabe Steuern“ | „delete task milk“ |
| Aufgaben zeigen | „was steht an?“, „zeig meine Aufgaben“ | „show tasks“ |
| System | „wie spät ist es“, „status“, „synchronisieren“, „stumm“, „öffne Einstellungen“, „Hilfe“ | „help“, „mute“ |

Jarvis antwortet in der Sprache des Befehls. Fragt er nach („Was soll ich notieren?“), hört er ein paar Sekunden ohne Aktivierungswort weiter.

## Aufbau von jarvis-data.json

```json
{
  "version": 1,
  "updatedAt": 1765238400000,
  "notes":         [{ "id": "…", "text": "Blockchain-Idee", "created": 0, "updated": 0 }],
  "tasks":         [{ "id": "…", "title": "Steuern machen", "priority": "high", "done": false, "completed": null, "created": 0, "updated": 0 }],
  "research":      [{ "id": "…", "topic": "Mars-Kolonien", "status": "offen", "created": 0, "updated": 0 }],
  "settings":      { "wakeWord": "jarvis", "lang": "de-DE", "voiceURI": "", "rate": 1, "pitch": 0.95, "speak": true, "autoListen": false, "muted": false },
  "conversations": [{ "id": "…", "role": "user", "text": "notiere Blockchain-Idee", "source": "voice", "created": 0 }]
}
```

## Gut zu wissen
- **Berechtigung:** Jarvis nutzt nur `drive.file` – er sieht ausschließlich die Dateien, die er selbst angelegt hat, nicht den Rest deines Drives.
- **Anmeldung hält ca. 1 Stunde** (Browser-Apps ohne Backend bekommen kein Dauer-Token). Danach zeigt die Seitenleiste „Neu verbinden“ – einmal tippen.
  Änderungen in der Zwischenzeit bleiben lokal erhalten und werden beim Verbinden hochgeladen.
- **Offline-Kopie:** Der Browser hält eine Arbeitskopie, damit nichts verloren geht, wenn das Netz kurz weg ist. Die maßgebliche Ablage ist Drive.
- **Mehrere Geräte:** Beim Verbinden gewinnt die neuere Version. Gleichzeitiges Bearbeiten auf zwei Geräten führt Änderungen nicht zusammen.

## Nächste Phasen (Ideen)
Phase 2 könnte ein echtes Sprachmodell anbinden, die Recherche-Liste abarbeiten, Erinnerungen mit Uhrzeit und einen Tagesbericht ergänzen.
Die Sammlung `research` und der Gesprächsverlauf in `conversations` sind dafür schon angelegt.

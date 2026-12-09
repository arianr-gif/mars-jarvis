# JARVIS X – dein eigener KI-Assistent mit Bildschirmsteuerung

## Was er kann
- **Denken:** Google Gemini (kostenloser API-Key) mit Agent-Schleife. Er plant selbst mehrere Schritte und ruft dafür seine Werkzeuge auf (bis zu 30 pro Auftrag).
- **Sehen:** Er macht Screenshots und versteht, was auf dem Bildschirm ist, inklusive Fehlermeldungen, Fenstern und Buttons.
- **Steuern:** Er findet Elemente per Beschreibung („der blaue Senden-Button“) und kann klicken, doppelklicken, tippen (auch Umlaute), Tastenkombis drücken und scrollen.
- **System:** Apps öffnen, Webseiten/Google/YouTube, Dateien suchen und öffnen, Lautstärke, Musik (Play/Pause/Weiter), CPU/RAM/Akku, Timer, PowerShell-Befehle.
- **Gedächtnis:** Er merkt sich Infos über dich dauerhaft (`memory.json`).
- **Stimme:** Wake-Word („Jarvis, öffne Spotify“), Spracherkennung und Sprachausgabe.

## Sicherheit
- Vor **jedem Klick, Tippen und Tastendruck** fragt er nach (abschaltbar mit `/sicher aus`).
- PowerShell-Befehle fragt er **immer** nach. Gefährliche Befehle (Formatieren, Löschen, Registry …) sind komplett gesperrt.
- **Notaus:** Maus in eine Bildschirmecke ziehen oder `Strg+C` drücken.
- Er ist angewiesen, keine Passwörter, Zahlungen oder Käufe auszuführen.

## Installation (Windows)
```
cd Pfad\zu\jarvis-x
py -m pip install -r requirements.txt
py main.py
```
Beim ersten Start fragt er nach deinem Gemini-Key (https://aistudio.google.com/apikey) und speichert ihn in `config.json`. **Diese Datei nie teilen.**

## Bedienung
| Befehl | Wirkung |
|---|---|
| `/stimme` | Sprachmodus an (Wake-Word = Name) |
| `/text` | zurück zum Tippen |
| `/sicher aus` / `/sicher an` | Nachfragen vor Aktionen aus/an |
| `/reset` | Gesprächsverlauf löschen |
| `/exit` | beenden |

Beispiele:
- „Öffne Spotify und spiel meine Playlist.“
- „Was steht da für eine Fehlermeldung auf dem Bildschirm?“
- „Such auf YouTube nach Bikepark-Videos.“
- „Stell einen Timer auf 20 Minuten für Hausaufgaben.“
- „Wie ausgelastet ist mein PC?“

## Aufbau
```
main.py          Start, Text-/Sprachschleife, Befehle
brain.py         Gemini + System-Prompt + Werkzeugliste
tools_screen.py  Sehen, Finden, Klicken, Tippen, Tasten, Scrollen
tools_system.py  Apps, Web, Dateien, Befehle, Gedächtnis, Timer
voice.py         Mikrofon und Sprachausgabe
safety.py        Nachfragen, Sperrliste, Notaus
config.py        Einstellungen (config.json)
```

## Telefon-Agent: JARVIS ruft für dich an
Beispiel: „Ruf beim Friseur Müller an, +49 9721 123456, und mach für mich einen Termin Freitag nach 15 Uhr.“
JARVIS ruft an, stellt sich als **KI-Assistent von dir** vor, verhandelt den Termin, meldet dir das Ergebnis und öffnet Google Kalender mit dem fertig ausgefüllten Termin.

**Einrichtung (einmalig, kostet Geld, Konten erst ab 18):**
1. **Vapi** (vapi.ai): Konto anlegen → *API Keys* → Private Key kopieren → in `config.json` bei `vapi_api_key` eintragen.
2. **Telefonnummer:** Bei **Twilio** eine Nummer kaufen und in Vapi unter *Phone Numbers → Import Twilio* hinzufügen. Die angezeigte **ID** kommt in `vapi_phone_number_id`. Deutsche Nummern brauchen bei Twilio einen Adress- und Ausweisnachweis.
3. **Stimme (optional):** Bei **ElevenLabs** eine Stimme aussuchen und die Voice-ID in `voice_id` eintragen. Sonst nimmt Vapi eine Standardstimme.
4. In `config.json` `owner_name` (dein Name) eintragen, optional `callback_number`.

**Eingebaute Regeln:** Er nennt sich immer KI und beendet höflich, wenn jemand nicht mit einer KI reden will. Er gibt nur deinen Namen und eventuell die Rückrufnummer heraus, sagt keine Zahlungen zu, fragt vor jedem Anruf nach und ruft keine Notruf- oder Premiumnummern an. Maximal 5 Minuten pro Anruf.

> Hinweis: Die Vapi-Felder (`analysisPlan` usw.) entsprechen dem Stand der Vapi-API, wie ich ihn kenne. Falls Vapi beim Start einen Fehler meldet, schick mir die Meldung.

## Eigene Werkzeuge hinzufügen
Schreib in `tools_system.py` eine Funktion mit Typen und einem Docstring und häng sie an `TOOLS` an. Die KI benutzt sie dann automatisch:
```python
def wetter_link(stadt: str) -> str:
    """Öffnet die Wettervorhersage für eine Stadt."""
    return open_website(f"wetter {stadt}")
```

## Probleme?
- **`pyaudio` lässt sich nicht installieren:** Dann geht nur der Textmodus. Lösung: `py -m pip install pipwin`, danach `pipwin install pyaudio`.
- **Er klickt daneben:** Windows-Skalierung wird automatisch berücksichtigt. Bei mehreren Monitoren nutzt er nur den Hauptbildschirm.
- **Keine deutsche Stimme:** Unter Windows-Einstellungen → Zeit & Sprache → Sprache „Deutsch“ mit Sprachausgabe installieren.

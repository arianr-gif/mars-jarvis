"""Telefon-Agent: JARVIS ruft über Vapi (+ Twilio-Nummer, ElevenLabs-Stimme) für dich an,
z. B. um einen Termin zu vereinbaren, und trägt ihn danach in deinen Kalender ein.

Der Anrufer stellt sich IMMER als KI-Assistent vor – die Person am Telefon soll wissen,
dass sie mit einer KI spricht.
"""
import datetime
import json
import re
import time
import urllib.parse
import urllib.request
import webbrowser

import safety

API = "https://api.vapi.ai"
_cfg = {}

# Notrufe, Sonder- und Premiumnummern werden nie angerufen.
NO_CALL = [r"^\+?49?11[0-9]$", r"^11[02]$", r"^\+49(900|137|118|180)", r"^\+?911$", r"^\+?999$"]


def init(cfg: dict):
    _cfg.update(cfg)


def _req(method: str, path: str, body: dict | None = None) -> dict:
    data = json.dumps(body).encode() if body is not None else None
    r = urllib.request.Request(API + path, data=data, method=method, headers={
        "Authorization": "Bearer " + _cfg.get("vapi_api_key", ""),
        "Content-Type": "application/json",
    })
    with urllib.request.urlopen(r, timeout=30) as resp:
        return json.loads(resp.read().decode() or "{}")


def _assistant(goal: str) -> dict:
    owner = _cfg.get("owner_name") or "meinem Nutzer"
    callback = _cfg.get("callback_number", "")
    prompt = f"""Du bist ein KI-Telefonassistent und rufst im Auftrag von {owner} an.
Ziel des Anrufs: {goal}

Regeln:
- Du hast dich bereits als KI-Assistent von {owner} vorgestellt. Wenn jemand fragt, bestätige ehrlich, dass du eine KI bist.
- Möchte die Person nicht mit einer KI sprechen, bedanke dich höflich und beende das Gespräch.
- Sprich Deutsch, kurz, freundlich und natürlich. Keine langen Monologe.
- Gib nur diese Daten heraus: Name {owner}{', Rückrufnummer ' + callback if callback else ''}. Keine Adresse, kein Geburtsdatum, keine Bank- oder Zahlungsdaten.
- Sag keinen verbindlichen Kosten, Verträgen oder Zahlungen zu.
- Wenn ein Termin vereinbart wird: Datum, Uhrzeit und Ort zum Schluss wiederholen und bestätigen lassen.
- Wenn das Ziel erreicht ist oder nicht erreichbar ist, bedanke dich und beende den Anruf."""
    a = {
        "name": "JARVIS Telefon",
        "firstMessage": f"Guten Tag, hier spricht der KI-Assistent von {owner}. Ich rufe in seinem Auftrag an. Haben Sie kurz einen Moment?",
        "model": {"provider": "openai", "model": _cfg.get("call_llm", "gpt-4o-mini"),
                  "messages": [{"role": "system", "content": prompt}]},
        "transcriber": {"provider": "deepgram", "model": "nova-2", "language": "de"},
        "endCallFunctionEnabled": True,
        "maxDurationSeconds": 300,
        "analysisPlan": {
            "summaryPlan": {"enabled": True},
            "structuredDataPlan": {"enabled": True, "schema": {
                "type": "object",
                "properties": {
                    "ziel_erreicht": {"type": "boolean"},
                    "termin_vereinbart": {"type": "boolean"},
                    "termin_start": {"type": "string", "description": "ISO 8601, z. B. 2026-12-05T14:30"},
                    "termin_dauer_min": {"type": "number"},
                    "termin_titel": {"type": "string"},
                    "ort": {"type": "string"},
                    "notizen": {"type": "string"},
                }}},
        },
    }
    if _cfg.get("voice_id"):
        a["voice"] = {"provider": "11labs", "voiceId": _cfg["voice_id"], "model": "eleven_multilingual_v2"}
    return a


def add_to_calendar(title: str, start: str, duration_min: int = 60, location: str = "", details: str = "") -> str:
    """Öffnet Google Kalender mit einem vorausgefüllten Termin (ein Klick auf 'Speichern' genügt).
    start im Format 2026-12-05T14:30."""
    try:
        s = datetime.datetime.fromisoformat(start[:16])
    except ValueError:
        return "Ungültiges Datum. Format: 2026-12-05T14:30"
    e = s + datetime.timedelta(minutes=duration_min or 60)
    f = "%Y%m%dT%H%M%S"
    url = "https://calendar.google.com/calendar/render?" + urllib.parse.urlencode({
        "action": "TEMPLATE", "text": title, "dates": f"{s.strftime(f)}/{e.strftime(f)}",
        "ctz": "Europe/Berlin", "location": location, "details": details})
    webbrowser.open(url)
    return f"Kalender geöffnet: {title} am {s:%d.%m.%Y um %H:%M}. Bitte dort auf Speichern klicken."


def make_phone_call(phone_number: str, goal: str) -> str:
    """Ruft eine Telefonnummer an und erledigt ein Anliegen im Auftrag des Nutzers (z. B.
    'Friseurtermin für Jan diese Woche nachmittags vereinbaren'). phone_number im Format +49...
    Wartet, bis das Gespräch vorbei ist, und gibt Zusammenfassung und Ergebnis zurück.
    Nur benutzen, wenn der Nutzer ausdrücklich einen Anruf wünscht."""
    if not (_cfg.get("vapi_api_key") and _cfg.get("vapi_phone_number_id")):
        return "Telefon ist nicht eingerichtet: vapi_api_key und vapi_phone_number_id fehlen in config.json."
    num = re.sub(r"[\s\-/()]", "", phone_number)
    if num.startswith("0") and not num.startswith("00"):
        num = "+49" + num[1:]
    num = num.replace("00", "+", 1) if num.startswith("00") else num
    if not re.fullmatch(r"\+\d{7,15}", num) or any(re.search(p, num) for p in NO_CALL):
        return f"Diese Nummer rufe ich nicht an: {phone_number}"
    if not safety.confirm(f"Anruf bei {num} (kostet Guthaben) mit dem Ziel: {goal}", always=True):
        return "Vom Nutzer abgelehnt."

    try:
        call = _req("POST", "/call", {"phoneNumberId": _cfg["vapi_phone_number_id"],
                                       "customer": {"number": num}, "assistant": _assistant(goal)})
    except Exception as e:
        return f"Anruf konnte nicht gestartet werden: {e}"

    cid, t0 = call.get("id"), time.time()
    while time.time() - t0 < 420:
        time.sleep(5)
        try:
            call = _req("GET", f"/call/{cid}")
        except Exception:
            continue
        if call.get("status") == "ended" and (call.get("analysis") or time.time() - t0 > 400):
            break
    if call.get("status") != "ended":
        return "Der Anruf läuft noch oder hängt. Prüfe ihn im Vapi-Dashboard."

    an = call.get("analysis") or {}
    data = an.get("structuredData") or {}
    result = {"grund_ende": call.get("endedReason"), "zusammenfassung": an.get("summary"), "ergebnis": data}
    if data.get("termin_vereinbart") and data.get("termin_start"):
        result["kalender"] = add_to_calendar(data.get("termin_titel") or goal[:60], data["termin_start"],
                                             int(data.get("termin_dauer_min") or 60), data.get("ort", ""),
                                             data.get("notizen", ""))
    return json.dumps(result, ensure_ascii=False)


TOOLS = [make_phone_call, add_to_calendar]

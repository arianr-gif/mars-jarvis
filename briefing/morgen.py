"""Mars Jarvis – Morgen-Briefing per Telegram (läuft täglich auf GitHub Actions).

Schickt um 7:15 Uhr (Berliner Zeit) Wetter für Schweinfurt und die heutigen Termine aus dem Apple-Kalender.
Geheimnisse (GitHub → Settings → Secrets and variables → Actions):
  TELEGRAM_BOT_TOKEN   – Token von @BotFather (Pflicht)
  APPLE_CALENDAR_URL   – öffentliche Kalender-Adresse(n) aus dem iPhone-Kalender (webcal://…), mehrere mit Leerzeichen trennen (optional)
  TELEGRAM_CHAT_ID     – optional; sonst merkt sich das Skript deinen Chat beim ersten Lauf (briefing/chat_id.txt)
"""
import datetime as dt
import json
import os
import sys
import time
import urllib.parse
import urllib.request
from zoneinfo import ZoneInfo

TZ = ZoneInfo("Europe/Berlin")
CITY, LAT, LON = "Schweinfurt", 50.0492, 10.2210
SEND_AT = dt.time(7, 15)
HERE = os.path.dirname(os.path.abspath(__file__))
CHAT_FILE = os.path.join(HERE, "chat_id.txt")
TOKEN = os.environ.get("TELEGRAM_BOT_TOKEN", "").strip()
DRY = os.environ.get("DRY_RUN") == "1"

# Stundenplan des Sohnes (Montag = 0 … Freitag = 4). Mehrere Blöcke pro Tag möglich.
SCHULE = {
    0: [("8:15", "13:00")],
    1: [("8:00", "12:15")],
    2: [("8:00", "18:00")],
    3: [("8:00", "12:15"), ("13:00", "16:00")],
    4: [("8:00", "12:15")],
}

WOCHENTAG = ["Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag", "Sonntag"]
MONAT = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"]
WETTER = {
    0: "klar und sonnig", 1: "überwiegend klar", 2: "teils bewölkt", 3: "bedeckt", 45: "neblig", 48: "neblig mit Reif",
    51: "leichter Nieselregen", 53: "Nieselregen", 55: "starker Nieselregen", 56: "gefrierender Nieselregen", 57: "gefrierender Nieselregen",
    61: "leichter Regen", 63: "Regen", 65: "starker Regen", 66: "gefrierender Regen", 67: "gefrierender Regen",
    71: "leichter Schneefall", 73: "Schneefall", 75: "starker Schneefall", 77: "Schneegriesel",
    80: "Regenschauer", 81: "Regenschauer", 82: "heftige Regenschauer", 85: "Schneeschauer", 86: "starke Schneeschauer",
    95: "Gewitter", 96: "Gewitter mit Hagel", 99: "Gewitter mit Hagel",
}


def get(url, timeout=20):
    req = urllib.request.Request(url, headers={"User-Agent": "MarsJarvis/1.0"})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read()


def tg(method, **params):
    data = urllib.parse.urlencode(params).encode()
    req = urllib.request.Request(f"https://api.telegram.org/bot{TOKEN}/{method}", data=data)
    with urllib.request.urlopen(req, timeout=20) as r:
        return json.loads(r.read())


def wait_for_slot():
    """Zwei Zeitpläne (Sommer/Winter) – nur der passende sendet, und zwar um 7:15."""
    sched = os.environ.get("SCHEDULE", "")
    if not sched:
        return True  # von Hand gestartet → sofort
    now = dt.datetime.now(TZ)
    utc_hour_for_7 = (7 - int(now.utcoffset().total_seconds() // 3600)) % 24
    if int(sched.split()[1]) != utc_hour_for_7:
        print("Falscher Zeitplan für die aktuelle Sommer-/Winterzeit – nichts zu tun.")
        return False
    target = dt.datetime.combine(now.date(), SEND_AT, TZ)
    wait = (target - now).total_seconds()
    if 0 < wait < 3600:
        print(f"Warte {int(wait)} s bis 7:15 Uhr.")
        time.sleep(wait)
    return True


def weather():
    q = urllib.parse.urlencode({
        "latitude": LAT, "longitude": LON, "timezone": "Europe/Berlin", "forecast_days": 1,
        "current": "temperature_2m,apparent_temperature,weather_code",
        "daily": "temperature_2m_max,temperature_2m_min,precipitation_probability_max,weather_code,wind_speed_10m_max,sunrise,sunset",
    })
    j = json.loads(get("https://api.open-meteo.com/v1/forecast?" + q))
    c, d = j["current"], j["daily"]
    now_t, feel = round(c["temperature_2m"]), round(c["apparent_temperature"])
    hi, lo = round(d["temperature_2m_max"][0]), round(d["temperature_2m_min"][0])
    rain, wind = d["precipitation_probability_max"][0] or 0, round(d["wind_speed_10m_max"][0] or 0)
    desc = WETTER.get(d["weather_code"][0], "wechselhaft")
    lines = [f"🌡 Gerade {now_t} °C (gefühlt {feel} °C), heute {lo} bis {hi} °C, {desc}.",
             f"☔ Regen- oder Schneerisiko {rain} %, Wind bis {wind} km/h."]
    tips = []
    if lo <= 0:
        tips.append("Es friert – Vorsicht, glatt, und Scheiben kratzen einplanen")
    if feel <= 3:
        tips.append("dicke Jacke, Mütze und Handschuhe")
    elif feel <= 10:
        tips.append("eine warme Jacke")
    if rain >= 50:
        tips.append("Regenschirm mitnehmen")
    if wind >= 50:
        tips.append("es wird stürmisch")
    if tips:
        lines.append("🧥 Mein Rat: " + ", ".join(tips) + ".")
    sr, ss = d["sunrise"][0][-5:], d["sunset"][0][-5:]
    lines.append(f"🌅 Sonne {sr} bis {ss} Uhr.")
    return lines


def events_today():
    urls = os.environ.get("APPLE_CALENDAR_URL", "").split()
    if not urls:
        return None
    import icalendar
    import recurring_ical_events
    today = dt.datetime.now(TZ).date()
    start = dt.datetime.combine(today, dt.time(0, 0), TZ)
    end = start + dt.timedelta(days=1)
    out = []
    for u in urls:
        u = "https://" + u.split("://", 1)[1] if u.startswith("webcal://") else u
        try:
            cal = icalendar.Calendar.from_ical(get(u))
        except Exception as e:  # ein Kalender kaputt → die anderen trotzdem
            print("Kalender nicht lesbar:", e)
            continue
        for ev in recurring_ical_events.of(cal).between(start, end):
            s = ev.get("DTSTART").dt
            title = str(ev.get("SUMMARY", "Termin")).strip()
            where = str(ev.get("LOCATION", "")).strip().split("\n")[0]
            if isinstance(s, dt.datetime):
                s = s.astimezone(TZ) if s.tzinfo else s.replace(tzinfo=TZ)
                e = ev.get("DTEND")
                e = e.dt.astimezone(TZ) if e and isinstance(e.dt, dt.datetime) and e.dt.tzinfo else None
                when = s.strftime("%H:%M") + (f"–{e.strftime('%H:%M')}" if e and e.date() == s.date() else "")
                key = s.strftime("%H:%M")
            else:
                when, key = "ganztägig", "00:00"
            out.append((key, f"• {when} {title}" + (f" ({where})" if where else "")))
    return [t for _, t in sorted(set(out))]


def free_day(day):
    """Ferien oder Feiertag in Bayern? (OpenHolidays API) → Name, sonst None."""
    q = urllib.parse.urlencode({"countryIsoCode": "DE", "subdivisionCode": "DE-BY", "languageIsoCode": "DE",
                                "validFrom": day.isoformat(), "validTo": day.isoformat()})
    for kind in ("SchoolHolidays", "PublicHolidays"):
        try:
            items = json.loads(get(f"https://openholidaysapi.org/{kind}?{q}"))
        except Exception as e:
            print("Ferien-Abfrage fehlgeschlagen:", e)
            continue
        for it in items:
            if not it.get("nationwide", True) and "DE-BY" not in [x.get("code") for x in it.get("subdivisions", [])]:
                continue
            names = it.get("name") or []
            return (names[0].get("text") if names else "") or ("Ferien" if kind == "SchoolHolidays" else "Feiertag")
    return None


def school_today():
    now = dt.datetime.now(TZ)
    plan = SCHULE.get(now.weekday())
    if not plan:
        return None
    free = free_day(now.date())
    if free:
        return f"🎒 Heute keine Schule für deinen Sohn – {free}."
    blocks = " und ".join(f"{a}–{b}" for a, b in plan)
    return f"🎒 Schule deines Sohnes heute: {blocks} Uhr."


def chat_id():
    cid = os.environ.get("TELEGRAM_CHAT_ID", "").strip()
    if cid:
        return cid
    if os.path.exists(CHAT_FILE):
        return open(CHAT_FILE).read().strip()
    upd = tg("getUpdates").get("result", [])
    for u in reversed(upd):
        m = u.get("message") or {}
        if m.get("chat", {}).get("type") == "private":
            cid = str(m["chat"]["id"])
            open(CHAT_FILE, "w").write(cid + "\n")
            print("Chat gefunden und gemerkt.")
            return cid
    sys.exit("Ich kenne deinen Chat noch nicht: Schreib deinem Bot in Telegram einmal „Hallo“ und starte den Lauf erneut.")


def main():
    if not wait_for_slot():
        return
    now = dt.datetime.now(TZ)
    name = os.environ.get("NAME", "Arian")
    msg = [f"☀️ Guten Morgen, {name}. Hier ist Jarvis mit deinem {WOCHENTAG[now.weekday()]}, {now.day}. {MONAT[now.month - 1]}.", ""]
    try:
        msg += [f"Wetter in {CITY}:"] + weather()
    except Exception as e:
        print("Wetter fehlgeschlagen:", e)
        msg.append("Das Wetter konnte ich heute leider nicht abrufen.")
    msg.append("")
    try:
        sch = school_today()
        if sch:
            msg += [sch, ""]
    except Exception as e:
        print("Schule fehlgeschlagen:", e)
    try:
        ev = events_today()
    except Exception as e:
        print("Kalender fehlgeschlagen:", e)
        ev = ["Deinen Kalender konnte ich heute nicht lesen."]
    if ev is None:
        msg.append("📅 Kalender ist noch nicht verbunden.")
    elif ev:
        msg += ["📅 Heute steht an:"] + ev
    else:
        msg.append("📅 Heute stehen keine Termine im Kalender. Freie Bahn, Sir.")
    msg += ["", "Einen erfolgreichen Tag. – Jarvis"]
    text = "\n".join(msg)
    print(text)
    if DRY:
        return
    if not TOKEN:
        sys.exit("TELEGRAM_BOT_TOKEN fehlt (GitHub → Settings → Secrets and variables → Actions).")
    r = tg("sendMessage", chat_id=chat_id(), text=text, disable_web_page_preview="true")
    if not r.get("ok"):
        sys.exit("Telegram-Fehler: " + json.dumps(r))
    print("Gesendet.")


if __name__ == "__main__":
    main()

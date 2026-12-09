"""System-Werkzeuge: Apps, Web, Dateien, Befehle, Gedächtnis, Timer, Systeminfo."""
import datetime
import json
import os
import subprocess
import threading
import time
import urllib.parse
import webbrowser

import psutil
import pyautogui

import safety
from config import BASE

MEM = os.path.join(BASE, "memory.json")
_speak = {"fn": print}


def init(speak_fn):
    _speak["fn"] = speak_fn


def get_time() -> str:
    """Gibt aktuelles Datum und Uhrzeit zurück."""
    return datetime.datetime.now().strftime("%A, %d.%m.%Y, %H:%M Uhr")


def open_app(name: str) -> str:
    """Öffnet ein Programm über das Startmenü, z. B. 'Spotify', 'Rechner', 'Discord', 'Word'."""
    pyautogui.press("win")
    time.sleep(0.6)
    pyautogui.write(name, interval=0.03)
    time.sleep(0.8)
    pyautogui.press("enter")
    time.sleep(1.5)
    return f"{name} wird geöffnet."


def open_website(url_or_search: str) -> str:
    """Öffnet eine Webseite (URL) oder sucht bei Google, wenn kein Link angegeben ist."""
    s = url_or_search.strip()
    url = s if s.startswith("http") else (
        "https://" + s if "." in s and " " not in s else
        "https://www.google.com/search?q=" + urllib.parse.quote(s))
    webbrowser.open(url)
    return f"Geöffnet: {url}"


def youtube(search: str) -> str:
    """Sucht ein Video auf YouTube."""
    webbrowser.open("https://www.youtube.com/results?search_query=" + urllib.parse.quote(search))
    return "YouTube-Suche geöffnet."


def system_status() -> str:
    """Zeigt CPU-, RAM-, Akku- und Festplattenauslastung."""
    bat = psutil.sensors_battery()
    disk = psutil.disk_usage(os.path.splitdrive(BASE)[0] + "\\" if os.name == "nt" else "/")
    return json.dumps({
        "cpu_prozent": psutil.cpu_percent(interval=0.5),
        "ram_prozent": psutil.virtual_memory().percent,
        "akku": f"{bat.percent}% {'(lädt)' if bat.power_plugged else ''}" if bat else "kein Akku",
        "festplatte_frei_gb": round(disk.free / 1e9, 1),
    }, ensure_ascii=False)


def find_files(name_part: str, folder: str = "~") -> str:
    """Sucht Dateien, deren Name name_part enthält (max. 20 Treffer). folder z. B. '~/Downloads'."""
    root = os.path.expanduser(folder)
    hits, start = [], time.time()
    for dp, dirs, files in os.walk(root):
        dirs[:] = [d for d in dirs if not d.startswith((".", "AppData", "node_modules"))]
        for f in files:
            if name_part.lower() in f.lower():
                hits.append(os.path.join(dp, f))
                if len(hits) >= 20:
                    return "\n".join(hits)
        if time.time() - start > 10:
            break
    return "\n".join(hits) or "Nichts gefunden."


def open_file(path: str) -> str:
    """Öffnet eine Datei oder einen Ordner mit dem Standardprogramm."""
    p = os.path.expanduser(path)
    if not os.path.exists(p):
        return "Pfad existiert nicht."
    os.startfile(p)  # nur Windows
    return f"Geöffnet: {p}"


def run_command(command: str) -> str:
    """Führt einen PowerShell-Befehl aus (fragt IMMER vorher nach). Nur für harmlose Dinge
    wie 'ipconfig', 'Get-Process', 'winget list'. Gibt die Ausgabe zurück."""
    if safety.blocked(command):
        return "Gesperrt: Dieser Befehl ist zu gefährlich und wird nicht ausgeführt."
    if not safety.confirm(f"PowerShell-Befehl ausführen: {command}", always=True):
        return "Vom Nutzer abgelehnt."
    try:
        r = subprocess.run(["powershell", "-NoProfile", "-Command", command],
                           capture_output=True, text=True, timeout=60)
        out = (r.stdout + r.stderr).strip()
        return out[-3000:] or "(keine Ausgabe)"
    except subprocess.TimeoutExpired:
        return "Zeitüberschreitung nach 60 s."


def volume(action: str) -> str:
    """Lautstärke: 'up', 'down' oder 'mute'."""
    key = {"up": "volumeup", "down": "volumedown", "mute": "volumemute"}.get(action, "volumemute")
    pyautogui.press(key, presses=1 if key == "volumemute" else 5)
    return f"Lautstärke: {action}"


def media(action: str) -> str:
    """Mediensteuerung: 'playpause', 'next' oder 'prev' (z. B. für Spotify)."""
    pyautogui.press({"next": "nexttrack", "prev": "prevtrack"}.get(action, "playpause"))
    return f"Medien: {action}"


def _mem() -> list:
    try:
        with open(MEM, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, json.JSONDecodeError):
        return []


def remember(fact: str) -> str:
    """Speichert dauerhaft eine Info über den Nutzer (z. B. Vorlieben, Termine)."""
    m = _mem()
    m.append({"fakt": fact, "datum": datetime.date.today().isoformat()})
    with open(MEM, "w", encoding="utf-8") as f:
        json.dump(m[-200:], f, indent=2, ensure_ascii=False)
    return "Gespeichert."


def recall() -> str:
    """Liest alle gespeicherten Infos über den Nutzer."""
    return json.dumps(_mem(), ensure_ascii=False) or "[]"


def set_timer(minutes: float, label: str = "Timer") -> str:
    """Stellt einen Timer. Nach Ablauf meldet sich der Assistent per Sprache."""
    def done():
        _speak["fn"](f"Ihr Timer '{label}' ist abgelaufen.")
    threading.Timer(minutes * 60, done).start()
    return f"Timer '{label}' auf {minutes} Minuten gestellt."


TOOLS = [get_time, open_app, open_website, youtube, system_status, find_files, open_file,
         run_command, volume, media, remember, recall, set_timer]

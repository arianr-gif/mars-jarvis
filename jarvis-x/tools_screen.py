"""Bildschirmsteuerung: sehen (Gemini Vision), finden, klicken, tippen, scrollen."""
import json
import re
import time

import pyautogui
from PIL import Image

import safety

_ctx = {"client": None, "model": None}


def init(client, vision_model: str):
    _ctx["client"] = client
    _ctx["model"] = vision_model


def _shot(max_w: int = 1600) -> Image.Image:
    img = pyautogui.screenshot()
    if img.width > max_w:
        img = img.resize((max_w, int(img.height * max_w / img.width)))
    return img


def _vision(prompt: str) -> str:
    resp = _ctx["client"].models.generate_content(model=_ctx["model"], contents=[_shot(), prompt])
    return (resp.text or "").strip()


# ---------- Werkzeuge für die KI (Docstrings = Beschreibung für das Modell) ----------

def look_at_screen(question: str) -> str:
    """Macht einen Screenshot und beantwortet eine Frage dazu (z. B. 'Was ist gerade offen?',
    'Welche Fehlermeldung steht da?'). Nutze das, bevor du klickst, um den Zustand zu prüfen."""
    return _vision(
        "Du siehst einen Screenshot vom Windows-PC des Nutzers. Beantworte knapp und genau auf Deutsch: "
        + question
    )


def find_on_screen(description: str) -> str:
    """Sucht ein sichtbares Element (Button, Feld, Icon, Text) auf dem Bildschirm und gibt
    seine Pixel-Koordinaten x,y zurück. Beispiel: find_on_screen('Senden-Button im Chatfenster')."""
    sw, sh = pyautogui.size()
    raw = _vision(
        "Finde dieses Element auf dem Screenshot: '" + description + "'. "
        'Antworte NUR mit JSON: {"found": true, "point": [y, x]} mit y und x normiert auf 0-1000 '
        '(Mittelpunkt des Elements), oder {"found": false}.'
    )
    m = re.search(r"\{.*\}", raw, re.S)
    try:
        data = json.loads(m.group(0)) if m else {}
    except json.JSONDecodeError:
        data = {}
    if not data.get("found") or "point" not in data:
        return f"Nicht gefunden: {description}"
    y, x = data["point"]
    px, py = int(x / 1000 * sw), int(y / 1000 * sh)
    return json.dumps({"x": px, "y": py, "element": description})


def click(x: int, y: int, button: str = "left", double: bool = False) -> str:
    """Klickt an Pixel-Position x,y. button: 'left' oder 'right'. double=True für Doppelklick."""
    if not safety.confirm(f"{'Doppel' if double else ''}klick ({button}) bei {x},{y}"):
        return "Vom Nutzer abgelehnt."
    pyautogui.moveTo(x, y, duration=0.25)
    pyautogui.click(x, y, clicks=2 if double else 1, button=button)
    time.sleep(0.4)
    return f"Geklickt bei {x},{y}."


def click_element(description: str, double: bool = False) -> str:
    """Findet ein Element per Beschreibung und klickt darauf (Kombination aus find + click)."""
    res = find_on_screen(description)
    if res.startswith("Nicht"):
        return res
    p = json.loads(res)
    return click(p["x"], p["y"], double=double)


def type_text(text: str, press_enter: bool = False) -> str:
    """Tippt Text an der aktuellen Cursor-Position (Umlaute werden über die Zwischenablage eingefügt)."""
    if not safety.confirm(f"tippen: '{text[:60]}'" + (" + Enter" if press_enter else "")):
        return "Vom Nutzer abgelehnt."
    import pyperclip
    old = pyperclip.paste()
    pyperclip.copy(text)
    pyautogui.hotkey("ctrl", "v")
    time.sleep(0.2)
    pyperclip.copy(old)
    if press_enter:
        pyautogui.press("enter")
    return "Getippt."


def press_keys(keys: str) -> str:
    """Drückt eine Taste oder Tastenkombination, z. B. 'enter', 'esc', 'ctrl+s', 'alt+tab', 'win+d'."""
    parts = [k.strip().lower() for k in keys.split("+") if k.strip()]
    if not safety.confirm(f"Tasten drücken: {keys}"):
        return "Vom Nutzer abgelehnt."
    pyautogui.hotkey(*parts) if len(parts) > 1 else pyautogui.press(parts[0])
    time.sleep(0.3)
    return f"Gedrückt: {keys}"


def scroll(amount: int) -> str:
    """Scrollt. Positiv = nach oben, negativ = nach unten (z. B. -5)."""
    pyautogui.scroll(amount * 100)
    return f"Gescrollt: {amount}"


def wait(seconds: float) -> str:
    """Wartet kurz, z. B. bis ein Programm geladen ist (max. 15 Sekunden)."""
    time.sleep(max(0.1, min(seconds, 15)))
    return "Gewartet."


TOOLS = [look_at_screen, find_on_screen, click, click_element, type_text, press_keys, scroll, wait]

"""Startpunkt.  Starten mit:  py main.py
Befehle im Textmodus:  /stimme  /text  /reset  /sicher an|aus  /exit
"""
import ctypes
import os
import sys

# Richtige Pixel-Koordinaten bei Windows-Skalierung (125 %, 150 % ...)
if os.name == "nt":
    try:
        ctypes.windll.shcore.SetProcessDpiAwareness(2)
    except Exception:
        pass
try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:
    pass

import config
import safety
from brain import Brain

CYAN, DIM, RESET = "\033[96m", "\033[90m", "\033[0m"


def setup_wizard(cfg):
    print(f"{CYAN}=== Ersteinrichtung ==={RESET}")
    print("Kostenlosen Gemini-Key holen: https://aistudio.google.com/apikey")
    while not cfg["api_key"]:
        cfg["api_key"] = input("API-Key einfügen: ").strip()
    n = input(f"Name des Assistenten [{cfg['name']}]: ").strip()
    if n:
        cfg["name"], cfg["wake_word"] = n, n.lower()
    t = input(f"Wie soll er dich nennen? [{cfg['user_title']}]: ").strip()
    if t:
        cfg["user_title"] = t
    config.save(cfg)


def main():
    cfg = config.load()
    if not cfg["api_key"]:
        setup_wizard(cfg)

    voice = None
    speak_fn = lambda s: print(f"{CYAN}{cfg['name']}:{RESET} {s}")

    def say(text):
        print(f"{CYAN}{cfg['name']}:{RESET} {text}")
        if voice and cfg["speak_replies"]:
            from voice import speak
            speak(text)

    def ask_yes_no(question):
        if voice:
            say(question + " Ja oder nein?")
            ans = voice.listen(timeout=6, limit=4).lower()
            print(f"{DIM}(gehört: {ans}){RESET}")
            return any(w in ans for w in ("ja", "ok", "mach", "klar", "yes"))
        return input(f"{DIM}{question} [j/n] {RESET}").strip().lower().startswith(("j", "y"))

    def enable_voice():
        nonlocal voice
        try:
            from voice import Voice
            voice = Voice(cfg["language"])
            return True
        except Exception as e:
            print(f"Sprachmodus nicht verfügbar ({e}). Bleibe im Textmodus.")
            voice = None
            return False

    safety.setup(cfg["confirm_actions"], ask_yes_no)
    brain = Brain(cfg, speak_fn=say)

    if cfg["voice_mode"]:
        enable_voice()

    say(f"Systeme online. Wie kann ich helfen, {cfg['user_title']}?")
    print(f"{DIM}Notaus: Maus in eine Bildschirmecke ziehen oder Strg+C. "
          f"Befehle: /stimme /text /reset /sicher an|aus /exit{RESET}")

    while True:
        try:
            if voice:
                print(f"{DIM}... warte auf '{cfg['wake_word']}' ...{RESET}")
                heard = voice.listen(limit=12)
                if not heard or cfg["wake_word"] not in heard.lower():
                    continue
                text = heard.lower().split(cfg["wake_word"], 1)[1].strip(" ,.!?")
                if not text:
                    say("Ja?")
                    text = voice.listen(timeout=8, limit=15)
                print(f"Du: {text}")
            else:
                text = input("Du: ").strip()

            if not text:
                continue
            low = text.lower()
            if low in ("/exit", "exit", "tschüss", "beenden"):
                say("Bis später.")
                break
            if low == "/reset":
                brain.reset(); say("Gesprächsverlauf gelöscht."); continue
            if low == "/stimme":
                if enable_voice():
                    say(f"Sprachmodus aktiv. Sag '{cfg['name']}' und dann deinen Wunsch.")
                continue
            if low == "/text":
                voice = None; print("Textmodus."); continue
            if low.startswith("/sicher"):
                on = "aus" not in low
                safety.setup(on, ask_yes_no)
                print(f"Nachfragen vor Aktionen: {'AN' if on else 'AUS'}")
                continue

            print(f"{DIM}denke nach ...{RESET}")
            say(brain.ask(text))
        except KeyboardInterrupt:
            print("\nAbgebrochen.")
            break
        except Exception as e:  # z. B. pyautogui FailSafe (Maus in Ecke)
            print(f"Gestoppt: {e}")


if __name__ == "__main__":
    main()

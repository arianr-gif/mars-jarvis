"""Einstellungen laden/speichern (config.json neben main.py)."""
import json
import os

BASE = os.path.dirname(os.path.abspath(__file__))
PATH = os.path.join(BASE, "config.json")

DEFAULTS = {
    "api_key": "",
    "model": "gemini-3.5-flash-lite",       # Hauptmodell (Denken + Werkzeuge)
    "vision_model": "gemini-3.5-flash-lite",  # Modell zum Bildschirm-Ansehen
    "name": "JARVIS",
    "user_title": "Sir",
    "wake_word": "jarvis",
    "voice_mode": False,               # True = Mikrofon + Sprachausgabe
    "speak_replies": True,
    "language": "de-DE",
    "confirm_actions": True,           # vor Klicks/Tippen/Befehlen nachfragen
    "max_steps": 30,                   # max. Werkzeug-Schritte pro Auftrag
    # --- Telefon-Agent (optional, siehe README) ---
    "owner_name": "",                  # dein Name, so stellt sich der Anrufer vor
    "callback_number": "",             # optional: Rückrufnummer, die er nennen darf
    "vapi_api_key": "",                # Vapi Private Key
    "vapi_phone_number_id": "",        # ID der Nummer in Vapi (Twilio-Import)
    "voice_id": "",                    # optional: ElevenLabs Voice-ID
    "call_llm": "gpt-4o-mini",
}


def load() -> dict:
    cfg = dict(DEFAULTS)
    if os.path.exists(PATH):
        with open(PATH, encoding="utf-8") as f:
            cfg.update(json.load(f))
    return cfg


def save(cfg: dict) -> None:
    with open(PATH, "w", encoding="utf-8") as f:
        json.dump(cfg, f, indent=2, ensure_ascii=False)

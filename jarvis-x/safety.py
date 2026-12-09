"""Sicherheitsschicht: Nachfragen vor riskanten Aktionen, Notaus, Sperrliste."""
import re

import pyautogui

# Notaus: Maus in eine Bildschirmecke ziehen -> pyautogui bricht sofort ab.
pyautogui.FAILSAFE = True
pyautogui.PAUSE = 0.15

# Befehle, die NIE automatisch laufen dürfen.
BLOCKED = [
    r"\bformat\b", r"\bdiskpart\b", r"\bbcdedit\b", r"rm\s+-rf", r"\bdel\s+/s",
    r"remove-item.*-recurse", r"\bshutdown\b", r"\breg\s+delete\b", r"\bcipher\s+/w",
    r"set-executionpolicy", r"\bvssadmin\b", r"\btakeown\b", r"\bicacls\b",
]

_state = {"confirm": True, "ask": None}


def setup(confirm: bool, ask_fn):
    """ask_fn(frage) -> bool. Wird von main.py gesetzt (Tastatur oder Stimme)."""
    _state["confirm"] = confirm
    _state["ask"] = ask_fn


def confirm(action: str, always: bool = False) -> bool:
    """Fragt den Nutzer, bevor eine Aktion ausgeführt wird."""
    if not (always or _state["confirm"]):
        return True
    ask = _state["ask"] or (lambda q: input(f"{q} [j/n] ").strip().lower().startswith("j"))
    return ask(f"Darf ich: {action}?")


def blocked(command: str) -> bool:
    c = command.lower()
    return any(re.search(p, c) for p in BLOCKED)

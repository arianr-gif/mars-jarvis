"""JARVIS X als Hintergrund-Dienst für den Web-Jarvis (https://arianr-gif.github.io/mars-jarvis/).

Start: START-JARVIS-X.bat (oder: python server.py)
Der Web-Jarvis schickt Aufgaben an http://127.0.0.1:47801. Geschützt wie der PC-Helfer:
nur die Jarvis-Webseite darf zugreifen, und nur mit dem Schlüssel aus token.txt des PC-Helfers.
Rückfragen ("Darf ich klicken …?") erscheinen im Web-Jarvis und werden dort mit Ja/Nein beantwortet.
"""
import ctypes
import glob
import json
import os
import secrets
import sys
import threading
import time
import uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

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

PORT = 47801
ORIGINS = {"https://arianr-gif.github.io"}
HERE = os.path.dirname(os.path.abspath(__file__))


def tokens() -> set:
    """Akzeptiert den Schlüssel des PC-Helfers (alle Versionen in Downloads) und einen eigenen."""
    found = set()
    home = os.path.expanduser("~")
    pats = [os.path.join(home, "Downloads", "Jarvis-PC-Helfer*", "**", "token.txt"),
            os.path.join(home, "Desktop", "Jarvis-PC-Helfer*", "**", "token.txt"),
            os.path.join(HERE, "token.txt")]
    for p in pats:
        for f in glob.glob(p, recursive=True):
            try:
                t = open(f, encoding="utf-8-sig").read().strip()
                if len(t) >= 16:
                    found.add(t)
            except OSError:
                pass
    if not found:  # kein PC-Helfer da → eigenen Schlüssel erzeugen
        t = secrets.token_hex(16)
        open(os.path.join(HERE, "token.txt"), "w").write(t)
        found.add(t)
        print("Neuer Schlüssel in token.txt – in Jarvis unter Einstellungen → PC-Helfer einfügen.")
    return found


TOKENS = tokens()


def main_token() -> str:
    """Der Schlüssel, den Jarvis bekommen soll: der neueste vom PC-Helfer, sonst der eigene."""
    home = os.path.expanduser("~")
    files = glob.glob(os.path.join(home, "Downloads", "Jarvis-PC-Helfer*", "**", "token.txt"), recursive=True)
    files += glob.glob(os.path.join(home, "Desktop", "Jarvis-PC-Helfer*", "**", "token.txt"), recursive=True)
    files += glob.glob(os.path.join(HERE, "token.txt"))
    files.sort(key=os.path.getmtime, reverse=True)
    for f in files:
        try:
            t = open(f, encoding="utf-8-sig").read().strip()
            if t in TOKENS:
                return t
        except OSError:
            pass
    return next(iter(TOKENS))


PAIR_LOCK = threading.Lock()


def confirm_pairing() -> bool:
    """Zeigt auf dem PC ein Windows-Fenster: Darf sich Jarvis verbinden? (Ja/Nein)"""
    if os.name != "nt":
        return False
    MB_YESNO, MB_ICONQUESTION, MB_TOPMOST, MB_SETFOREGROUND = 0x4, 0x20, 0x40000, 0x10000
    r = ctypes.windll.user32.MessageBoxW(
        0, "Deine Jarvis-Webseite möchte sich mit diesem PC verbinden (PC-Helfer und JARVIS X).\n\n"
           "Nur auf Ja klicken, wenn du das gerade selbst in Jarvis angeklickt hast.",
        "Jarvis verbinden?", MB_YESNO | MB_ICONQUESTION | MB_TOPMOST | MB_SETFOREGROUND)
    return r == 6
JOBS = {}
LOCK = threading.Lock()  # immer nur eine Aufgabe gleichzeitig am Bildschirm


class Job:
    def __init__(self, text):
        self.id = uuid.uuid4().hex[:12]
        self.text = text
        self.status = "running"   # running | ask | done
        self.question = ""
        self.reply = ""
        self.error = ""
        self.answer = None
        self.event = threading.Event()
        self.created = time.time()


_current = {"job": None}


def ask_web(question: str) -> bool:
    """Rückfrage an den Web-Jarvis schicken und bis zu 90 s auf Ja/Nein warten."""
    job = _current["job"]
    if not job:
        return False
    job.question, job.answer, job.status = question, None, "ask"
    job.event.clear()
    print(f"  ? {question}")
    ok = job.event.wait(90)
    job.status, job.question = "running", ""
    ans = bool(job.answer) if ok else False
    print(f"  → {'Ja' if ans else 'Nein / keine Antwort'}")
    return ans


def notify(text):
    print(f"JARVIS: {text}")


cfg = config.load()
if not cfg.get("api_key"):
    print("Kein Gemini-Schlüssel in config.json. Starte einmal main.py und gib ihn dort ein.")
    input("Enter zum Beenden")
    sys.exit(1)
safety.setup(cfg.get("confirm_actions", True), ask_web)
brain = Brain(cfg, speak_fn=notify)


def run(job: Job):
    with LOCK:
        _current["job"] = job
        print(f"\nAUFGABE: {job.text}")
        try:
            reply = brain.ask(job.text)
            if reply.startswith("Ich bin gerade im Limit"):
                job.error = "limit"
            elif reply.startswith("Mein API-Key"):
                job.error = "key"
            elif reply.startswith("Fehler:"):
                job.error = "error"
            job.reply = reply
        except Exception as e:  # z. B. Notaus (Maus in Ecke)
            job.reply, job.error = f"Abgebrochen: {e}", "error"
        job.status = "done"
        _current["job"] = None
        print(f"JARVIS: {job.reply}")


class H(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def cors(self):
        o = self.headers.get("Origin", "")
        if o in ORIGINS:
            self.send_header("Access-Control-Allow-Origin", o)
            self.send_header("Vary", "Origin")
            self.send_header("Access-Control-Allow-Headers", "Content-Type, X-Jarvis-Token")
            self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
            self.send_header("Access-Control-Allow-Private-Network", "true")
        return o in ORIGINS

    def send(self, code, obj):
        b = json.dumps(obj, ensure_ascii=False).encode()
        self.send_response(code)
        self.cors()
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(b)))
        self.end_headers()
        self.wfile.write(b)

    def do_OPTIONS(self):
        self.send_response(204 if self.headers.get("Origin", "") in ORIGINS else 403)
        self.cors()
        self.end_headers()

    def ok(self):
        if self.headers.get("Origin", "") not in ORIGINS:
            self.send(403, {"ok": False, "error": "origin"}); return False
        if self.headers.get("X-Jarvis-Token", "") not in TOKENS:
            self.send(401, {"ok": False, "error": "token"}); return False
        return True

    def body(self):
        n = int(self.headers.get("Content-Length") or 0)
        try:
            return json.loads(self.rfile.read(n) or b"{}")
        except ValueError:
            return {}

    def do_GET(self):
        path, _, q = self.path.partition("?")
        if path == "/pair":  # Kopplung: nur die Jarvis-Webseite, nur nach "Ja" am PC
            if self.headers.get("Origin", "") not in ORIGINS:
                return self.send(403, {"ok": False, "error": "origin"})
            if not PAIR_LOCK.acquire(blocking=False):
                return self.send(429, {"ok": False, "error": "busy"})
            try:
                print("Kopplungsanfrage von Jarvis – bitte am PC bestätigen.")
                if confirm_pairing():
                    print("Kopplung bestätigt.")
                    return self.send(200, {"ok": True, "token": main_token()})
                print("Kopplung abgelehnt.")
                return self.send(200, {"ok": False, "error": "denied"})
            finally:
                PAIR_LOCK.release()
        if not self.ok():
            return
        if path == "/ping":
            return self.send(200, {"ok": True, "name": "JARVIS X", "version": 1, "busy": _current["job"] is not None})
        if path == "/job":
            jid = dict(p.split("=", 1) for p in q.split("&") if "=" in p).get("id", "")
            j = JOBS.get(jid)
            if not j:
                return self.send(404, {"ok": False})
            return self.send(200, {"ok": True, "status": j.status, "question": j.question, "reply": j.reply, "error": j.error})
        self.send(404, {"ok": False})

    def do_POST(self):
        if not self.ok():
            return
        b = self.body()
        if self.path == "/ask":
            text = str(b.get("text", "")).strip()
            if not text:
                return self.send(400, {"ok": False})
            if b.get("reset"):
                brain.reset()
            j = Job(text)
            JOBS[j.id] = j
            for k in [k for k, v in JOBS.items() if time.time() - v.created > 3600]:
                JOBS.pop(k, None)
            threading.Thread(target=run, args=(j,), daemon=True).start()
            return self.send(200, {"ok": True, "id": j.id})
        if self.path == "/answer":
            j = JOBS.get(str(b.get("id", "")))
            if not j or j.status != "ask":
                return self.send(409, {"ok": False})
            j.answer = bool(b.get("yes"))
            j.event.set()
            return self.send(200, {"ok": True})
        if self.path == "/reset":
            brain.reset()
            return self.send(200, {"ok": True})
        self.send(404, {"ok": False})


if __name__ == "__main__":
    srv = ThreadingHTTPServer(("127.0.0.1", PORT), H)
    print("JARVIS X läuft im Hintergrund für deinen Jarvis.")
    print(f"Adresse: http://127.0.0.1:{PORT}  ·  Schlüssel: der vom PC-Helfer")
    print("Rückfragen erscheinen in Jarvis. Notaus: Maus in eine Bildschirmecke ziehen.")
    print("Dieses Fenster offen lassen.\n")
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass

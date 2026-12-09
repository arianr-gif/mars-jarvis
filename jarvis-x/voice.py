"""Sprache: Mikrofon -> Text (Google Speech, kostenlos) und Text -> Sprache (Windows-Stimme)."""
import threading

import pyttsx3
import speech_recognition as sr

_lock = threading.Lock()


class Voice:
    def __init__(self, language="de-DE"):
        self.language = language
        self.rec = sr.Recognizer()
        self.rec.pause_threshold = 0.8
        self.mic = sr.Microphone()
        with self.mic as src:
            self.rec.adjust_for_ambient_noise(src, duration=1)

    def listen(self, timeout=None, limit=15) -> str:
        with self.mic as src:
            try:
                audio = self.rec.listen(src, timeout=timeout, phrase_time_limit=limit)
            except sr.WaitTimeoutError:
                return ""
        try:
            return self.rec.recognize_google(audio, language=self.language)
        except (sr.UnknownValueError, sr.RequestError):
            return ""


def speak(text: str):
    """Spricht Text mit einer installierten Windows-Stimme (deutsch, falls vorhanden)."""
    with _lock:
        eng = pyttsx3.init()
        for v in eng.getProperty("voices"):
            if "german" in v.name.lower() or "deutsch" in v.name.lower() or "de" in str(v.languages).lower():
                eng.setProperty("voice", v.id)
                break
        eng.setProperty("rate", 185)
        eng.say(text)
        eng.runAndWait()
        eng.stop()

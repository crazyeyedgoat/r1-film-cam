"""Scrapwire's voice: Piper text-to-speech, run on the Pi (free, offline, nothing leaves the network).

The G1 asks POST /api/tts {"text": ...} and gets a WAV back. goat_os adds the grit (pitch, crush, radio)
on the device with Web Audio, so this only makes a clean voice.

  GOATOS_VOICE   Piper voice name (default en_US-ryan-medium). Downloaded once into $FILMLAB_DATA/voices.
  GOATOS_VOICE_SPEED  phoneme length: >1 is slower (default 0.95; goat_os slows the tape down after)
"""
from __future__ import annotations

import io
import logging
import os
import threading
import wave
from pathlib import Path

log = logging.getLogger("voice")

VOICE = os.environ.get("GOATOS_VOICE", "en_US-ryan-medium")
SPEED = float(os.environ.get("GOATOS_VOICE_SPEED", "0.95"))
VOICE_DIR = Path(os.environ.get("FILMLAB_DATA", "data")) / "voices"
MAX_CHARS = 1200

_lock = threading.Lock()
_voice = None


def _load():
    global _voice
    if _voice is not None:
        return _voice
    from piper_tts import PiperVoice
    model = VOICE_DIR / f"{VOICE}.onnx"
    if not model.exists():
        from piper_tts.download_voices import download_voice
        VOICE_DIR.mkdir(parents=True, exist_ok=True)
        log.info("downloading voice %s", VOICE)
        download_voice(VOICE, VOICE_DIR)
    _voice = PiperVoice.load(model)
    log.info("voice %s loaded", VOICE)
    return _voice


def speak_wav(text: str) -> bytes:
    from piper_tts import SynthesisConfig
    text = " ".join(text.split())[:MAX_CHARS]
    buf = io.BytesIO()
    with _lock:                                   # one at a time: the Pi has better things to do
        v = _load()
        with wave.open(buf, "wb") as w:
            v.synthesize_wav(text, w, syn_config=SynthesisConfig(length_scale=SPEED))
    return buf.getvalue()


def warm():
    """load the model in the background at start-up, so the first reply isn't slow"""
    def go():
        try:
            with _lock:
                _load()
        except Exception as e:                    # no voice is fine: goat_os falls back to the phone's own
            log.warning("voice not ready: %s", e)
    threading.Thread(target=go, daemon=True).start()

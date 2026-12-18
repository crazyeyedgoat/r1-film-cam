"""Claude for goat_os: chat and translation, run on the Pi so the API key never leaves it."""
from __future__ import annotations

import os

MODEL = os.environ.get("GOATOS_MODEL", os.environ.get("FILMLAB_MODEL", "claude-sonnet-5-5"))

SYSTEM = """You are Claude, running on goat_os: a custom, grimy cyberpunk OS on a Rabbit r1 handheld.
Replies are read on a tiny 240x282 screen and spoken aloud, so keep them short: one to three sentences,
plain text, no markdown, no lists, no emoji. Lowercase is fine. Be direct and a little dry."""

LANG_NAMES = {"fr": "French", "ja": "Japanese", "ko": "Korean", "es": "Spanish", "zh": "Mandarin Chinese (simplified)",
              "de": "German", "id": "Indonesian", "en": "English"}


def _client():
    if not os.environ.get("ANTHROPIC_API_KEY"):
        raise RuntimeError("no ANTHROPIC_API_KEY on the lab")
    import anthropic
    return anthropic.Anthropic()


def _text(msg):
    return "".join(b.text for b in msg.content if getattr(b, "type", "") == "text").strip()


def chat(text: str, history: list | None = None) -> str:
    msgs = []
    for h in (history or [])[-10:]:
        if h.get("role") in ("user", "assistant") and isinstance(h.get("text"), str):
            msgs.append({"role": h["role"], "content": h["text"][:2000]})
    msgs.append({"role": "user", "content": text[:4000]})
    # the API wants alternating turns starting with the user
    while msgs and msgs[0]["role"] != "user":
        msgs.pop(0)
    msg = _client().messages.create(model=MODEL, max_tokens=400, system=SYSTEM, messages=msgs)
    return _text(msg)


def translate(text: str, to: str, frm: str = "auto") -> str:
    target = LANG_NAMES.get(to, to)
    source = "" if frm == "auto" else f" from {LANG_NAMES.get(frm, frm)}"
    msg = _client().messages.create(
        model=MODEL, max_tokens=400,
        system="You are a live speech translator. Output only the translation, nothing else: no quotes, notes or romanisation.",
        messages=[{"role": "user", "content": f"Translate this{source} into {target}, as naturally as a local would say it:\n\n{text[:2000]}"}],
    )
    return _text(msg)

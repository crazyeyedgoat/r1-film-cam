"""The lab tech: Claude looks at each frame and decides how to 'develop' it.

Claude never touches pixels. It picks a few settings for the darkroom code
and writes the scrawl you'd find on the back of the print.
Without ANTHROPIC_API_KEY the lab still works, it just uses defaults and no captions.
"""
from __future__ import annotations

import base64
import json
import logging
import os
import re

import cv2

from .cameras import CAMERAS
from .film import DEFAULT_TWEAKS

log = logging.getLogger("filmlab.lab")

MODEL = os.environ.get("FILMLAB_MODEL", "claude-sonnet-5-5")

PROMPT = """You're the tech at a 1-hour photo lab in {year}. A customer dropped off a roll shot on a {camera}.
Look at this frame and decide how it would have come out on that camera, then write a short caption
like someone scribbled on the back of the print in biro.

Reply with JSON only, no other text:
{{
  "scene": "a few words: what and where (e.g. 'cat on couch, night, indoors')",
  "flash": 0.0-1.0,      // would the auto flash have fired? night/indoor close-ups ~0.8-1, daylight outdoors 0-0.2
  "exposure": -1.0-1.0,  // cheap meters got it wrong: backlit = under, dim room with flash = slightly over
  "warmth": -1.0-1.0,    // tungsten indoors = warm, shade/overcast = cool
  "light_leak": true/false, // only for film cameras, and only rarely (roughly 1 in 8 frames)
  "caption": "max 8 words, lowercase, casual, era-appropriate, no hashtags or emoji"
}}"""


def _thumb_b64(img_bgr, max_side=768):
    h, w = img_bgr.shape[:2]
    s = max_side / max(h, w)
    if s < 1:
        img_bgr = cv2.resize(img_bgr, (int(w * s), int(h * s)), interpolation=cv2.INTER_AREA)
    ok, buf = cv2.imencode(".jpg", img_bgr, [cv2.IMWRITE_JPEG_QUALITY, 80])
    return base64.standard_b64encode(buf.tobytes()).decode()


def _clamp(v, lo, hi, default):
    try:
        return max(lo, min(hi, float(v)))
    except (TypeError, ValueError):
        return default


def read_frame(img_bgr, camera: str) -> dict:
    """Returns {'tweaks': {...}, 'caption': str, 'scene': str}. Never raises."""
    fallback = {"tweaks": dict(DEFAULT_TWEAKS), "caption": "", "scene": ""}
    if not os.environ.get("ANTHROPIC_API_KEY"):
        return fallback
    cam = CAMERAS[camera]
    try:
        import anthropic
        client = anthropic.Anthropic()
        msg = client.messages.create(
            model=MODEL,
            max_tokens=300,
            messages=[{
                "role": "user",
                "content": [
                    {"type": "image", "source": {"type": "base64", "media_type": "image/jpeg",
                                                 "data": _thumb_b64(img_bgr)}},
                    {"type": "text", "text": PROMPT.format(year=cam["era_year"], camera=cam["name"])},
                ],
            }],
        )
        text = "".join(b.text for b in msg.content if getattr(b, "type", "") == "text")
        m = re.search(r"\{.*\}", text, re.S)
        data = json.loads(m.group(0)) if m else {}
    except Exception as e:  # network down, bad key, odd reply: still develop the photo
        log.warning("lab read failed, using defaults: %s", e)
        return fallback

    tweaks = {
        "flash": _clamp(data.get("flash"), 0, 1, 0.5),
        "exposure": _clamp(data.get("exposure"), -1, 1, 0.0),
        "warmth": _clamp(data.get("warmth"), -1, 1, 0.0),
        "light_leak": bool(data.get("light_leak")) and cam["kind"] == "film",
    }
    caption = str(data.get("caption", ""))[:80]
    return {"tweaks": tweaks, "caption": caption, "scene": str(data.get("scene", ""))[:80]}


REEL_PROMPT = """You're the tech at a film lab in {year}. A customer dropped off a reel shot on {stock}.
You get one still from each take, in order ({n} takes). Decide how to print each take, then name the reel
the way someone would scribble it on the tin.

Reply with JSON only, no other text:
{{
  "title": "max 5 words, lowercase, dry or a bit ominous, about what is really in the shots, no emoji",
  "takes": [   // exactly {n} entries, same order
    {{"exposure": -1.0-1.0,  // push dark takes up a little, pull blown-out ones down
      "warmth": -1.0-1.0,
      "caption": "max 7 words, lowercase, like a note on an edit list"}}
  ]
}}"""


def read_reel(stills, stock) -> dict:
    """{'title': str, 'takes': [{'exposure','warmth','caption'}]}. Never raises; works without a key."""
    takes = []
    for im in stills:                                     # no Claude: lift dark takes, calm bright ones
        m = float(cv2.cvtColor(im, cv2.COLOR_BGR2GRAY).mean())
        takes.append({"exposure": round(_clamp((95 - m) / 140, -.35, .5, 0), 2), "warmth": 0.0, "caption": ""})
    out = {"title": "", "takes": takes}
    if not os.environ.get("ANTHROPIC_API_KEY") or not stills:
        return out
    try:
        import anthropic
        content = [{"type": "image", "source": {"type": "base64", "media_type": "image/jpeg", "data": _thumb_b64(im, 480)}} for im in stills[:20]]
        content.append({"type": "text", "text": REEL_PROMPT.format(year=stock["year"], stock=stock["name"], n=len(stills[:20]))})
        msg = anthropic.Anthropic().messages.create(model=MODEL, max_tokens=1500, messages=[{"role": "user", "content": content}])
        text = "".join(b.text for b in msg.content if getattr(b, "type", "") == "text")
        data = json.loads(re.search(r"\{.*\}", text, re.S).group(0))
        out["title"] = str(data.get("title", "")).strip()[:48]
        for t, d in zip(takes, data.get("takes") or []):
            t.update(exposure=_clamp(d.get("exposure"), -1, 1, t["exposure"]), warmth=_clamp(d.get("warmth"), -1, 1, 0.0),
                     caption=str(d.get("caption", ""))[:80])
    except Exception as e:
        log.warning("reel read failed, using defaults: %s", e)
    return out

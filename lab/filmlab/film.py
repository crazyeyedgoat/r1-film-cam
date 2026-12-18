"""The darkroom: turns a clean modern photo into a 90s/00s camera shot.

Everything stays uint8 and goes through OpenCV so it runs fine on a Raspberry Pi.

Quick test without the server:
    python -m filmlab.film in.jpg out.jpg --camera cybershot --flash 0.8
"""
from __future__ import annotations

import argparse
import datetime as dt
import random

import cv2
import numpy as np

from .cameras import CAMERAS, DEFAULT_CAMERA

DEFAULT_TWEAKS = {"exposure": 0.0, "warmth": 0.0, "flash": 0.5, "light_leak": False}


# ---------- helpers -------------------------------------------------------

def _crop_resize(img, size):
    tw, th = size
    h, w = img.shape[:2]
    target = tw / th
    if w / h > target:            # too wide -> trim sides
        nw = int(h * target)
        x = (w - nw) // 2
        img = img[:, x:x + nw]
    else:                         # too tall -> trim top/bottom
        nh = int(w / target)
        y = (h - nh) // 2
        img = img[y:y + nh]
    return cv2.resize(img, (tw, th), interpolation=cv2.INTER_AREA)


def _tone_lut(cam, tweaks):
    """One 256-entry LUT per channel: exposure, colour cast, contrast, clipping, lifted blacks."""
    x = np.arange(256, dtype=np.float32) / 255.0
    gain = 2.0 ** (0.7 * float(tweaks["exposure"]))
    b, g, r = cam["cast"]
    w = 0.07 * float(tweaks["warmth"])
    cast = (b - w, g, r + w)
    clip = cam["highlight_clip"]
    lift = cam["black_lift"] / 255.0
    k = cam["contrast"]
    chans = []
    for c in cast:
        y = np.clip(x * gain * c, 0, None)
        y = np.clip((y - 0.5) * k + 0.5, 0, None)               # contrast
        y = np.clip(y / clip, 0, 1)                              # highlights blow out early
        y = lift + y * (1 - lift)                                # milky blacks
        chans.append(np.clip(y * 255, 0, 255).astype(np.uint8))
    return np.dstack(chans).reshape(256, 1, 3)


def _radial(w, h, cx=0.5, cy=0.45):
    """Small normalised radius map (0 centre, ~1 corners), cheap to compute."""
    sw, sh = 160, int(160 * h / w)
    xs = (np.arange(sw, dtype=np.float32) / (sw - 1) - cx) * 2
    ys = (np.arange(sh, dtype=np.float32) / (sh - 1) - cy) * 2 * (h / w)
    return np.sqrt(xs[None, :] ** 2 + ys[:, None] ** 2) / 1.2, (sw, sh)


def _apply_gain_map(img, small_gain):
    h, w = img.shape[:2]
    gm = cv2.resize(small_gain.astype(np.float32), (w, h), interpolation=cv2.INTER_LINEAR)
    gm3 = cv2.merge([gm, gm, gm])
    return cv2.multiply(img, gm3, dtype=cv2.CV_8U)


def _flash(img, strength):
    if strength <= 0.01:
        return img
    h, w = img.shape[:2]
    r, _ = _radial(w, h, 0.5, 0.42)
    hot = np.exp(-(r ** 2) / 0.10)                # bright hotspot on the subject
    falloff = np.clip(r, 0, 1) ** 1.5             # background drops into darkness
    gain = 1 + strength * 0.55 * hot - strength * 0.55 * falloff
    out = _apply_gain_map(img, gain)
    # flash flattens and cools a touch
    return cv2.addWeighted(out, 1.0, np.full_like(out, (12, 6, 0)), strength * 0.6, 0)


def _bloom(img, amount):
    if amount <= 0:
        return img
    h, w = img.shape[:2]
    small = cv2.resize(img, (w // 4, h // 4), interpolation=cv2.INTER_AREA)
    gray = cv2.cvtColor(small, cv2.COLOR_BGR2GRAY)
    _, mask = cv2.threshold(gray, 215, 255, cv2.THRESH_TOZERO)
    glow = cv2.bitwise_and(small, small, mask=mask)
    glow = cv2.GaussianBlur(glow, (0, 0), sigmaX=max(w, h) / 160)
    glow = cv2.resize(glow, (w, h), interpolation=cv2.INTER_LINEAR)
    return cv2.addWeighted(img, 1.0, glow, amount, 0)


def _saturate(img, s):
    if abs(s - 1) < 0.01:
        return img
    hsv = cv2.cvtColor(img, cv2.COLOR_BGR2HSV)
    lut = np.clip(np.arange(256) * s, 0, 255).astype(np.uint8)
    hsv[..., 1] = cv2.LUT(hsv[..., 1], lut)
    return cv2.cvtColor(hsv, cv2.COLOR_HSV2BGR)


def _sharpen(img, s):
    if s <= 0:
        return img
    blur = cv2.GaussianBlur(img, (0, 0), 1.3)
    return cv2.addWeighted(img, 1 + s, blur, -s, 0)


def _noise(img, cam, rng):
    h, w = img.shape[:2]
    if cam["chroma_noise"]:
        # blotchy colour noise, like a cheap CCD in low light
        n = np.empty((h // 2, w // 2, 3), np.int16)
        cv2.randn(n, 0, cam["chroma_noise"])
        n = cv2.resize(n, (w, h), interpolation=cv2.INTER_LINEAR)
        img = cv2.add(img, n, dtype=cv2.CV_8U)
    if cam["luma_noise"]:
        n = np.empty((h, w), np.int16)
        cv2.randn(n, 0, cam["luma_noise"])
        img = cv2.add(img, cv2.merge([n, n, n]), dtype=cv2.CV_8U)
    if cam["grain"]:
        # film grain: slightly clumped, strongest in the midtones
        n = np.empty((h, w), np.int16)
        cv2.randn(n, 0, cam["grain"])
        n = cv2.GaussianBlur(n, (0, 0), 0.7)
        gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
        mid = cv2.LUT(gray, (np.sin(np.linspace(0, np.pi, 256)) * 0.7 * 255 + 0.3 * 255).astype(np.uint8))
        n = cv2.multiply(n, mid, scale=1 / 255, dtype=cv2.CV_16S)
        img = cv2.add(img, cv2.merge([n, n, n]), dtype=cv2.CV_8U)
    return img


def _vignette(img, amount):
    if amount <= 0:
        return img
    h, w = img.shape[:2]
    r, _ = _radial(w, h, 0.5, 0.5)
    return _apply_gain_map(img, 1 - amount * np.clip(r, 0, 1) ** 2.2)


def _light_leak(img, rng):
    h, w = img.shape[:2]
    sw, sh = 200, int(200 * h / w)
    side = rng.choice(["left", "right"])
    xs = np.linspace(0, 1, sw, dtype=np.float32)
    if side == "right":
        xs = xs[::-1]
    band = np.clip(1 - xs / rng.uniform(0.25, 0.5), 0, 1) ** 1.6
    ys = np.linspace(0, 1, sh, dtype=np.float32)
    vary = 0.6 + 0.4 * np.sin(ys * rng.uniform(2, 5) + rng.uniform(0, 6))
    m = np.clip(band[None, :] * vary[:, None] * 1.3, 0, 1)
    leak = np.dstack([m * 40, m * 120, m * 255]).astype(np.uint8)   # orange -> red, BGR
    leak = cv2.GaussianBlur(leak, (0, 0), 6)
    leak = cv2.resize(leak, (w, h), interpolation=cv2.INTER_LINEAR)
    inv = cv2.multiply(255 - img, 255 - leak, scale=1 / 255)          # screen blend
    return 255 - inv


# ---------- the orange date stamp ----------------------------------------

_SEGS = {  # a b c d e f g
    "0": "abcdef", "1": "bc", "2": "abged", "3": "abgcd", "4": "fgbc",
    "5": "afgcd", "6": "afgedc", "7": "abc", "8": "abcdefg", "9": "abcfgd",
}


def _seg_polys(x, y, dw, dh, t):
    """Polygons for each segment of a 7-segment digit at (x,y) top-left."""
    hh = dh / 2
    def hseg(cx, cy):
        return [(cx + t / 2, cy), (cx + t, cy - t / 2), (cx + dw - t, cy - t / 2),
                (cx + dw - t / 2, cy), (cx + dw - t, cy + t / 2), (cx + t, cy + t / 2)]
    def vseg(cx, cy):
        return [(cx, cy + t / 2), (cx + t / 2, cy + t), (cx + t / 2, cy + hh - t),
                (cx, cy + hh - t / 2), (cx - t / 2, cy + hh - t), (cx - t / 2, cy + t)]
    sk = dw * 0.12  # slight italic lean, like the real ones
    def lean(poly):
        return [(px + sk * (1 - (py - y) / dh), py) for px, py in poly]
    p = {
        "a": hseg(x, y), "g": hseg(x, y + hh), "d": hseg(x, y + dh),
        "f": vseg(x, y), "e": vseg(x, y + hh),
        "b": vseg(x + dw, y), "c": vseg(x + dw, y + hh),
    }
    return {k: np.array(lean(v), np.int32) for k, v in p.items()}


def _date_stamp(img, text, col=(40, 150, 255)):
    h, w = img.shape[:2]
    layer = np.zeros_like(img)
    dh = int(h * 0.055)
    dw = int(dh * 0.5)
    t = max(2, int(dh * 0.13))
    gap = int(dw * 0.55)
    # measure
    width = 0
    for ch in text:
        width += (dw + gap) if ch in _SEGS else (int(dw * 0.5) if ch == " " else int(dw * 0.4))
    x = w - width - int(w * 0.05)
    y = h - dh - int(h * 0.06)
    for ch in text:
        if ch in _SEGS:
            polys = _seg_polys(x, y, dw, dh, t)
            for s in _SEGS[ch]:
                cv2.fillPoly(layer, [polys[s]], col, lineType=cv2.LINE_AA)
            x += dw + gap
        elif ch == "'":
            cv2.line(layer, (x + int(dw * 0.25), y), (x + int(dw * 0.1), y + int(dh * 0.25)),
                     col, t, cv2.LINE_AA)
            x += int(dw * 0.4)
        else:
            x += int(dw * 0.5)
    # light burned into the emulsion: soft core + glow, added on top
    core = cv2.GaussianBlur(layer, (0, 0), max(0.8, dh / 40))
    small = cv2.resize(layer, (w // 4, h // 4), interpolation=cv2.INTER_AREA)
    glow = cv2.resize(cv2.GaussianBlur(small, (0, 0), max(1, dh / 18)), (w, h))
    out = cv2.add(img, core)
    return cv2.addWeighted(out, 1.0, glow, 0.9, 0)


# ---------- extra looks for the cyber presets ------------------------------

def _mono_tint(img, tint, amount=1.0):
    """Monochrome, then tinted (phosphor green, CCTV grey-green...)."""
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    b, g, r = tint
    lut = np.dstack([np.clip(np.arange(256) * c, 0, 255) for c in (b, g, r)]).astype(np.uint8).reshape(256, 1, 3)
    mono = cv2.LUT(cv2.merge([gray, gray, gray]), lut)
    return cv2.addWeighted(mono, amount, img, 1 - amount, 0) if amount < 1 else mono


def _split_tone(img, shadows, highlights, amount):
    """Push shadows toward one colour and highlights toward another (teal/amber etc)."""
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    w_hi = cv2.merge([gray, gray, gray])
    w_lo = 255 - w_hi
    sh = np.full_like(img, shadows)
    hi = np.full_like(img, highlights)
    tone = cv2.add(cv2.multiply(sh, w_lo, scale=1 / 255), cv2.multiply(hi, w_hi, scale=1 / 255))
    # soft-light-ish: blend the tone over the image, keeping luminance
    toned = cv2.addWeighted(img, 1.0, tone, amount, -amount * 128)
    return toned


def _scanlines(img, strength):
    h = img.shape[0]
    mask = np.ones((h, 1), np.float32)
    mask[1::2] = 1 - strength
    mask = np.repeat(mask, img.shape[1], axis=1)
    return cv2.multiply(img, cv2.merge([mask, mask, mask]), dtype=cv2.CV_8U)


_BAYER4 = (np.array([[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]], np.float32) / 16 - 0.5)


def _ps1(img, low_res, levels):
    """PlayStation-era look: tiny framebuffer, ordered dither, few colours, chunky pixels back up."""
    h, w = img.shape[:2]
    lw, lh = low_res
    small = cv2.resize(img, (lw, lh), interpolation=cv2.INTER_AREA)
    step = 255 / (levels - 1)
    tile = np.tile(_BAYER4, (lh // 4 + 1, lw // 4 + 1))[:lh, :lw]
    d = (tile * step).astype(np.int16)
    small = cv2.add(small, cv2.merge([d, d, d]), dtype=cv2.CV_8U)
    lut = (np.round(np.arange(256) / step) * step).clip(0, 255).astype(np.uint8)
    small = cv2.LUT(small, lut)
    return cv2.resize(small, (w, h), interpolation=cv2.INTER_NEAREST)


def _cctv_osd(img, when, cam_no):
    """Security-cam on-screen display: camera number, date and time in blocky white mono."""
    h, w = img.shape[:2]
    s = h / 480
    font = cv2.FONT_HERSHEY_PLAIN
    t = max(1, int(round(1.4 * s)))
    lines = [(f"CAM {cam_no:02d}", (int(18 * s), int(34 * s))),
             (when.strftime("%Y-%m-%d  %H:%M:%S"), (int(18 * s), h - int(20 * s))),
             ("REC", (w - int(80 * s), int(34 * s)))]
    for text, org in lines:
        cv2.putText(img, text, (org[0] + 1, org[1] + 1), font, 1.6 * s, (0, 0, 0), t + 1, cv2.LINE_8)
        cv2.putText(img, text, org, font, 1.6 * s, (235, 235, 235), t, cv2.LINE_8)
    cv2.circle(img, (w - int(96 * s), int(28 * s)), max(2, int(6 * s)), (40, 40, 230), -1)
    return img


def stamp_text(cam, when: dt.date, mode="era"):
    """'03 12 15 style. mode='era' uses the camera's era year (nobody ever set the clock right)."""
    year = cam["era_year"] if mode == "era" else when.year
    return f"'{year % 100:02d} {when.month:2d} {when.day:2d}".replace("  ", " ")


# ---------- main entry ----------------------------------------------------

def develop(img_bgr, camera=DEFAULT_CAMERA, tweaks=None, when=None, date_mode="era", seed=None):
    """Returns (developed_bgr_image, jpeg_bytes)."""
    cam = CAMERAS[camera]
    tw = {**DEFAULT_TWEAKS, **(tweaks or {})}
    rng = random.Random(seed)
    when = when or dt.date.today()

    img = _crop_resize(img_bgr, cam["resolution"])
    if cam["kind"] == "film":
        img = cv2.GaussianBlur(img, (0, 0), 0.8)          # cheap plastic lens
    if cam.get("soften"):
        img = cv2.GaussianBlur(img, (0, 0), cam["soften"])
    img = _flash(img, cam["flash"] * 1.6 * float(tw["flash"]))
    img = cv2.LUT(img, _tone_lut(cam, tw))
    img = _saturate(img, cam["saturation"])
    if cam.get("split_tone"):
        st = cam["split_tone"]
        img = _split_tone(img, st["shadows"], st["highlights"], st["amount"])
    if cam.get("mono_tint"):
        img = _mono_tint(img, cam["mono_tint"], cam.get("mono_amount", 1.0))
    img = _bloom(img, cam["bloom"])
    img = _sharpen(img, cam["sharpen"])
    img = _vignette(img, cam["vignette"])
    if cam["light_leak"] and (tw["light_leak"] or rng.random() < cam["light_leak"] * 0.5):
        img = _light_leak(img, rng)
    if cam.get("ps1"):
        img = _ps1(img, cam["ps1"]["res"], cam["ps1"]["levels"])
    img = _noise(img, cam, rng)
    if cam.get("scanlines"):
        img = _scanlines(img, cam["scanlines"])
    if cam.get("osd") == "cctv":
        stamp_time = when if isinstance(when, dt.datetime) else dt.datetime.combine(when, dt.datetime.now().time())
        img = _cctv_osd(img, stamp_time, cam.get("cam_no", 3))
    if cam["date_stamp"]:
        img = _date_stamp(img, stamp_text(cam, when, date_mode), cam.get("stamp_color", (40, 150, 255)))

    ok, buf = cv2.imencode(".jpg", img, [cv2.IMWRITE_JPEG_QUALITY, cam["jpeg_quality"]])
    if not ok:
        raise RuntimeError("JPEG encode failed")
    return cv2.imdecode(buf, cv2.IMREAD_COLOR), buf.tobytes()


def load_image(data: bytes):
    arr = np.frombuffer(data, np.uint8)
    img = cv2.imdecode(arr, cv2.IMREAD_COLOR)
    if img is None:
        raise ValueError("Couldn't read that image")
    return img


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description="Develop one photo through a vintage camera preset.")
    ap.add_argument("src")
    ap.add_argument("dst")
    ap.add_argument("--camera", default=DEFAULT_CAMERA, choices=sorted(CAMERAS))
    ap.add_argument("--exposure", type=float, default=0.0)
    ap.add_argument("--warmth", type=float, default=0.0)
    ap.add_argument("--flash", type=float, default=0.5)
    ap.add_argument("--leak", action="store_true")
    ap.add_argument("--real-date", action="store_true", help="stamp the real year instead of the camera's era")
    a = ap.parse_args()
    with open(a.src, "rb") as f:
        src = load_image(f.read())
    _, jpg = develop(src, a.camera,
                     {"exposure": a.exposure, "warmth": a.warmth, "flash": a.flash, "light_leak": a.leak},
                     date_mode="real" if a.real_date else "era")
    with open(a.dst, "wb") as f:
        f.write(jpg)
    print(f"developed -> {a.dst}")

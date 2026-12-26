"""The moving-picture darkroom: turns a clean clip from the G1 into a reel on 80s-00s stock.

ffmpeg decodes and encodes; every frame goes through OpenCV in between. All the maps (tone, vignette, grain)
are made once per take so a Pi 5 keeps up. Every take comes out in the same format, so splicing is a plain copy.
"""
from __future__ import annotations

import datetime as dt
import os
import random
import re
import subprocess
import wave
from pathlib import Path

import cv2
import numpy as np

from .film import _BAYER4, _radial, _split_tone, _tone_lut

W, H, FPS = 960, 720, 24
RATE = 44100
LEADER = 4.5                              # seconds of countdown and title

# "hd" stocks keep the extra detail of a phone camera.
# key: how the stock behaves. "fps" is how often the picture changes; "af" is what the microphone sounded like.
STOCKS = {
    "super8": {"hd": True, "name": "Super 8 home movie (1984)", "label": "super 8", "sub": "1984 / 18 fps", "year": 1984, "fps": 18,
               "cast": (.86, 1.0, 1.12), "contrast": 1.12, "black_lift": 16, "highlight_clip": .92, "sat": 1.12, "soft": 1.5, "grain": 17,
               "bloom": .3, "vig": .55, "weave": 3.2, "flicker": .07, "dust": True, "leak": True, "gate": True,
               "af": "highpass=f=180,lowpass=f=3800,volume=1.3", "bed": "projector"},
    "vhs": {"name": "VHS camcorder tape (1994)", "label": "vhs", "sub": "1994 / long play", "year": 1994, "fps": 24,
            "cast": (1.03, 1.0, 1.05), "contrast": 1.06, "black_lift": 20, "highlight_clip": .88, "sat": 1.35, "soft": 0, "grain": 8,
            "bloom": .25, "vig": .15, "tape": True, "osd": "vhs",
            "af": "highpass=f=90,lowpass=f=6500,vibrato=f=1.2:d=0.04", "bed": "hiss"},
    "minidv": {"name": "MiniDV handycam (2001)", "label": "minidv", "sub": "2001 / interlaced", "year": 2001, "fps": 24,
               "cast": (1.07, 1.0, .96), "contrast": 1.15, "black_lift": 6, "highlight_clip": .86, "sat": 1.1, "soft": 0, "sharp": .8, "grain": 6,
               "bloom": .3, "vig": .1, "comb": True, "osd": "dv", "af": "highpass=f=70,acompressor=threshold=0.1:ratio=4:makeup=2", "bed": None},
    "nightshot": {"name": "Infrared night vision camcorder (1999)", "label": "nightshot", "sub": "1999 / infrared", "year": 1999, "fps": 24,
                  "cast": (1, 1, 1), "contrast": 1.25, "black_lift": 10, "highlight_clip": .62, "mono": (.42, 1.05, .5), "sat": 1, "soft": 1.0, "grain": 20,
                  "bloom": .7, "vig": .75, "lines": .16, "osd": "night", "af": "highpass=f=200,lowpass=f=5000,volume=1.6", "bed": "hiss"},
    "bloodrave": {"hd": True, "name": "Cold teal club footage on 35mm (2002)", "label": "blood rave", "sub": "2002 / cold teal", "year": 2002, "fps": 24,
                  "cast": (1.06, 1.08, .8), "contrast": 1.32, "black_lift": 2, "highlight_clip": .86, "sat": .62, "soft": .7, "grain": 13,
                  "split": ((120, 95, 0), (150, 225, 165), .32), "bloom": .5, "vig": .5, "smear": .42, "bars": 1.85,
                  "af": "bass=g=7:f=80,lowpass=f=9000,acompressor=threshold=0.12:ratio=5:makeup=2", "bed": None},
    "sodium": {"hd": True, "name": "Rain-soaked megacity on 35mm (2001)", "label": "sodium", "sub": "2001 / street amber", "year": 2001, "fps": 24,
               "cast": (.86, 1.0, 1.12), "contrast": 1.2, "black_lift": 7, "highlight_clip": .86, "sat": 1.12, "soft": .8, "grain": 13,
               "split": ((130, 90, 0), (40, 160, 255), .34), "bloom": .85, "vig": .42, "bars": 1.85, "leak": True,
               "af": "aecho=0.8:0.6:60:0.22,lowpass=f=9500", "bed": None},
    "fmv": {"name": "32-bit console cutscene (1997)", "label": "psx fmv", "sub": "1997 / 15 fps", "year": 1997, "fps": 15,
            "cast": (1.04, 1.0, .96), "contrast": 1.12, "black_lift": 6, "highlight_clip": .95, "sat": 1.15, "soft": 0, "grain": 0,
            "bloom": 0, "vig": .1, "ps1": (320, 240, 9), "af": "lowpass=f=5000,acrusher=bits=7:mode=log:samples=4:mix=0.7", "bed": None},
    "cctv": {"name": "Sector security camera (2003)", "label": "cctv", "sub": "2003 / 6 fps", "year": 2003, "fps": 6,
             "cast": (1, 1, 1), "contrast": 1.15, "black_lift": 16, "highlight_clip": .84, "mono": (.93, 1.0, .9), "sat": 1, "soft": 1.6, "sharp": .9, "grain": 9,
             "bloom": .3, "vig": .3, "lines": .22, "osd": "cctv", "af": "highpass=f=300,lowpass=f=2800,acrusher=bits=8:mode=log:mix=0.5", "bed": "hum"},
}
DEFAULT_STOCK = "super8"


def ffmpeg():
    if os.environ.get("FFMPEG"):
        return os.environ["FFMPEG"]
    import imageio_ffmpeg
    return imageio_ffmpeg.get_ffmpeg_exe()


def _nice():
    try:
        os.nice(10)              # never starve Kuro or the rest of the Pi
    except OSError:
        pass


def _decode(path, fps, w, h, seconds=None):
    """Yield BGR frames at a steady rate, centre-cropped to 4:3 (what the viewfinder showed)."""
    cmd = [ffmpeg(), "-v", "error", "-nostdin", "-i", str(path), "-an"] + (["-t", str(seconds)] if seconds else []) + [
        "-vf", f"fps={fps},scale={w}:{h}:force_original_aspect_ratio=increase,crop={w}:{h}", "-pix_fmt", "bgr24", "-f", "rawvideo", "-"]
    p = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, preexec_fn=_nice)
    n = w * h * 3
    try:
        while True:
            b = p.stdout.read(n)
            if len(b) < n:
                break
            yield np.frombuffer(b, np.uint8).reshape(h, w, 3)
    finally:
        p.stdout.close(); p.kill(); p.wait()


def probe(path):
    """(seconds, two small frames per second). Decoding it for real also proves the clip is playable."""
    n, fr = 0, []
    for f in _decode(path, 10, 320, 240, 90):
        if n % 5 == 0:
            fr.append(f.copy())
        n += 1
    return n / 10, fr


def is_hd(path):
    """Is the 4:3 middle of this clip big enough to be worth printing at 1440x1080? (phones yes, the G1 no)"""
    r = subprocess.run([ffmpeg(), "-hide_banner", "-nostdin", "-i", str(path)], capture_output=True, text=True).stderr
    m = re.search(r"Video:.*?(\d{3,5})x(\d{3,5})", r)
    if not m:
        return False
    w, h = int(m[1]), int(m[2])
    if re.search(r"rotation of -?90|rotation of -?270", r):
        w, h = h, w
    return min(w, h * 4 / 3) >= 1300


def has_audio(path):
    r = subprocess.run([ffmpeg(), "-hide_banner", "-nostdin", "-i", str(path)], capture_output=True, text=True)
    return "Audio:" in r.stderr


# ---------- the look -------------------------------------------------------

# a 5x7 camcorder font (space to Z), so the lettering looks the same whatever OpenCV is installed
_FONT = [bytes.fromhex(x) for x in """
0000000000 00005F0000 0007000700 147F147F14 242A7F2A12 2313086462 3649562050 0008070300 001C224100 0041221C00 2A1C7F1C2A 08083E0808 0080703000 0808080808 0000606000 2010080402 3E5149453E 00427F4000 7249494946 2141494D33 1814127F10 2745454539 3C4A494931 4121110907 3649494936 464949291E 0000140000 0040340000 0008142241 1414141414 0041221408 0201590906 3E415D594E 7C1211127C 7F49494936 3E41414122 7F4141413E 7F49494941 7F09090901 3E41415173 7F0808087F 00417F4100 2040413F01 7F08142241 7F40404040 7F021C027F 7F0408107F 3E4141413E 7F09090906 3E4151215E 7F09192946 2649494932 03017F0103 3F4040403F 1F2040201F 3F4038403F 6314081463 0304780403 6159494D43""".split()]


def _width(s):
    return len(s) * 6 - 1


def _text(img, s, x, y, k=2, col=(235, 235, 235), right=False):
    """Blocky camcorder lettering, k pixels to the dot, with a hard shadow."""
    s = s.upper()
    m = np.zeros((7, max(1, len(s) * 6)), np.uint8)
    for i, ch in enumerate(s):
        o = ord(ch) - 32
        for c, bits in enumerate(_FONT[o] if 0 <= o < len(_FONT) else b""):
            for r in range(7):
                m[r, i * 6 + c] = bits >> r & 1
    m = cv2.resize(m, None, fx=k, fy=k, interpolation=cv2.INTER_NEAREST)
    if right:
        x -= _width(s) * k
    x, y = max(0, int(x)), max(0, int(y))
    for off, c in ((k, (0, 0, 0)), (0, col)):
        roi = img[y + off:y + off + m.shape[0], x + off:x + off + m.shape[1]]
        roi[m[:roi.shape[0], :roi.shape[1]] > 0] = c


class Look:
    """One take's worth of film. Call it with frames in order."""

    def __init__(self, stock, tweaks=None, when=None, seed=0, total=1.0, start=0.0, k=1.0):
        self.s = s = STOCKS[stock]
        self.k, self.W, self.H = k, int(W * k), int(H * k)          # k=1.5 for film shot on a phone
        tw = {"exposure": 0.0, "warmth": 0.0, **(tweaks or {})}
        self.r = random.Random(seed)
        self.when, self.total, self.start = when or dt.datetime.now(), total, start
        self.lut = _tone_lut(s, tw)
        # saturation and mono are one colour matrix
        lum = np.array([.114, .587, .299], np.float32)
        if s.get("mono"):
            self.m = np.array([lum * c for c in s["mono"]], np.float32)
        else:
            self.m = (np.eye(3, dtype=np.float32) * s["sat"] + (1 - s["sat"]) * lum[None, :]).astype(np.float32)
        r, _ = _radial(self.W, self.H, .5, .5)
        v = 1 - s["vig"] * np.clip(r, 0, 1) ** 2.2
        self.vig = cv2.cvtColor(cv2.resize((v * 255).clip(0, 255).astype(np.uint8), (self.W, self.H)), cv2.COLOR_GRAY2BGR)
        rs = np.random.default_rng(self.r.randrange(1 << 30))
        self.grain = []
        if s["grain"]:
            for _ in range(4):
                g = rs.normal(0, s["grain"], (self.H + 64, self.W + 64)).astype(np.float32)
                g = cv2.GaussianBlur(g, (0, 0), .9 * k) * 1.9 * k if s["fps"] <= 24 and not s.get("tape") else g
                self.grain.append(cv2.merge([np.clip(g, -90, 90).astype(np.int16)] * 3))
        self.gate = None
        if s.get("gate"):
            g = np.zeros((self.H, self.W), np.uint8)
            m, rad = int(14 * k), int(46 * k)
            cv2.rectangle(g, (m + rad, m), (self.W - m - rad, self.H - m), 255, -1); cv2.rectangle(g, (m, m + rad), (self.W - m, self.H - m - rad), 255, -1)
            for cx in (m + rad, self.W - m - rad):
                for cy in (m + rad, self.H - m - rad):
                    cv2.circle(g, (cx, cy), rad, 255, -1)
            self.gate = cv2.cvtColor(cv2.GaussianBlur(g, (0, 0), 3), cv2.COLOR_GRAY2BGR)
        self.prev = None
        self.wx = self.wy = 0.0
        self.scratch = 0
        self.track = -1

    def __call__(self, src, i):
        s, r = self.s, self.r
        t = i / s["fps"]
        if s.get("weave"):                                    # the film never sits still in the gate
            self.wx = self.wx * .7 + r.uniform(-1, 1) * s["weave"] * .5
            self.wy = self.wy * .5 + r.uniform(-1, 1) * s["weave"] * .6
        k = self.k
        x, y = int(round((8 + self.wx) * k)), int(round((6 + self.wy) * k))
        img = src[max(0, min(int(12 * k), y)):, max(0, min(int(16 * k), x)):][:self.H, :self.W]
        if s["soft"]:
            img = cv2.GaussianBlur(img, (0, 0), s["soft"] * (k if k == 1 else .8))
        img = cv2.LUT(cv2.transform(img, self.m), self.lut)
        if s.get("split"):
            img = _split_tone(img, *s["split"])
        if s["bloom"]:
            q = cv2.resize(img, (self.W // 6, self.H // 6), interpolation=cv2.INTER_AREA)
            q[cv2.cvtColor(q, cv2.COLOR_BGR2GRAY) < 200] = 0
            q = cv2.resize(cv2.GaussianBlur(q, (0, 0), 3.2), (self.W, self.H))
            img = cv2.addWeighted(img, 1, q, s["bloom"], 0)
        if s.get("smear"):                                    # shutter drag: the last frame hangs around
            if self.prev is not None:
                img = cv2.addWeighted(img, 1 - s["smear"], self.prev, s["smear"], 0)
            self.prev = img
        if s.get("sharp"):
            img = cv2.addWeighted(img, 1 + s["sharp"], cv2.blur(img, (5, 1)), -s["sharp"], 0)
        if s.get("comb"):                                     # two half-pictures woven together
            cur = img
            if self.prev is not None:
                img = img.copy(); img[1::2] = self.prev[1::2]
            self.prev = cur
        img = cv2.multiply(img, self.vig, scale=1 / 255)
        if s.get("ps1"):
            lw, lh, lv = s["ps1"]
            q = cv2.resize(img, (lw, lh), interpolation=cv2.INTER_AREA)
            step = 255 / (lv - 1)
            d = (np.tile(_BAYER4, (lh // 4, lw // 4)) * step).astype(np.int16)
            q = cv2.add(q, cv2.merge([d, d, d]), dtype=cv2.CV_8U)
            q = cv2.LUT(q, (np.round(np.arange(256) / step) * step).clip(0, 255).astype(np.uint8))
            img = cv2.resize(q, (self.W, self.H), interpolation=cv2.INTER_NEAREST)
        if self.grain:
            g = self.grain[r.randrange(4)]
            gx, gy = r.randrange(64), r.randrange(64)
            img = cv2.add(img, g[gy:gy + self.H, gx:gx + self.W], dtype=cv2.CV_8U)
        if s.get("tape"):
            img = self._tape(img, t)
        if s.get("flicker"):
            img = cv2.convertScaleAbs(img, alpha=1 + r.uniform(-1, 1) * s["flicker"])
        if s.get("leak"):                                     # light gets in when the camera starts and stops
            edge = max(0, .5 - t) * 2, max(0, t - (self.total - .35)) * 2.6
            amt = min(1, max(edge)) ** 1.4
            if amt > .02:
                ramp = np.linspace(1, .25, self.W, dtype=np.float32) if edge[0] else np.linspace(.25, 1, self.W, dtype=np.float32)
                row = (ramp[None, :, None] * np.array([70, 150, 255], np.float32) * amt).astype(np.uint8)
                img = cv2.add(img, np.repeat(row, self.H, 0))
        if s.get("dust"):
            self._dust(img)
        if s.get("lines"):
            img = img.copy(); img[::3] = cv2.convertScaleAbs(img[::3], alpha=1 - s["lines"] * 1.6)
        if s.get("bars"):
            b = int((self.H - self.W / s["bars"]) / 2); img[:b] = 0; img[-b:] = 0
        if self.gate is not None:
            img = cv2.multiply(img, self.gate, scale=1 / 255)
        if s.get("osd"):
            img = np.ascontiguousarray(img); self._osd(img, s["osd"], t)
        return img

    def _tape(self, img, t):
        r = self.r
        ycc = cv2.cvtColor(img, cv2.COLOR_BGR2YCrCb)
        yy = cv2.blur(ycc[:, :, 0], (5, 1))
        yy = cv2.addWeighted(yy, 1.7, cv2.blur(yy, (9, 1)), -.7, 0)                    # ringing on the edges
        c = cv2.resize(ycc[:, :, 1:], (self.W // 20, self.H // 3), interpolation=cv2.INTER_AREA)
        c = cv2.resize(c, (self.W, self.H), interpolation=cv2.INTER_LINEAR)
        c = np.roll(c, 9, axis=1)                                                      # colour smears right
        img = cv2.cvtColor(cv2.merge([yy, c[:, :, 0], c[:, :, 1]]), cv2.COLOR_YCrCb2BGR)
        for y in range(self.H - 20, self.H, 2):                                                  # head switching at the bottom
            img[y:y + 2] = np.roll(img[y:y + 2], int((y - self.H + 22) * 3 + r.uniform(0, 26)), axis=1)
        if self.track < 0 and r.random() < .012:
            self.track = self.H
        if self.track >= 0:                                                            # tracking band rolling up
            y0 = max(0, self.track - 54); band = img[y0:self.track]
            for j in range(0, band.shape[0], 3):
                band[j:j + 3] = np.roll(band[j:j + 3], int(r.uniform(-34, 34)), axis=1)
            n = np.random.randint(0, 256, (band.shape[0], self.W // 24, 1), np.uint8)
            n = cv2.resize(n, (self.W, band.shape[0]), interpolation=cv2.INTER_NEAREST) if band.shape[0] else None
            if n is not None:
                band[n > 222] = 235
            self.track = self.track - 26 if self.track > 30 else -1
        for _ in range(r.randrange(3)):                                                # dropouts
            y, x, l = r.randrange(self.H - 2), r.randrange(self.W - 90), r.randrange(20, 90); img[y:y + 2, x:x + l] = 225
        return img

    def _dust(self, img):
        r = self.r
        for _ in range(r.choice([0, 0, 1, 1, 2, 4])):
            x, y, c = r.randrange(self.W), r.randrange(self.H), r.choice([(12, 16, 20), (12, 16, 20), (215, 235, 240)])
            cv2.ellipse(img, (x, y), (int(r.randint(1, 5) * self.k), int(r.randint(1, 3) * self.k)), r.randrange(180), 0, 360, c, -1, cv2.LINE_AA)
        if r.random() < .03:                                                           # a hair in the gate
            x, y = r.randrange(self.W), r.randrange(self.H); pts = [(x, y)]
            for _ in range(6):
                x += r.randint(-16, 16); y += r.randint(4, 16); pts.append((x, y))
            cv2.polylines(img, [np.array(pts, np.int32)], False, (14, 18, 22), 2, cv2.LINE_AA)
        if self.scratch <= 0 and r.random() < .02:
            self.scratch, self.sx = r.randint(8, 40), r.randrange(60, self.W - 60)
        if self.scratch > 0:
            self.scratch -= 1; x = self.sx + r.randint(-1, 1); cv2.line(img, (x, 0), (x + 2, self.H), (150, 200, 190), 1, cv2.LINE_AA)

    def _osd(self, img, kind, t):
        n = self.when + dt.timedelta(seconds=t)
        try:
            n = n.replace(year=self.s["year"])
        except ValueError:                                    # 29 feb
            n = n.replace(year=self.s["year"], day=28)
        tc = self.start + t
        clock = f"{int(tc // 3600)}:{int(tc // 60 % 60):02d}:{int(tc % 60):02d}"
        month = n.strftime("%b").upper()
        if kind == "vhs":
            if t < 3.2:
                _text(img, "PLAY >", 60, 48, 4)
            _text(img, "SLP", self.W - 60, 48, 4, right=True)
            _text(img, f"{n.strftime('%p')} {int(n.strftime('%I'))}:{n:%M}", 60, self.H - 128, 4); _text(img, f"{month}.{n.day:2d} {n.year}", 60, self.H - 84, 4)
        elif kind == "dv":
            _text(img, clock, self.W - 48, 36, 3, right=True); _text(img, f"{month} {n.day} {n.year}", self.W - 48, self.H - 96, 3, right=True); _text(img, f"{n:%H:%M:%S}", self.W - 48, self.H - 62, 3, right=True)
        elif kind == "night":
            c = (170, 255, 190); _text(img, "NIGHTSHOT", 48, 36, 3, c); _text(img, ("REC " if int(t * 2) % 2 == 0 else "") + clock, self.W - 48, 36, 3, c, True); _text(img, "x0.0 LUX", 48, self.H - 66, 3, c)
        elif kind == "cctv":
            _text(img, "CAM 03  SECTOR 9", 30, 24, 3); _text(img, f"{n:%Y-%m-%d %H:%M:%S}", 30, self.H - 58, 3); _text(img, "REC", self.W - 30, 24, 3, (60, 60, 235), True)


# ---------- sound ----------------------------------------------------------

def _bed(kind, seconds, path):
    """The machine's own noise: projector clatter, tape hiss, mains hum."""
    n = int(seconds * RATE) + RATE
    rs = np.random.default_rng(5)
    t = np.arange(n) / RATE
    if kind == "projector":
        a = rs.normal(0, .010, n)
        k = np.exp(-np.arange(1500) / 190.0) * rs.normal(0, 1, 1500)
        for j, at in enumerate(np.arange(0, seconds + .9, 1 / 36)):
            p = int((at + rs.normal(0, .0012)) * RATE)
            if 0 <= p < n - 1500:
                a[p:p + 1500] += k * (.075 if j % 2 == 0 else .042)
        a += .012 * np.sin(2 * np.pi * 54 * t)
    elif kind == "hum":
        a = .02 * np.sin(2 * np.pi * 50 * t) + .012 * np.sin(2 * np.pi * 150 * t) + rs.normal(0, .006, n)
    else:
        a = rs.normal(0, .012, n)
    with wave.open(str(path), "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(RATE); w.writeframes((np.clip(a, -1, 1) * 32767).astype("<i2").tobytes())


OUT = ["-c:v", "libx264", "-preset", "veryfast", "-crf", "24", "-maxrate", "5M", "-bufsize", "10M", "-pix_fmt", "yuv420p", "-r", str(FPS), "-g", "48", "-video_track_timescale", "12288",
       "-c:a", "aac", "-b:a", "112k", "-ar", str(RATE), "-ac", "2", "-movflags", "+faststart"]


OUT_HD = [{"5M": "11M", "10M": "22M", "24": "22"}.get(x, x) if i < 12 else x for i, x in enumerate(OUT)]


def _encoder(out, fps, audio_in, audio_filter, seconds, size=(W, H), hd=False):
    cmd = [ffmpeg(), "-v", "error", "-nostdin", "-y", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{size[0]}x{size[1]}", "-r", str(fps), "-i", "-", *audio_in,
           "-filter_complex", audio_filter + (";[0:v]scale=1440:1080:flags=bicubic[v]" if hd else ";[0:v]null[v]"), "-map", "[v]", "-map", "[a]", "-t", f"{seconds:.3f}",
           *(OUT_HD if hd else OUT), str(out)]
    return subprocess.Popen(cmd, stdin=subprocess.PIPE, stderr=subprocess.PIPE, preexec_fn=_nice)


def _finish(p, what):
    p.stdin.close(); err = p.stderr.read().decode(errors="replace"); p.stderr.close()
    if p.wait():
        raise RuntimeError(f"{what}: {err.strip()[-300:]}")


def develop_take(src, out, stock, seconds, tweaks=None, when=None, seed=0, start=0.0, hd=False):
    """One raw clip in, one developed mp4 out. Returns a few small developed frames for the film strip."""
    s = STOCKS[stock]; out = Path(out); fps = s["fps"]
    ins, parts, labels = [], [], []
    if has_audio(src):
        ins += ["-i", str(src)]; parts.append(f"[1:a:0]aresample={RATE},{s['af']}[m]"); labels.append("[m]")
    bed = out.with_suffix(".wav")
    if s["bed"]:
        _bed(s["bed"], seconds, bed); ins += ["-i", str(bed)]; labels.append(f"[{len(labels) + 1}:a]")
    if not labels:
        ins += ["-f", "lavfi", "-i", f"anullsrc=r={RATE}:cl=mono"]; labels.append("[1:a]")
    mix = f"{''.join(labels)}amix=inputs={len(labels)}:normalize=0," if len(labels) > 1 else labels[0]
    parts.append(f"{mix}alimiter=limit=0.9,apad[a]")
    k = 1.5 if hd and s.get("hd") else 1.0                      # tape, cctv and psx stay low-res on purpose and get blown up
    look = Look(stock, tweaks, when, seed, seconds, start, k)
    enc, i, keep = _encoder(out, fps, ins, ";".join(parts), seconds, (look.W, look.H), hd), 0, []
    want = {int(seconds * fps * k) for k in (.12, .38, .62, .88)}
    try:
        for f in _decode(src, fps, look.W + int(16 * k), look.H + int(12 * k), seconds):
            img = look(f, i)
            enc.stdin.write(np.ascontiguousarray(img).data)
            if i in want:
                keep.append(cv2.resize(img, (720, 540) if hd else (480, 360), interpolation=cv2.INTER_AREA))
            i += 1
    except BrokenPipeError:
        pass
    _finish(enc, "encode"); bed.unlink(missing_ok=True)
    if not i:
        raise RuntimeError("no picture on this take")
    return keep


def leader(out, number, title, sub, hd=False):
    """Countdown leader and a title card."""
    out = Path(out); secs = LEADER
    beep = "sine=f=1000:r=44100:d=0.08,adelay=0|0,apad[x];sine=f=1000:r=44100:d=0.08,adelay=900|900,apad[y];[1:a][x][y]amix=inputs=3:normalize=0,volume=0.6[a]"
    bed = out.with_suffix(".wav"); _bed("projector", secs, bed)
    enc = _encoder(out, FPS, ["-i", str(bed)], beep, secs, hd=hd)
    look = Look("super8", seed=number, total=99, start=0)
    words, lines = title.split(), [""]
    for w in words:                                            # wrap the title at ~16 letters
        if len(lines[-1]) + len(w) > 15 and lines[-1]:
            lines.append("")
        lines[-1] = (lines[-1] + " " + w).strip()
    for i in range(int(secs * FPS)):
        t, f = i / FPS, np.full((H + 12, W + 16, 3), (28, 34, 36), np.uint8)
        if t < 1.8:
            f[:] = (118, 132, 136); c = (W // 2, H // 2); k = (t % .9) / .9
            cv2.ellipse(f, c, (900, 900), -90, 0, 360 * k, (84, 96, 99), -1)
            cv2.line(f, (0, c[1]), (W + 16, c[1]), (30, 34, 34), 3); cv2.line(f, (c[0], 0), (c[0], H + 12), (30, 34, 34), 3)
            for rad in (250, 280):
                cv2.circle(f, c, rad, (225, 235, 235), 6, cv2.LINE_AA)
            d = "3" if t < .9 else "2"; (w, h), _ = cv2.getTextSize(d, cv2.FONT_HERSHEY_DUPLEX, 12, 26)
            cv2.putText(f, d, (c[0] - w // 2, c[1] + h // 2), cv2.FONT_HERSHEY_DUPLEX, 12, (20, 22, 22), 26, cv2.LINE_AA)
        elif t > 1.95:
            y = H // 2 - len(lines[:4]) * 38 - 14
            for ln in lines[:4]:
                _text(f, ln, W / 2 - _width(ln) * 3.5, y, 7, (175, 235, 200)); y += 76
            _text(f, sub, W / 2 - _width(sub) * 1.5, y + 20, 3, (95, 105, 225))
        else:
            f[:] = 0
        try:
            enc.stdin.write(np.ascontiguousarray(look(f, i + 40)).data)
        except BrokenPipeError:
            break
    _finish(enc, "leader"); bed.unlink(missing_ok=True)


def splice(parts, out):
    """Join finished pieces without re-encoding."""
    lst = Path(out).with_suffix(".txt"); lst.write_text("".join(f"file '{Path(p).resolve()}'\n" for p in parts))
    r = subprocess.run([ffmpeg(), "-v", "error", "-nostdin", "-y", "-f", "concat", "-safe", "0", "-i", str(lst), "-c", "copy", "-movflags", "+faststart", str(out)], capture_output=True, text=True)
    lst.unlink(missing_ok=True)
    if r.returncode:
        raise RuntimeError("splice: " + r.stderr[-300:])


def film_strip(frames, path, tw=240):
    """A strip of frames with sprocket holes down the bottom, like holding it up to the light."""
    frames = frames[:24]; th = tw * 3 // 4; n = max(1, len(frames)); per = min(6, n); rows = -(-n // per)
    sheet = np.full((rows * (th + 44) + 6, per * (tw + 8) + 8, 3), (12, 16, 14), np.uint8)
    for k, f in enumerate(frames):
        x, y = 8 + k % per * (tw + 8), 8 + k // per * (th + 44)
        sheet[y:y + th, x:x + tw] = cv2.resize(f, (tw, th), interpolation=cv2.INTER_AREA)
        cv2.rectangle(sheet, (x + tw // 2 - 12, y + th + 8), (x + tw // 2 + 12, y + th + 26), (150, 175, 165), -1)
        cv2.putText(sheet, f"{k + 1}A", (x + 4, y + th + 24), cv2.FONT_HERSHEY_SIMPLEX, .42, (60, 140, 235), 1, cv2.LINE_AA)
    cv2.imwrite(str(path), sheet, [cv2.IMWRITE_JPEG_QUALITY, 86])

"""Rolls of film on disk.

/data/rolls/<roll_id>/
    roll.json           camera, state, frames (captions, scene, settings)
    originals/NN.jpg    what the camera actually saw (never shown until developed)
    prints/NN.jpg       developed frames
    contact.jpg         contact sheet
"""
from __future__ import annotations

import datetime as dt
import json
import logging
import os
import threading
from pathlib import Path

import cv2
import numpy as np

from .cameras import CAMERAS, DEFAULT_CAMERA, ROLL_SIZE
from .film import develop, load_image
from .lab import read_frame

log = logging.getLogger("filmlab.rolls")
DATA = Path(os.environ.get("FILMLAB_DATA", "./data"))
DATE_MODE = os.environ.get("FILMLAB_DATE_MODE", "era")  # "era" or "real"
_lock = threading.RLock()


def _roll_dir(roll_id):
    return DATA / "rolls" / roll_id


def _save(roll):
    d = _roll_dir(roll["id"])
    tmp = d / "roll.json.tmp"
    tmp.write_text(json.dumps(roll, indent=2))
    tmp.replace(d / "roll.json")


def get_roll(roll_id):
    p = _roll_dir(roll_id) / "roll.json"
    return json.loads(p.read_text()) if p.exists() else None


def list_rolls():
    base = DATA / "rolls"
    if not base.exists():
        return []
    rolls = [get_roll(p.name) for p in base.iterdir() if (p / "roll.json").exists()]
    return sorted(rolls, key=lambda r: r["loaded_at"], reverse=True)


def current_roll():
    """The roll sitting in the camera (state 'loaded'), if any."""
    for r in list_rolls():
        if r["state"] == "loaded":
            return r
    return None


def load_roll(camera=DEFAULT_CAMERA):
    """Put a fresh roll in. Whatever was in the camera gets sent off to develop."""
    if camera not in CAMERAS:
        raise ValueError(f"unknown camera '{camera}'")
    with _lock:
        old = current_roll()
        if old and old["frames"]:
            start_developing(old["id"])
        elif old:                      # empty roll: just swap it out
            old["state"] = "discarded"
            _save(old)
        now = dt.datetime.now()
        base_id = roll_id = now.strftime("%Y%m%d-%H%M%S")
        k = 2
        while _roll_dir(roll_id).exists():   # two rolls in the same second
            roll_id = f"{base_id}-{k}"
            k += 1
        d = _roll_dir(roll_id)
        (d / "originals").mkdir(parents=True, exist_ok=True)
        (d / "prints").mkdir(exist_ok=True)
        roll = {"id": roll_id, "camera": camera, "camera_name": CAMERAS[camera]["name"],
                "state": "loaded", "loaded_at": now.isoformat(timespec="seconds"),
                "developed_at": None, "frames": []}
        _save(roll)
        return roll


def shoot(image_bytes: bytes, camera: str | None = None):
    """Expose one frame. No preview: you see it when the roll is developed."""
    load_image(image_bytes)  # validate early
    with _lock:
        if camera and camera not in CAMERAS:
            raise ValueError(f"unknown camera '{camera}'")
        roll = current_roll()
        if roll is None:
            roll = load_roll(camera or DEFAULT_CAMERA)
        # each frame keeps the filter it was shot with, so one roll can mix looks
        cam = camera or roll["camera"]
        n = len(roll["frames"]) + 1
        (_roll_dir(roll["id"]) / "originals" / f"{n:02d}.jpg").write_bytes(image_bytes)
        roll["frames"].append({"n": n, "camera": cam,
                               "taken_at": dt.datetime.now().isoformat(timespec="seconds")})
        _save(roll)
        left = ROLL_SIZE - n
        if left == 0:
            start_developing(roll["id"])
        return {"roll": roll["id"], "frame": n, "shots_left": left, "camera": cam}


def start_developing(roll_id):
    with _lock:
        roll = get_roll(roll_id)
        if not roll or roll["state"] != "loaded":
            return roll
        roll["state"] = "developing"
        _save(roll)
    threading.Thread(target=_develop_roll, args=(roll_id,), daemon=True).start()
    return roll


def _develop_roll(roll_id):
    roll = get_roll(roll_id)
    d = _roll_dir(roll_id)
    for fr in roll["frames"]:
        cam = fr.get("camera") or roll["camera"]
        try:
            src = load_image((d / "originals" / f"{fr['n']:02d}.jpg").read_bytes())
            notes = read_frame(src, cam)
            taken = dt.datetime.fromisoformat(fr["taken_at"])
            _, jpg = develop(src, cam, notes["tweaks"], when=taken, date_mode=DATE_MODE,
                             seed=f"{roll_id}-{fr['n']}")
            (d / "prints" / f"{fr['n']:02d}.jpg").write_bytes(jpg)
            fr.update(caption=notes["caption"], scene=notes["scene"], settings=notes["tweaks"])
        except Exception as e:
            log.exception("frame %s failed", fr["n"])
            fr["error"] = str(e)
    make_contact_sheet(roll)
    roll["state"] = "developed"
    roll["developed_at"] = dt.datetime.now().isoformat(timespec="seconds")
    with _lock:
        _save(roll)
    log.info("roll %s developed (%d frames)", roll_id, len(roll["frames"]))


def make_contact_sheet(roll, per_strip=6, tw=300):
    """Classic contact sheet: strips of 6 on black film base, sprocket holes, orange frame numbers."""
    d = _roll_dir(roll["id"])
    th = int(tw * 2 / 3)
    pad, hole_band = 14, 38
    strip_h = th + hole_band * 2
    n = len(roll["frames"])
    strips = max(1, -(-n // per_strip))
    W = per_strip * (tw + pad) + pad
    H = strips * (strip_h + 30) + 70
    sheet = np.full((H, W, 3), (5, 8, 4), np.uint8)  # lab-bench black
    cv2.putText(sheet, f"{roll['camera_name'].lower()}  //  roll {roll['id']}", (pad, 40),
                cv2.FONT_HERSHEY_SIMPLEX, 0.6, (160, 255, 125), 1, cv2.LINE_AA)
    for s in range(strips):
        y0 = 60 + s * (strip_h + 30)
        cv2.rectangle(sheet, (0, y0), (W, y0 + strip_h), (14, 16, 12), -1)  # film base
        for x in range(8, W, 24):                                             # sprocket holes
            for yy in (y0 + 5, y0 + strip_h - 17):
                cv2.rectangle(sheet, (x, yy), (x + 12, yy + 12), (40, 52, 44), -1)
        for i in range(per_strip):
            k = s * per_strip + i
            if k >= n:
                break
            fr = roll["frames"][k]
            x0 = pad + i * (tw + pad)
            p = d / "prints" / f"{fr['n']:02d}.jpg"
            if p.exists():
                im = cv2.imread(str(p))
                h, w = im.shape[:2]
                sc = min(tw / w, th / h)
                im = cv2.resize(im, (int(w * sc), int(h * sc)), interpolation=cv2.INTER_AREA)
                ox = x0 + (tw - im.shape[1]) // 2
                oy = y0 + hole_band + (th - im.shape[0]) // 2
                sheet[oy:oy + im.shape[0], ox:ox + im.shape[1]] = im
            cv2.putText(sheet, f"{fr['n']}", (x0 + 4, y0 + hole_band + th + 15),
                        cv2.FONT_HERSHEY_SIMPLEX, 0.45, (160, 255, 125), 1, cv2.LINE_AA)
    cv2.imwrite(str(d / "contact.jpg"), sheet, [cv2.IMWRITE_JPEG_QUALITY, 88])

"""Reels of moving film on disk: the video side of the lab.

/data/reels/<reel_id>/
    reel.json       state, takes (stock, seconds, caption)
    raw/NN.bin      what the camera saw (never shown until developed)
    reel.mp4        leader + every take, developed and spliced
    strip.jpg       film strip for the shelf        poster.jpg   first frame for the player
"""
from __future__ import annotations

import datetime as dt
import json
import logging
import os
import queue
import shutil
import threading
from pathlib import Path

import cv2

from . import movie
from .lab import read_reel
from .movie import DEFAULT_STOCK, STOCKS

log = logging.getLogger("filmlab.reels")
DATA = Path(os.environ.get("FILMLAB_DATA", "./data"))
REEL_SECONDS = 90
MIN_TAKE = 0.5
MAX_UPLOAD = 300 * 1024 * 1024
_lock = threading.RLock()
_tank: queue.Queue = queue.Queue()       # reels are developed one at a time so the Pi stays responsive
_worker = None


def reel_dir(rid):
    return DATA / "reels" / rid


def _save(reel):
    d = reel_dir(reel["id"])
    tmp = d / "reel.json.tmp"
    tmp.write_text(json.dumps(reel, indent=2))
    tmp.replace(d / "reel.json")


def get_reel(rid):
    p = reel_dir(rid) / "reel.json"
    return json.loads(p.read_text()) if p.exists() else None


def list_reels():
    base = DATA / "reels"
    if not base.exists():
        return []
    got = [get_reel(p.name) for p in base.iterdir() if (p / "reel.json").exists()]
    return sorted((r for r in got if r["state"] != "discarded"), key=lambda r: r["loaded_at"], reverse=True)


def current_reel():
    return next((r for r in list_reels() if r["state"] == "loaded"), None)


def used(reel):
    return sum(t["seconds"] for t in reel["takes"])


def left(reel):
    return round(max(0.0, REEL_SECONDS - used(reel)), 1)


def _check(stock):
    if stock not in STOCKS:
        raise ValueError(f"unknown film stock '{stock}'")


def load_reel(stock=DEFAULT_STOCK):
    """Thread a fresh reel. Whatever was in the camera goes off to be developed."""
    _check(stock)
    with _lock:
        old = current_reel()
        if old and old["takes"]:
            start_developing(old["id"])
        elif old:
            shutil.rmtree(reel_dir(old["id"]), ignore_errors=True)
        now = dt.datetime.now()
        base = rid = now.strftime("%Y%m%d-%H%M%S")
        k = 2
        while reel_dir(rid).exists():
            rid = f"{base}-{k}"; k += 1
        (reel_dir(rid) / "raw").mkdir(parents=True)
        reel = {"id": rid, "number": 1 + max([r.get("number", 0) for r in list_reels()] or [0]), "stock": stock, "state": "loaded", "title": "",
                "loaded_at": now.isoformat(timespec="seconds"), "developed_at": None, "progress": 0, "takes": []}
        _save(reel)
        return reel


def shoot(fileobj, stock=None, key="", taken=""):
    """Expose one take. key lets the camera re-send safely when a reply got lost; taken is the camera's own local time."""
    try:
        when = dt.datetime.fromisoformat(taken).replace(tzinfo=None)
    except ValueError:
        when = dt.datetime.now()
    if stock:
        _check(stock)
    (DATA / "reels").mkdir(parents=True, exist_ok=True)
    tmp = DATA / "reels" / f".up-{threading.get_ident()}"
    try:
        size = 0
        with tmp.open("wb") as f:
            while chunk := fileobj.read(1 << 20):
                size += len(chunk)
                if size > MAX_UPLOAD:
                    raise OverflowError("clip too big")
                f.write(chunk)
        secs, _ = movie.probe(tmp)
        if secs < MIN_TAKE:
            raise ValueError("that clip has no picture on it")
        with _lock:
            if key:
                for r in list_reels()[:3]:
                    for t in r["takes"]:
                        if t.get("key") == key:
                            return _reply(r, t)
            reel = current_reel() or load_reel(stock or DEFAULT_STOCK)
            take = {"n": len(reel["takes"]) + 1, "stock": stock or reel["stock"], "seconds": min(secs, left(reel)), "key": key,
                    "taken_at": when.isoformat(timespec="seconds")}
            tmp.replace(reel_dir(reel["id"]) / "raw" / f"{take['n']:02d}.bin")
            reel["takes"].append(take)
            _save(reel)
            if left(reel) < .3:
                start_developing(reel["id"])
            return _reply(reel, take)
    finally:
        tmp.unlink(missing_ok=True)


def _reply(reel, take):
    return {"reel": reel["id"], "take": take["n"], "seconds": take["seconds"], "stock": take["stock"], "seconds_left": left(reel)}


def start_developing(rid):
    with _lock:
        reel = get_reel(rid)
        if not reel or reel["state"] != "loaded" or not reel["takes"]:
            return reel
        reel["state"] = "developing"
        _save(reel)
    _submit(rid)
    return reel


def _submit(rid):
    global _worker
    _tank.put(rid)
    with _lock:
        if _worker is None or not _worker.is_alive():
            _worker = threading.Thread(target=_run, daemon=True)
            _worker.start()


def resume():
    """After a restart, pick up reels that were still in the tank."""
    for p in (DATA / "reels").glob(".up-*") if (DATA / "reels").exists() else []:
        p.unlink(missing_ok=True)
    for r in reversed(list_reels()):
        if r["state"] == "developing":
            _submit(r["id"])


def _run():
    movie._nice()                       # Linux: this thread only
    while True:
        rid = _tank.get()
        try:
            _develop(rid)
        except Exception as e:
            log.exception("reel %s failed", rid)
            reel = get_reel(rid)
            if reel:
                reel.update(state="ruined", error=str(e)[:300])
                _save(reel)


def _develop(rid):
    reel = get_reel(rid)
    d = reel_dir(rid)
    takes = reel["takes"]
    stills = []
    for t in takes:
        _, fr = movie.probe(d / "raw" / f"{t['n']:02d}.bin")
        stills.append(fr[len(fr) // 2])
    main = max({t["stock"] for t in takes}, key=lambda k: sum(t["seconds"] for t in takes if t["stock"] == k))
    notes = read_reel(stills, STOCKS[main])
    reel["title"] = notes["title"] or "untitled reel"
    when0 = dt.datetime.fromisoformat(takes[0]["taken_at"])
    hd = reel["hd"] = any(movie.is_hd(d / "raw" / f"{t['n']:02d}.bin") for t in takes)      # splicing needs one size for the whole reel
    parts, strip, at = [d / "part-00.mp4"], [], movie.LEADER
    movie.leader(parts[0], reel["number"], reel["title"], f"reel {reel['number']:02d} // {when0:%d %b %Y}", hd)
    for i, t in enumerate(takes):
        note = notes["takes"][i] if i < len(notes["takes"]) else {}
        part = d / f"part-{t['n']:02d}.mp4"
        try:
            frames = movie.develop_take(d / "raw" / f"{t['n']:02d}.bin", part, t["stock"], t["seconds"], note,
                                        when=dt.datetime.fromisoformat(t["taken_at"]), seed=f"{rid}{t['n']}", start=at - movie.LEADER, hd=hd)
            if not parts[1:]:
                cv2.imwrite(str(d / "poster.jpg"), frames[len(frames) // 2], [cv2.IMWRITE_JPEG_QUALITY, 88])
            t.update(caption=note.get("caption", ""), at=round(at, 2))
            parts.append(part); at += t["seconds"]
            per = 1 if len(takes) >= 6 else 2 if len(takes) >= 3 else 4
            strip += frames[len(frames) // 2:][:1] if per == 1 else frames[::max(1, len(frames) // per)][:per]
        except Exception as e:                      # one bad take shouldn't cost the whole reel
            log.exception("take %s failed", t["n"])
            t["error"] = str(e)[:200]
        reel["progress"] = round((i + 1) / len(takes) * 100)
        _save(reel)
    if len(parts) == 1:
        raise RuntimeError("no take could be developed")
    movie.splice(parts, d / "reel.tmp.mp4")
    (d / "reel.tmp.mp4").replace(d / "reel.mp4")
    movie.film_strip(strip, d / "strip.jpg")
    for p in parts:
        p.unlink(missing_ok=True)
    reel.update(state="developed", length=round(at, 1), developed_at=dt.datetime.now().isoformat(timespec="seconds"))
    _save(reel)
    log.info("reel %s developed (%d takes)", rid, len(takes))

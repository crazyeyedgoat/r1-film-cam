#!/usr/bin/env python3
"""goatdesk: the goat_os dashboard for goatberrypi's own screens.
Serves dash.html and a /stats feed on 127.0.0.1:8095 only (nothing leaves the Pi).
Stats: temperature, load, memory, disk, uptime, whether the film lab and Kuro are up, Tailscale, and the G1 over adb.
"""
import http.server, json, os, shutil, socket, subprocess, threading, time

HERE = os.path.dirname(os.path.abspath(__file__))
PORT = 8095
_cache = {"t": 0, "v": {}}
_lock = threading.Lock()


def up(port):
    try:
        with socket.create_connection(("127.0.0.1", port), timeout=0.4): return True
    except OSError: return False


def run(cmd, t=2.5):
    try: return subprocess.run(cmd, capture_output=True, text=True, timeout=t).stdout.strip()
    except Exception: return ""


def g1():
    if "device" not in run(["adb", "get-state"], 2): return {"linked": False}
    bat = run(["adb", "shell", "dumpsys", "battery"], 3)
    lvl = next((l.split(":")[1].strip() for l in bat.splitlines() if l.strip().startswith("level:")), "?")
    plug = any(l.strip() in ("AC powered: true", "USB powered: true") for l in bat.splitlines())
    return {"linked": True, "battery": lvl, "charging": plug}


def stats():
    with _lock:
        if time.time() - _cache["t"] < 4: return _cache["v"]
        try: temp = int(open("/sys/class/thermal/thermal_zone0/temp").read()) / 1000
        except Exception: temp = None
        mem = {}
        for l in open("/proc/meminfo"):
            k, v = l.split(":"); mem[k] = int(v.split()[0])
        du = shutil.disk_usage("/")
        ts = run(["tailscale", "status", "--self", "--peers=false"], 2)
        v = {
            "temp": temp, "load": os.getloadavg()[0], "cores": os.cpu_count(),
            "mem": round(100 * (1 - mem["MemAvailable"] / mem["MemTotal"])),
            "disk": round(100 * du.used / du.total),
            "uptime": float(open("/proc/uptime").read().split()[0]),
            "lab": up(8090), "kuro": up(8080), "tailscale": bool(ts) and "offline" not in ts,
            "g1": g1(), "time": time.time(),
        }
        _cache.update(t=time.time(), v=v)
        return v


class H(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **k): super().__init__(*a, directory=HERE, **k)
    def log_message(self, *a): pass
    def do_GET(self):
        if self.path.startswith("/stats"):
            b = json.dumps(stats()).encode()
            self.send_response(200); self.send_header("Content-Type", "application/json")
            self.send_header("Cache-Control", "no-store"); self.end_headers(); self.wfile.write(b); return
        if self.path in ("/", ""): self.path = "/dash.html"
        if not self.path.split("?")[0].endswith((".html", ".png", ".woff2", ".js", ".css")): self.send_error(404); return
        super().do_GET()


if __name__ == "__main__":
    http.server.ThreadingHTTPServer(("127.0.0.1", PORT), H).serve_forever()

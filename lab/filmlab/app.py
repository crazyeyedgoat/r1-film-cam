"""Film lab web service.

Run:  uvicorn filmlab.app:app --host 0.0.0.0 --port 8090
"""
from __future__ import annotations

import html
import logging
import os

from fastapi import Depends, FastAPI, File, Form, Header, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, HTMLResponse, RedirectResponse

from . import rolls
from .cameras import CAMERAS, DEFAULT_CAMERA, ROLL_SIZE

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(name)s %(message)s")
app = FastAPI(title="Film Lab")
TOKEN = os.environ.get("FILMLAB_TOKEN", "")

# The r1 app is served from GitHub Pages, so let that site call this API.
_origins = [o.strip() for o in os.environ.get(
    "FILMLAB_CORS_ORIGINS", "https://crazyeyedgoat.github.io").split(",") if o.strip()]
app.add_middleware(CORSMiddleware, allow_origins=_origins, allow_methods=["GET", "POST"],
                   allow_headers=["X-Filmlab-Token", "Content-Type"])


def check_token(x_filmlab_token: str = Header(default=""), token: str = Form(default="")):
    if TOKEN and TOKEN not in (x_filmlab_token, token):
        raise HTTPException(401, "bad token")


# ---------- API (what the r1 / phone talks to) ---------------------------

@app.get("/api/status")
def status():
    r = rolls.current_roll()
    if not r:
        return {"loaded": False, "cameras": list(CAMERAS)}
    return {"loaded": True, "roll": r["id"], "camera": r["camera"], "camera_name": r["camera_name"],
            "shots_taken": len(r["frames"]), "shots_left": ROLL_SIZE - len(r["frames"])}


@app.get("/api/cameras")
def cameras():
    return {k: v["name"] for k, v in CAMERAS.items()}


@app.post("/api/load", dependencies=[Depends(check_token)])
def load(camera: str = Form(DEFAULT_CAMERA)):
    try:
        r = rolls.load_roll(camera)
    except ValueError as e:
        raise HTTPException(400, str(e))
    return {"roll": r["id"], "camera_name": r["camera_name"], "shots_left": ROLL_SIZE}


@app.post("/api/shoot", dependencies=[Depends(check_token)])
async def shoot(photo: UploadFile = File(...), camera: str = Form("")):
    data = await photo.read()
    if len(data) > 25 * 1024 * 1024:
        raise HTTPException(413, "photo too big")
    try:
        return rolls.shoot(data, camera or None)
    except ValueError as e:
        raise HTTPException(400, str(e))


@app.post("/api/develop", dependencies=[Depends(check_token)])
def develop_now():
    r = rolls.current_roll()
    if not r or not r["frames"]:
        raise HTTPException(400, "nothing to develop")
    rolls.start_developing(r["id"])
    return {"roll": r["id"], "state": "developing", "frames": len(r["frames"])}


# ---------- files --------------------------------------------------------

def _roll_or_404(roll_id):
    r = rolls.get_roll(roll_id)
    if not r or r["state"] != "developed":
        raise HTTPException(404, "not developed yet")
    return r


@app.get("/rolls/{roll_id}/contact.jpg")
def contact(roll_id: str):
    _roll_or_404(roll_id)
    return FileResponse(rolls._roll_dir(roll_id) / "contact.jpg")


@app.get("/rolls/{roll_id}/{n}.jpg")
def print_file(roll_id: str, n: int):
    _roll_or_404(roll_id)
    p = rolls._roll_dir(roll_id) / "prints" / f"{n:02d}.jpg"
    if not p.exists():
        raise HTTPException(404)
    return FileResponse(p)


# ---------- pages --------------------------------------------------------

CSS = """
:root{--paper:#f3ead8;--ink:#2a2420;--muted:#7a6f63;--orange:#ff9628;--envelope:#c9452f}
*{box-sizing:border-box}body{margin:0;background:var(--paper);color:var(--ink);
font:16px/1.45 ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif}
header{background:var(--envelope);color:#fff8ec;padding:18px 20px 14px;border-bottom:4px dashed #fff8ec55}
header h1{margin:0;font:700 26px/1 Georgia,serif;letter-spacing:.5px}
header p{margin:6px 0 0;opacity:.85;font-size:14px}
main{max-width:1100px;margin:0 auto;padding:20px}
a{color:var(--envelope)}
.status{background:#fffaf0;border:1px solid #e3d6bd;border-radius:6px;padding:14px 16px;margin-bottom:22px;
display:flex;gap:14px;flex-wrap:wrap;align-items:center;justify-content:space-between}
.counter{font:700 28px/1 ui-monospace,Menlo,monospace;color:var(--orange);background:#1c1714;
padding:6px 10px;border-radius:4px;letter-spacing:2px}
.rolls{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:18px}
.roll{background:#fffaf0;border:1px solid #e3d6bd;border-radius:6px;overflow:hidden;text-decoration:none;color:inherit}
.roll img{width:100%;display:block;background:#1c1714}.roll div{padding:10px 12px;font-size:14px}
.tag{display:inline-block;font-size:12px;padding:2px 8px;border-radius:99px;background:#e9dcc2;color:var(--muted)}
.prints{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:28px 22px;margin-top:22px}
figure{margin:0;background:#fff;padding:10px 10px 14px;box-shadow:0 2px 8px #0002}
figure:nth-child(3n+1){transform:rotate(-.8deg)}figure:nth-child(3n+2){transform:rotate(.6deg)}
figure img{width:100%;display:block}
figcaption{font:19px/1.2 "Bradley Hand","Segoe Print","Comic Sans MS",cursive;color:#2b3a8f;margin-top:8px}
.meta{font-size:12px;color:var(--muted);margin-top:4px}
form{display:flex;gap:10px;flex-wrap:wrap;align-items:center}
select,button,input[type=file]{max-width:100%;font:inherit;padding:8px 12px;border-radius:5px;border:1px solid #cdbd9f;background:#fff}
button{background:var(--envelope);color:#fff;border:0;cursor:pointer}
.contact{width:100%;margin-top:10px;border:1px solid #e3d6bd}
"""


def page(title, body):
    return HTMLResponse(f"""<!doctype html><html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>{html.escape(title)}</title>
<style>{CSS}</style></head><body><header><h1>1-Hour Photo</h1>
<p>Prints ready when the roll's done. No peeking.</p></header><main>{body}</main></body></html>""")


def _token_field():
    return '<input type="password" name="token" placeholder="token">' if TOKEN else ""


@app.get("/", response_class=HTMLResponse)
def home():
    r = rolls.current_roll()
    opts = "".join(f'<option value="{k}">{html.escape(v["name"])}</option>' for k, v in CAMERAS.items())
    if r:
        left = ROLL_SIZE - len(r["frames"])
        status_html = f"""<div><div class="tag">in the camera</div>
<h3 style="margin:6px 0 2px">{html.escape(r['camera_name'])}</h3>
<div class="meta">{len(r['frames'])} taken</div></div><div class="counter">{left:02d}</div>"""
    else:
        status_html = "<div>No film loaded. Pick a camera and load a roll.</div>"
    cards = []
    for x in rolls.list_rolls():
        if x["state"] == "developed":
            cards.append(f"""<a class="roll" href="/rolls/{x['id']}"><img src="/rolls/{x['id']}/contact.jpg" loading="lazy">
<div><b>{html.escape(x['camera_name'])}</b><br><span class="meta">{x['developed_at'][:10]} · {len(x['frames'])} prints</span></div></a>""")
        elif x["state"] == "developing":
            cards.append(f"""<div class="roll"><div><span class="tag">at the lab</span><br>
<b>{html.escape(x['camera_name'])}</b><br><span class="meta">{len(x['frames'])} frames developing… refresh soon</span></div></div>""")
    return page("Film Lab", f"""
<div class="status">{status_html}</div>
<div class="status"><form action="/shoot" method="post" enctype="multipart/form-data">
<input type="file" name="photo" accept="image/*" capture="environment" required>{_token_field()}
<button>Take shot</button></form></div>
<div class="status"><form action="/load" method="post"><select name="camera">{opts}</select>{_token_field()}
<button>Load new roll</button></form>
<form action="/develop" method="post">{_token_field()}<button>Develop now</button></form></div>
<h2>Your prints</h2><div class="rolls">{''.join(cards) or '<p class="meta">Nothing back from the lab yet.</p>'}</div>""")


@app.post("/shoot", dependencies=[Depends(check_token)])
async def shoot_form(photo: UploadFile = File(...)):
    await shoot(photo, "")
    return RedirectResponse("/", status_code=303)


@app.post("/load", dependencies=[Depends(check_token)])
def load_form(camera: str = Form(DEFAULT_CAMERA)):
    load(camera)
    return RedirectResponse("/", status_code=303)


@app.post("/develop", dependencies=[Depends(check_token)])
def develop_form():
    r = rolls.current_roll()
    if r and r["frames"]:
        rolls.start_developing(r["id"])
    return RedirectResponse("/", status_code=303)


@app.get("/rolls/{roll_id}", response_class=HTMLResponse)
def roll_page(roll_id: str):
    r = _roll_or_404(roll_id)
    figs = []
    for fr in r["frames"]:
        if fr.get("error"):
            continue
        cap = html.escape(fr.get("caption") or "")
        figs.append(f"""<figure><a href="/rolls/{roll_id}/{fr['n']}.jpg"><img src="/rolls/{roll_id}/{fr['n']}.jpg" loading="lazy"></a>
<figcaption>{cap or '&nbsp;'}</figcaption><div class="meta">#{fr['n']} · {fr['taken_at'][:16].replace('T', ' ')}</div></figure>""")
    return page(f"Roll {roll_id}", f"""<a href="/">← all rolls</a>
<h2 style="margin-bottom:0">{html.escape(r['camera_name'])}</h2>
<div class="meta">developed {r['developed_at'][:16].replace('T', ' ')}</div>
<img class="contact" src="/rolls/{roll_id}/contact.jpg">
<div class="prints">{''.join(figs)}</div>""")

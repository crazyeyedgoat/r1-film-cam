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
from fastapi.staticfiles import StaticFiles
from pathlib import Path

from . import movie, reels, rolls
from .cameras import CAMERAS, DEFAULT_CAMERA, ROLL_SIZE

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(name)s %(message)s")
app = FastAPI(title="Film Lab")
TOKEN = os.environ.get("FILMLAB_TOKEN", "")

# The r1 app is served from GitHub Pages, so let that site call this API.
_origins = [o.strip() for o in os.environ.get(
    "FILMLAB_CORS_ORIGINS", "https://crazyeyedgoat.github.io").split(",") if o.strip()]
app.mount("/static", StaticFiles(directory=Path(__file__).parent / "static"), name="static")
import inspect as _inspect
_cors_kw = dict(allow_origins=_origins, allow_methods=["GET", "POST"], allow_headers=["X-Filmlab-Token", "Content-Type"])
if "allow_private_network" in _inspect.signature(CORSMiddleware.__init__).parameters:
    _cors_kw["allow_private_network"] = True          # newer Starlette: answers the private-network preflight itself
app.add_middleware(CORSMiddleware, **_cors_kw)


class PrivateNetworkAccess:
    """Chrome / Android WebView "Private Network Access": a page from the internet (GitHub Pages) may only call a
    home-network device (this lab on the Pi) if the device answers the preflight with
    Access-Control-Allow-Private-Network: true. Without it every film_cam request is silently blocked.
    Added outermost so it also covers the CORS middleware's own preflight responses."""

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        headers = dict(scope.get("headers") or [])
        wants = headers.get(b"access-control-request-private-network") == b"true"
        origin = headers.get(b"origin", b"").decode()

        async def send2(msg):
            if wants and msg["type"] == "http.response.start" and origin in _origins \
                    and not any(k.lower() == b"access-control-allow-private-network" for k, _ in (msg.get("headers") or [])):
                msg = dict(msg)
                msg["headers"] = list(msg.get("headers") or []) + [(b"access-control-allow-private-network", b"true")]
            await send(msg)

        return await self.app(scope, receive, send2)


app.add_middleware(PrivateNetworkAccess)



def check_token(x_filmlab_token: str = Header(default=""), token: str = Form(default="")):
    if TOKEN and TOKEN not in (x_filmlab_token, token):
        raise HTTPException(401, "bad token")


# ---------- API (what the r1 / phone talks to) ---------------------------

@app.get("/api/status")
def status():
    r = rolls.current_roll()
    if not r:
        return {"loaded": False, "cameras": list(CAMERAS)}
    last = r["frames"][-1].get("camera", r["camera"]) if r["frames"] else r["camera"]
    return {"loaded": True, "roll": r["id"], "camera": last, "camera_name": CAMERAS[last]["name"],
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


# ---------- video: reels -------------------------------------------------

@app.on_event("startup")
def _resume_reels():
    reels.resume()


@app.get("/api/reel/status")
def reel_status():
    r = reels.current_reel()
    if not r:
        return {"loaded": False, "seconds": reels.REEL_SECONDS}
    return {"loaded": True, "reel": r["id"], "stock": r["takes"][-1]["stock"] if r["takes"] else r["stock"], "takes": len(r["takes"]),
            "seconds": reels.REEL_SECONDS, "seconds_left": reels.left(r)}


@app.get("/api/reel/stocks")
def reel_stocks():
    return {k: v["name"] for k, v in movie.STOCKS.items()}


@app.post("/api/reel/load", dependencies=[Depends(check_token)])
def reel_load(stock: str = Form(movie.DEFAULT_STOCK)):
    try:
        r = reels.load_reel(stock)
    except ValueError as e:
        raise HTTPException(400, str(e))
    return {"reel": r["id"], "stock": stock, "seconds_left": reels.REEL_SECONDS}


@app.post("/api/reel/shoot", dependencies=[Depends(check_token)])
def reel_shoot(clip: UploadFile = File(...), stock: str = Form(""), key: str = Form(""), taken: str = Form("")):
    try:
        return reels.shoot(clip.file, stock or None, key[:40], taken)
    except OverflowError as e:
        raise HTTPException(413, str(e))
    except ValueError as e:
        raise HTTPException(400, str(e))


@app.post("/api/reel/develop", dependencies=[Depends(check_token)])
def reel_develop():
    r = reels.current_reel()
    if not r or not r["takes"]:
        raise HTTPException(400, "nothing to develop")
    reels.start_developing(r["id"])
    return {"reel": r["id"], "state": "developing", "takes": len(r["takes"])}


# ---------- goat_os: Claude and translation (key stays on the Pi) --------

from pydantic import BaseModel  # noqa: E402

from . import assistant  # noqa: E402


class ChatIn(BaseModel):
    text: str
    history: list = []


class TranslateIn(BaseModel):
    text: str
    to: str
    source: str = "auto"


def check_header_token(x_filmlab_token: str = Header(default="")):
    if TOKEN and x_filmlab_token != TOKEN:
        raise HTTPException(401, "bad token")


@app.post("/api/claude", dependencies=[Depends(check_header_token)])
def claude_chat(body: ChatIn):
    if not body.text.strip():
        raise HTTPException(400, "empty")
    try:
        return {"reply": assistant.chat(body.text, body.history)}
    except Exception as e:
        raise HTTPException(502, f"claude unavailable: {e}")


@app.post("/api/translate", dependencies=[Depends(check_header_token)])
def translate(body: TranslateIn):
    if not body.text.strip():
        raise HTTPException(400, "empty")
    try:
        return {"text": assistant.translate(body.text, body.to, body.source)}
    except Exception as e:
        raise HTTPException(502, f"translator unavailable: {e}")


# ---------- goat_os: Scrapwire's voice (Piper, offline on the Pi) ---------

from fastapi.responses import Response  # noqa: E402

from . import voice  # noqa: E402

voice.warm()


class SpeakIn(BaseModel):
    text: str


@app.post("/api/tts", dependencies=[Depends(check_header_token)])
def tts(body: SpeakIn):
    if not body.text.strip():
        raise HTTPException(400, "empty")
    try:
        return Response(voice.speak_wav(body.text), media_type="audio/wav")
    except Exception as e:
        raise HTTPException(503, f"voice unavailable: {e}")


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
# Same look as the r1 app: terminal green, blood red, grime.

SHORT = {"cybershot": ("cybershot", "2003 / 2mp"), "powershot": ("powershot", "2003 / 3mp"),
         "disposable": ("disposable", "1998 / iso 400"), "pointshoot": ("point-n-shoot", "1999 / iso 200"),
         "vga": ("phone cam", "2005 / vga"), "coldteal": ("cold teal", "2002 / night grade"),
         "phosphor": ("phosphor", "1999 / crt green"), "sodium": ("sodium", "2001 / street amber"),
         "ps1": ("psx", "1997 / 320x240"), "cctv": ("cctv", "2003 / cam 03")}


def _label(key):
    return SHORT.get(key, (key, ""))


def _roll_label(roll):
    cams = []
    for f in roll["frames"]:
        c = f.get("camera", roll["camera"])
        if c not in cams:
            cams.append(c)
    if len(cams) > 1:
        return "mixed", " / ".join(_label(c)[0] for c in cams[:4]) + (" ..." if len(cams) > 4 else "")
    return _label(cams[0] if cams else roll["camera"])


def _spaced(text):
    return " ".join(text)


CSS = """
@font-face{font-family:STM;src:url(/static/fonts/share-tech-mono.woff2) format("woff2")}
@font-face{font-family:VT;src:url(/static/fonts/vt323.woff2) format("woff2")}
:root{--g:#7dffa0;--gd:#3fa868;--gf:#1f5a3a;--gt:#8fd9a4;--dim:#6fae86;--red:#d11a2a;--redt:#ff5a66;--bg:#040605}
*{box-sizing:border-box}
html{background:var(--bg)}
body{margin:0;min-height:100vh;color:var(--gt);font:15px/1.6 STM,ui-monospace,monospace;letter-spacing:.5px;
 background:radial-gradient(ellipse at 50% -10%,#0b1a12,transparent 60%),var(--bg)}
body::after{content:"";position:fixed;inset:0;pointer-events:none;z-index:99;
 background:repeating-conic-gradient(rgba(0,0,0,.18) 0 25%,transparent 0 50%) 0 0/2px 2px,
 repeating-linear-gradient(0deg,rgba(255,255,255,.025) 0 1px,transparent 1px 3px),
 radial-gradient(circle at 12% 80%,rgba(92,70,44,.25) 0 2px,transparent 3px),
 radial-gradient(circle at 88% 22%,rgba(92,70,44,.22) 0 3px,transparent 5px),
 radial-gradient(ellipse at 100% 100%,rgba(70,48,24,.25),transparent 35%),
 radial-gradient(ellipse at 0% 0%,rgba(60,40,20,.2),transparent 30%);
 box-shadow:inset 0 0 120px 30px rgba(0,0,0,.7)}
a{color:var(--g)}a:hover{color:#b8ffcb}
.lcd{font-family:VT,monospace;letter-spacing:1px}
.glow{color:var(--g);text-shadow:0 0 10px rgba(125,255,160,.45)}
header{border-bottom:1px solid var(--gf);background:rgba(0,0,0,.55)}
.wrap{max-width:1100px;margin:0 auto;padding:0 20px}
header .wrap{display:flex;flex-wrap:wrap;gap:6px 20px;align-items:baseline;justify-content:space-between;padding-top:18px;padding-bottom:14px}
header h1{margin:0;font-weight:400;font-size:22px;letter-spacing:4px}
header h1 a{text-decoration:none}
header p{margin:0;font-size:13px;color:var(--dim);letter-spacing:2px}
.on{color:var(--g)}.off{color:var(--redt)}
main{padding-top:24px;padding-bottom:60px}
h2{font-weight:400;font-size:13px;letter-spacing:4px;color:var(--g);margin:34px 0 12px;
 padding-bottom:8px;border-bottom:1px solid var(--gf);display:flex;justify-content:space-between}
h2 span:last-child{color:var(--gd);letter-spacing:1px}
.panel{display:flex;flex-wrap:wrap;gap:16px 24px;align-items:center;justify-content:space-between;
 padding:18px 20px;background:linear-gradient(160deg,#07100c,#030504 70%,#0a0705);border:1px solid #16261d;
 border-left:3px solid var(--red);box-shadow:0 0 24px rgba(125,255,160,.05);position:relative}
.tag{font-size:11px;letter-spacing:3px;color:var(--dim)}
.cam{font-size:22px;letter-spacing:5px;color:var(--g);text-shadow:0 0 10px rgba(125,255,160,.45);margin:4px 0 2px}
.sub{font-size:12px;letter-spacing:2px;color:var(--dim)}
.count{text-align:right}
.count .lcd{font-size:64px;line-height:.9;color:var(--g);text-shadow:0 0 14px rgba(125,255,160,.5),2px 0 0 rgba(209,26,42,.45)}
.ticks{display:grid;grid-template-columns:repeat(24,minmax(0,1fr));gap:3px;width:100%}
.ticks i{height:8px;border:1px solid var(--gf)}.ticks i.f{background:var(--g);border-color:var(--g);box-shadow:0 0 4px rgba(125,255,160,.5)}
.ctl{display:flex;flex-wrap:wrap;gap:12px}
.ctl form{display:flex;flex-wrap:wrap;gap:8px;align-items:center;flex:1 1 300px;padding:12px;border:1px solid #13281b;background:rgba(0,0,0,.35)}
.ctl label{width:100%;font-size:11px;letter-spacing:3px;color:var(--dim)}
select,input{font:inherit;font-size:13px;letter-spacing:1px;color:var(--g);background:#07100b;border:1px solid var(--gf);padding:8px 10px;max-width:100%;border-radius:0}
input[type=file]{flex:1 1 180px;min-width:0}
input[type=file]::file-selector-button{font:inherit;color:var(--g);background:transparent;border:1px solid var(--gd);padding:4px 8px;margin-right:8px;cursor:pointer}
select{flex:1 1 180px}
button{font:inherit;font-size:13px;letter-spacing:2px;color:var(--redt);background:transparent;border:1px solid var(--red);
 padding:8px 14px;cursor:pointer;box-shadow:0 0 10px rgba(209,26,42,.3)}
button:hover,button:focus-visible{background:rgba(209,26,42,.15)}
:focus-visible{outline:2px solid var(--g);outline-offset:2px}
.rolls{display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:18px;align-items:start}
.roll{display:block;text-decoration:none;color:inherit;border:1px solid #16261d;background:#050807;position:relative}
.roll:hover{border-color:var(--gd);box-shadow:0 0 16px rgba(125,255,160,.12)}
.roll img{width:100%;display:block;filter:contrast(1.05) brightness(.92)}
.roll .info{padding:10px 12px;border-top:1px solid #13281b}
.roll .t{color:var(--g);letter-spacing:3px}
.roll .m{font-size:12px;color:var(--dim);letter-spacing:1px}
.tank{padding:26px 16px;text-align:center}
.tank .t{color:var(--redt)}
.blink{animation:bl 1.2s steps(2) infinite}@keyframes bl{50%{opacity:.25}}
@media (prefers-reduced-motion:reduce){.blink{animation:none}}
.empty{color:var(--dim);font-size:13px;letter-spacing:2px}
.contact{width:100%;display:block;border:1px solid #16261d;margin-top:4px}
.prints{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:22px}
figure{margin:0;background:#050807;border:1px solid #16261d;padding:8px}
figure img{width:100%;display:block}
figcaption{margin-top:10px;color:var(--g);font-size:15px;letter-spacing:1px;text-shadow:0 0 6px rgba(125,255,160,.35)}
figcaption::before{content:"> ";color:var(--red)}
.meta{font-size:11px;color:var(--dim);letter-spacing:1px;margin-top:4px}
.back{font-size:13px;letter-spacing:2px;text-decoration:none}
.tabs{display:flex;gap:10px;margin:22px 0 18px}
.tabs a{flex:1;text-align:center;padding:10px;border:1px solid var(--gf);text-decoration:none;color:var(--dim);letter-spacing:4px;font-size:13px}
.tabs a.sel{color:var(--g);border-color:var(--red);background:rgba(209,26,42,.12);text-shadow:0 0 8px rgba(125,255,160,.45)}
.foot{height:10px;width:100%;border:1px solid var(--gf);padding:1px}.foot i{display:block;height:100%;background:repeating-linear-gradient(90deg,var(--g) 0 5px,transparent 5px 8px)}
.reel .pic{position:relative}.reel .pic img{aspect-ratio:4/3;object-fit:cover}
.reel .pic::before,.reel .pic::after{content:"";display:block;height:14px;background:repeating-linear-gradient(90deg,transparent 0 9px,#24332a 9px 19px,transparent 19px 28px) 0 50%/28px 8px repeat-x #020302}
.reel .play{position:absolute;right:10px;bottom:24px;font-family:VT,monospace;font-size:20px;line-height:1;padding:4px 8px;background:rgba(2,3,2,.85);color:var(--g);border:1px solid var(--gd)}
.screen{background:#000;border:1px solid #16261d;padding:10px;max-width:900px;margin:0 auto}.screen video{width:100%;display:block;aspect-ratio:4/3;background:#000}
.takes{list-style:none;margin:0;padding:0}.takes button{display:grid;grid-template-columns:3.2em 1fr auto;gap:10px;width:100%;text-align:left;color:var(--gt);border:0;border-bottom:1px solid #13281b;box-shadow:none;padding:12px 6px;letter-spacing:1px}
.takes button b{font-weight:400;color:var(--redt)}.takes button small{color:var(--dim);font-size:12px}
.takes .now{background:rgba(209,26,42,.12)}
@media (max-width:520px){header h1{font-size:17px;letter-spacing:1px}.count{text-align:left}}
"""


def page(title, body, tab=""):
    if tab:
        body = '<nav class="tabs">' + "".join(
            f'<a href="{u}"{" class=sel aria-current=page" if k == tab else ""}>{_spaced(k)}</a>' for k, u in (("prints", "/"), ("reels", "/reels"))) + "</nav>" + body
    return HTMLResponse(f"""<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#040605">
<title>{html.escape(title)}</title><link rel="icon" href="/static/icon.png"><style>{CSS}</style></head><body>
<header><div class="wrap"><h1><a class="glow" href="/">1 - h o u r _ p h o t o</a></h1>
<p>lab_01 // prints ready when the roll's done. no peeking.</p></div></header>
<main class="wrap">{body}</main></body></html>""")


def _token_field():
    return '<input type="password" name="token" placeholder="token" aria-label="upload token">' if TOKEN else ""


@app.get("/", response_class=HTMLResponse)
def home():
    r = rolls.current_roll()
    opts = "".join(f'<option value="{k}">{html.escape(_label(k)[0])}  //  {html.escape(_label(k)[1])}</option>' for k in CAMERAS)
    if r:
        n = len(r["frames"])
        lab, sub = _label(r["frames"][-1].get("camera", r["camera"]) if n else r["camera"])
        ticks = "".join(f'<i class="{"f" if i < n else ""}"></i>' for i in range(ROLL_SIZE))
        status = f"""<div><div class="tag">in the camera</div><div class="cam">{html.escape(_spaced(lab))}</div>
<div class="sub">{html.escape(sub)} // {n} exposed // filter on the wheel</div></div>
<div class="count"><div class="lcd">{ROLL_SIZE - n:02d}</div><div class="tag">exp left</div></div>
<div class="ticks" aria-hidden="true">{ticks}</div>"""
    else:
        status = """<div><div class="tag">in the camera</div><div class="cam">n o _ f i l m</div>
<div class="sub">load a roll below, or hold the G1's side button</div></div>
<div class="count"><div class="lcd">--</div><div class="tag">exp left</div></div>"""
    all_rolls = rolls.list_rolls()
    cards = []
    for x in all_rolls:
        lab, _ = _roll_label(x)
        if x["state"] == "developed":
            cards.append(f"""<a class="roll" href="/rolls/{x['id']}"><img src="/rolls/{x['id']}/contact.jpg" alt="contact sheet, {html.escape(lab)} roll" loading="lazy">
<div class="info"><div class="t">{html.escape(lab)}</div><div class="m">roll {x['id'][4:13]} // {len(x['frames'])} prints // {x['developed_at'][:10]}</div></div></a>""")
        elif x["state"] == "developing":
            cards.append(f"""<div class="roll"><div class="tank"><div class="t blink">d e v e l o p i n g</div>
<div class="m">{html.escape(lab)} // {len(x['frames'])} frames in the tank</div><div class="m">refresh in a minute</div></div></div>""")
    developed = sum(1 for x in all_rolls if x["state"] == "developed")
    return page("1-hour photo", f"""
<div class="panel">{status}</div>
<h2><span>m a n u a l</span><span>no G1 needed</span></h2>
<div class="ctl">
<form action="/shoot" method="post" enctype="multipart/form-data"><label for="ph">take a shot</label>
<input id="ph" type="file" name="photo" accept="image/*" capture="environment" required>{_token_field()}<button>expose</button></form>
<form action="/load" method="post"><label for="cm">load film</label><select id="cm" name="camera">{opts}</select>{_token_field()}<button>load 24</button></form>
<form action="/develop" method="post"><label>finish early</label>{_token_field()}<button>develop now</button></form>
</div>
<h2><span>p r i n t s</span><span>{developed:02d} rolls</span></h2>
<div class="rolls">{''.join(cards) or '<p class="empty">nothing back from the lab yet.</p>'}</div>
<h2><span>r e e l s</span><a href="/reels">all video &gt;&gt;</a></h2>
<div class="rolls">{''.join(_reel_cards(reels.list_reels())[:3]) or '<p class="empty">no moving pictures yet.</p>'}</div>""", "prints")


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
    lab, sub = _roll_label(r)
    figs = []
    for fr in r["frames"]:
        if fr.get("error"):
            continue
        cap = html.escape(fr.get("caption") or "")
        st = fr.get("settings") or {}
        flash = f" // flash {round(float(st.get('flash', 0)) * 100)}%" if st else ""
        flash = f" // {html.escape(_label(fr.get('camera', r['camera']))[0])}" + flash
        figs.append(f"""<figure><a href="/rolls/{roll_id}/{fr['n']}.jpg"><img src="/rolls/{roll_id}/{fr['n']}.jpg" alt="print {fr['n']}{': ' + cap if cap else ''}" loading="lazy"></a>
{f'<figcaption>{cap}</figcaption>' if cap else ''}<div class="meta">#{fr['n']:02d} // {fr['taken_at'][5:16].replace('T', ' ')}{flash}</div></figure>""")
    return page(f"{lab} // roll {roll_id}", f"""<a class="back" href="/">&lt;&lt; all rolls</a>
<h2><span>{html.escape(_spaced(lab))}</span><span>{html.escape(sub)} // developed {r['developed_at'][:16].replace('T', ' ')}</span></h2>
<img class="contact" src="/rolls/{roll_id}/contact.jpg" alt="contact sheet">
<h2><span>p r i n t s</span><span>{len(figs):02d}</span></h2>
<div class="prints">{''.join(figs)}</div>""")


# ---------- pages: video -------------------------------------------------

def _clock(sec):
    return f"{int(sec // 60)}:{int(sec % 60):02d}"


def _stocks_of(r):
    names = list(dict.fromkeys(movie.STOCKS[t["stock"]]["label"] for t in r["takes"] if t["stock"] in movie.STOCKS))
    return " / ".join(names[:3]) + (" ..." if len(names) > 3 else "")


def _reel_cards(items):
    out = []
    for r in items:
        if r["state"] == "developed":
            out.append(f"""<a class="roll reel" href="/reels/{r['id']}"><div class="pic"><img src="/reels/{r['id']}/poster.jpg" alt="" loading="lazy"><span class="play">&#9654; {_clock(r['length'])}</span></div>
<div class="info"><div class="t">{html.escape(r['title'])}</div><div class="m">reel {r['number']:02d} // {len(r['takes'])} takes // {html.escape(_stocks_of(r))}</div></div></a>""")
        elif r["state"] == "developing":
            out.append(f"""<div class="roll tankwait"><div class="tank"><div class="t blink">i n _ t h e _ t a n k</div>
<div class="m">reel {r['number']:02d} // {_clock(reels.used(r))} of film // {r.get('progress', 0)}%</div></div></div>""")
        elif r["state"] == "ruined":
            out.append(f"""<div class="roll"><div class="tank"><div class="t">r u i n e d</div><div class="m">reel {r['number']:02d} // the raw takes are still on the pi</div></div></div>""")
    return out


@app.get("/reels", response_class=HTMLResponse)
def reels_home():
    r, items = reels.current_reel(), reels.list_reels()
    opts = "".join(f'<option value="{k}">{html.escape(v["label"])}  //  {html.escape(v["sub"])}</option>' for k, v in movie.STOCKS.items())
    if r:
        st = movie.STOCKS[r["takes"][-1]["stock"] if r["takes"] else r["stock"]]
        left = reels.left(r)
        status = f"""<div><div class="tag">in the movie camera</div><div class="cam">{html.escape(_spaced(st['label']).replace("   ", " _ "))}</div>
<div class="sub">{html.escape(st['sub'])} // {len(r['takes'])} takes shot</div></div>
<div class="count"><div class="lcd">{_clock(left)}</div><div class="tag">film left</div></div>
<div class="foot" aria-hidden="true"><i style="width:{100 - left / reels.REEL_SECONDS * 100:.0f}%"></i></div>"""
    else:
        status = """<div><div class="tag">in the movie camera</div><div class="cam">n o _ f i l m</div>
<div class="sub">open reel_cam on the G1, or load a reel below</div></div><div class="count"><div class="lcd">-:--</div><div class="tag">film left</div></div>"""
    done = sum(1 for x in items if x["state"] == "developed")
    wait = any(x["state"] == "developing" for x in items)
    return page("reels // 1-hour photo", f"""
<div class="panel">{status}</div>
<h2><span>r e e l s</span><span>{done:02d} on the shelf</span></h2>
<div class="rolls">{''.join(_reel_cards(items)) or '<p class="empty">the shelf is empty. go film something.</p>'}</div>
<h2><span>m a n u a l</span><span>no G1 needed</span></h2>
<div class="ctl">
<form action="/reels/shoot" method="post" enctype="multipart/form-data"><label for="cl">add a clip</label>
<input id="cl" type="file" name="clip" accept="video/*" required><select name="stock" aria-label="film stock">{opts}</select>{_token_field()}<button>expose</button></form>
<form action="/reels/load" method="post"><label for="rs">new reel</label><select id="rs" name="stock">{opts}</select>{_token_field()}<button>load 90 s</button></form>
<form action="/reels/develop" method="post"><label>finish early</label>{_token_field()}<button>develop now</button></form>
</div>{'<script>setTimeout(()=>{const f=document.querySelector("input[type=file]");if(!f||!f.value)location.reload()},8000)</script>' if wait else ''}""", "reels")


@app.post("/reels/shoot", dependencies=[Depends(check_token)])
def reels_shoot_form(clip: UploadFile = File(...), stock: str = Form("")):
    reel_shoot(clip, stock, "", "")
    return RedirectResponse("/reels", status_code=303)


@app.post("/reels/load", dependencies=[Depends(check_token)])
def reels_load_form(stock: str = Form(movie.DEFAULT_STOCK)):
    reel_load(stock)
    return RedirectResponse("/reels", status_code=303)


@app.post("/reels/develop", dependencies=[Depends(check_token)])
def reels_develop_form():
    r = reels.current_reel()
    if r:
        reels.start_developing(r["id"])
    return RedirectResponse("/reels", status_code=303)


def _reel_or_404(rid):
    r = reels.get_reel(rid) if all(c.isdigit() or c == "-" for c in rid) else None
    if not r or r["state"] != "developed":
        raise HTTPException(404, "not developed yet")
    return r


@app.get("/reels/{rid}/{name}")
def reel_file(rid: str, name: str, dl: int = 0):
    r = _reel_or_404(rid)
    if name not in ("reel.mp4", "poster.jpg", "strip.jpg") or not (reels.reel_dir(rid) / name).exists():
        raise HTTPException(404)
    return FileResponse(reels.reel_dir(rid) / name, filename=f"reel-{r['number']:02d}.mp4" if dl and name == "reel.mp4" else None)


@app.get("/reels/{rid}", response_class=HTMLResponse)
def reel_page(rid: str):
    r = _reel_or_404(rid)
    rows = "".join(f"""<li><button type="button" data-at="{t['at']}"><b>{t['n']:02d}</b><span>{html.escape(t.get('caption') or 'take ' + str(t['n']))}</span>
<small>{html.escape(movie.STOCKS[t['stock']]['label'])} // {_clock(t['seconds'])}</small></button></li>""" for t in r["takes"] if "at" in t)
    return page(f"{r['title']} // reel {r['number']:02d}", f"""<a class="back" href="/reels">&lt;&lt; all reels</a>
<h2><span>{html.escape(r['title'])}</span><span>reel {r['number']:02d} // {r['developed_at'][:10]}</span></h2>
<div class="screen"><video id="v" src="/reels/{rid}/reel.mp4" poster="/reels/{rid}/poster.jpg" controls playsinline preload="metadata"></video></div>
<h2><span>t a k e s</span><a href="/reels/{rid}/reel.mp4?dl=1" download>download mp4</a></h2>
<ul class="takes">{rows}</ul>
<h2><span>s t r i p</span><span>{_clock(r['length'])}</span></h2>
<img class="contact" src="/reels/{rid}/strip.jpg" alt="frames from the reel" loading="lazy">
<script>
const v=document.getElementById("v"),b=[...document.querySelectorAll(".takes button")];
b.forEach(x=>x.onclick=()=>{{v.currentTime=+x.dataset.at+.02;v.play();v.scrollIntoView({{block:"center",behavior:"smooth"}})}});
v.ontimeupdate=()=>{{let n=-1;b.forEach((x,i)=>{{if(v.currentTime>=+x.dataset.at)n=i}});b.forEach((x,i)=>x.classList.toggle("now",i===n))}};
</script>""")

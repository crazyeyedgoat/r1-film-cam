"""goat_os desktop art for goatberrypi: wallpapers for the HDMI monitor and the case screen, plus launcher icons.
Run anywhere with Pillow:  python3 make_art.py <sprite.png> <vt323.ttf> <sharetech.ttf>
"""
import random, sys
from PIL import Image, ImageDraw, ImageFilter, ImageFont

SPRITE, VT, STM = sys.argv[1:4]
G, GD, GF, RED, BG = (125, 255, 160), (63, 168, 104), (31, 90, 58), (209, 26, 42), (3, 5, 4)
GLY = "01アイウエオカキクケコサシスセソ#$%&@*+<>/\\|=ΞΨΔ"
LOGO = [
    " ██████   ██████   █████  ████████     ██████  ███████",
    "██       ██    ██ ██   ██    ██       ██    ██ ██     ",
    "██   ███ ██    ██ ███████    ██       ██    ██ ███████",
    "██    ██ ██    ██ ██   ██    ██       ██    ██      ██",
    " ██████   ██████  ██   ██    ██  ████  ██████  ███████",
]


def wallpaper(w, h, out, compact=False):
    R = random.Random(w * 7 + h)
    im = Image.new("RGB", (w, h), BG)
    d = ImageDraw.Draw(im)
    # code rain, dim, fading down each column
    fs = max(12, h // 42)
    rain = ImageFont.truetype(VT, fs)
    GFb = (40, 120, 76)
    for x in range(0, w, int(fs * 0.9)):
        if R.random() < 0.45: continue
        top, ln = R.randint(-h // 2, h), R.randint(6, 34)
        for k in range(ln):
            y = top + k * fs
            if 0 <= y < h:
                a = (k + 1) / ln
                c = tuple(int(BG[i] + (GFb[i] - BG[i]) * a) for i in range(3)) if k < ln - 1 else GD
                d.text((x, y), R.choice(GLY), font=rain, fill=c)
    # the logo: drawn as pixel blocks, a red ghost behind, a green glow around
    cell = max(4, int(w * (0.62 if compact else 0.5) / len(LOGO[0])))
    lw, lh5 = cell * len(LOGO[0]), cell * 2 * len(LOGO)
    lx = int(w * 0.06) if compact else int(w * 0.08)
    ly = int(h * (0.1 if compact else 0.16))
    lay = Image.new("L", (w, h), 0); ld = ImageDraw.Draw(lay)
    for r, row in enumerate(LOGO):
        for c, ch in enumerate(row):
            if ch != " ": ld.rectangle([lx + c * cell, ly + r * cell * 2, lx + (c + 1) * cell - 2, ly + (r + 1) * cell * 2 - 2], fill=255)
    ghost = Image.new("L", (w, h), 0); ghost.paste(lay, (int(cell * 0.8), int(cell * 0.6)))
    im.paste((110, 10, 18), (0, 0), ghost)
    im.paste((20, 140, 80), (0, 0), lay.filter(ImageFilter.GaussianBlur(cell * 1.5)).point(lambda v: int(v * 0.6)))
    im.paste(G, (0, 0), lay)
    for _ in range(4):                                        # glitch tears through the logo
        y = R.randint(ly, ly + lh5); hh = R.randint(2, cell // 2 + 2); dx = R.choice([-1, 1]) * R.randint(cell // 2, cell * 2)
        band = im.crop((0, y, w, y + hh)); im.paste(band, (dx, y))
    d = ImageDraw.Draw(im)
    lh = cell * 2
    # Scrapwire, big and blocky
    sp = Image.open(SPRITE).convert("RGBA")
    scale = int(h * (0.42 if compact else 0.55) / 48)
    big = sp.resize((48 * scale, 48 * scale), Image.NEAREST)
    sx = w - big.width - int(w * (0.06 if compact else 0.1)); sy = h - big.height - int(h * (0.12 if compact else 0.14))
    aura = Image.new("L", big.size, 0); aura.paste(big.getchannel("A"))
    aura = aura.filter(ImageFilter.GaussianBlur(scale * 3)).point(lambda v: int(v * 0.5))
    im.paste(Image.new("RGB", big.size, (20, 120, 70)), (sx, sy), aura)
    im.paste(big, (sx, sy), big)
    # labels
    sf = ImageFont.truetype(STM, max(11, h // (38 if compact else 60)))
    lines = ["goatberrypi // node online", "> film_lab ......... :8090", "> kuro_world ....... :8080", "> G1 link .......... adb + tailscale"]
    by = ly + len(LOGO) * lh + int(h * 0.05)
    for i, t in enumerate(lines if not compact else lines[:1]):
        d.text((lx, by + i * sf.size * 1.6), t, font=sf, fill=GD if i else RED)
    d.text((sx, sy + big.height + 6), "scrapwire // watching", font=sf, fill=GF)
    # scanlines, grime, vignette
    sc = Image.new("L", (w, h), 0); sd = ImageDraw.Draw(sc)
    for y in range(0, h, 3): sd.line([(0, y), (w, y)], fill=60)
    im.paste((0, 0, 0), (0, 0), sc)
    gr = Image.new("L", (w, h), 0); gdr = ImageDraw.Draw(gr)
    for _ in range(int(w * h / 9000)):
        x, y, r = R.randrange(w), R.randrange(h), R.random() * 3 + 0.5
        gdr.ellipse([x - r, y - r, x + r, y + r], fill=R.randint(40, 110))
    im.paste((70, 50, 28), (0, 0), gr)
    vg = Image.new("L", (w, h), 0); vd = ImageDraw.Draw(vg)
    vd.ellipse([-w * 0.25, -h * 0.35, w * 1.25, h * 1.35], fill=255)
    vg = vg.filter(ImageFilter.GaussianBlur(min(w, h) // 5))
    im = Image.composite(im, Image.new("RGB", (w, h), (0, 0, 0)), vg)
    im.save(out)


def icon(kind, out):
    s = 16
    im = Image.new("RGBA", (s, s), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
    d.rectangle([0, 0, 15, 15], fill=(4, 8, 6, 255), outline=GF + (255,))
    if kind == "lab":        # a film canister
        d.rectangle([4, 4, 11, 12], fill=(224, 122, 42, 255)); d.rectangle([6, 2, 9, 3], fill=(150, 150, 150, 255))
        d.rectangle([4, 7, 11, 8], fill=(40, 20, 10, 255))
    elif kind == "kuro":     # a tuxedo cat face
        d.polygon([(3, 6), (4, 2), (7, 5)], fill=(20, 20, 20, 255)); d.polygon([(12, 6), (11, 2), (8, 5)], fill=(20, 20, 20, 255))
        d.ellipse([3, 4, 12, 13], fill=(20, 20, 20, 255)); d.polygon([(6, 13), (7.5, 8), (9, 13)], fill=(232, 226, 208, 255))
        d.point([(5, 8), (10, 8)], fill=(125, 255, 160, 255))
    elif kind == "dash":     # Scrapwire's head
        sp = Image.open(SPRITE).convert("RGBA").crop((12, 4, 36, 28)).resize((14, 14), Image.NEAREST)
        im.paste(sp, (1, 1), sp)
    im.resize((128, 128), Image.NEAREST).save(out)


wallpaper(1920, 1080, "wall_hdmi.png")
wallpaper(800, 480, "wall_case.png", compact=True)
for k in ("lab", "kuro", "dash"): icon(k, f"icon_{k}.png")
print("art done")

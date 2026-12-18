#!/usr/bin/env python3
"""MediaTek logo partition tool (logo.bin): list, dump and replace the boot images.

Layout: a 512-byte MTK partition header (magic 88 16 88 58, data size, name "LOGO"),
then: u32 count, u32 total size, count x u32 offsets (from the start of that block), then zlib blobs.
Each blob inflates to raw pixels for one screen (or a small sprite, like charging digits).

  mtklogo.py info    logo.bin
  mtklogo.py dump    logo.bin outdir/ [W H]     -> outdir/NN.png (guesses size from the r1's 480x640)
  mtklogo.py peek    logo.bin IDX [IDX ...]      -> text thumbnails
  mtklogo.py replace logo.bin out.bin IDX image.png [IDX image.png ...]
"""
import struct, sys, zlib, os

HDR = 512
MAGIC = 0x58881688


def read(path):
    raw = open(path, "rb").read()
    magic, dsize = struct.unpack_from("<II", raw, 0)
    if magic != MAGIC:
        sys.exit(f"not an MTK logo partition (magic {magic:#x})")
    name = raw[8:40].split(b"\0")[0].rstrip(b"\xff").decode(errors="replace")
    body = raw[HDR:HDR + dsize]
    count, total = struct.unpack_from("<II", body, 0)
    offs = list(struct.unpack_from(f"<{count}I", body, 8)) + [total]
    blobs = [body[offs[i]:offs[i + 1]] for i in range(count)]
    return raw, name, blobs


def fmt_for(n, W=480, H=640):
    """guess the pixel format from the inflated size"""
    for bpp, f in ((4, "bgra"), (2, "rgb565"), (3, "bgr")):
        if n == W * H * bpp:
            return f, W, H
        if n == H * W * bpp:
            return f, H, W
    return None, 0, 0


def to_png(px, f, W, H, out):
    from PIL import Image
    if f == "bgra":
        im = Image.frombytes("RGBA", (W, H), px, "raw", "BGRA")
    elif f == "bgr":
        im = Image.frombytes("RGB", (W, H), px, "raw", "BGR")
    else:
        im = Image.frombytes("RGB", (W, H), px, "raw", "BGR;16")
    im.save(out)


def from_png(path, f, W, H):
    from PIL import Image
    im = Image.open(path).convert("RGBA").resize((W, H), Image.NEAREST)
    if f == "bgra":
        return im.tobytes("raw", "BGRA")
    if f == "bgr":
        return im.convert("RGB").tobytes("raw", "BGR")
    import numpy as np                       # rgb565, little-endian: rrrrrggg gggbbbbb
    a = np.asarray(im.convert("RGB"), dtype=np.uint16)
    v = ((a[..., 0] >> 3) << 11) | ((a[..., 1] >> 2) << 5) | (a[..., 2] >> 3)
    return v.astype("<u2").tobytes()


def main():
    cmd = sys.argv[1] if len(sys.argv) > 1 else ""
    if cmd == "info":
        raw, name, blobs = read(sys.argv[2])
        print(f"name={name} images={len(blobs)} partition={len(raw)} bytes")
        for i, b in enumerate(blobs):
            px = zlib.decompress(b)
            f, W, H = fmt_for(len(px))
            print(f"{i:3d}  zlib {len(b):8d}  raw {len(px):8d}  {f + f' {W}x{H}' if f else 'sprite/other'}")
    elif cmd == "dump":
        raw, name, blobs = read(sys.argv[2])
        out = sys.argv[3]; os.makedirs(out, exist_ok=True)
        for i, b in enumerate(blobs):
            px = zlib.decompress(b)
            f, W, H = fmt_for(len(px))
            if f:
                to_png(px, f, W, H, f"{out}/{i:02d}.png")
        print("dumped full-screen images to", out)
    elif cmd == "replace":
        src, dst = sys.argv[2], sys.argv[3]
        pairs = sys.argv[4:]
        raw, name, blobs = read(src)
        for idx, png in zip(pairs[0::2], pairs[1::2]):
            i = int(idx)
            px = zlib.decompress(blobs[i])
            f, W, H = fmt_for(len(px))
            if not f:
                sys.exit(f"image {i} isn't a full screen; won't replace it")
            new = from_png(png, f, W, H)
            assert len(new) == len(px)
            blobs[i] = zlib.compress(new, 9)
            print(f"replaced {i} ({f} {W}x{H})")
        count = len(blobs)
        head = 8 + 4 * count
        offs, pos = [], head
        for b in blobs:
            offs.append(pos); pos += len(b)
        body = struct.pack("<II", count, pos) + struct.pack(f"<{count}I", *offs) + b"".join(blobs)
        hdr = bytearray(raw[:HDR]); struct.pack_into("<I", hdr, 4, len(body))
        out = bytes(hdr) + body
        if len(out) > len(raw):
            sys.exit(f"new logo ({len(out)} bytes) is bigger than the partition ({len(raw)})")
        out += b"\0" * (len(raw) - len(out))           # same size as the partition
        open(dst, "wb").write(out)
        read(dst)                                       # parses back cleanly
        print(f"wrote {dst} ({len(out)} bytes, same as the partition)")
    elif cmd == "peek":                                 # rough text thumbnails, for a terminal with no image viewer
        from PIL import Image
        raw, name, blobs = read(sys.argv[2])
        for i in [int(a) for a in sys.argv[3:]]:
            px = zlib.decompress(blobs[i]); f, W, H = fmt_for(len(px))
            if not f:
                continue
            to_png(px, f, W, H, "/tmp/_peek.png")
            im = Image.open("/tmp/_peek.png").convert("L").resize((36, 16))
            print(f"-- {i}")
            print("\n".join("".join(" .:-=+*#%@"[min(9, im.getpixel((x, y)) // 26)] for x in range(36)) for y in range(16)))
    else:
        print(__doc__)


if __name__ == "__main__":
    main()

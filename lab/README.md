# Film Lab

A 1-hour photo lab for your Pi. Send it photos and it turns them into shots from a 90s/00s camera.
You get 24 shots per roll and no previews. When the roll is full it gets "developed": Claude looks at
each frame, decides how that camera would have handled it (did the flash fire? did the meter get it
wrong? tungsten or daylight?) and writes a caption like the ones scribbled on the back of a print.
Then the darkroom code makes the image.

Claude never edits pixels. All of the look comes from `film.py`, and Claude only picks the settings
and writes the captions.

## Cameras

| key | body | look |
|---|---|---|
| `cybershot` | Sony Cyber-shot, 2003, 2 MP | cool CCD cast, crunchy sharpening, blown highlights, orange date stamp |
| `powershot` | Canon PowerShot A70, 2003, 3.2 MP | cleaner and more neutral, still has the stamp |
| `vga` | Sony Ericsson phone, 2005, 640×480 | blotchy noise, green-yellow tint, heavy JPEG |
| `disposable` | Kodak FunSaver, 400 film | harsh flash, warm, grainy, random light leaks |
| `pointshoot` | Olympus mju-II, 200 film with a date back | finer grain, stamp burned into the film |

**Cyber presets**

| key | look |
|---|---|
| `coldteal` | drained, cold blue-green night grade with hard blacks and blood-red date digits |
| `phosphor` | green CRT / night-vision mono with scanlines and glow |
| `sodium` | amber street light over teal shadows, big wet halos, grain |
| `ps1` | 320×240 framebuffer, ordered dither, chunky pixels: a 32-bit console cutscene |
| `cctv` | washed-out security cam with CAM 03, a timestamp, REC and interlace lines |

Add your own in `filmlab/cameras.py`.

## Reels (video)

`reel_cam` (`docs/reel/`) shoots takes on the G1: 90 seconds to a reel, no playback. The lab develops them into one
spliced mp4 with a countdown and title card. Stocks live in `filmlab/movie.py`: `super8`, `vhs`, `minidv`, `nightshot`,
`bloodrave`, `sodium`, `fmv`, `cctv`. Each take keeps its own stock. The shelf is at `/reels`.
Files are in `./data/reels/<reel>/`, raw takes included. ffmpeg comes from the `imageio-ffmpeg` package.

| | |
|---|---|
| `POST /api/reel/shoot` | multipart `clip=@take.webm`, optional `stock=`, `taken=` (local time), `key=` (safe to re-send) |
| `POST /api/reel/load` | form `stock=vhs` threads a new reel; the old one gets developed |
| `POST /api/reel/develop` | develops the current reel early |
| `GET /api/reel/status` | stock, takes and seconds left |
| `GET /reels/<id>/reel.mp4` | the finished reel |

## Run it on the Pi

```bash
cp .env.example .env        # add your ANTHROPIC_API_KEY (optional, without it you get no captions)
docker compose up -d --build
```

Then open `http://<pi-ip>:8090` on your phone. The **Take shot** button opens the phone camera, so you
can shoot a whole roll before the r1 is involved at all.

Photos are saved in `./data/rolls/<roll>/`. Originals are kept next to the prints, so you can
re-develop later.

## API (for the r1)

| | |
|---|---|
| `POST /api/shoot` | multipart `photo=@file.jpg`, optional `camera=` (only applies to a fresh roll). Returns frame number and shots left. |
| `POST /api/load` | form `camera=disposable` loads a new roll. Anything already in the camera gets developed. |
| `POST /api/develop` | develops the current roll early |
| `GET /api/status` | current camera and shots left, for the r1's frame counter |
| `GET /rolls/<id>/contact.jpg` | contact sheet |
| `GET /rolls/<id>/<n>.jpg` | one print |
| `POST /api/tts` | JSON `{"text": ...}` returns a WAV of Scrapwire's voice (Piper, offline on the Pi). goat_os adds the grime. |

If `FILMLAB_TOKEN` is set, POSTs need an `X-Filmlab-Token: <token>` header.

```bash
curl -F photo=@IMG_0001.jpg -H "X-Filmlab-Token: $TOKEN" http://pi:8090/api/shoot
```

## Tuning the look without the server

```bash
pip install opencv-python-headless numpy
python -m filmlab.film in.jpg out.jpg --camera disposable --flash 0.9 --leak
```

## Settings (.env)

- `FILMLAB_MODEL`: which Claude model reads the frames (default `claude-sonnet-5-5`, or use `claude-haiku-5-5` for cheaper)
- `FILMLAB_DATE_MODE`: `era` stamps the camera's year ('03), because nobody ever set the clock. `real` stamps today's year.
- `FILMLAB_TOKEN`: shared secret for uploads
- `GOATOS_VOICE`: Piper voice for goat_os (default `en_US-ryan-medium`). Downloaded once (~60 MB) into `data/voices/`.
- `GOATOS_VOICE_SPEED`: Piper speed, >1 is slower (default `0.95`; goat_os slows the tape down after)

Cost is one small image call per frame, only at develop time, so roughly cents per roll.

## Next: the r1 as the camera

On Android (CipherOS), a small camera app maps the side button to the shutter, the scroll wheel to
camera choice, and shows the `/api/status` counter in orange 7-segment digits. Every press POSTs to
`/api/shoot`, and nothing is shown on screen.

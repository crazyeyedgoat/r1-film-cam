# r1-film-cam

A 90s/00s film camera for the Rabbit r1, with a Claude-powered photo lab on a Raspberry Pi.

You shoot a roll of 24 on the r1 with no previews. When the roll is full it goes to the lab on the Pi.
Claude looks at each frame and decides how the camera would have handled it: whether the flash fired,
whether the meter got it wrong, and a caption for the back of the print. The darkroom code then gives
it the look of a 2003 Cyber-shot, a disposable, a green phosphor CRT, a PSX cutscene and more.

| folder | what it is |
|---|---|
| [`lab/`](lab/) | the film lab: Python service, camera presets, Docker setup ([details](lab/README.md)) |
| [`docs/`](docs/) | the r1 app (an r1 Creation), served by GitHub Pages at https://crazyeyedgoat.github.io/r1-film-cam/ |
| [`pi/`](pi/) | Pi setup and the auto-update script ([details](pi/README.md)) |

Secrets (`.env`) and photos stay on the Pi and are never committed.

## Installing on the r1

1. Get the Pi's film lab running with an https address (see [`pi/README.md`](pi/README.md)).
2. On your computer, open https://crazyeyedgoat.github.io/r1-film-cam/install.html, enter the lab address and token,
   and make the QR code. The page runs in your browser only.
3. On the r1: open the creations card, go to the create tab, tap **add via QR code** and scan it. Then open `film_cam`.

## Controls

| | viewfinder | load film menu |
|---|---|---|
| side button | take a shot | load a fresh 24-shot roll |
| scroll wheel | switch filter (live tint, name flashes up) | pick the starting filter |
| hold side button | open the new roll menu | back |
| tap the screen | flip the eye (rear / selfie) | pick a filter |

Each shot is developed with the filter that was on when you took it, so a roll can mix looks. No previews, ever. Shots are stored on the r1 and upload whenever the lab can be reached, so you can shoot with
no signal. Every push to `main` updates the app the next time it opens.

Testing on a computer: space = side button, arrow keys = wheel, M = hold.

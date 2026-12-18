# r1-film-cam

A 90s/00s film camera for the Rabbit r1, with a Claude-powered photo lab on a Raspberry Pi.

You shoot a roll of 24 on the r1 with no previews. When the roll is full it goes to the lab on the Pi.
Claude looks at each frame and decides how the camera would have handled it: whether the flash fired,
whether the meter got it wrong, and a caption for the back of the print. The darkroom code then gives
it the look of a 2003 Cyber-shot, a disposable, a green phosphor CRT, a PSX cutscene and more.

| folder | what it is |
|---|---|
| [`lab/`](lab/) | the film lab: Python service, camera presets, Docker setup ([details](lab/README.md)) |
| [`docs/`](docs/) | the r1 app (an r1 Creation), served by GitHub Pages |
| [`pi/`](pi/) | Pi setup and the auto-update script ([details](pi/README.md)) |

Secrets (`.env`) and photos stay on the Pi and are never committed.

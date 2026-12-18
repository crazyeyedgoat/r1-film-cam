# goat_os

A custom launcher for the Rabbit r1 running Android (CipherOS). Scrapwire on the home screen,
the grimy card stack, Claude and a voice translator on hold-to-talk, film_cam, kuro_world, the lab, apps.

| | |
|---|---|
| `android/` | the launcher app: a full-screen WebView that is the Android home screen. It turns the wheel and side button into events, keeps the screen dim instead of asleep (touchscreen bug), and gives the UI speech-to-text, a voice, app launching, battery and network. |
| `../docs/goatos/` | the UI itself. The launcher loads it live from GitHub Pages, so pushing to `main` updates the r1. A copy is bundled into the APK for when there's no signal. |
| `../lab/filmlab/assistant.py` | Claude and translation, run on goatberrypi so the API key never sits on the r1 (`/api/claude`, `/api/translate`). |

Every push that touches the launcher or UI builds an APK on GitHub Actions and publishes it as a
`goatos-N` release.

## Controls

| | |
|---|---|
| wheel | move through cards, apps, settings, languages |
| side button | open / select / swap who's talking in the translator |
| hold side button | talk to Claude from anywhere (or speak in the translator) |
| back | back |

If the wheel or button don't respond after flashing, open **settings > key test**, press the key on
the r1, and tap the job it should do.

## Testing in a browser

Open `docs/goatos/` in a browser: space = side button (hold to type a message), arrow keys = wheel, esc = back.

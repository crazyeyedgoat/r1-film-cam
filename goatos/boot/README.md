# goat_os boot screens

- `sequence.html`: the boot sequence (code injection, ASCII burn-in, Scrapwire materialising, eyes and roar). One deterministic `draw(t)` scene with its synthesised audio; `SPRITE_DATA` is filled with `scrap_wide.png` as a data URL.
- `bootanimation.zip`: rendered from it for the G1 (480x640, 24 fps). part0 intro (once), part1 idle loop (while Android starts), part2 eyes, beams and roar (once boot is done). part0 and part2 carry `audio.wav`.
- `logo_still.png`: the still the bootloader shows, packed into the `logo` partition with `pi/mtklogo.py`.

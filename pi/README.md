# The Pi (goatberrypi)

Raspberry Pi 5, 64-bit Raspberry Pi OS. Kuro's site runs separately on port 8080; the film lab never touches it.

## What's running

| | |
|---|---|
| code | `~/filmlab` (this repo) |
| film lab | Docker container `filmlab`, port 8090, `restart: unless-stopped` |
| secrets | `~/filmlab/lab/.env` (API key, upload token), chmod 600, never in git |
| photos | `~/filmlab/lab/data/`, never in git |
| auto-update | cron every 5 min: `~/filmlab/pi/update.sh`, log in `~/filmlab/pi/update.log` |

## Addresses

| address | who can reach it | what |
|---|---|---|
| `https://goatberrypi.tail3e550a.ts.net` | your devices on Tailscale only | the whole lab: 1-hour photo gallery, prints, manual controls |
| `https://goatberrypi.tail3e550a.ts.net:8443/api` | the internet (Tailscale Funnel) | only the API the r1 app uses; uploads need the token |
| `http://goatberrypi:8090` | Tailscale / home network | the lab directly |

Set up with:
```bash
sudo tailscale serve  --bg --https=443  http://127.0.0.1:8090
sudo tailscale funnel --bg --https=8443 --set-path=/api http://127.0.0.1:8090/api
```
Turn the public part off with `sudo tailscale funnel --https=8443 off`.

## From scratch

```bash
git clone https://github.com/crazyeyedgoat/r1-film-cam.git ~/filmlab
cd ~/filmlab/lab
cp .env.example .env && chmod 600 .env      # add ANTHROPIC_API_KEY and FILMLAB_TOKEN (openssl rand -hex 16)
docker compose up -d --build
(crontab -l; echo '*/5 * * * * $HOME/filmlab/pi/update.sh >> $HOME/filmlab/pi/update.log 2>&1') | crontab -
```
After changing `.env`: `cd ~/filmlab/lab && docker compose up -d --force-recreate`.

## Health check

```bash
docker ps; curl -s localhost:8090/api/status; tail -5 ~/filmlab/pi/update.log
```

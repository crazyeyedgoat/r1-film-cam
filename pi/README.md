# Setting up the Pi

```bash
git clone https://github.com/crazyeyedgoat/r1-film-cam.git ~/r1-film-cam
cd ~/r1-film-cam/lab
cp .env.example .env          # add your ANTHROPIC_API_KEY and a FILMLAB_TOKEN
docker compose up -d --build
```

The film lab is now at `http://<pi-ip>:8090`.

## Auto-update from GitHub

Every 5 minutes the Pi checks GitHub and rebuilds only if the film lab changed:

```bash
crontab -e
# add this line:
*/5 * * * * $HOME/r1-film-cam/pi/update.sh >> $HOME/r1-film-cam/pi/update.log 2>&1
```

`.env` and your photos (`lab/data/`) are not in git, so updates never touch them.

## A secure address for the r1 app

The r1 app lives on GitHub Pages (https), and browsers only let an https page talk to
an https API. Give the Pi an https address with a free tunnel, either
[Cloudflare Tunnel](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/)
or [Tailscale Funnel](https://tailscale.com/kb/1223/funnel), pointed at port 8090.
Set `FILMLAB_TOKEN` in `.env` before you do, so only your r1 can upload.

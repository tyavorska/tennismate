# Deploying Let

One Linux machine with an ARM processor (Oracle Cloud Always Free) runs three containers with
Docker Compose: `web`, `realtime` and `caddy` (HTTPS). The SQLite file lives in the `app-data`
volume.

```
Actions tab → Deploy → Run workflow
             → ci.yml (lint, typecheck, format, test, build)
             → build image, push to ghcr.io
             → ssh to the server: docker compose pull && up -d
             → curl /api/health
```

Deploys are started by hand for now. The image is built for ARM only. For an x86 server, change
`runs-on` of the `image` job in `deploy.yml` to `ubuntu-latest`.

## One-time server setup

1. Create an SSH key pair for deploys, without a passphrase:
   `ssh-keygen -t ed25519 -f ~/.ssh/let_deploy -N ""`.
2. Create an Ubuntu 24.04 instance: shape `VM.Standard.A1.Flex`, 1 OCPU, 4 GB memory, a public IPv4
   address, and the public deploy key. Always Free covers the home region only.
3. Open ports 22, 80 and 443 only, in the security list of the subnet.
4. Point the domain's `A` record at the public IP before the first deploy, because Caddy needs it to
   get the certificate. A free DuckDNS subdomain works.
5. Install Docker: `curl -fsSL https://get.docker.com | sudo sh`, then
   `sudo usermod -aG docker $USER`, and log in again.
6. Save the domain for commands run by hand, or Compose starts the app without one:
   `mkdir -p ~/let && echo "DOMAIN=let.example.com" > ~/let/.env`.

## One-time GitHub setup

Settings → Environments → `production` holds the secrets. The variables belong to the repository
(Settings → Secrets and variables → Actions → Variables), because the `image` job runs outside the
environment and cannot read variables stored there.

| Where               | Name         | Value                                                               |
| ------------------- | ------------ | ------------------------------------------------------------------- |
| Repository variable | `DOMAIN`     | `let.example.com`                                                   |
| Repository variable | `SENTRY_DSN` | The DSN of the Sentry project (optional)                            |
| Repository variable | `GA_ID`      | The GA4 measurement id (optional, see `docs/experiments/README.md`) |
| Environment secret  | `SSH_HOST`   | The server's public IP or hostname                                  |
| Environment secret  | `SSH_USER`   | `ubuntu`                                                            |
| Environment secret  | `SSH_KEY`    | The private deploy key, whole file                                  |

Settings → Branches → protect `main` and require the `checks` status check.

The image is private by default on ghcr.io. The deploy job logs in with the workflow token, so no
extra setup is needed.

## First deploy

Merge to `main`, run the Deploy workflow from the Actions tab, and watch it there.
Then load cities and courts once on the server. Sign-up lists only cities that have courts. Import
the cities first: the population decides how far from the centre to look for courts.

```bash
cd ~/let
curl -O https://download.geonames.org/export/dump/cities15000.zip
python3 -m zipfile -e cities15000.zip .
docker compose cp cities15000.txt web:/tmp/
docker compose exec web npm run import:cities -- /tmp/cities15000.txt
docker compose exec web npm run import:courts -- krakow
```

## Useful commands on the server

```bash
docker compose ps
docker compose logs -f web
docker compose logs -f realtime
```

## Backups

Not automatic yet. Oracle may reclaim an Always Free instance that looks idle for 7 days, so copy the
database to your own machine regularly. Run this there, with `let` as the server's SSH host name:

```bash
ssh let 'docker exec -i let-web-1 node' <<'EOF'
const { DatabaseSync } = require('node:sqlite');
require('node:fs').rmSync('/app/data/backup.db', { force: true });
new DatabaseSync('/app/data/tennismate.db').exec("VACUUM INTO '/app/data/backup.db'");
EOF
ssh let 'docker cp let-web-1:/app/data/backup.db -' | tar -xO > ~/let-backup-$(date +%F).db
```

## Not done yet

Automatic backups of the SQLite volume (Litestream to S3-compatible storage) and a registry other
than ghcr.io.

# Virtual Office web

[![web](https://github.com/philconal/virtual-office-web/actions/workflows/web.yml/badge.svg)](https://github.com/philconal/virtual-office-web/actions/workflows/web.yml)

The browser app of Virtual Office: a 3D office (React Three Fiber) where you give tasks to AI agents. It talks to
[virtual-office-backend](https://github.com/philconal/virtual-office-backend) (API, worker, the 3D kit under `/kit`,
runbook) and draws the kit built in [virtual-office-kit](https://github.com/philconal/virtual-office-kit). Web and
backend deploy independently, each with its own domain and TLS. Both bind ports 80/443, so they run on two different
hosts (or put the web's `dist` on any static host that sends the same CSP as the `Caddyfile`).

Walk with WASD, orbit with the mouse, scroll to zoom; click an agent (or pick it in the list) and give it a task.
It walks to its desk while it works, back to the lounge when done; its messages and tool calls show in the panel.
Agents find their way around walls and furniture (A* on a 0.25 m grid, 1.2 m/s, `Walk` clip when the avatar has one, otherwise they slide). There is no dynamic avoidance: two agents heading for the same narrow spot walk through each other. A seat that is boxed in (changed layout) is not an error: the agent stops at the nearest free spot and logs a console warning.

## Dev

Needs the 3D kit: clone [virtual-office-kit](https://github.com/philconal/virtual-office-kit) next to this repo, and a
backend on :8080 (`docker compose up -d` in a clone of virtual-office-backend, see its README).

```bash
npm install
npm run dev      # proxies /api and /ws to http://localhost:8080 (API_URL), serves ../virtual-office-kit/out/kit under /kit (KIT_DIR)
npm test         # vitest; navgrid.test.ts reads the real kit from KIT_DIR
npm run build
```

Build-time settings: `VITE_API_URL` (origin of the API, e.g. `https://api.example.com`, trailing `/` ignored; the
WebSocket goes to `wss://<that host>/ws`; unset = same origin, only for the dev proxy) and `VITE_KIT_URL` (default `<VITE_API_URL>/kit`,
the backend serves the kit). The app depends on the kit's `layout.json`/`manifest.json` schema and prop ids, which only
ever get added to.

## CI

`web.yml`: checks out this repo and the kit's `layout.json`/`manifest.json` side by side, `npm ci`, `npm test`,
`npm run build`, shellcheck and `docker compose config` for `deploy/`. On `main` it builds the image with the repo
variable `VITE_API_URL` (the job, and so deploy, is skipped while it is empty) and pushes `ghcr.io/philconal/vo-web:<sha>` only (Caddy serving
`dist`; no `latest`, which re-running an old run would move back to old code), then, when the
repo variable `DEPLOY_HOST` is set, SSHes to that host and runs `deploy/deploy.sh web <sha>` in the clone at
`$DEPLOY_PATH/virtual-office-web`.

## Deploy

`deploy/docker-compose.yml` runs one service, `web`: the image's Caddy gets a Let's Encrypt certificate for
`WEB_DOMAIN` (volume `caddy_data`), serves the SPA and sends the CSP. The API origin in `connect-src` (`https://` and
`wss://`) comes from the `VITE_API_URL` baked into the image, so there is no runtime setting to keep in sync.

One-time setup on the web host, not the backend's (Docker, ports 80/443 free and open, DNS of `WEB_DOMAIN` pointing at it):

```bash
git clone https://github.com/philconal/virtual-office-web /opt/vo/virtual-office-web   # DEPLOY_PATH=/opt/vo
cd /opt/vo/virtual-office-web/deploy
cp .env.example .env && chmod 600 .env   # WEB_DOMAIN
./deploy.sh web <sha>                    # a commit of main that CI has built
```

`deploy.sh web <tag>`: pulls the image, recreates `web`, waits up to 120 s for it to be healthy and for
`https://$WEB_DOMAIN/` (`http://localhost:$HTTP_PORT/` without a domain) to return the app (`<div id="root"`),
otherwise puts the previous tag back (`tags.env`) and exits 1. A tag that is a commit older than the running one is skipped (re-running an
old CD run never rolls back silently); roll back on purpose with `FORCE=1 ./deploy.sh web <old sha>`. Runs queue on
`flock deploy/.lock`. Recreating `web` drops connections for a few seconds; the backend is not touched.

GitHub setup (Settings of this repo): environment `production`; secrets `DEPLOY_SSH_KEY` (private key of a deploy user
in the `docker` group, `restrict` in its `authorized_keys`) and `DEPLOY_KNOWN_HOSTS` (`ssh-keyscan -t ed25519 <host>`,
fingerprint checked on the host); variables `DEPLOY_HOST`, `DEPLOY_USER`, `DEPLOY_PATH`, `VITE_API_URL`. Same steps as
the backend's `docs/runbook.md`.

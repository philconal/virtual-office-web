# Virtual Office web

[![web](https://github.com/philconal/virtual-office-web/actions/workflows/web.yml/badge.svg)](https://github.com/philconal/virtual-office-web/actions/workflows/web.yml)

The browser app of [Virtual Office](https://github.com/philconal/virtual-office): a 3D office (React Three Fiber) where
you give tasks to AI agents. Repo map, Docker Compose dev and deploy: see that repo.

Walk with WASD, orbit with the mouse, scroll to zoom; click an agent (or pick it in the list) and give it a task.
It walks to its desk while it works, back to the lounge when done; its messages and tool calls show in the panel.
Agents find their way around walls and furniture (A* on a 0.25 m grid, 1.2 m/s, `Walk` clip when the avatar has one, otherwise they slide). There is no dynamic avoidance: two agents heading for the same narrow spot walk through each other. A seat that is boxed in (changed layout) is not an error: the agent stops at the nearest free spot and logs a console warning.

## Dev

Needs the 3D kit: clone [virtual-office-kit](https://github.com/philconal/virtual-office-kit) next to this repo.

```bash
npm install
npm run dev      # proxies /api and /ws to http://localhost:8080 (API_URL), serves ../virtual-office-kit/out/kit under /kit (KIT_DIR)
npm test         # vitest; navgrid.test.ts reads the real kit from KIT_DIR
npm run build
```

In production the kit is its own service: the app reads it from `VITE_KIT_URL` (build time), default `/kit`.
The app depends on the kit's `layout.json`/`manifest.json` schema and prop ids, which only ever get added to.

## CI

`web.yml`: checks out this repo and the kit's `layout.json`/`manifest.json` side by side, `npm ci`, `npm test`,
`npm run build`. On `main` it pushes `ghcr.io/philconal/virtual-office-web:<sha>` and `latest` (static files behind Caddy
on :80), then deploys only `web` through the infra repo's `deploy.yml` (`deploy/deploy.sh web <sha>` on the VPS).

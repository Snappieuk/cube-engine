# engine3.snappie.uk

The public website for Engine³: the home page, the download page, the docs, and the routes kept free for the online remote and accounts.

It is a static site. `build.mjs` writes it to `site/dist`.

## Where things are

| Folder           | Holds                                                                             |
| ---------------- | --------------------------------------------------------------------------------- |
| `src/content/`   | The words on the home page                                                        |
| `src/pages/`     | The layout of each page. The docs text is in `docs.mjs`                           |
| `src/layout.mjs` | The head, header tabs and footer every page shares                                |
| `src/styles/`    | `tokens.css` holds every colour, size and font. The other files use only those    |
| `src/scripts/`   | The page scripts, one job per file, bundled into one file by esbuild              |
| `src/assets/`    | The logo, the screenshots of the app and the pictures of the sample visuals       |
| `deploy/`        | The Docker and nginx setup                                                        |
| `tools/`         | `standalone.mjs` makes one self-contained copy of the home page to open from disk |

The scripts:

- `room-geometry.js`, `room-shaders.js`, `room-view.js`: the WebGL cube at the top of the home page
- `hero.js`: its pager and switches
- `depth-scroll.js`: on large screens, flies through the home page's stations in 3D. Each station's arrival move is set in `src/pages/home.mjs`. `data-layer`, `data-cascade` and `data-scatter` spread a station's parts out in depth while it is in flight
- `depth-field.js`: the wireframe corridor of frames, rails and streaks behind the stations
- `camera-journey.js`: where the room's camera goes for each station
- `decode-text.js`: the headings decoding as a station arrives
- `scroll-effects.js`: the transitions tied to the scroll position. Add one by adding a line to `EFFECTS` and putting `data-scroll-effect="name"` on an element
- `app-viewer.js`: the tabs over the screenshots
- `room-drawings.js`: the small turning wireframes
- `releases.js`: asks GitHub for the newest release, so the download button stays right between rebuilds

The docs pages take getting started, the layer help and the shortcuts from `source/engine/src/help.js`, the same text as the app's Help tab. The version and release notes come from `latest.json`.

## Build, check and preview

```
cd site
npm ci
npm run build
npm run serve
npm run check
```

`npm run serve` previews on http://localhost:8080 with the same security headers as the nginx setup. `npm run check` runs Prettier and ESLint with the rules in the repo root. The built pages load their styles and scripts from `/assets`, so opening `dist/index.html` straight from disk shows it unstyled. Use the preview server, or `npm run standalone` for a single file that works on its own.

## Host it

`site/deploy` holds a Dockerfile that builds the site and serves it with nginx on port 8080 as a non-root user. Nginx Proxy Manager sits in front and handles HTTPS.

1. Copy `.env.example` to `.env` in `site/deploy`. Set `NPM_NETWORK` to the Docker network Nginx Proxy Manager is on. `docker network ls` lists them.
2. Run `docker compose up -d --build` in `site/deploy`.
3. In Nginx Proxy Manager, add a Proxy Host:
   - **Details:**
     - Domain `engine3.snappie.uk`, scheme `http`.
     - Forward hostname `engine3-site`, port `8080`.
     - Turn on Block Common Exploits and Websockets Support. The online remote will need websockets later.
   - **SSL:**
     - Request a new Let's Encrypt certificate.
     - Turn on Force SSL, HTTP/2 and HSTS. The site leaves HSTS to Nginx Proxy Manager so the header isn't sent twice.
4. Point an A record for `engine3.snappie.uk` at your public IP, or at Nginx Proxy Manager if it already serves other `snappie.uk` sites.

If Nginx Proxy Manager runs on a different host, uncomment the `ports` lines in the compose file. Then forward to `<that host>:8081` instead of `engine3-site:8080`.

To pick up a new release in the built-in text, run `git pull && docker compose up -d --build` again. A Semaphore job or a nightly cron works for this.

### Later: the online remote

The relay will run as another container on the same network. It will be routed in Nginx Proxy Manager, either as a Custom Location on this host (`/remote/ws` and `/api` to `engine3-relay:8080`) or, more safely, as its own Proxy Host for `remote.engine3.snappie.uk`. Keeping the remote on its own subdomain keeps its sign-in cookies and passkeys apart from the public pages.

## Routes

| Path           | Now                                     | Later                                                           |
| -------------- | --------------------------------------- | --------------------------------------------------------------- |
| `/`            | Home                                    |                                                                 |
| `/download/`   | Download, install steps, older versions |                                                                 |
| `/docs/...`    | Docs                                    |                                                                 |
| `/remote/`     | Holding page                            | The online remote, or a redirect to `remote.engine3.snappie.uk` |
| `/account/...` | 404                                     | Sign-in and account pages                                       |
| `/api/...`     | 404                                     | The relay's API                                                 |
| `/health`      | `ok`                                    |                                                                 |

## Security headers

Every response from the site container gets these headers (`deploy/nginx/security.conf`):

- A Content Security Policy that only allows the site's own scripts, styles and images, plus `api.github.com` for the release check. There are no inline scripts or styles, so it needs no exceptions.
- HSTS, added by Nginx Proxy Manager.
- `Referrer-Policy: no-referrer`.
- `X-Frame-Options: DENY` and `frame-ancestors 'none'`.
- `nosniff`.
- A Permissions-Policy that turns off the camera, microphone and location.

Keep the site free of third-party scripts, such as analytics or embeds, so the policy can stay this strict. That matters more once the remote shares the domain.

# engine3.snappie.uk

The public website for Engine³: the home page, the download page, the docs, and the routes kept free for the online remote and accounts.

It is a static site. `build.mjs` writes it to `site/dist` from:

- `source/engine/src/help.js`, the same text as the app's Help tab, for the docs
- `latest.json`, for the version and release notes

When the page loads it also asks GitHub for the newest release, so the download button stays right between rebuilds.

## Source

- `build.mjs` writes every page. The page text lives here.
- `src/assets/` holds the stylesheet, the logo and the app screenshots. They are copied into `dist/assets` with a content hash in each name.
- `src/scripts/` holds the page's script as small modules, bundled into one `site.js` by the build:
  - `main.js` starts everything. On large screens with motion on it runs the cube scene, otherwise the ordinary page.
  - `cube-scene.js`, `scene-camera.js` and `scene-drawing.js` are the cube scene: each home page section on a surface of the cube, with one camera moving between them.
  - `scroll-page.js` and `hero.js` are the ordinary page's scroll effects and the hero's walk into the cube.
  - `canvas.js`, `cube.js`, `drawings.js`, `drawing-nodes.js` and `icons.js` are the wireframe drawings.
  - `reveal.js`, `cue-list.js`, `menu.js` and `releases.js` are the smaller pieces.
  - `math.js`, `page.js` and `sheet-transform.js` are shared helpers.

Run `npm run check` in `site` to check formatting and lint before committing.

## Build and preview

```
node site/build.mjs
node site/serve.mjs 8080
```

Then open http://localhost:8080. The preview server sends the same security headers as the nginx setup.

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

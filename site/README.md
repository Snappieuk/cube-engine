# engine3.snappie.uk

The public website for Engine³: the home page, the download page, the docs, and the routes kept free for the online remote and accounts.

It is a static site. `build.mjs` writes it to `site/dist` from:

- `source/engine/src/help.js`, the same text as the app's Help tab, for the docs
- `latest.json`, for the version and release notes

When the page loads it also asks GitHub for the newest release, so the download button stays right between rebuilds.

## Build and preview

```
node site/build.mjs
node site/serve.mjs 8080
```

Then open http://localhost:8080. The preview server sends the same security headers as the Caddy setup.

## Host it

`site/deploy` holds a Dockerfile that builds the site and serves it with Caddy, plus a compose file.

```
cd site/deploy
cp .env.example .env
docker compose up -d --build
```

- **Ports open at home:** leave `SITE_ADDRESS=engine3.snappie.uk`. Caddy gets a Let's Encrypt certificate itself. Point an A record for engine3.snappie.uk at your public IP and forward ports 80 and 443 to the host.
- **Cloudflare Tunnel:** set `SITE_ADDRESS=:80` and point the tunnel's public hostname at `http://<host>:80`. Cloudflare handles HTTPS, and nothing needs opening on the router. The `ports` lines in the compose file can then be removed.

To pick up a new release in the built-in text, run `git pull && docker compose up -d --build` again. A Semaphore job or a nightly cron works for this.

## Routes

| Path | Now | Later |
| --- | --- | --- |
| `/` | Home | |
| `/download/` | Download, install steps, older versions | |
| `/docs/...` | Docs | |
| `/remote/` | Holding page | The online remote, or a redirect to `remote.engine3.snappie.uk` |
| `/account/...` | 404 | Sign-in and account pages |
| `/api/...` | 404 | The relay's API |
| `/health` | `ok` | |

The Caddyfile has the relay lines ready, commented out. Moving the remote to its own subdomain is the safer choice once sign-in exists, because it keeps the remote's cookies and passkeys apart from the public pages.

## Security headers

Every response gets these headers:

- A Content Security Policy that only allows the site's own scripts, styles and images, plus `api.github.com` for the release check. There are no inline scripts or styles, so it needs no exceptions.
- HSTS.
- `Referrer-Policy: no-referrer`.
- `X-Frame-Options: DENY` and `frame-ancestors 'none'`.
- `nosniff`.
- A Permissions-Policy that turns off the camera, microphone and location.

The logs drop cookies and authorisation headers and mask IP addresses.

Keep the site free of third-party scripts, such as analytics or embeds, so the policy can stay this strict. That matters more once the remote shares the domain.

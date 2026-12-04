# Engine³ source

- `engine/` is the engine: the control panel and the canvas, as web pages. `npm run check` lints it and runs its unit tests. `npm run build` builds it.
- `app/` is the desktop app around the engine. `npm test` starts the real app with made-up displays and drives it.
- `release.mjs` does a whole release in one command. See the top of the file.

Run `npm ci` in `engine/` and in `app/` first.

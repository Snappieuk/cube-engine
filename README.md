# Cube Engine

A content engine for immersive rooms: half-cube LED rooms, curved walls and multi-monitor desks.
One canvas across every screen, with 360° video, YouTube 360, slides, web pages, 3D models and games.

## Download

**[Download the latest version for Windows](https://github.com/Snappieuk/cube-engine/releases/latest)**

On that page, under Assets, download `Engine3-<version>-Windows.zip`. Unzip it somewhere your account
can write to (Documents is fine) and run `Engine3.exe`. The green **Code > Download ZIP** button on this
page is the source code and update files, not the app.

## Updates

The app updates itself from this repo. Setup > Updates shows the version and has **Check for updates**.
When an update is ready, a button in the top bar applies it (**Reload to update** for most updates).

## What is in here

- `latest.json`, `engine/`, `shell/`: the update packages the app downloads. Each is checked against its SHA-256 hash.
- `source/engine`: the control panel and canvas pages (`npm ci`, then `node build.mjs`).
- `source/app`: the Windows desktop app (Electron), its packaging and the publish script.
- `source/browser`: the browser-only kit (Python server and batch files), for PCs that cannot run the app.
- `.github/workflows/build.yml`: builds the Windows zip on GitHub and puts it on a release whenever `source/` changes.

## Licence

All rights reserved. The code is public so it can be read, not reused. See [LICENSE](LICENSE) for what you
may and may not do with it.

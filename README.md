# Cube Engine

Updates for Cube Engine, the content engine for immersive rooms (half-cube LED rooms, curved walls and multi-monitor desks).

The app checks `latest.json` here and downloads what it needs:

- `engine/<version>.tar.gz`: the control panel and canvas pages. Applied with **Reload to update**.
- `shell/<version>.tar.gz`: the desktop app's own files. Applied with **Restart to update**.

Every package is checked against the SHA-256 hash in `latest.json` before it is used.

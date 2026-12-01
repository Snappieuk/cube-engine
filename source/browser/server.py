#!/usr/bin/env python3
"""Cube Engine server.

Serves the control panel, the output window and the content folder.
Python 3 standard library only. Run:  python server.py   (add --lan to allow other devices)
"""
import json
import mimetypes
import os
import re
import sys
import threading
import webbrowser
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
from urllib.parse import parse_qs, unquote, urlparse

ROOT = os.path.dirname(os.path.abspath(__file__))
ENGINE = os.path.join(ROOT, "engine")
CONTENT = os.path.join(ROOT, "content")
CONFIG = os.path.join(ROOT, "config.json")
PORT = 8765

VIDEO = {".mp4", ".m4v", ".webm", ".mov", ".ogv"}
IMAGE = {".jpg", ".jpeg", ".png", ".webp", ".gif", ".bmp", ".avif"}
FOLDER_KINDS = {"360": "pano", "flat": "flat", "slides": "slides", "cube": "cube", "web": "web", "3d": "model", "youtube": "youtube"}
YT_RE = re.compile(r"(?:youtu\.be/|youtube(?:-nocookie)?\.com/(?:watch\?(?:.*&)?v=|embed/|shorts/|live/|v/))([A-Za-z0-9_-]{11})")


def youtube_id(u):
    m = YT_RE.search(u or "")
    return m.group(1) if m else None


def clean_name(n):
    n = re.sub(r'[<>:"/\\|?*\x00-\x1f]', " ", str(n or ""))
    n = re.sub(r"\s+", " ", n).strip().rstrip(". ")[:120]
    return n or "Untitled"


def free_path(d, base, ext):
    f, n = os.path.join(d, base + ext), 2
    while os.path.exists(f):
        f = os.path.join(d, "%s (%d)%s" % (base, n, ext))
        n += 1
    return f


PPT_TO_PDF = r"""$ErrorActionPreference = 'Stop'
$app = New-Object -ComObject PowerPoint.Application
try {
  $pres = $app.Presentations.Open($env:CUBE_IN, $true, $false, $false)
  $pres.SaveAs($env:CUBE_OUT, 32)
  $pres.Close()
} finally { $app.Quit() }"""


def presentation_to_pdf(inp):
    import subprocess
    out = os.path.splitext(inp)[0] + ".pdf"
    tried = []
    if os.name == "nt":
        env = dict(os.environ, CUBE_IN=inp, CUBE_OUT=out)
        try:
            r = subprocess.run(["powershell.exe", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", PPT_TO_PDF],
                               env=env, capture_output=True, text=True, timeout=180, creationflags=0x08000000)
            if os.path.isfile(out):
                return out
            tried.append("PowerPoint: " + ((r.stderr or r.stdout).strip().splitlines() or [""])[0])
        except Exception as e:  # noqa: BLE001
            tried.append("PowerPoint: %s" % e)
        office = [f for f in (r"C:\Program Files\LibreOffice\program\soffice.exe", r"C:\Program Files (x86)\LibreOffice\program\soffice.exe") if os.path.isfile(f)]
    else:
        office = ["soffice", "libreoffice"]
    for exe in office:
        try:
            subprocess.run([exe, "--headless", "--convert-to", "pdf", "--outdir", os.path.dirname(inp), inp], capture_output=True, timeout=180)
            if os.path.isfile(out):
                return out
        except Exception as e:  # noqa: BLE001
            tried.append("LibreOffice: %s" % e)
    raise RuntimeError("This PC needs PowerPoint or LibreOffice to open presentations. Or save the presentation as a PDF in PowerPoint and add the PDF." + (" (" + " | ".join(tried) + ")" if tried else ""))
MODEL = {".glb", ".gltf", ".obj", ".fbx", ".stl", ".ply"}
SESSIONS = os.path.join(ROOT, "sessions")

mimetypes.add_type("video/mp4", ".mp4")
mimetypes.add_type("video/mp4", ".m4v")
mimetypes.add_type("video/webm", ".webm")
mimetypes.add_type("video/quicktime", ".mov")
mimetypes.add_type("image/webp", ".webp")
mimetypes.add_type("image/avif", ".avif")
mimetypes.add_type("text/javascript", ".js")
mimetypes.add_type("text/javascript", ".mjs")
mimetypes.add_type("model/gltf-binary", ".glb")
mimetypes.add_type("model/gltf+json", ".gltf")
mimetypes.add_type("application/wasm", ".wasm")

_config_lock = threading.Lock()


def natural_key(s):
    return [int(t) if t.isdigit() else t.lower() for t in re.split(r"(\d+)", s)]


def read_url_file(path):
    try:
        with open(path, "r", encoding="utf-8", errors="ignore") as f:
            for line in f:
                line = line.strip()
                if line.upper().startswith("URL="):
                    return line[4:].strip()
                if line.startswith("http://") or line.startswith("https://"):
                    return line
    except OSError:
        pass
    return None


def scan_library():
    items = []
    if not os.path.isdir(CONTENT):
        return items
    for dirpath, dirnames, filenames in os.walk(CONTENT):
        dirnames[:] = sorted([d for d in dirnames if not d.startswith(".")], key=natural_key)
        rel_dir = os.path.relpath(dirpath, CONTENT).replace(os.sep, "/")
        parts = [] if rel_dir == "." else rel_dir.split("/")
        top = parts[0].lower() if parts else ""
        hint = FOLDER_KINDS.get(top)

        # every sub-folder of slides/ is one slideshow
        if hint == "slides" and len(parts) >= 2:
            imgs = sorted([f for f in filenames if os.path.splitext(f)[1].lower() in IMAGE], key=natural_key)
            place = None
            try:
                with open(os.path.join(dirpath, "place.json"), encoding="utf-8") as f:
                    place = json.load(f).get("place")
            except (OSError, ValueError, AttributeError):
                pass
            size, mtime = 0, 0
            for f in imgs:
                try:
                    st = os.stat(os.path.join(dirpath, f))
                    size += st.st_size
                    mtime = max(mtime, st.st_mtime)
                except OSError:
                    pass
            if imgs and len(parts) == 2:
                items.append({
                    "id": rel_dir, "name": parts[1], "folder": parts[0], "kind": "slides",
                    "media": "image", "files": [rel_dir + "/" + f for f in imgs], "place": place,
                    "size": size, "mtime": int(mtime * 1000),
                })
            continue

        for fn in sorted(filenames, key=natural_key):
            if fn.startswith(".") or fn.lower() in ("thumbs.db", "desktop.ini"):
                continue
            ext = os.path.splitext(fn)[1].lower()
            rel = (fn if not parts else rel_dir + "/" + fn)
            name = os.path.splitext(fn)[0]
            item = {"id": rel, "name": name, "folder": parts[0] if parts else ""}
            if ext in VIDEO:
                item.update(media="video", kind=hint if hint in ("pano", "flat") else "auto", src=rel)
            elif ext in IMAGE:
                if hint == "slides":
                    item.update(media="image", kind="slides", files=[rel])
                else:
                    item.update(media="image", kind=hint if hint in ("pano", "flat") else "auto", src=rel)
            elif ext in MODEL:
                item.update(media="model", kind="model", src=rel, fmt=ext[1:])
                if ext == ".obj":
                    mtl = os.path.splitext(fn)[0] + ".mtl"
                    if os.path.isfile(os.path.join(dirpath, mtl)):
                        item["mtl"] = (mtl if not parts else rel_dir + "/" + mtl)
            elif ext in (".html", ".htm"):
                item.update(media="page", kind="web" if hint == "web" else "web360" if hint == "pano" else "cube", src=rel)
            elif ext == ".url":
                url = read_url_file(os.path.join(dirpath, fn))
                if not url:
                    continue
                yt = youtube_id(url)
                if yt:
                    item.update(media="video", kind="youtube", url=url, yt=yt)
                else:
                    item.update(media="page", kind="web360" if hint == "pano" else "web", url=url)
            else:
                continue
            try:
                st = os.stat(os.path.join(dirpath, fn))
                item["size"], item["mtime"] = st.st_size, int(st.st_mtime * 1000)
            except OSError:
                pass
            items.append(item)
    return items


THUMBS = os.path.join(ROOT, ".thumbs")
BIN = os.path.join(ROOT, "Deleted content")


def thumb_path(item_id):
    import hashlib
    return os.path.join(THUMBS, hashlib.sha1(str(item_id).encode("utf-8")).hexdigest() + ".jpg")


def item_target(item_id):
    """What deleting or moving an item means on disk. A model kept in its own folder goes as the whole folder."""
    parts = [x for x in str(item_id).replace("\\", "/").split("/") if x not in ("", ".", "..")]
    if len(parts) < 2:
        return None
    full = os.path.realpath(os.path.join(CONTENT, *parts))
    if not full.startswith(os.path.realpath(CONTENT) + os.sep) or not os.path.exists(full):
        return None
    if os.path.isfile(full) and len(parts) >= 3 and parts[0].lower() == "3d":
        d = os.path.dirname(full)
        if len([f for f in os.listdir(d) if os.path.splitext(f)[1].lower() in MODEL]) == 1:
            return d
    return full


def load_config():
    try:
        with open(CONFIG, "r", encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return {}


def save_config(data):
    tmp = CONFIG + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=2)
    os.replace(tmp, CONFIG)


def session_path(name):
    name = unquote(name).strip()
    if not name or len(name) > 80 or not re.match(r"^[\w\- .()']+$", name) or name.startswith("."):
        return None
    return os.path.join(SESSIONS, name + ".json")


def list_sessions():
    out = []
    if os.path.isdir(SESSIONS):
        for fn in sorted(os.listdir(SESSIONS), key=natural_key):
            if fn.endswith(".json") and not fn.startswith("_"):
                p = os.path.join(SESSIONS, fn)
                out.append({"name": fn[:-5], "modified": os.path.getmtime(p)})
    return out


class Handler(BaseHTTPRequestHandler):
    server_version = "CubeEngine/1.0"

    def log_message(self, fmt, *args):
        if "--verbose" in sys.argv:
            sys.stderr.write("%s - %s\n" % (self.address_string(), fmt % args))

    def _send_json(self, obj, code=200):
        body = json.dumps(obj).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def _safe_path(self, base, rel):
        rel = unquote(rel).replace("\\", "/").lstrip("/")
        full = os.path.realpath(os.path.join(base, *[p for p in rel.split("/") if p not in ("", ".", "..")]))
        if not (full == os.path.realpath(base) or full.startswith(os.path.realpath(base) + os.sep)):
            return None
        return full

    def _send_file(self, path, no_cache=False):
        if not path or not os.path.isfile(path):
            self.send_error(404, "Not found")
            return
        size = os.path.getsize(path)
        ctype = mimetypes.guess_type(path)[0] or "application/octet-stream"
        start, end = 0, size - 1
        rng = self.headers.get("Range")
        partial = False
        if rng:
            m = re.match(r"bytes=(\d*)-(\d*)", rng)
            if m:
                if m.group(1):
                    start = int(m.group(1))
                    if m.group(2):
                        end = min(int(m.group(2)), size - 1)
                elif m.group(2):
                    start = max(0, size - int(m.group(2)))
                if start > end or start >= size:
                    self.send_response(416)
                    self.send_header("Content-Range", "bytes */%d" % size)
                    self.end_headers()
                    return
                partial = True
        length = end - start + 1
        self.send_response(206 if partial else 200)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(length))
        self.send_header("Accept-Ranges", "bytes")
        if partial:
            self.send_header("Content-Range", "bytes %d-%d/%d" % (start, end, size))
        self.send_header("Cache-Control", "no-store" if no_cache else "max-age=60")
        self.end_headers()
        if self.command == "HEAD":
            return
        try:
            with open(path, "rb") as f:
                f.seek(start)
                remaining = length
                while remaining > 0:
                    chunk = f.read(min(1024 * 1024, remaining))
                    if not chunk:
                        break
                    self.wfile.write(chunk)
                    remaining -= len(chunk)
        except (BrokenPipeError, ConnectionResetError):
            pass

    def do_HEAD(self):
        self.do_GET()

    def do_GET(self):
        path = urlparse(self.path).path
        if path in ("/", "/index.html"):
            self.send_response(302)
            self.send_header("Location", "/control")
            self.end_headers()
            return
        if path == "/control":
            return self._send_file(os.path.join(ENGINE, "control.html"), True)
        if path == "/output":
            return self._send_file(os.path.join(ENGINE, "output.html"), True)
        if path.startswith("/engine/"):
            return self._send_file(self._safe_path(ENGINE, path[len("/engine/"):]), True)
        if path.startswith("/content/"):
            return self._send_file(self._safe_path(CONTENT, path[len("/content/"):]))
        if path == "/api/library":
            return self._send_json({"items": scan_library()})
        if path == "/api/thumb":
            q = {k: v[0] for k, v in parse_qs(urlparse(self.path).query).items()}
            f = thumb_path(q.get("id", ""))
            if not os.path.isfile(f) or os.path.getmtime(f) * 1000 < float(q.get("v", "0") or 0):
                return self.send_error(404, "Not found")
            return self._send_file(f, True)
        if path == "/api/config":
            with _config_lock:
                return self._send_json(load_config())
        if path == "/api/sessions":
            return self._send_json({"sessions": list_sessions()})
        if path.startswith("/api/sessions/"):
            p = session_path(path[len("/api/sessions/"):])
            if not p or not os.path.isfile(p):
                return self._send_json({"error": "not found"}, 404)
            with open(p, "r", encoding="utf-8") as f:
                return self._send_json(json.load(f))
        self.send_error(404, "Not found")

    def _save_body(self, dest):
        os.makedirs(os.path.dirname(dest), exist_ok=True)
        left = int(self.headers.get("Content-Length", "0"))
        tmp = dest + ".part"
        with open(tmp, "wb") as f:
            while left > 0:
                chunk = self.rfile.read(min(left, 1 << 20))
                if not chunk:
                    break
                f.write(chunk)
                left -= len(chunk)
        os.replace(tmp, dest)

    def do_POST(self):
        u = urlparse(self.path)
        path = u.path
        q = {k: v[0] for k, v in parse_qs(u.query).items()}
        if path == "/api/upload":
            folder = q.get("folder", "").replace("\\", "/")
            d = self._safe_path(CONTENT, folder) if folder else None
            if not d:
                return self._send_json({"ok": False, "error": "bad folder"}, 400)
            raw = q.get("name", "Untitled")
            ext = re.sub(r"[^.a-z0-9]", "", os.path.splitext(raw)[1].lower())
            base = clean_name(os.path.splitext(raw)[0])
            if q.get("dir") == "1":
                nd = free_path(d, clean_name(raw), "")
                os.makedirs(nd, exist_ok=True)
                self.rfile.read(int(self.headers.get("Content-Length", "0")))
                return self._send_json({"ok": True, "folder": os.path.relpath(nd, CONTENT).replace(os.sep, "/")})
            dest = os.path.join(d, base + ext) if q.get("replace") == "1" else free_path(d, base, ext)
            self._save_body(dest)
            return self._send_json({"ok": True, "path": os.path.relpath(dest, CONTENT).replace(os.sep, "/")})
        if path == "/api/thumb":
            os.makedirs(THUMBS, exist_ok=True)
            self._save_body(thumb_path(q.get("id", "")))
            return self._send_json({"ok": True})
        if path in ("/api/content/rename", "/api/content/move", "/api/content/delete"):
            data = json.loads(self.rfile.read(int(self.headers.get("Content-Length", "0"))) or b"{}")
            target = item_target(data.get("id", ""))
            if not target:
                return self._send_json({"ok": False, "error": "That item was not found."}, 404)
            rel = lambda f: os.path.relpath(f, CONTENT).replace(os.sep, "/")  # noqa: E731
            if path.endswith("/delete"):
                os.makedirs(BIN, exist_ok=True)
                ext = "" if os.path.isdir(target) else os.path.splitext(target)[1]
                os.replace(target, free_path(BIN, os.path.splitext(os.path.basename(target))[0] if ext else os.path.basename(target), ext))
                return self._send_json({"ok": True})
            if path.endswith("/rename"):
                parts = [x for x in str(data.get("id", "")).split("/") if x not in ("", ".", "..")]
                full = os.path.realpath(os.path.join(CONTENT, *parts))
                if os.path.isdir(target) and full != target:
                    target = full
                ext = "" if os.path.isdir(target) else os.path.splitext(target)[1]
                dst = free_path(os.path.dirname(target), clean_name(data.get("name")), ext)
                os.replace(target, dst)
                return self._send_json({"ok": True, "id": rel(dst)})
            folder = str(data.get("folder", ""))
            if folder.lower() not in FOLDER_KINDS:
                return self._send_json({"ok": False, "error": "bad folder"}, 400)
            d = os.path.join(CONTENT, folder)
            os.makedirs(d, exist_ok=True)
            ext = "" if os.path.isdir(target) else os.path.splitext(target)[1]
            base = os.path.basename(target)[: -len(ext)] if ext else os.path.basename(target)
            dst = free_path(d, base, ext)
            os.replace(target, dst)
            return self._send_json({"ok": True, "id": rel(dst)})
        if path == "/api/link":
            data = json.loads(self.rfile.read(int(self.headers.get("Content-Length", "0"))) or b"{}")
            link = str(data.get("url", ""))
            if not re.match(r"^https?://", link, re.I):
                return self._send_json({"ok": False, "error": "bad address"}, 400)
            folder = "youtube" if youtube_id(link) else "360" if re.search("igloo", link, re.I) else "web"
            d = os.path.join(CONTENT, folder)
            os.makedirs(d, exist_ok=True)
            same = next((fn for fn in os.listdir(d) if fn.lower().endswith(".url") and read_url_file(os.path.join(d, fn)) == link), None)
            if same and data.get("rename"):
                f = free_path(d, clean_name(data.get("name")), ".url")
                os.replace(os.path.join(d, same), f)
                return self._send_json({"ok": True, "path": folder + "/" + os.path.basename(f)})
            if same:
                return self._send_json({"ok": True, "path": folder + "/" + same})
            f = free_path(d, clean_name(data.get("name")), ".url")
            with open(f, "w", encoding="utf-8", newline="\r\n") as fh:
                fh.write("[InternetShortcut]\nURL=%s\n" % link)
            return self._send_json({"ok": True, "path": folder + "/" + os.path.basename(f)})
        if path == "/api/convert":
            import shutil
            import tempfile
            td = tempfile.mkdtemp(prefix="cube-ppt-")
            ext = re.sub(r"[^.a-z0-9]", "", os.path.splitext(q.get("name", "slides.pptx"))[1].lower()) or ".pptx"
            try:
                inp = os.path.join(td, "presentation" + ext)
                self._save_body(inp)
                pdf = presentation_to_pdf(inp)
                with open(pdf, "rb") as f:
                    body = f.read()
                self.send_response(200)
                self.send_header("Content-Type", "application/pdf")
                self.send_header("Content-Length", str(len(body)))
                self.send_header("Cache-Control", "no-store")
                self.end_headers()
                self.wfile.write(body)
            except Exception as e:  # noqa: BLE001
                self._send_json({"ok": False, "error": str(e)}, 501)
            finally:
                shutil.rmtree(td, ignore_errors=True)
            return
        if path == "/api/config":
            try:
                n = int(self.headers.get("Content-Length", "0"))
                data = json.loads(self.rfile.read(n) or b"{}")
                if not isinstance(data, dict):
                    raise ValueError("config must be an object")
            except (ValueError, json.JSONDecodeError) as e:
                return self._send_json({"ok": False, "error": str(e)}, 400)
            with _config_lock:
                save_config(data)
            return self._send_json({"ok": True})
        if path.startswith("/api/sessions/"):
            p = session_path(path[len("/api/sessions/"):])
            if not p:
                return self._send_json({"ok": False, "error": "bad name"}, 400)
            try:
                n = int(self.headers.get("Content-Length", "0"))
                data = json.loads(self.rfile.read(n) or b"{}")
            except (ValueError, json.JSONDecodeError) as e:
                return self._send_json({"ok": False, "error": str(e)}, 400)
            os.makedirs(SESSIONS, exist_ok=True)
            tmp = p + ".tmp"
            with open(tmp, "w", encoding="utf-8") as f:
                json.dump(data, f, indent=1)
            os.replace(tmp, p)
            return self._send_json({"ok": True})
        self.send_error(404, "Not found")

    def do_PUT(self):
        self.do_POST()

    def do_DELETE(self):
        path = urlparse(self.path).path
        if path.startswith("/api/sessions/"):
            p = session_path(path[len("/api/sessions/"):])
            if p and os.path.isfile(p):
                os.remove(p)
            return self._send_json({"ok": True})
        self.send_error(404, "Not found")


def main():
    host = "0.0.0.0" if "--lan" in sys.argv else "127.0.0.1"
    os.makedirs(CONTENT, exist_ok=True)
    httpd = ThreadingHTTPServer((host, PORT), Handler)
    httpd.daemon_threads = True
    print("Cube Engine running at http://localhost:%d/control" % PORT)
    print("Content folder: %s" % CONTENT)
    print("Close this window to stop the engine.")
    if "--open" in sys.argv:
        threading.Timer(0.8, lambda: webbrowser.open("http://localhost:%d/control" % PORT)).start()
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()

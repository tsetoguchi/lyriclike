#!/usr/bin/env python3
"""Runs the sound test page in the oldest and newest iPhone simulators here."""
import base64, http.server, json, queue, subprocess, sys, threading, time
from pathlib import Path
app, bundle, out = sys.argv[1], sys.argv[2], Path(sys.argv[3]); out.mkdir(parents=True, exist_ok=True)
steps = queue.Queue(); stage = {"now": ""}; lines = []; where = {"udid": "", "dir": out}
def say(t):
    print(t, flush=True); lines.append(t); (out / 'report.md').write_text('```\n' + '\n'.join(lines) + '\n```\n')
def simctl(*a, check=True):
    return subprocess.run(["xcrun", "simctl", *a], check=check, capture_output=True, text=True, timeout=300).stdout
class H(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        f = Path(__file__).parent / (self.path.strip("/").split("?")[0] or "index.html")
        if f.suffix not in (".html", ".js", ".mp4", ".webm") or not f.is_file(): self.send_error(404); return
        d = f.read_bytes(); self.send_response(200); self.send_header("Content-Type", {".html": "text/html", ".js": "text/javascript", ".mp4": "audio/mp4", ".webm": "audio/webm"}[f.suffix]); self.send_header("Content-Length", str(len(d))); self.end_headers(); self.wfile.write(d)
    def do_POST(self):
        text = self.rfile.read(int(self.headers.get("Content-Length", 0))).decode(); kind, _, rest = text.partition("|"); body = b""
        if kind == "STAGE": body = stage["now"].encode()
        elif kind == "LOG": say("  " + rest)
        elif kind == "SHOT": simctl("io", where["udid"], "screenshot", str(where["dir"] / f"{rest}.png"), check=False)
        elif kind == "FILE":
            name, _, data = rest.partition("|"); (where["dir"] / name).write_bytes(base64.b64decode(data))
        elif kind in ("KILL", "DONE"): steps.put(kind)
        self.send_response(200); self.send_header("Access-Control-Allow-Origin", "*"); self.send_header("Content-Length", str(len(body))); self.end_headers(); self.wfile.write(body)
    def log_message(self, *a): pass
threading.Thread(target=http.server.ThreadingHTTPServer(("127.0.0.1", 8724), H).serve_forever, daemon=True).start()
def launch(name, seconds):
    stage["now"] = name; say(f"-- {name}")
    while not steps.empty(): steps.get()
    if app == "safari": simctl("openurl", where["udid"], "http://127.0.0.1:8724/")
    else: simctl("launch", "--terminate-running-process", where["udid"], bundle)
    try: return steps.get(timeout=seconds)
    except queue.Empty: say(f"  FAIL: {name} went quiet"); simctl("io", where["udid"], "screenshot", str(where["dir"] / f"stuck-{name}.png"), check=False)
listing = json.loads(simctl("list", "-j")); key = lambda r: tuple(int(x) for x in r["version"].split("."))
found = []
for r in sorted((r for r in listing["runtimes"] if r.get("isAvailable") and r.get("platform") == "iOS"), key=key):
    phones = [k for k in r.get("supportedDeviceTypes", []) if k.get("productFamily") == "iPhone" and "Duo" not in k["name"]]
    say(f"runtime {r['name']} phones={len(phones)}")
    if phones: found.append((r, phones[-1]))
majors = {}
for r, p in found: majors.setdefault(r["version"].split(".")[0], (r, p))
for r, phone in (list(majors.values()) if app == "safari" else found[-1:]):
    say(f"\n===== {r['name']} {phone['name']}"); where["dir"] = out / r["name"].replace(" ", "-"); where["dir"].mkdir(exist_ok=True)
    try:
        u = where["udid"] = simctl("create", "sound check", phone["identifier"], r["identifier"]).strip()
        simctl("boot", u); simctl("bootstatus", u, "-b")
        if app == "safari": launch("old", 180); continue
        simctl("install", u, app)
        if launch("main", 300) == "KILL": simctl("terminate", u, bundle, check=False)
        time.sleep(3); launch("reopened", 120)
        launch("question", 90)
        simctl("privacy", u, "grant", "microphone", bundle); time.sleep(2); launch("mic", 120)
    except Exception as e: say(f"  RUNNER FAILED {e}")
    finally:
        try: simctl("shutdown", where["udid"], check=False)
        except Exception: pass

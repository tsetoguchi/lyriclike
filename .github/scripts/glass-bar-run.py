#!/usr/bin/env python3
"""Screenshot Apple's glass bar and glass buttons in the iPhone simulator.

Starts an iPhone simulator (the last iPhone listed for the newest iOS that has
one), installs the screenshot build and runs it. The build carries
glass-bar-probe.js, which posts each step to a small server here and waits for
the answer: SHOT|<name> is answered once the screenshot is taken, LOG|<text> is
printed, DONE ends the run. Writes a report and exits 1 if a screenshot is
missing.

  glass-bar-run.py --app <App.app> --bundle-id <id> --shots <dir>
"""

import argparse
import http.server
import json
import queue
import subprocess
import sys
import threading
import time
from pathlib import Path

RUNNER_ADDRESS = ("127.0.0.1", 8724)
ANSWER_TIMEOUT_SECONDS = 60
STEP_TIMEOUT_SECONDS = 120
SCREENS = ("editor", "word", "rhymes", "marks", "sidebar", "remove")
WEB_PAGES = {"web-door": "/rhymes/door/", "web-river": "/rhymes/river/"}
WEB_PORT = 8725
SITE_START_SECONDS = 2
WEB_LOAD_SECONDS = 12
PREFERRED_PHONES = ("iPhone 17",)
EXPECTED_SHOTS = ("editor", "highlights", "rhymes", "groups", "notebook")


class ProbeStep:
    """One step the probe posted; it waits until answer() is called."""

    def __init__(self, line):
        self.kind, _, self.text = line.strip().partition("|")
        self._answered = threading.Event()

    def answer(self):
        self._answered.set()

    def wait_for_answer(self):
        return self._answered.wait(ANSWER_TIMEOUT_SECONDS)


def make_handler(steps):
    class StepHandler(http.server.BaseHTTPRequestHandler):
        def do_POST(self):
            length = int(self.headers.get("Content-Length", 0))
            step = ProbeStep(self.rfile.read(length).decode("utf-8"))
            steps.put(step)
            step.wait_for_answer()
            self.send_response(204)
            self.send_header("Access-Control-Allow-Origin", "*")
            self.end_headers()

        def log_message(self, *args):
            pass

    return StepHandler


def simctl(*args):
    return subprocess.run(["xcrun", "simctl", *args], check=True, capture_output=True, text=True).stdout


def version_key(runtime):
    return tuple(int(part) for part in runtime.get("version", "0").split(".") if part.isdigit())


def pick_device():
    """The newest available iOS runtime that has a plain iPhone, and that iPhone.
    A runner can carry a newer runtime made for one device only, with no
    iPhone listed, so the newest runtime alone isn't enough."""
    listing = json.loads(simctl("list", "-j"))
    runtimes = [
        runtime for runtime in listing["runtimes"]
        if runtime.get("isAvailable") and runtime.get("platform") == "iOS"
    ]
    if not runtimes:
        sys.exit("No available iOS runtime")
    for runtime in sorted(runtimes, key=version_key, reverse=True):
        phones = [
            kind for kind in runtime.get("supportedDeviceTypes", [])
            if kind.get("productFamily") == "iPhone" and "Duo" not in kind.get("name", "")
        ]
        if phones:
            named = {kind["name"]: kind for kind in phones}
            wanted = [named[name] for name in PREFERRED_PHONES if name in named]
            return (wanted or phones[-1:])[0], runtime
        print(f"Skipping {runtime['identifier']}: it supports no iPhone")
    sys.exit("No iOS runtime supports an iPhone")


def start_simulator(app, bundle_id, log_path):
    kind, runtime = pick_device()
    print(f"Device: {kind['name']} on {runtime['name']}")
    udid = simctl("create", "LyricLike glass bar", kind["identifier"], runtime["identifier"]).strip()
    simctl("boot", udid)
    simctl("bootstatus", udid, "-b")
    # The app follows the phone's theme until one is picked; the run starts dark.
    simctl("ui", udid, "appearance", "dark")
    simctl("status_bar", udid, "override", "--time", "9:41", "--batteryState", "discharging", "--batteryLevel", "100",
           "--cellularBars", "4", "--wifiBars", "3")
    simctl("install", udid, str(app))
    simctl("launch", "--terminate-running-process", f"--stdout={log_path}", f"--stderr={log_path}",
           udid, bundle_id)
    return udid


def follow_probe(udid, steps, shots_dir, log_lines):
    shots = []
    while True:
        try:
            step = steps.get(timeout=STEP_TIMEOUT_SECONDS)
        except queue.Empty:
            log_lines.append("FAIL: the app stopped sending steps")
            print(log_lines[-1])
            return shots
        try:
            if step.kind == "SHOT":
                path = shots_dir / f"{step.text}.png"
                simctl("io", udid, "screenshot", str(path))
                shots.append(step.text)
                print(f"  shot {path.name}")
            elif step.kind == "LOOK":
                simctl("ui", udid, "appearance", step.text)
            elif step.kind == "LOG":
                log_lines.append(step.text)
                print(f"  {step.text}")
            elif step.kind == "DONE":
                return shots
        finally:
            step.answer()


def shoot_web_pages(udid, shots_dir):
    """The public pages in the simulator's own Safari, from this copy of the repo."""
    site = subprocess.Popen([sys.executable, "-m", "http.server", str(WEB_PORT), "--bind", "127.0.0.1"],
                            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        time.sleep(SITE_START_SECONDS)
        # Safari's first page of all is its own welcome, so one load goes unused.
        simctl("openurl", udid, f"http://127.0.0.1:{WEB_PORT}/rhymes/")
        time.sleep(WEB_LOAD_SECONDS)
        for name, path in WEB_PAGES.items():
            simctl("openurl", udid, f"http://127.0.0.1:{WEB_PORT}{path}")
            time.sleep(WEB_LOAD_SECONDS)
            simctl("io", udid, "screenshot", str(shots_dir / f"{name}.png"))
            print(f"  shot {name}.png")
    finally:
        site.terminate()
    return list(WEB_PAGES)


def write_report(shots, log_lines, path):
    missing = [name for name in EXPECTED_SHOTS if name not in shots]
    text = "\n".join([
        f"## Glass bar screenshots: {len(shots)} taken, {len(missing)} missing",
        "",
        *(f"- missing: {name}" for name in missing),
        "",
        "```",
        *log_lines,
        "```",
        "",
    ])
    path.write_text(text, encoding="utf-8")
    return missing


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--app", required=True, type=Path)
    parser.add_argument("--bundle-id", required=True)
    parser.add_argument("--shots", required=True, type=Path)
    args = parser.parse_args()
    args.shots.mkdir(parents=True, exist_ok=True)
    steps = queue.Queue()
    server = http.server.ThreadingHTTPServer(RUNNER_ADDRESS, make_handler(steps))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    log_lines = []
    try:
        udid = start_simulator(args.app, args.bundle_id, args.shots / "app-console.log")
        shots = follow_probe(udid, steps, args.shots, log_lines)
    finally:
        server.shutdown()
    missing = write_report(shots, log_lines, args.shots / "report.md")
    print(f"{len(missing)} screenshots missing")
    return 1 if missing else 0


if __name__ == "__main__":
    sys.exit(main())

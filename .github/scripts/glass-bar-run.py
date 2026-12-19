#!/usr/bin/env python3
"""Screenshot Apple's glass bar and glass buttons in the iPhone simulator.

Starts an iPhone simulator (the last iPhone listed for the newest iOS that has
one), installs the screenshot build and runs it. The build carries
glass-bar-probe.js, which posts each step to a small server here and waits for
the answer: SHOT|<name> is answered once the screenshot is taken, LOG|<text> is
printed, ROTATE|left or ROTATE|right turns the simulated phone a quarter turn
(through Simulator's Device menu), DONE ends the run. Writes a report and exits 1 if a screenshot is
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
EXPECTED_SHOTS = (
    "native-dark", "native-switch-on", "native-light", "sidebar-open",
    "popup-open", "buttons-signed-in", "buttons-check", "scrolled",
    "rhymes-screen", "rhymes-check", "rhymes-light",
    "tour-open", "tour-check",
    "account-pill", "account-pill-check", "account-page", "account-page-check",
    "account-page-light", "account-closed",
    "sideways", "sideways-rhymes", "upright-again", "sideways-again",
)
# Simulator's menu items for a quarter turn, by the probe's word.
ROTATE_ITEMS = {"left": "Rotate Left", "right": "Rotate Right"}
# How long Simulator's window takes to open before its menu can be used.
SIMULATOR_OPEN_SECONDS = 10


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
            return phones[-1], runtime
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
    simctl("install", udid, str(app))
    simctl("launch", "--terminate-running-process", f"--stdout={log_path}", f"--stderr={log_path}",
           udid, bundle_id)
    # simctl has no way to turn the phone, so Simulator's window is opened
    # for its Device menu. The screenshots still come from simctl.
    developer = subprocess.run(["xcode-select", "-p"], capture_output=True, text=True).stdout.strip()
    simulator_app = f"{developer}/Applications/Simulator.app"
    opened = subprocess.run(["open", "-a", simulator_app, "--args", "-CurrentDeviceUDID", udid],
                            capture_output=True, text=True)
    print(f"  opened {simulator_app}: {opened.returncode} {opened.stderr.strip()}")
    time.sleep(SIMULATOR_OPEN_SECONDS)
    return udid


def rotate(direction):
    item = ROTATE_ITEMS.get(direction)
    if not item:
        return f"ROTATE: unknown direction {direction}"
    # By its id: on the runner the name "Simulator" finds nothing.
    script = ('tell application id "com.apple.iphonesimulator" to activate\n'
              'delay 1\n'
              'tell application "System Events" to tell process "Simulator" to '
              f'click menu item "{item}" of menu "Device" of menu bar 1')
    done = subprocess.run(["osascript", "-e", script], capture_output=True, text=True)
    if done.returncode != 0:
        return f"ROTATE {direction} FAILED: {done.stderr.strip()}"
    return f"rotated {direction}"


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
            elif step.kind == "ROTATE":
                log_lines.append(rotate(step.text))
                print(f"  {log_lines[-1]}")
            elif step.kind == "LOG":
                log_lines.append(step.text)
                print(f"  {step.text}")
            elif step.kind == "DONE":
                return shots
        finally:
            step.answer()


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

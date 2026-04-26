#!/usr/bin/env python3
"""
AI Accountant v2 — Local Launcher
==================================
Double-click to start. This script:
  1. Auto-detects Ollama (port 11434) or LM Studio (port 1234)
  2. Starts the Vite dev server (npm run dev)
  3. Waits for the server to be ready
  4. Opens the browser automatically
  5. Keeps running until you close the window

Author: Haitham Soliman Abdou
"""

import os
import sys
import time
import signal
import socket
import subprocess
import threading
import webbrowser
import urllib.request
from pathlib import Path

# ─── Config ───────────────────────────────────────────────────────────────────

PROJECT_DIR   = Path(__file__).parent.resolve()
APP_PORT      = 5173
APP_URL       = f"http://localhost:{APP_PORT}"
OLLAMA_PORT   = 11434
LM_PORT       = 1234
NPM_PATH      = "/usr/local/bin/npm"
NODE_PATH     = str(Path.home() / ".nvm/versions/node/v22.22.0/bin/node")
STARTUP_WAIT  = 30   # seconds max to wait for Vite to start

# Colours (ANSI — works in macOS Terminal)
GRN = "\033[92m"
YEL = "\033[93m"
RED = "\033[91m"
CYN = "\033[96m"
BLD = "\033[1m"
RST = "\033[0m"

# ─── Helpers ──────────────────────────────────────────────────────────────────

def banner():
    print(f"\n{CYN}{BLD}")
    print("  ╔══════════════════════════════════════╗")
    print("  ║    AI ACCOUNTANT v2 — Kuwait (KWD)   ║")
    print("  ║    Haitham Soliman Abdou              ║")
    print("  ╚══════════════════════════════════════╝")
    print(RST)

def log(msg: str, kind: str = "info"):
    ts = time.strftime("%H:%M:%S")
    if kind == "ok":
        print(f"  {GRN}✓{RST}  [{ts}] {msg}")
    elif kind == "warn":
        print(f"  {YEL}⚠{RST}  [{ts}] {msg}")
    elif kind == "err":
        print(f"  {RED}✗{RST}  [{ts}] {msg}")
    else:
        print(f"  {CYN}→{RST}  [{ts}] {msg}")

def port_open(host: str, port: int, timeout: float = 1.5) -> bool:
    try:
        with socket.create_connection((host, port), timeout=timeout):
            return True
    except (OSError, ConnectionRefusedError):
        return False

def detect_ai_backend() -> str:
    """Return 'ollama', 'lmstudio', or 'none'."""
    ollama_alive = port_open("127.0.0.1", OLLAMA_PORT)
    lm_alive     = port_open("127.0.0.1", LM_PORT)

    if ollama_alive and lm_alive:
        log("Both Ollama and LM Studio are running — using Ollama", "ok")
        return "ollama"
    elif ollama_alive:
        log(f"Ollama detected on port {OLLAMA_PORT}", "ok")
        return "ollama"
    elif lm_alive:
        log(f"LM Studio detected on port {LM_PORT}", "ok")
        return "lmstudio"
    else:
        log("No AI backend found (Ollama / LM Studio). Start one for AI features.", "warn")
        return "none"

def wait_for_vite(timeout: int = STARTUP_WAIT) -> bool:
    log(f"Waiting for Vite server on port {APP_PORT}…")
    deadline = time.time() + timeout
    while time.time() < deadline:
        if port_open("localhost", APP_PORT, timeout=0.5):
            return True
        time.sleep(0.5)
    return False

def resolve_npm() -> str:
    """Find npm regardless of nvm/brew setup."""
    candidates = [
        NPM_PATH,
        "/opt/homebrew/bin/npm",
        str(Path.home() / ".nvm/versions/node/v22.22.0/bin/npm"),
    ]
    # Also check PATH
    import shutil
    found = shutil.which("npm")
    if found:
        candidates.insert(0, found)
    for c in candidates:
        if Path(c).exists():
            return c
    raise FileNotFoundError("npm not found. Install Node.js first.")

# ─── Main ─────────────────────────────────────────────────────────────────────

def main():
    banner()
    log(f"Project: {PROJECT_DIR}")
    log(f"App URL: {APP_URL}")
    print()

    # 1. Detect AI backend
    backend = detect_ai_backend()
    print()

    # 2. Check if Vite is already running
    if port_open("localhost", APP_PORT, timeout=1):
        log(f"Vite is already running at {APP_URL}", "ok")
        log("Opening browser…")
        webbrowser.open(APP_URL)
        print()
        log("Press Ctrl+C to stop watching (server remains running).")
        try:
            while True:
                time.sleep(60)
        except KeyboardInterrupt:
            pass
        return

    # 3. Start Vite dev server
    npm = resolve_npm()
    log(f"Starting Vite with: {npm} run dev")
    
    # Build environment — inject PATH so node is found
    env = os.environ.copy()
    node_bin = str(Path(NODE_PATH).parent) if Path(NODE_PATH).exists() else ""
    if node_bin:
        env["PATH"] = node_bin + ":" + env.get("PATH", "")
    env["PATH"] = str(Path(npm).parent) + ":" + env.get("PATH", "")

    proc = subprocess.Popen(
        [npm, "run", "dev"],
        cwd=str(PROJECT_DIR),
        env=env,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
        bufsize=1,
    )

    # Stream Vite output in a background thread
    def stream_output():
        for line in iter(proc.stdout.readline, ""):
            stripped = line.rstrip()
            if stripped:
                print(f"  {YEL}│{RST} {stripped}")

    t = threading.Thread(target=stream_output, daemon=True)
    t.start()

    # 4. Wait for Vite to be ready
    ready = wait_for_vite()
    if not ready:
        log("Vite did not start in time. Check npm output above.", "err")
        proc.terminate()
        sys.exit(1)

    print()
    log(f"Server ready at {BLD}{APP_URL}{RST}", "ok")
    if backend != "none":
        log(f"AI Backend: {BLD}{backend.upper()}{RST}", "ok")
    print()

    # 5. Open browser
    time.sleep(0.5)   # tiny grace period
    webbrowser.open(APP_URL)
    log("Browser opened. Keep this window open to keep the server running.")
    log("Press Ctrl+C to stop the server.")
    print()

    # 6. Graceful shutdown handler
    def shutdown(sig, frame):
        print()
        log("Stopping AI Accountant server…", "warn")
        proc.terminate()
        try:
            proc.wait(timeout=5)
        except subprocess.TimeoutExpired:
            proc.kill()
        log("Server stopped. Goodbye!", "ok")
        sys.exit(0)

    signal.signal(signal.SIGINT, shutdown)
    signal.signal(signal.SIGTERM, shutdown)

    # 7. Keep alive — re-check and log if server dies
    while True:
        ret = proc.poll()
        if ret is not None:
            log(f"Vite server exited with code {ret}.", "err")
            sys.exit(ret)
        time.sleep(2)


if __name__ == "__main__":
    main()

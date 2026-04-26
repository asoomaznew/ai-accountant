#!/usr/bin/env python3
"""
install_app.py — Creates the macOS .app bundle for AI Accountant v2
Run once from Terminal:  python3 install_app.py

Places the app on your Desktop:  ~/Desktop/AI Accountant.app
"""

import os
import stat
import shutil
import subprocess
from pathlib import Path

PROJECT_DIR  = Path(__file__).parent.resolve()
APP_NAME     = "AI Accountant"
DESKTOP      = Path.home() / "Desktop"
APP_PATH     = DESKTOP / f"{APP_NAME}.app"
MACOS_DIR    = APP_PATH / "Contents" / "MacOS"
RESOURCES    = APP_PATH / "Contents" / "Resources"

PYTHON3      = "/opt/homebrew/bin/python3"   # Homebrew Python on Apple Silicon

# ─────────────────────────────────────────────────────────────────────────────

PLIST = f"""<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN"
  "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>CFBundleName</key>
    <string>{APP_NAME}</string>
    <key>CFBundleDisplayName</key>
    <string>{APP_NAME}</string>
    <key>CFBundleIdentifier</key>
    <string>com.haitham.ai-accountant</string>
    <key>CFBundleVersion</key>
    <string>2.0.0</string>
    <key>CFBundleExecutable</key>
    <string>launcher</string>
    <key>CFBundlePackageType</key>
    <string>APPL</string>
    <key>LSUIElement</key>
    <false/>
    <key>NSHighResolutionCapable</key>
    <true/>
    <key>LSMinimumSystemVersion</key>
    <string>12.0</string>
</dict>
</plist>
"""

# The shell launcher that runs inside the .app bundle
LAUNCH_SCRIPT = f"""#!/bin/bash
# AI Accountant v2 — macOS launcher
# Runs in a Terminal window so you can see logs and press Ctrl+C to stop

PROJECT="{PROJECT_DIR}"

# Open a new Terminal window and run the Python launcher
osascript <<EOF
tell application "Terminal"
    activate
    set w to do script "echo ''; echo '  🧠 AI Accountant v2 — Starting...'; echo ''; cd \\"$PROJECT\\" && {PYTHON3} launcher.py"
    set custom title of w to "AI Accountant v2"
end tell
EOF
"""

def make_icon():
    """Create a simple text-based icon using sips (macOS built-in)."""
    # We'll skip icon creation for now — the default looks fine
    pass

def main():
    print()
    print("  ╔══════════════════════════════════════╗")
    print("  ║   AI Accountant v2 — App Installer   ║")
    print("  ╚══════════════════════════════════════╝")
    print()

    # Remove old app if it exists
    if APP_PATH.exists():
        shutil.rmtree(APP_PATH)
        print(f"  ♻  Removed old app at {APP_PATH}")

    # Create directory structure
    MACOS_DIR.mkdir(parents=True, exist_ok=True)
    RESOURCES.mkdir(parents=True, exist_ok=True)
    print(f"  ✓  Created bundle structure at {APP_PATH}")

    # Write Info.plist
    plist_path = APP_PATH / "Contents" / "Info.plist"
    plist_path.write_text(PLIST)
    print(f"  ✓  Wrote Info.plist")

    # Write the launcher shell script
    launcher_path = MACOS_DIR / "launcher"
    launcher_path.write_text(LAUNCH_SCRIPT)
    # Make it executable
    launcher_path.chmod(
        launcher_path.stat().st_mode
        | stat.S_IXUSR | stat.S_IXGRP | stat.S_IXOTH
    )
    print(f"  ✓  Wrote launcher script (executable)")

    # Remove quarantine flag so macOS doesn't block it
    try:
        subprocess.run(
            ["xattr", "-cr", str(APP_PATH)],
            check=True, capture_output=True
        )
        print(f"  ✓  Cleared quarantine flags")
    except Exception as e:
        print(f"  ⚠  Could not clear quarantine: {e}")

    print()
    print(f"  🎉  Done!  App installed at:")
    print(f"      {APP_PATH}")
    print()
    print("  Double-click 'AI Accountant.app' on your Desktop to launch.")
    print("  A Terminal window will open showing the server status.")
    print()

if __name__ == "__main__":
    main()

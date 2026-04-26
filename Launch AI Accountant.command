#!/bin/bash
# ╔══════════════════════════════════════════╗
# ║  AI Accountant v2 — Quick Launcher      ║
# ║  Double-click this file to start the app ║
# ╚══════════════════════════════════════════╝

# Move to the project directory (same folder as this script)
cd "$(dirname "$0")"

# Run the Python launcher
/opt/homebrew/bin/python3 launcher.py

# If Python failed, keep Terminal open so you can read the error
if [ $? -ne 0 ]; then
    echo ""
    echo "  ✗  Something went wrong. See error above."
    echo "  Press any key to close..."
    read -n 1
fi

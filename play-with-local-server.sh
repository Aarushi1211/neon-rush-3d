#!/bin/sh
# Optional: serves the game at http://localhost:8080 (needs Python 3).
# You can also simply open index.html in a browser - no server is required.
cd "$(dirname "$0")"
echo "NEON RUSH 3D running at http://localhost:8080  (Ctrl+C to stop)"
python3 -m http.server 8080 --bind 0.0.0.0

@echo off
REM Optional: serves the game at http://localhost:8080 (needs Python installed).
REM You can also simply double-click index.html - no server is required.
cd /d "%~dp0"
start "" http://localhost:8080/index.html
python -m http.server 8080 2>nul || py -m http.server 8080

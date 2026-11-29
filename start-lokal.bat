@echo off
rem Startet Tastenregen lokal (Mikrofon und MIDI brauchen localhost oder https).
cd /d "%~dp0"
start "" http://localhost:8772/
python -m http.server 8772

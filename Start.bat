@echo off
title CS2 Replay Coach
cd /d "%~dp0"
set PYTHONUTF8=1
set RAYON_NUM_THREADS=6
where uv >nul 2>nul || (echo uv fehlt. Installieren mit: winget install astral-sh.uv & pause & exit /b 1)
uv run --no-dev python -m coach
if errorlevel 1 pause

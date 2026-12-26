"""Pfade und Einstellungen."""
import json
import os
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = Path(os.environ.get("CS2COACH_DATA", ROOT / "data"))
GEOMETRY = ROOT / "data" / "awpy"
STATIC = Path(__file__).resolve().parent / "static"
PORT = int(os.environ.get("CS2COACH_PORT", "8765"))

DEFAULTS = {
    "llm_url": "http://127.0.0.1:1234/v1",
    "llm_model": "gemma-4-12b-it-qat",
    "llm_context": 16384,
    "llm_idle_seconds": 900,
}


def settings() -> dict:
    path = DATA / "config.json"
    try:
        return DEFAULTS | json.loads(path.read_text("utf8"))
    except (OSError, ValueError):
        return dict(DEFAULTS)


def geometry_file(map_name: str) -> Path | None:
    """Neueste lokale Kollisionsdatei der Karte, ohne Download."""
    hits = sorted(GEOMETRY.glob(f"*/geometry/{Path(map_name).name}.mesh"))
    return hits[-1] if hits else None

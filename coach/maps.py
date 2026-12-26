"""Einmalige Einrichtung: lädt die Kartengeometrie für die Sichtprüfung (47 MB).

Aufruf: uv run python -m coach.maps
"""
import io
import zipfile
from pathlib import PurePosixPath

import httpx

from .config import GEOMETRY

VERSION = "2000955"
URL = f"https://github.com/pnxenopoulos/awpy-data/releases/download/{VERSION}/geometry.zip"


def unpack(blob: bytes, folder) -> int:
    """Schreibt nur .mesh-Dateien und nur direkt in den Zielordner."""
    folder.mkdir(parents=True, exist_ok=True)
    count = 0
    with zipfile.ZipFile(io.BytesIO(blob)) as z:
        for info in z.infolist():
            name = PurePosixPath(info.filename.replace("\\", "/")).name
            if name.endswith(".mesh"):
                (folder / name).write_bytes(z.read(info))
                count += 1
    return count


def main():
    print(f"Lade Kartendaten von {URL}")
    r = httpx.get(URL, follow_redirects=True, timeout=300)
    r.raise_for_status()
    print(f"{unpack(r.content, GEOMETRY / VERSION / 'geometry')} Karten eingerichtet.")


if __name__ == "__main__":
    main()

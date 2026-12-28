"""Einmalige Einrichtung: lädt die Kartengeometrie für die Sichtprüfung (47 MB).

Das Programm lädt sie nach einem Klick selbst. Ohne Oberfläche: uv run python -m coach.maps
"""
import hashlib
import io
import threading
import zipfile
from pathlib import PurePosixPath

import httpx

from .config import GEOMETRY
from .lang import T

VERSION = "2000955"
URL = f"https://github.com/pnxenopoulos/awpy-data/releases/download/{VERSION}/geometry.zip"
SIZE = 47446596
SHA256 = "d24bb0ec592bf188eaedbe8d6d370f034a0bf489b4648e3d4f597c5263659db1"
state = {"state": "idle", "done": 0, "size": SIZE, "error": ""}
_start = threading.Lock()


def installed() -> bool:
    return any(GEOMETRY.glob("*/geometry/*.mesh"))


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


def download(progress=lambda done: None) -> int:
    parts, done = [], 0
    with httpx.stream("GET", URL, follow_redirects=True, timeout=60) as r:
        r.raise_for_status()
        for chunk in r.iter_bytes(1 << 18):
            parts.append(chunk)
            done += len(chunk)
            if done > SIZE:
                break
            progress(done)
    blob = b"".join(parts)
    if hashlib.sha256(blob).hexdigest() != SHA256:
        raise ValueError(T("Die geladene Datei ist unvollständig oder verändert.", "The downloaded file is incomplete or was changed."))
    return unpack(blob, GEOMETRY / VERSION / "geometry")


def _work():
    try:
        download(lambda done: state.update(done=done))
        state.update(state="done")
    except httpx.HTTPError:
        state.update(state="error", error=T("Die Kartendaten konnten nicht geladen werden. Prüfe deine Internetverbindung.", "The map data could not be downloaded. Check your internet connection."))
    except ValueError as exc:
        state.update(state="error", error=exc.args[0])
    except OSError:
        state.update(state="error", error=T("Die Kartendaten konnten nicht gespeichert werden. Ist genug Speicherplatz frei?", "The map data could not be saved. Is there enough free disk space?"))


def start() -> dict:
    with _start:
        if state["state"] != "running" and not installed():
            state.update(state="running", done=0, error="")
            threading.Thread(target=_work, daemon=True).start()
    return state


def main():
    print(f"Lade Kartendaten von {URL}")
    print(f"{download()} Karten eingerichtet.")


if __name__ == "__main__":
    main()

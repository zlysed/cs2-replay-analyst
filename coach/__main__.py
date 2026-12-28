"""Startet das Programm: lokaler Server plus eigenes Fenster.

--server: nur der Server auf dem festen Port, zum Entwickeln im Browser.
"""
import os
import socket
import sys
import threading
import time
from pathlib import Path

TITLE = "CS2 Replay Analyst"
WEBVIEW2 = r"Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}"


def free_port(wanted: int) -> int:
    for port in (wanted, 0):
        with socket.socket() as s:
            try:
                s.bind(("127.0.0.1", port))
                return s.getsockname()[1]
            except OSError:
                continue
    raise OSError("Kein freier Port")


def has_webview2() -> bool:
    import winreg
    for root, prefix in ((winreg.HKEY_LOCAL_MACHINE, r"SOFTWARE\WOW6432Node"), (winreg.HKEY_LOCAL_MACHINE, "SOFTWARE"), (winreg.HKEY_CURRENT_USER, "Software")):
        try:
            with winreg.OpenKey(root, rf"{prefix}\{WEBVIEW2}") as key:
                if winreg.QueryValueEx(key, "pv")[0] not in ("", "0.0.0.0"):
                    return True
        except OSError:
            continue
    return False


def message(de: str, en: str):
    import ctypes
    from . import store
    try:
        lang = store.lang()
    except Exception:  # auch ohne lesbare Datenbank muss die Meldung erscheinen
        lang = "en"
    text = de if lang == "de" else en
    ctypes.windll.user32.MessageBoxW(None, text, TITLE, 0x40)


def serve(port: int):
    import uvicorn
    from .server import app
    server = uvicorn.Server(uvicorn.Config(app, host="127.0.0.1", port=port, log_level="warning", log_config=None))
    threading.Thread(target=server.run, daemon=True).start()
    for _ in range(200):
        if server.started:
            return server
        time.sleep(0.05)
    raise RuntimeError("Der lokale Server startet nicht.")


def main():
    os.environ.setdefault("RAYON_NUM_THREADS", str(max(2, (os.cpu_count() or 4) // 2)))
    from .config import DATA, PORT
    if "--server" in sys.argv:
        import uvicorn
        uvicorn.run("coach.server:app", host="127.0.0.1", port=PORT, log_level="warning")
        return
    if sys.stdout is None:  # Programm ohne Konsole: Ausgaben in eine Datei
        DATA.mkdir(parents=True, exist_ok=True)
        sys.stdout = sys.stderr = (DATA / "programm.log").open("w", encoding="utf8", buffering=1)
    try:
        if not has_webview2():
            message("Für das Fenster fehlt die kostenlose Microsoft-Komponente „WebView2 Runtime“.\n\nLade sie bei Microsoft herunter und starte das Programm dann noch einmal:\nhttps://developer.microsoft.com/microsoft-edge/webview2/",
                    "The free Microsoft component “WebView2 Runtime” needed for the window is missing.\n\nDownload it from Microsoft and start the program again:\nhttps://developer.microsoft.com/microsoft-edge/webview2/")
            return
        port = free_port(PORT)
        os.environ["CS2COACH_PORT"] = str(port)
        from . import config
        config.PORT = port
        server = serve(port)
        import webview
        webview.create_window(TITLE, f"http://127.0.0.1:{port}/", width=1400, height=900, min_size=(760, 560), background_color="#191820")
        icon = Path(__file__).parent / "static" / "icon.ico"
        webview.start(icon=str(icon))
        server.should_exit = True
    except Exception as exc:
        import traceback
        traceback.print_exc()
        message(f"Das Programm konnte nicht starten ({type(exc).__name__}).\n\nDetails stehen in:\n{DATA / 'programm.log'}",
                f"The program could not start ({type(exc).__name__}).\n\nDetails are in:\n{DATA / 'programm.log'}")


if __name__ == "__main__":
    main()

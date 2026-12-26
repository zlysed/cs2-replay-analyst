import threading
import webbrowser

import httpx
import uvicorn

from .config import PORT

URL = f"http://127.0.0.1:{PORT}/"


def main():
    try:
        if "CS2 Replay Coach" in httpx.get(URL, timeout=1).text:
            print("Läuft schon, öffne Browser.")
            webbrowser.open(URL)
            return
    except httpx.HTTPError:
        pass
    print(f"CS2 Replay Coach läuft auf {URL}\nZum Beenden dieses Fenster schließen.")
    threading.Timer(1.5, webbrowser.open, [URL]).start()
    uvicorn.run("coach.server:app", host="127.0.0.1", port=PORT, log_level="warning")


if __name__ == "__main__":
    main()

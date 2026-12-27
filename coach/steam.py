"""Findet den Ordner, in den CS2 heruntergeladene Replays legt."""
import os
import re
from pathlib import Path

GAME = Path("steamapps/common/Counter-Strike Global Offensive/game/csgo")


def steam_roots() -> list[Path]:
    """Installationsordner von Steam laut Windows-Registry."""
    import winreg
    roots = []
    for root, key, name in ((winreg.HKEY_CURRENT_USER, r"Software\Valve\Steam", "SteamPath"),
                            (winreg.HKEY_LOCAL_MACHINE, r"SOFTWARE\WOW6432Node\Valve\Steam", "InstallPath")):
        try:
            with winreg.OpenKey(root, key) as k:
                roots.append(Path(winreg.QueryValueEx(k, name)[0]))
        except OSError:
            continue
    return roots


def libraries(root: Path) -> list[Path]:
    """Alle Spiele-Bibliotheken, auch auf anderen Laufwerken."""
    try:
        text = (root / "steamapps" / "libraryfolders.vdf").read_text("utf8", "replace")
    except OSError:
        text = ""
    return [root] + [Path(p.replace("\\\\", "\\")) for p in re.findall(r'"path"\s+"([^"]+)"', text)]


def replay_folder() -> Path:
    games = [lib / GAME for root in steam_roots() for lib in libraries(root)]
    for game in games:
        if (game / "replays").is_dir():
            return game / "replays"
    if any(game.is_dir() for game in games):
        raise FileNotFoundError("Du hast noch kein Replay heruntergeladen. Klick in CS2 auf Ansehen, Deine Matches, Herunterladen.")
    raise FileNotFoundError("CS2 wurde auf diesem PC nicht gefunden. Wähle dein Replay über „Replay auswählen“.")


def open_replays():
    os.startfile(replay_folder())

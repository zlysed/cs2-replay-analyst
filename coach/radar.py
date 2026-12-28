"""Radarbild, Kartenmaße, Bombenplätze und Waffensymbole aus der installierten CS2-Version."""
import functools
import io
import json
import re
import struct
import threading
from pathlib import Path

from .config import DATA
from .sites import bombsites

GAME = Path("steamapps/common/Counter-Strike Global Offensive/game/csgo/pak01_dir.vpk")


def find_pak() -> Path | None:
    try:
        import winreg
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, r"Software\Valve\Steam") as key:
            steam = Path(winreg.QueryValueEx(key, "SteamPath")[0])
    except (ImportError, OSError):
        return None
    libs = [steam]
    try:
        text = (steam / "steamapps/libraryfolders.vdf").read_text("utf8", "replace")
        libs += [Path(p.replace("\\\\", "\\")) for p in re.findall(r'"path"\s+"([^"]+)"', text)]
    except OSError:
        pass
    for lib in libs:
        try:
            if (lib / GAME).exists():
                return lib / GAME
        except OSError:
            continue
    return None


def parse_overview(text: str) -> dict:
    text = re.sub(r"//[^\n]*", "", text)
    num = lambda key: float(re.search(rf'"{key}"\s+"([-\d.]+)"', text).group(1))
    levels = [{"name": n, "max": float(a), "min": float(b)} for n, a, b in
              re.findall(r'"(\w+)"[^{}"]*\{\s*"AltitudeMax"\s+"([-\d.]+)"\s+"AltitudeMin"\s+"([-\d.]+)"', text)]
    info = {"x": num("pos_x"), "y": num("pos_y"), "scale": num("scale"), "levels": levels}
    side = 1024 * info["scale"]
    marks = {n: float(v) for n, v in re.findall(r'"(bomb[AB]_[xy])"\s+"([-\d.]+)"', text)}
    info["sites"] = [{"name": n, "polys": [], "z": None, "x": round(info["x"] + marks[f"bomb{n}_x"] * side), "y": round(info["y"] - marks[f"bomb{n}_y"] * side)}
                     for n in "AB" if f"bomb{n}_x" in marks and f"bomb{n}_y" in marks]  # ungefähre Mitte, falls die Karte selbst nicht lesbar ist
    return info


def decode_vtex(blob: bytes) -> bytes:
    """vtex_c (BGRA, LZ4) -> PNG."""
    import lz4.block
    from PIL import Image
    start = struct.unpack_from("<I", blob, 0)[0]
    data = 8 + struct.unpack_from("<I", blob, 8)[0]
    for n in range(struct.unpack_from("<I", blob, 12)[0]):
        pos = data + n * 12
        if blob[pos:pos + 4] == b"DATA":
            head = pos + 4 + struct.unpack_from("<I", blob, pos + 4)[0]
            break
    else:
        raise ValueError("kein DATA-Block")
    w, h = struct.unpack_from("<HH", blob, head + 20)
    if blob[head + 26] != 28 or blob[head + 27] != 1 or w > 4096 or h > 4096:
        raise ValueError("unbekanntes Bildformat")
    size = w * h * 4
    raw = blob[start:] if len(blob) - start == size else lz4.block.decompress(blob[start:], uncompressed_size=size)
    out = io.BytesIO()
    Image.frombuffer("RGBA", (w, h), raw, "raw", "BGRA", 0, 1).save(out, "PNG")
    return out.getvalue()


_reading = threading.Lock()  # das CS2-Archiv nur einmal zugleich lesen, das zweite Mal liegt das Ergebnis schon bereit


def one_at_a_time(fn):
    @functools.wraps(fn)
    def run(*args):
        with _reading:
            return fn(*args)
    return run


@one_at_a_time
def radar(map_name: str) -> dict | None:
    """Maße der Karte; legt die Bilder unter data/radar ab. None ohne CS2 oder Karte."""
    if not re.fullmatch(r"[a-z0-9_]+", map_name):
        return None
    folder = DATA / "radar"
    meta = folder / f"{map_name}.json"
    old = json.loads(meta.read_text("utf8")) if meta.exists() else None
    if old and "sites" in old:
        return old
    pak = find_pak()
    if not pak:
        return old
    try:
        import vpk
        files = vpk.open(str(pak))
        info = parse_overview(files[f"resource/overviews/{map_name}.txt"].read().decode("utf8", "replace"))
        folder.mkdir(parents=True, exist_ok=True)
        base = "panorama/images/overheadmaps/"
        (folder / f"{map_name}.png").write_bytes(decode_vtex(files[f"{base}{map_name}_radar_psd.vtex_c"].read()))
        info["lower"] = None
        try:
            (folder / f"{map_name}_lower.png").write_bytes(decode_vtex(files[f"{base}{map_name}_lower_radar_psd.vtex_c"].read()))
            info["lower"] = next((v["max"] for v in info["levels"] if v["name"] == "lower"), None)
        except (KeyError, ValueError):
            pass
    except Exception:  # fehlende Karte oder neues Format: Oberfläche zeigt ein Raster
        return old
    try:
        info["sites"] = bombsites(vpk.open(str(pak.parent / "maps" / f"{map_name}.vpk")), map_name) or info["sites"]
    except Exception:  # neues Dateiformat nach einem CS2-Update: dann reicht die ungefähre Mitte
        pass
    meta.write_text(json.dumps(info), "utf8")
    return info


ICONS = {"incendiary": "incgrenade"} | {n: n for n in (
    "ak47 aug awp bizon c4 cz75a deagle decoy defuser elite famas fiveseven flashbang g3sg1 galilar glock hegrenade hkp2000 inferno knife knife_t m249 m4a1 "
    "m4a1_silencer mac10 mag7 molotov mp5sd mp7 mp9 negev nova p250 p90 revolver sawedoff scar20 sg556 smokegrenade ssg08 taser tec9 ump45 usp_silencer xm1014").split()}


@one_at_a_time
def icons() -> dict[str, str]:
    """Waffensymbole als SVG-Text. Leer ohne CS2, dann zeigt die Oberfläche Namen."""
    cache = DATA / "radar" / "icons.json"
    if cache.exists():
        return json.loads(cache.read_text("utf8"))
    pak = find_pak()
    if not pak:
        return {}
    import vpk
    out = {}
    try:
        files = vpk.open(str(pak))
    except Exception:
        return {}
    for name, file in ICONS.items():
        try:
            blob = files[f"panorama/images/icons/equipment/{file}.vsvg_c"].read()
            out[name] = blob[blob.index(b"<svg"):blob.rindex(b"</svg>") + 6].decode("utf8")
        except (KeyError, ValueError):
            continue
    if out:
        cache.parent.mkdir(parents=True, exist_ok=True)
        cache.write_text(json.dumps(out), "utf8")
    return out

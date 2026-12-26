"""Radarbild und Kartenmaße aus der installierten CS2-Version."""
import io
import json
import re
import struct
from pathlib import Path

from .config import DATA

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
    return {"x": num("pos_x"), "y": num("pos_y"), "scale": num("scale"), "levels": levels}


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


def radar(map_name: str) -> dict | None:
    """Maße der Karte; legt die Bilder unter data/radar ab. None ohne CS2 oder Karte."""
    if not re.fullmatch(r"[a-z0-9_]+", map_name):
        return None
    folder = DATA / "radar"
    meta = folder / f"{map_name}.json"
    if meta.exists():
        return json.loads(meta.read_text("utf8"))
    pak = find_pak()
    if not pak:
        return None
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
        return None
    meta.write_text(json.dumps(info), "utf8")
    return info

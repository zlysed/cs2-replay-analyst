"""Bombenplätze: genaue Flächen aus der installierten Karte."""
import math

from .kv3 import blocks, parse


def outline(points) -> list[list[int]]:
    """Konvexe Hülle in der Draufsicht."""
    pts = sorted({(round(x), round(y)) for x, y in points})
    if len(pts) < 3:
        return [list(p) for p in pts]

    def half(seq):
        out = []
        for p in seq:
            while len(out) > 1 and (out[-1][0] - out[-2][0]) * (p[1] - out[-2][1]) <= (out[-1][1] - out[-2][1]) * (p[0] - out[-2][0]):
                out.pop()
            out.append(p)
        return out[:-1]
    return [list(p) for p in half(pts) + half(pts[::-1])]


def _corners(hull: dict) -> list[tuple]:
    import numpy as np
    raw = hull.get("m_VertexPositions")
    if isinstance(raw, bytes) and raw and len(raw) % 12 == 0:
        return [tuple(p) for p in np.frombuffer(raw, "<f4").reshape(-1, 3).tolist()]
    lo, hi = hull["m_Bounds"]["m_vMinBounds"], hull["m_Bounds"]["m_vMaxBounds"]
    return [(x, y, z) for x in (lo[0], hi[0]) for y in (lo[1], hi[1]) for z in (lo[2], hi[2])]


def bombsites(files, map_name: str) -> list[dict]:
    """A und B mit Umriss, Mitte und Höhe. files: geöffnete Kartendatei."""
    lump = parse(blocks(files[f"maps/{map_name}/entities/default_ents.vents_c"].read())["DATA"])
    found = {}
    for entity in lump["m_entityKeyValues"]:
        v = (entity.get("keyValues3Data") or {}).get("values") or {}
        if v.get("classname") != "func_bomb_target" or not v.get("model"):
            continue
        body = parse(blocks(files[v["model"] + "_c"].read())["PHYS"])
        ox, oy, oz = v.get("origin") or (0, 0, 0)
        yaw, size = math.radians((v.get("angles") or (0, 0, 0))[1]), v.get("scales") or (1, 1, 1)
        c, s = math.cos(yaw), math.sin(yaw)
        site = found.setdefault("B" if str(v.get("bomb_site_designation")) == "1" else "A", {"polys": [], "pts": []})
        for part in body["m_parts"]:
            for h in part["m_rnShape"]["m_hulls"]:
                pts = [(x * size[0], y * size[1], z * size[2]) for x, y, z in _corners(h["m_Hull"])]
                pts = [(ox + x * c - y * s, oy + x * s + y * c, oz + z) for x, y, z in pts]
                site["polys"].append(outline([p[:2] for p in pts]))
                site["pts"] += pts
    out = []
    for name, site in sorted(found.items()):
        if site["pts"]:
            axis = list(zip(*site["pts"]))
            out.append({"name": name, "polys": site["polys"], "z": round(min(axis[2])),
                        "x": round((min(axis[0]) + max(axis[0])) / 2), "y": round((min(axis[1]) + max(axis[1])) / 2)})
    return out

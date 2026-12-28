"""Karte: Bombenplätze, Symbole, Sichtkegel, Ausrüstung und Flugbahnen."""
import base64
from pathlib import Path

import numpy as np
import pytest

from coach.report import flight, gear, replay_round
from coach.sight import FAR, RAYS, Sight
from coach.sites import outline

DEMO = Path(__file__).parent.parent / "testdata" / "test_demo.dem"


def test_outline_drops_inner_points():
    assert sorted(outline([(0, 0), (4, 0), (4, 4), (0, 4), (2, 2), (4, 2)])) == [[0, 0], [0, 4], [4, 0], [4, 4]]


def test_overview_gives_rough_sites_without_map_file():
    from coach.radar import parse_overview
    o = parse_overview('"x"{ "pos_x" "-3230" "pos_y" "1713" "scale" "5.00" "bombA_x" "0.54" "bombA_y" "0.76" }')
    assert [(s["name"], s["x"], s["y"], s["polys"]) for s in o["sites"]] == [("A", -465, -2178, [])]


@pytest.mark.parametrize("name", ["de_mirage", "de_nuke", "de_anubis", "de_inferno"])  # LZ4, mehrere Etagen, verschoben, Zstandard
def test_sites_from_installed_maps(name):
    from coach.radar import find_pak
    from coach.sites import bombsites
    import vpk
    pak = find_pak()
    path = pak and pak.parent / "maps" / f"{name}.vpk"
    if not path or not path.exists():
        pytest.skip("CS2 ist nicht installiert")
    a, b = bombsites(vpk.open(str(path)), name)
    assert (a["name"], b["name"]) == ("A", "B") and all(len(p) >= 3 for s in (a, b) for p in s["polys"])
    if name == "de_mirage":  # hier wurde im Test-Replay wirklich gelegt
        for s, (x, y) in ((a, (-279, -2159)), (b, (-2037, 88))):
            xs, ys = zip(*s["polys"][0])
            assert min(xs) <= x <= max(xs) and min(ys) <= y <= max(ys)


def test_cones_stop_at_walls(make, world):
    m = make()  # Spieler 1 steht im Ursprung und schaut nach +x
    wall = Sight(m, world(lambda a, b: b[0] > 300))
    reach = wall.cones(np.array([0, 10]), 0) / 255 * FAR
    assert reach.shape == (2, RAYS) and abs(reach[0, RAYS // 2] - 300) < 15
    assert np.allclose(reach[0, 0], 300 / np.cos(np.radians(45)), atol=15)
    assert (Sight(m, world()).cones(np.array([0]), 0) > 250).all() and not Sight(m).cones(np.array([0]), 0).any()


def test_dead_players_see_nothing(make, world):
    m = make(health=lambda h: h.__setitem__((slice(5, None), 0), 0))
    assert Sight(m, world()).cones(np.array([0, 9]), 0).any(1).tolist() == [True, False]


def test_gear_lists_everything_and_only_changes(make):
    m = make()
    shape = m.data["health"].shape
    for f in ("inventory", "primary_weapon", "secondary_weapon"):
        m.data[f] = np.full(shape, "", object)
    m.data["has_defuser"] = np.ones(shape, bool)
    m.data["inventory"][:, 0], m.data["primary_weapon"][:, 0], m.data["secondary_weapon"][:, 0] = "knife_t,ak47,glock,flashbang,incendiary,c4", "ak47", "glock"
    m.data["flashbangs"][:, 0], m.data["fire_grenades"][:, 0] = 2, 1
    m.data["flashbangs"][16:, 0], m.data["active_weapon"][16:, 0] = 1, "knife_t"
    got = gear(m, np.arange(0, 40, 8), 0)
    assert got == [[0, ["ak47", "glock", "flashbang", "flashbang", "incendiary", "c4", "defuser"], "ak47"],
                   [2, ["ak47", "glock", "knife_t", "flashbang", "incendiary", "c4", "defuser"], "knife_t"]]


def test_flight_keeps_start_and_end():
    f = flight({"type": "smoke", "thrower_steamid": "1", "thrower_side": "T", "path": [[t, t * 1.0, 0.0, 5.4] for t in range(100, 111)]})
    assert f["t"] == [100, 104, 108, 110] and f["x"][-1] == 110 and f["z"][0] == 5


def test_real_round(world):
    if not DEMO.exists():
        pytest.skip("Test-Replay fehlt")
    from coach.demo import load_match
    m = load_match(DEMO)
    seen = {"kinds": set(), "items": set()}
    for r in m.rounds:
        d = replay_round(m, r, Sight(m, world()) if r["num"] == 1 else None)
        seen["kinds"] |= {n["kind"] for n in d["nades"]}
        for p in d["players"]:
            seen["items"] |= {w for _, has, _ in p["gear"] for w in has}
            for _, has, held in p["gear"]:
                assert held in ("", *has), (held, has)
            assert (p["sight"] is None) == (r["num"] != 1)
            if p["sight"]:
                assert len(base64.b64decode(p["sight"])) == len(d["ticks"]) * RAYS
        for n in d["nades"]:
            assert n["t"] == sorted(n["t"]) and len(n["t"]) == len(n["x"]) == len(n["y"])
    assert seen["kinds"] == {"smoke", "flashbang", "he", "molotov"}
    assert {"ak47", "awp", "c4", "smokegrenade", "flashbang", "hegrenade", "molotov", "incendiary", "defuser"} <= seen["items"]

"""Verdichtet Szenen zu Schwächen und baut den Kontext für KI und Oberfläche."""
import base64
from collections import defaultdict

import numpy as np

from . import advice
from .knowledge import NEEDS_SIGHT, TYPES, place_name
from .lang import T, pick
from .rules import Analysis, meters
from .sight import FAR, FOV, RAYS, Sight

VERSION = 2  # Aufbau von Bericht und Rundendaten; ältere Matches werden beim Öffnen neu ausgewertet


GROUPS = {"Aim": ("Aim", "Movement"), "Stellung": ("Stellung",), "Granaten": ("Granaten",)}


def ratings(a: Analysis, scenes) -> dict:
    """Je Bereich der Anteil der Runden ohne gemessenen Fehler, in Prozent."""
    total = len(a.rounds)
    bad = {g: {s.round for s in scenes if TYPES[s.type]["area"] in areas} for g, areas in GROUPS.items()}
    return {g: round(100 * (total - len(rounds)) / total) if total else None for g, rounds in bad.items()}


def scoreboard(match, reports: dict) -> list[dict]:
    """Alle Spieler mit ihren Werten für die Match-Übersicht."""
    last, out = match.rounds[-1], []
    for n, p in enumerate(match.players):
        st, rep = match.stats.get(p["steamid"], {}), reports[p["steamid"]]
        out.append(p | {"side": match.side(last, n), "won": sum(r["won"] for r in rep["rounds"]),
                        **{k: st.get(k) or 0 for k in ("kills", "deaths", "assists")},
                        **{k: round(float(st.get(k) or 0)) for k in ("adr", "kast", "headshot_pct")},
                        "ratings": rep["ratings"]})
    return out


def weaknesses(scenes, limit=3) -> list[dict]:
    groups = defaultdict(list)
    for s in scenes:
        groups[s.type].append(s)
    ranked = sorted(groups.items(), key=lambda g: -sum(s.severity for s in g[1]) * TYPES[g[0]]["weight"])
    out = []
    for kind, items in ranked[:limit]:
        k = TYPES[kind]
        best = sorted(items, key=lambda s: (-s.severity, s.tick))[:3]
        out.append({"type": kind, "title": k["title"], "area": k["area"], "why": k["why"], "fix": k["fix"], "drill": k["drill"],
                    "count": len(items), "rounds": sorted({s.round for s in items}), "scenes": [s.id for s in best]})
    return out


def situation(match, me: int, rnd: dict, scene) -> dict:
    """Was vor der Szene geschah und wer wo stand, als Grundlage für den KI-Tipp."""
    here, alive = match.pos(scene.tick, me), match.alive(scene.tick)

    def spot(q):
        name, place, dist = match.players[q]["name"], place_name(match.get("place", scene.tick, q)), meters(np.linalg.norm(match.pos(scene.tick, q) - here))
        return T(f"{name} bei {place['de']}, {dist} m entfernt", f"{name} at {place['en']}, {dist} m away")
    return {"ablauf_davor": timeline(match, me, rnd, scene.tick)[-6:],
            "lebende_mitspieler": [spot(q) for q in match.mates(rnd, me) if alive[q]],
            "beteiligte_gegner": [spot(q) for q in match.enemies(rnd, me) if match.players[q]["name"] in scene.others]}


def timeline(match, me: int, rnd: dict, until=None) -> list[dict]:
    """Rundenverlauf in kurzen Zeilen, aus Sicht des Spielers."""
    until = rnd["end"] if until is None else until
    t = lambda tick: f"{int((tick - rnd['live']) / match.tick_rate)}s"
    where = lambda tick, p: place_name(match.data["place"][match.i(tick), p])
    rows = []
    last = None
    for tick in range(rnd["live"], rnd["end"], match.sec(4)):
        if not match.alive(tick)[me]:
            break
        spot = where(tick, me)
        if spot != last:
            rows.append((tick, T(f"DU bist bei {spot['de']}", f"YOU are at {spot['en']}")))
            last = spot
    sid = match.players[me]["steamid"]
    for k in match.events["kills"]:
        if rnd["live"] <= k["tick"] <= rnd["end"]:
            a, v = match.p(k["attacker_steamid"]), match.p(k["victim_steamid"])
            if v is None:
                continue
            name = lambda p, you: "?" if p is None else you if p == me else match.players[p]["name"]
            place, trade = where(k["tick"] - 1, v), " (Trade)" if k.get("is_trade") else ""
            rows.append((k["tick"], T(f"{name(a, 'DU')} tötet {name(v, 'DU')} mit {k['weapon']} bei {place['de']}{trade}",
                                      f"{name(a, 'YOU')} kills {name(v, 'YOU')} with {k['weapon']} at {place['en']}{trade.lower()}")))
    for g in match.events["grenades"]:
        if g["thrower_steamid"] == sid and rnd["live"] <= g["start_tick"] <= rnd["end"]:
            rows.append((g["start_tick"], T(f"DU wirfst {g['type']}", f"YOU throw {g['type']}")))
    for b in match.events["bomb"]:
        if b["event"] in ("finish_plant", "defuse") and rnd["live"] <= b["tick"] <= rnd["end"]:
            rows.append((b["tick"], T("Bombe gelegt", "Bomb planted") if b["event"] == "finish_plant" else T("Bombe entschärft", "Bomb defused")))
    return [{k: f"{t(tick)}: {v}" for k, v in text.items()} for tick, text in sorted(rows, key=lambda r: r[0]) if tick <= until]


def build_report(match, steamid: str, checker=None) -> dict:
    a = Analysis(match, steamid, checker)
    scenes = a.run()
    st = match.stats.get(str(steamid), {})
    by_num = {r["num"]: r for r in a.rounds}
    rounds = []
    for r in a.rounds:
        mine = match.side(r, a.me)
        inside = lambda e: r["live"] <= e["tick"] <= r["end"]
        hits = [h for h in match.events["damages"] if inside(h) and h["attacker_steamid"] == a.sid and h["victim_side"] not in ("", mine)]
        kills = [k for k in match.events["kills"] if inside(k) and k["attacker_steamid"] == a.sid and k["victim_side"] not in ("", mine)]
        rounds.append({"damage": sum(min(h.get("dmg_health") or 0, h.get("health_pre") or 100) for h in hits), "kills": len(kills),
                       "died": (r["num"], a.me) in a.deaths,
                       "num": r["num"], "side": mine, "won": r["winner"] == mine, "equipment": int(match.get("equipment_value", r["live"], a.me)),
                       "timeline": timeline(match, a.me, r)})
    return {
        "v": VERSION,
        "player": match.players[a.me], "map": match.map_name,
        "mates": [match.players[q]["name"] for q in match.mates(a.rounds[-1], a.me)] if a.rounds else [],
        "foes": [match.players[q]["name"] for q in match.enemies(a.rounds[-1], a.me)] if a.rounds else [],
        "stats": {k: (round(float(st[k]), 1) if isinstance(st.get(k), float) else st.get(k)) for k in ("kills", "deaths", "assists", "adr", "kast", "headshot_pct")},
        "metrics": a.metrics, "ratings": ratings(a, scenes), "scenes": [s.dict() | {"context": situation(match, a.me, by_num[s.round], s)} for s in scenes], "weaknesses": weaknesses(scenes), "rounds": rounds,
        "unchecked": [] if a.sight.known else [TYPES[t]["title"] for t in NEEDS_SIGHT],
        "ai": {"used": False, "note": ""},
    }


def localize(raw: dict, lang: str) -> dict:
    """Bericht in einer Sprache, mit den Tipps des Coachs. KI-Texte nur, wenn sie in dieser Sprache geschrieben wurden."""
    rep, ai = pick({k: v for k, v in raw.items() if k != "ai"}, lang), raw["ai"]
    advice.apply(rep, lang)
    rep["ai"] = {"used": False, "note": pick(ai["note"], lang)}
    if ai["used"] and ai["lang"] == lang:
        rep["ai"] = {"used": True, "model": ai["model"], "note": ai["note"]}
        rep["tips"] |= ai["tips"]
        rep["summary"] = ai["summary"]
        for w in rep["weaknesses"]:
            w |= ai["weak"].get(w["type"], {})
    return rep


SPARE = {"smoke_grenades": "smokegrenade", "he_grenades": "hegrenade"}


def loadout(match, i: int, p: int) -> list:
    """[alles, was der Spieler trägt, Gegenstand in der Hand]. Messer nur, wenn er es hält."""
    d = match.data
    has = d["inventory"][i, p].split(",") if d["inventory"][i, p] else []
    guns = [w for w in (d["primary_weapon"][i, p], d["secondary_weapon"][i, p]) if w]
    fire = next((w for w in has if w in ("molotov", "incendiary")), "molotov")
    nades = ["flashbang"] * int(d["flashbangs"][i, p]) + [fire] * int(d["fire_grenades"][i, p])
    for field, name in SPARE.items():
        nades += [name] * int(d[field][i, p])
    rest = [w for w in ("taser", "decoy", "c4") if w in has] + (["defuser"] if d["has_defuser"][i, p] else [])
    held = d["active_weapon"][i, p] or ""
    if "knife" in held or held == "bayonet":
        held = "knife_t" if held == "knife_t" else "knife"
        guns.append(held)
    items = guns + nades + rest
    return [items, held if held in items else ""]  # direkt nach dem Wurf meldet das Replay die Granate noch als gehalten


def gear(match, idx, p: int) -> list:
    """Ausrüstung im Verlauf: [Bild, Gegenstände, in der Hand], nur bei Änderungen."""
    out, last = [], None
    for n, i in enumerate(idx):
        now = loadout(match, i, p) if match.data["health"][i, p] > 0 else [[], ""]
        if now != last:
            out.append([n, *now])
            last = now
    return out


def flight(g: dict, step=4) -> dict:
    """Flugbahn einer Granate vom Wurf bis zum Aufgehen."""
    path = g["path"]
    keep = path[::step] + ([path[-1]] if (len(path) - 1) % step else [])
    t, x, y, z = zip(*keep)
    whole = lambda v: [round(n) for n in v]
    return {"kind": g["type"], "p": g["thrower_steamid"], "side": g["thrower_side"], "t": whole(t), "x": whole(x), "y": whole(y), "z": whole(z)}


def replay_round(match, rnd: dict, sight: Sight | None = None, every=8) -> dict:
    """Positionen mit 8 Bildern/s, Sichtkegel, Ausrüstung und Ereignisse für die 2D-Karte."""
    sight = sight or Sight(match)
    idx = np.arange(match.i(rnd["live"]), match.i(rnd["end"] + match.sec(2)) + 1, every)
    d = match.data
    whole = lambda a: np.nan_to_num(a).round().astype(int).tolist()
    inside = lambda t: rnd["live"] <= t <= rnd["end"]
    return {
        "num": rnd["num"], "live": rnd["live"], "end": rnd["end"], "rate": match.tick_rate, "winner": rnd["winner"],
        "ticks": match.ticks[idx].tolist(), "cone": {"rays": RAYS, "fov": FOV, "far": FAR},
        "players": [{"steamid": p["steamid"], "name": p["name"], "side": match.side(rnd, n),
                     "x": whole(d["x"][idx, n]), "y": whole(d["y"][idx, n]), "z": whole(d["z"][idx, n]),
                     "yaw": whole(d["yaw"][idx, n]), "hp": d["health"][idx, n].tolist(), "gear": gear(match, idx, n),
                     "sight": base64.b64encode(sight.cones(idx, n).tobytes()).decode() if sight.known else None} for n, p in enumerate(match.players)],
        "kills": [{"tick": k["tick"], "a": k["attacker_steamid"], "v": k["victim_steamid"], "weapon": k["weapon"], "hs": k["headshot"]}
                  for k in match.events["kills"] if inside(k["tick"])],
        "areas": [{"kind": kind, "from": s["start_tick"], "to": s["end_tick"], "x": s["x"], "y": s["y"], "z": s["z"], "side": s.get("thrower_side")}
                  for kind in ("smokes", "fires") for s in match.events[kind] if s["x"] is not None and inside(s["start_tick"])],
        "flashes": [{"tick": g["end_tick"], "x": g["x"], "y": g["y"], "z": g["z"]} for g in match.events["grenades"]
                    if g["type"] == "flashbang" and inside(g["end_tick"])],
        "nades": [flight(g) for g in match.events["grenades"] if len(g["path"]) > 1 and inside(g["start_tick"])],
        "shots": [{"tick": s["tick"], "p": s["steamid"]} for s in match.events["shots"]
                  if inside(s["tick"]) and "knife" not in s["weapon"] and "grenade" not in s["weapon"] and s["weapon"] not in ("molotov", "flashbang")],
    }

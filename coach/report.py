"""Verdichtet Szenen zu Schwächen und baut den Kontext für KI und Oberfläche."""
from collections import defaultdict

import numpy as np

from . import advice
from .knowledge import NEEDS_SIGHT, TYPES, place_name
from .rules import Analysis, meters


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
    spot = lambda q: f"{match.players[q]['name']} bei {place_name(match.get('place', scene.tick, q))}, {meters(np.linalg.norm(match.pos(scene.tick, q) - here))} m entfernt"
    return {"ablauf_davor": timeline(match, me, rnd, scene.tick)[-6:],
            "lebende_mitspieler": [spot(q) for q in match.mates(rnd, me) if alive[q]],
            "beteiligte_gegner": [spot(q) for q in match.enemies(rnd, me) if match.players[q]["name"] in scene.others]}


def timeline(match, me: int, rnd: dict, until=None) -> list[str]:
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
            rows.append((tick, f"DU bist bei {spot}"))
            last = spot
    sid = match.players[me]["steamid"]
    for k in match.events["kills"]:
        if rnd["live"] <= k["tick"] <= rnd["end"]:
            a, v = match.p(k["attacker_steamid"]), match.p(k["victim_steamid"])
            if v is None:
                continue
            name = lambda p: "?" if p is None else "DU" if p == me else match.players[p]["name"]
            rows.append((k["tick"], f"{name(a)} tötet {name(v)} mit {k['weapon']} bei {where(k['tick'] - 1, v)}" + (" (Trade)" if k.get("is_trade") else "")))
    for g in match.events["grenades"]:
        if g["thrower_steamid"] == sid and rnd["live"] <= g["start_tick"] <= rnd["end"]:
            rows.append((g["start_tick"], f"DU wirfst {g['type']}"))
    for b in match.events["bomb"]:
        if b["event"] in ("finish_plant", "defuse") and rnd["live"] <= b["tick"] <= rnd["end"]:
            rows.append((b["tick"], "Bombe gelegt" if b["event"] == "finish_plant" else "Bombe entschärft"))
    return [f"{t(tick)}: {text}" for tick, text in sorted(rows, key=lambda r: r[0]) if tick <= until]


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
    report = {
        "player": match.players[a.me], "map": match.map_name,
        "mates": [match.players[q]["name"] for q in match.mates(a.rounds[-1], a.me)] if a.rounds else [],
        "foes": [match.players[q]["name"] for q in match.enemies(a.rounds[-1], a.me)] if a.rounds else [],
        "stats": {k: (round(float(st[k]), 1) if isinstance(st.get(k), float) else st.get(k)) for k in ("kills", "deaths", "assists", "adr", "kast", "headshot_pct")},
        "metrics": a.metrics, "ratings": ratings(a, scenes), "scenes": [s.dict() | {"context": situation(match, a.me, by_num[s.round], s)} for s in scenes], "weaknesses": weaknesses(scenes), "rounds": rounds,
        "unchecked": [] if a.sight.known else [TYPES[t]["title"] for t in NEEDS_SIGHT],
        "tips": {}, "summary": None, "ai": {"used": False, "note": ""},
    }
    advice.apply(report)
    return report


def replay_round(match, rnd: dict, every=8) -> dict:
    """Positionen mit 8 Bildern/s plus Ereignisse für die 2D-Karte."""
    idx = np.arange(match.i(rnd["live"]), match.i(rnd["end"] + match.sec(2)) + 1, every)
    d = match.data
    whole = lambda a: np.nan_to_num(a).round().astype(int).tolist()
    inside = lambda t: rnd["live"] <= t <= rnd["end"]
    return {
        "num": rnd["num"], "live": rnd["live"], "end": rnd["end"], "rate": match.tick_rate, "winner": rnd["winner"],
        "ticks": match.ticks[idx].tolist(),
        "players": [{"steamid": p["steamid"], "name": p["name"], "side": match.side(rnd, n),
                     "x": whole(d["x"][idx, n]), "y": whole(d["y"][idx, n]), "z": whole(d["z"][idx, n]),
                     "yaw": whole(d["yaw"][idx, n]), "hp": d["health"][idx, n].tolist()} for n, p in enumerate(match.players)],
        "kills": [{"tick": k["tick"], "a": k["attacker_steamid"], "v": k["victim_steamid"], "weapon": k["weapon"], "hs": k["headshot"]}
                  for k in match.events["kills"] if inside(k["tick"])],
        "areas": [{"kind": kind, "from": s["start_tick"], "to": s["end_tick"], "x": s["x"], "y": s["y"], "z": s["z"]}
                  for kind in ("smokes", "fires") for s in match.events[kind] if s["x"] is not None and inside(s["start_tick"])],
        "flashes": [{"tick": g["end_tick"], "x": g["x"], "y": g["y"], "z": g["z"]} for g in match.events["grenades"]
                    if g["type"] == "flashbang" and inside(g["end_tick"])],
        "shots": [{"tick": s["tick"], "p": s["steamid"]} for s in match.events["shots"]
                  if inside(s["tick"]) and "knife" not in s["weapon"] and "grenade" not in s["weapon"] and s["weapon"] not in ("molotov", "flashbang")],
    }

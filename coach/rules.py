"""Messbare Fehlerregeln. Jede Szene hat Runde, Tick und Fakten als Beleg."""
from dataclasses import asdict, dataclass, field

import numpy as np

from .knowledge import place_name
from .lang import T
from .sight import Sight, angle_between, view_vector

METER = 0.01905
STEP = 4  # Raster der Sichtprüfung in Ticks
ACCURATE = 0.34
MAX_SPEED = {
    "ak47": 215, "m4a1": 225, "m4a1_silencer": 225, "awp": 200, "ssg08": 230, "famas": 220, "galilar": 215,
    "aug": 220, "sg556": 210, "scar20": 215, "g3sg1": 215, "deagle": 230, "revolver": 220, "usp_silencer": 240,
    "hkp2000": 240, "glock": 240, "p250": 240, "fiveseven": 240, "tec9": 240, "cz75a": 240, "elite": 240,
}
SCOPED_SPEED = {"awp": 100, "scar20": 120, "g3sg1": 120, "aug": 150, "sg556": 150}
NADES = {"flashbangs": "Flash", "smoke_grenades": "Smoke", "he_grenades": "HE", "fire_grenades": "Molotov"}
NADE_WEAPONS = {"hegrenade", "molotov", "incgrenade", "inferno", "flashbang", "smokegrenade", "decoy", "planted_c4", "world"}


@dataclass
class Scene:
    type: str
    round: int
    tick: int
    severity: int
    text: dict
    facts: dict
    others: list[str] = field(default_factory=list)
    id: str = ""

    def dict(self) -> dict:
        return asdict(self)


def meters(units: float) -> int:
    return int(round(units * METER))


class Analysis:
    def __init__(self, match, steamid: str, checker=None):
        self.m, self.me = match, match.p(steamid)
        if self.me is None:
            raise ValueError("Spieler nicht im Replay")
        self.sid = str(steamid)
        self.sight = Sight(match, checker)
        self.names = [p["name"] for p in match.players]
        self.metrics: dict = {}
        ev = match.events
        self.deaths = {}
        for k in ev["kills"]:
            r = match.round_at(k["tick"])
            if r and match.p(k["victim_steamid"]) is not None:
                self.deaths.setdefault((r["num"], match.p(k["victim_steamid"])), k)
        self.contacts = sorted(
            (h for h in ev["damages"] if self._enemy_hit(h) and self.sid in (h["attacker_steamid"], h["victim_steamid"])),
            key=lambda h: h["tick"])
        self.rounds = [r for r in match.rounds if match.side(r, self.me)]
        self.grid = {r["num"]: self._grid(r) for r in self.rounds}

    # --- Hilfen -----------------------------------------------------------
    def _enemy_hit(self, h) -> bool:
        return bool(h["attacker_side"] and h["victim_side"] and h["attacker_side"] != h["victim_side"]
                    and h["weapon"] not in NADE_WEAPONS)

    def _grid(self, r):
        idx = np.arange(self.m.i(r["live"]), self.m.i(r["end"]) + 1, STEP)
        foes = self.m.enemies(r, self.me)
        return idx, foes, self.sight.matrix(idx, self.me, foes)

    def my_death(self, r) -> dict | None:
        k = self.deaths.get((r["num"], self.me))
        return k if k and k["attacker_side"] and k["attacker_side"] != k["victim_side"] else None

    def lost_to(self, r, tick, seconds, foe=None) -> bool:
        k = self.my_death(r)
        return bool(k and tick <= k["tick"] <= tick + self.m.sec(seconds)
                    and (foe is None or self.m.p(k["attacker_steamid"]) == foe))

    def to_enemy(self, tick, foe):
        """Blickfehler zum Kopf: gesamt, vertikal (+ = zu tief), Abstand."""
        i, d = self.m.i(tick), self.m.data
        v = self.sight.eye(i, foe) - self.sight.eye(i, self.me)
        flat = np.hypot(v[0], v[1])
        total = float(angle_between(view_vector(d["yaw"][i, self.me], d["pitch"][i, self.me]), v))
        need = -np.degrees(np.arctan2(v[2], flat))
        return total, float(d["pitch"][i, self.me] - need), float(np.linalg.norm(v))

    def scene(self, kind, r, tick, severity, text, facts, foes=()) -> Scene:
        m, i = self.m, self.m.i(tick)
        alive = m.alive(tick)
        mates = sum(bool(alive[q]) for q in m.mates(r, self.me))
        enemies = sum(bool(alive[q]) for q in m.enemies(r, self.me))
        base = {
            "Seite": m.side(r, self.me), "Ort": place_name(m.data["place"][i, self.me]),
            "Sekunden seit Rundenstart": int((tick - r["live"]) / m.tick_rate),
            "Lage": T(f"{mates + 1} gegen {enemies}", f"{mates + 1} v {enemies}"), "Leben": int(m.data["health"][i, self.me]),
            "Waffe": m.data["active_weapon"][i, self.me] or "?",
        }
        return Scene(kind, r["num"], int(tick), severity, text, base | facts, [self.names[q] for q in foes])

    # --- Regeln -----------------------------------------------------------
    def moving_shot(self):
        m, out, last, total, clean = self.m, [], -10**9, 0, 0
        for s in (s for s in m.events["shots"] if s["steamid"] == self.sid):
            first, last = s["tick"] - last > m.sec(0.35), s["tick"]
            r = m.round_at(s["tick"])
            top = MAX_SPEED.get(s["weapon"])
            if not (first and r and top and m.side(r, self.me)):
                continue
            if s.get("scoped"):
                top = SCOPED_SPEED.get(s["weapon"], top)
            foe = self._target(r, s["tick"])
            if foe is None:
                continue
            i = m.i(s["tick"])
            speed = float(m.speed[min(i + 1, len(m.ticks) - 1), self.me])
            share, air = speed / top, bool(m.data["is_jumping"][i, self.me])
            total += 1
            if share <= ACCURATE * 1.15 and not air:
                clean += 1
                continue
            hit = any(h["attacker_steamid"] == self.sid and 0 <= h["tick"] - s["tick"] <= m.sec(0.15) for h in self.contacts)
            if hit:
                continue
            died = self.lost_to(r, s["tick"], 2.0)
            pct = int(round(share * 100))
            text = T(f"Erster Schuss mit {pct} % Lauftempo" + (" im Sprung" if air else "") + ", daneben" + (" und das Duell verloren." if died else "."),
                     f"First shot at {pct}% running speed" + (" in mid-air" if air else "") + ", missed" + (" and lost the duel." if died else "."))
            out.append(self.scene("moving_shot", r, s["tick"], 3 if died else 2, text,
                                  {"Tempo beim Schuss in Prozent": pct, "Sauber unter Prozent": 34, "Im Sprung": "ja" if air else "nein",
                                   "Abstand in Metern": meters(self.to_enemy(s["tick"], foe)[2]), "Duell verloren": "ja" if died else "nein"}, [foe]))
        self.metrics["Saubere erste Schüsse"] = {"wert": round(100 * clean / total) if total else None, "einheit": "%", "basis": T(f"{total} Duell-Schüsse", f"{total} duel shots")}
        return out

    def _target(self, r, tick):
        """Gegner, auf den gerade gezielt wird (sonst war es Prefire oder Spam)."""
        i, best = self.m.i(tick), None
        foes = [q for q in self.m.enemies(r, self.me) if self.m.data["health"][i, q] > 0]
        vis = self.sight.matrix(np.array([i]), self.me, foes)[0] if foes else []
        for c, q in enumerate(foes):
            if self.sight.known and not vis[c]:
                continue
            total, _, dist = self.to_enemy(tick, q)
            if dist > 250 and total < (12 if self.sight.known else 6) and (best is None or total < best[0]):
                best = (total, q)
        return best[1] if best else None

    def crosshair(self):
        m, out, verts, totals = self.m, [], [], []
        gap = max(1, m.sec(0.75) // STEP)
        for r in self.rounds:
            idx, foes, vis = self.grid[r["num"]]
            for c, q in enumerate(foes):
                v = vis[:, c]
                for n in np.flatnonzero(v[1:] & ~v[:-1]) + 1:
                    if v[max(0, n - gap):n].any():
                        continue
                    fine = np.arange(idx[n - 1], idx[n] + 1)
                    tick = int(m.ticks[fine[np.argmax(self.sight.matrix(fine, self.me, [q])[:, 0])]])
                    fight = [h for h in self.contacts if tick <= h["tick"] <= tick + m.sec(2.5)
                             and m.p(h["attacker_steamid"]) in (q, self.me) and m.p(h["victim_steamid"]) in (q, self.me)]
                    if not fight:
                        continue
                    total, vert, dist = self.to_enemy(tick, q)
                    if total > 45 or dist < 300:
                        continue
                    verts.append(abs(vert))
                    totals.append(total)
                    cm = int(round(np.tan(np.radians(abs(vert))) * dist * METER * 100))
                    high = abs(vert) > 3 and cm > 60
                    hurt = [h for h in fight if h["victim_steamid"] == self.sid]
                    died = self.lost_to(r, tick, 2.5, q)
                    won = any(k["attacker_steamid"] == self.sid and m.p(k["victim_steamid"]) == q
                              and tick <= k["tick"] <= tick + m.sec(2.5) for k in m.events["kills"])
                    if not (high or total > 20) or not hurt or (won and not died):
                        continue
                    low, name, deg = vert > 0, self.names[q], int(round(total))
                    text = T(f"{name} taucht auf, dein Fadenkreuz ist " + (f"{cm} cm zu {'tief' if low else 'hoch'}" if high else f"{deg}° neben dem Gegner") + (". Du stirbst." if died else "."),
                             f"{name} appears, your crosshair is " + (f"{cm} cm too {'low' if low else 'high'}" if high else f"{deg}° off the enemy") + (". You die." if died else "."))
                    out.append(self.scene("crosshair", r, tick, 3 if died else 2, text,
                                          {"Fadenkreuz-Fehler in Grad": deg, "Höhenfehler in cm": cm, "Höhe entscheidend": "ja" if high else "nein",
                                           "Höhe": T("zu tief", "too low") if low else T("zu hoch", "too high"), "Abstand in Metern": meters(dist),
                                           "Duell verloren": "ja" if died else "nein"}, [q]))
        if self.sight.known:
            self.metrics["Fadenkreuz-Abstand beim Kontakt"] = {"wert": round(float(np.median(totals)), 1) if totals else None, "einheit": "°", "basis": T(f"{len(totals)} Duelle, Median", f"{len(totals)} duels, median")}
            self.metrics["Höhenfehler beim Kontakt"] = {"wert": round(float(np.median(verts)), 1) if verts else None, "einheit": "°", "basis": T(f"{len(verts)} Duelle, Median", f"{len(verts)} duels, median")}
        return out

    def isolated(self):
        m, out, dists, traded, n = self.m, [], [], 0, 0
        for r in self.rounds:
            k = self.my_death(r)
            if not k:
                continue
            n += 1
            traded += bool(k["victim_traded"])
            alive = m.alive(k["tick"])
            here = m.pos(k["tick"] - 1, self.me)
            mates = [(float(np.linalg.norm(m.pos(k["tick"], q) - here)), q) for q in m.mates(r, self.me) if alive[q]]
            if not mates:
                continue
            d, q = min(mates)
            dists.append(d)
            if k["victim_traded"] or d <= 800:
                continue
            opening = min(x["tick"] for (num, _), x in self.deaths.items() if num == r["num"]) == k["tick"]
            text = T(f"Allein gestorben, nächster Mitspieler {meters(d)} m entfernt, kein Trade." + (" Es war der erste Tod der Runde." if opening else ""),
                     f"Died alone, nearest teammate {meters(d)} m away, no trade." + (" It was the first death of the round." if opening else ""))
            out.append(self.scene("isolated", r, k["tick"] - 1, 3 if opening else 2, text,
                                  {"Nächster Mitspieler in Metern": meters(d), "Mitspieler": self.names[q],
                                   "Erster Tod der Runde": "ja" if opening else "nein"}, [m.p(k["attacker_steamid"])]))
        self.metrics["Getradete Tode"] = {"wert": round(100 * traded / n) if n else None, "einheit": "%", "basis": T(f"{n} Tode", f"{n} deaths")}
        self.metrics["Abstand zum nächsten Mitspieler beim Tod"] = {"wert": meters(np.median(dists)) if dists else None, "einheit": "m", "basis": T("Median", "Median")}
        return out

    def multi_angle(self):
        m, out = self.m, []
        for r in self.rounds:
            k = self.my_death(r)
            if not k:
                continue
            t, killer = k["tick"], m.p(k["attacker_steamid"])
            i = m.i(t - m.sec(0.25))
            eye = self.sight.eye(i, self.me)
            foes = m.enemies(r, self.me)
            window = np.arange(m.i(t - m.sec(0.5)), m.i(t))
            seen = self.sight.matrix(window, self.me, foes).any(0) if len(window) else np.zeros(len(foes), bool)
            open_foes = [q for q, s in zip(foes, seen) if s or q == killer]
            dirs = [(self.sight.eye(i, q) - eye) * [1, 1, 0] for q in open_foes]
            spread = max((float(angle_between(a, b)) for a in dirs for b in dirs), default=0.0)
            look = view_vector(m.data["yaw"][i, self.me], 0.0)
            off = float(angle_between(look, (self.sight.eye(i, killer) - eye) * [1, 1, 0])) if killer is not None else 0.0
            if len(open_foes) >= 2 and spread >= 60:
                text = T(f"{len(open_foes)} Gegner sahen dich gleichzeitig, {int(spread)}° auseinander.", f"{len(open_foes)} enemies saw you at once, {int(spread)}° apart.")
            elif off >= 75:
                text = T(f"{self.names[killer]} erwischt dich {'von hinten' if off >= 130 else 'von der Seite'}, {int(off)}° neben deiner Blickrichtung.",
                         f"{self.names[killer]} catches you from {'behind' if off >= 130 else 'the side'}, {int(off)}° off your line of sight.")
                open_foes = [killer]
            else:
                continue
            out.append(self.scene("multi_angle", r, t - 1, 3 if max(spread, off) >= 110 else 2, text,
                                  {"Gegner mit Sicht auf dich": len(open_foes), "Winkel zwischen ihnen in Grad": int(spread) if len(open_foes) > 1 else 0,
                                   "Killer neben Blickrichtung in Grad": int(off)}, open_foes))
        return out

    def _before_death(self):
        """(Runde, Tod, letzter eigener Kontakt vor der Pause) je Tod."""
        m = self.m
        for r in self.rounds:
            k = self.my_death(r)
            if k:
                yield r, k, [h for h in self.contacts if r["live"] <= h["tick"] < k["tick"] - m.sec(1.0)]

    def repeek(self):
        m, out, self._repeeked = self.m, [], set()
        if not self.sight.known:
            return out
        for r, k, prior in self._before_death():
            prior = [h for h in prior if h["tick"] >= k["tick"] - m.sec(7)]
            if not prior:
                continue
            h = prior[-1]
            window = np.arange(m.i(h["tick"]), m.i(k["tick"]), 2)
            seen = self.sight.matrix(window, self.me, m.enemies(r, self.me)).any(1)
            run = best = 0
            for s in seen:
                run = 0 if s else run + 1
                best = max(best, run)
            moved = float(np.linalg.norm(m.pos(k["tick"] - 1, self.me) - m.pos(h["tick"], self.me)))
            if best * 2 < m.sec(0.5) or moved > 150 or not seen[-max(1, m.sec(0.5) // 2):].any():
                continue
            killed = [x for x in m.events["kills"] if x["attacker_steamid"] == self.sid and abs(x["tick"] - h["tick"]) <= m.sec(1)]
            hp, secs = int(m.get("health", k["tick"] - 1, self.me)), (k["tick"] - h["tick"]) / m.tick_rate
            victim = killed[0]["victim_name"] if killed else ""
            what = (T(f"dem Kill an {victim}", f"the kill on {victim}") if killed else T("deinem Treffer", "your hit") if h["attacker_steamid"] == self.sid
                    else T("dem ersten Treffer auf dich", "the first hit on you"))
            self._repeeked.add(r["num"])
            out.append(self.scene("repeek", r, k["tick"] - 1, 3 if killed or hp < 50 else 2,
                                  T(f"{secs:.0f} s nach {what['de']} von derselben Stelle nochmal gepeekt und gestorben.", f"Peeked again from the same spot {secs:.0f} s after {what['en']} and died."),
                                  {"Sekunden nach erstem Kontakt": int(round(secs)), "Vorher": what, "Abstand zur ersten Stelle in Metern": meters(moved)},
                                  [m.p(k["attacker_steamid"])]))
        return out

    def static(self):
        m, out = self.m, []
        for r, k, prior in self._before_death():
            if r["num"] in getattr(self, "_repeeked", set()):
                continue
            shots = [s for s in m.events["shots"] if s["steamid"] == self.sid and s["weapon"] in MAX_SPEED
                     and r["live"] <= s["tick"] < k["tick"] - m.sec(5)]
            marks = [x["tick"] for x in prior if x["tick"] < k["tick"] - m.sec(5)] + [s["tick"] for s in shots]
            if not marks:
                continue
            t0 = max(marks)
            a, b = m.i(t0), m.i(k["tick"] - 1)
            xy = np.stack([m.data["x"][a:b, self.me], m.data["y"][a:b, self.me]], 1)
            if not len(xy) or np.nanmax(np.linalg.norm(xy - xy[0], axis=1)) > 120:
                continue
            secs = int((k["tick"] - t0) / m.tick_rate)
            out.append(self.scene("static", r, k["tick"] - 1, 2, T(f"Nach deinen Schüssen {secs} s an derselben Stelle geblieben und dort gestorben.", f"Stayed in the same spot for {secs} s after your shots and died there."),
                                  {"Sekunden am selben Platz": secs}, [m.p(k["attacker_steamid"])]))
        return out

    def bad_flash(self):
        m, out, thrown, good = self.m, [], 0, 0
        for g in m.events["grenades"]:
            if g["type"] != "flashbang" or g["thrower_steamid"] != self.sid:
                continue
            r = m.round_at(g["end_tick"])
            if not r or not m.side(r, self.me):
                continue
            thrown += 1
            hits = [b for b in m.events["blinds"] if b["attacker_steamid"] == self.sid and abs(b["tick"] - g["end_tick"]) <= 16]
            foes = [b for b in hits if b["victim_side"] != b["attacker_side"]]
            team = [b for b in hits if b["victim_side"] == b["attacker_side"] and b["duration"] >= 1.5]
            best = max((b["duration"] for b in foes), default=0.0)
            good += best >= 0.8
            if best >= 0.8 and not team:
                continue
            if best >= 0.8 and max(b["duration"] for b in team) < best:
                continue
            names = lambda you: [you if b["victim_steamid"] == self.sid else b["victim_name"] for b in team]
            text = (T("Flash blendet " + " und ".join(names("dich selbst")) + (", aber keinen Gegner." if best < 0.8 else " länger als den Gegner."),
                      "Flash blinds " + " and ".join(names("yourself")) + (" but no enemy." if best < 0.8 else " longer than the enemy.")) if team
                    else T("Flash blendet keinen Gegner.", "Flash blinds no enemy."))
            out.append(self.scene("bad_flash", r, g["end_tick"], 3 if team else 1, text,
                                  {"Längste Gegner-Blendung in Sekunden": round(best, 1), "Geblendete Mitspieler": T(", ".join(names("dich selbst")) or "keine", ", ".join(names("yourself")) or "none")}))
        self.metrics["Wirksame Flashes"] = {"wert": round(100 * good / thrown) if thrown else None, "einheit": "%", "basis": T(f"{thrown} geworfen", f"{thrown} thrown")}
        return out

    def unused_util(self):
        m, out, left = self.m, [], []
        for r in self.rounds:
            k = self.my_death(r)
            if not k:
                continue
            i = m.i(k["tick"] - 2)
            have = {label: int(m.data[f][i, self.me]) for f, label in NADES.items() if m.data[f][i, self.me] > 0}
            n = sum(have.values())
            left.append(n)
            if n < 2 or k["tick"] - r["live"] < m.sec(25):
                continue
            items = ", ".join(f"{c}x {x}" for x, c in have.items())
            out.append(self.scene("unused_util", r, k["tick"] - 1, 2 if n >= 3 else 1, T(f"Gestorben mit {n} ungenutzten Granaten ({items}).", f"Died with {n} unused grenades ({items})."),
                                  {"Übrige Granaten": n, "Welche": items}))
        self.metrics["Granaten übrig beim Tod"] = {"wert": round(float(np.mean(left)), 1) if left else None, "einheit": "", "basis": T(f"Schnitt über {len(left)} Tode", f"average over {len(left)} deaths")}
        return out

    def run(self) -> list[Scene]:
        scenes = []
        for rule in (self.moving_shot, self.crosshair, self.isolated, self.multi_angle, self.repeek, self.static, self.bad_flash, self.unused_util):
            scenes += rule()
        scenes.sort(key=lambda s: (s.tick, s.type))
        for n, s in enumerate(scenes, 1):
            s.id = f"S{n}"
        return scenes

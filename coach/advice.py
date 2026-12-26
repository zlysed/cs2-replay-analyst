"""Eingebauter Coach: leitet Tipps, Muster und Antworten ohne KI aus den Messwerten ab."""
import re
from collections import Counter

from .knowledge import TYPES

WEAPONS = {"ak47": "AK-47", "m4a1": "M4A4", "m4a1_silencer": "M4A1-S", "awp": "AWP", "ssg08": "Scout", "deagle": "Deagle", "usp_silencer": "USP-S",
           "hkp2000": "P2000", "glock": "Glock", "famas": "FAMAS", "galilar": "Galil", "p250": "P250", "fiveseven": "Five-SeveN", "tec9": "Tec-9",
           "cz75a": "CZ75", "elite": "Dual Berettas", "revolver": "Revolver", "aug": "AUG", "sg556": "SG 553", "scar20": "SCAR-20", "g3sg1": "G3SG1"}
PISTOLS = {"deagle", "usp_silencer", "hkp2000", "glock", "p250", "fiveseven", "tec9", "cz75a", "elite", "revolver"}
USE = {"Flash": "die Flash direkt vor dem Peek", "Smoke": "die Smoke auf den zweiten offenen Winkel", "HE": "die HE auf eine vermutete Gegnerposition",
       "Molotov": "den Molotow in eine ungeprüfte Ecke"}


def balance(scene) -> tuple[int, int]:
    mine, foes = re.findall(r"\d+", scene["facts"]["Lage"])
    return int(mine), int(foes)


def _numbers_game(scene) -> str:
    """Was die Überzahl oder Unterzahl in dieser Szene bedeutet."""
    mine, foes = balance(scene)
    lage = scene["facts"]["Lage"]
    if mine == 1:
        return f"Allein im {lage} zählt jedes Einzelduell: Hol dir die Gegner nacheinander, nie zwei zugleich."
    if mine > foes:
        return f"Bei {lage} wart ihr vorne. Dann muss der Gegner kommen, nicht du."
    if foes - mine >= 3:
        return f"Bei {lage} ist die Runde kaum noch zu holen. Eine gute Waffe zu retten bringt hier mehr als das Duell."
    if mine < foes:
        return f"Bei {lage} ist ein Einzelduell zu teuer. Ihr braucht den Trade, also bleibt zu zweit."
    return ""


def moving_shot(s):
    f = s["facts"]
    gun, pct, dist = f["Waffe"], f["Tempo beim Schuss in Prozent"], f["Abstand in Metern"]
    name = WEAPONS.get(gun, gun)
    if f["Im Sprung"] == "ja":
        return f"Im Sprung trifft die {name} fast nur durch Glück. Lande erst, stopp mit der Gegentaste und schieß dann."
    if gun in ("awp", "ssg08", "scar20", "g3sg1"):
        first = f"Mit der {name} zählt nur der stehende Schuss: Gegentaste, kurz stehen, dann abdrücken."
    elif pct >= 75:
        first = f"Du bist noch voll gelaufen ({pct} %). Tippe vor dem Schuss die Gegentaste an, dann stehst du sofort."
    else:
        first = f"Der Schuss kam zu früh, du warst noch nicht zum Stehen gekommen ({pct} %). Gegentaste, ganz kurz warten, dann feuern."
    if dist >= 25:
        return first + f" Auf {dist} m reichen kurze, einzelne Schüsse, ein Spray streut zu weit."
    if dist <= 8:
        return first + f" Auf {dist} m darfst du danach sprayen und dich ducken."
    return first + (" Mit der Pistole lieber zwei ruhige Schüsse als fünf schnelle." if gun in PISTOLS else "")


def crosshair(s):
    f, foe = s["facts"], s["others"][0] if s["others"] else "Der Gegner"
    cm, deg, dist = f["Höhenfehler in cm"], f["Fadenkreuz-Fehler in Grad"], f["Abstand in Metern"]
    if deg > 20:
        first = f"Du hast {deg}° an {foe} vorbeigeschaut, also einen anderen Winkel erwartet. Prüf erst den Winkel, der dir am nächsten ist, und dreh dich dann weiter."
    elif f["Höhe"] == "zu tief":
        first = f"Dein Fadenkreuz war {cm} cm zu tief. Such dir an der Wand eine Linie auf Kopfhöhe und lauf mit dem Fadenkreuz daran entlang."
    else:
        first = f"Dein Fadenkreuz war {cm} cm zu hoch. Achte auf Höhenunterschiede: Steht der Gegner tiefer, muss es vor dem Peek nach unten."
    return first + (f" Auf {dist} m hast du Zeit: erst ausrichten, dann schießen." if dist >= 25 else "")


def isolated(s):
    f = s["facts"]
    mate, dist = f["Mitspieler"], f["Nächster Mitspieler in Metern"]
    if f["Erster Tod der Runde"] == "ja":
        first = (f"Als Erster reingehen ist in Ordnung, aber nicht allein: {mate} war {dist} m weg. Warte, bis jemand direkt hinter dir ist."
                 if f["Seite"] == "T" else f"Als CT darfst du beim ersten Kontakt zurückfallen. {mate} war {dist} m weg, also Info geben, Deckung nehmen und auf Hilfe warten.")
    else:
        first = f"{mate} war {dist} m weg, zu weit für einen sofortigen Trade. " + ("Halte die Position, bis jemand aufgeschlossen hat, und nimm erst dann ein Duell." if f["Seite"] == "CT" else "Geht den nächsten Winkel gemeinsam, einer peekt, der andere direkt danach.")
    if f["Leben"] <= 40:
        first += f" Mit {f['Leben']} HP gehört der erste Peek ohnehin deinem Mitspieler."
    extra = _numbers_game(s)
    return f"{first} {extra}".strip()


def multi_angle(s):
    f = s["facts"]
    off, spread, n = f["Killer neben Blickrichtung in Grad"], f["Winkel zwischen ihnen in Grad"], f["Gegner mit Sicht auf dich"]
    if n < 2:
        who = s["others"][0] if s["others"] else "Der Gegner"
        if off >= 130:
            return f"{who} kam in deinen Rücken. Stell dich mit dem Rücken an eine Wand oder lass einen Mitspieler die Flanke halten, wenn du länger in eine Richtung schaust."
        return f"{who} kam {off}° neben deiner Blickrichtung. Geh einen Schritt weiter in Deckung, bis dieser zweite Winkel zu ist, und halte dann nur noch einen."
    first = f"{n} Gegner sahen dich aus {spread}° Unterschied, beide Duelle zugleich kannst du nicht gewinnen. Tritt zurück, bis nur noch einer dich sieht."
    return first + (" Eine Smoke auf den zweiten Winkel löst das auch." if balance(s)[0] > 1 else "")


def repeek(s):
    f = s["facts"]
    mine, foes = balance(s)
    first = f"Nach {f['Vorher']} wusste der Gegner genau, wo du stehst. "
    if "Kill" in f["Vorher"] and mine >= foes:
        first += f"Dein Job war schon erledigt, bei {f['Lage']} hättest du in Deckung bleiben können."
    elif f["Leben"] < 50:
        first += f"Mit {f['Leben']} HP verlierst du dieses Duell fast immer. Zieh dich zurück und spiel auf den Trade."
    else:
        first += "Wechsle erst die Position und peek dann aus einem anderen Winkel."
    return first + (" Wenn du sofort wieder raus musst, dann nur mit Flash." if f["Sekunden nach erstem Kontakt"] <= 3 else "")


def static(s):
    f = s["facts"]
    first = f"{f['Sekunden am selben Platz']} s reichen dem Gegner, um sich auf deine Position bei {f['Ort']} einzustellen. "
    first += "Als CT nach den ersten Schüssen eine Position weiter zurück gehen." if f["Seite"] == "CT" else "Als T nach dem Kontakt weiterziehen oder den Winkel an einen Mitspieler übergeben."
    return f"{first} {_numbers_game(s)}".strip()


def bad_flash(s):
    f = s["facts"]
    if f["Geblendete Mitspieler"] != "keine":
        if f["Geblendete Mitspieler"] == "dich selbst":
            return "Du hast dich selbst geblendet. Dreh dich direkt nach dem Wurf weg oder wirf über eine Kante, sodass die Flash außerhalb deiner Sicht aufgeht."
        return f"Geblendet waren {f['Geblendete Mitspieler']}. Sag die Flash vorher an und wirf sie über deine Mitspieler hinweg, nicht an ihnen vorbei."
    if f["Sekunden seit Rundenstart"] <= 20:
        return "So früh in der Runde steht dort oft noch niemand. Heb die Flash für den Moment auf, in dem ihr wirklich peekt."
    return "Wirf die Flash so, dass sie erst direkt im Winkel des Gegners aufgeht, und peek sofort danach."


def unused_util(s):
    f = s["facts"]
    kinds = [k for k in USE if k in f["Welche"]]
    uses = " und ".join(USE[k] for k in kinds[:2])
    return f"Vor diesem Duell hättest du {uses} werfen können. " + ("Als CT hält das den Gegner auf, bis Hilfe da ist." if f["Seite"] == "CT" else "Als T machst du dir so den Weg frei.")


RULES = {r.__name__: r for r in (moving_shot, crosshair, isolated, multi_angle, repeek, static, bad_flash, unused_util)}


def tip(scene) -> str:
    return RULES[scene["type"]](scene)


def pattern(weak, scenes) -> str:
    """Was die Szenen einer Fehlerart gemeinsam haben."""
    n = len(scenes)
    if n == 1:
        s = scenes[0]
        return f"{weak['why']} Das kam einmal vor, in Runde {s['round']} bei {s['facts']['Ort']}."
    facts = [s["facts"] for s in scenes]
    side, side_n = Counter(f["Seite"] for f in facts).most_common(1)[0]
    place, place_n = Counter(f["Ort"] for f in facts).most_common(1)[0]
    parts = [weak["why"], f"{'Beide' if n == 2 else f'Alle {n}'} Fälle passierten auf der {side}-Seite." if side_n == n else f"{side_n} der {n} Fälle passierten auf der {side}-Seite."]
    if place_n > 1:
        parts.append(f"Auffällig oft bei {place} ({place_n}-mal).")
    lost = sum(f.get("Duell verloren") == "ja" for f in facts)
    first = sum(f.get("Erster Tod der Runde") == "ja" for f in facts)
    ahead = sum(balance(s)[0] > balance(s)[1] for s in scenes)
    if lost:
        parts.append(f"{'Einmal' if lost == 1 else f'{lost}-mal'} hast du das Duell dadurch verloren.")
    elif first:
        parts.append(f"{'Einmal' if first == 1 else f'{first}-mal'} warst du dabei der erste Tote der Runde.")
    elif ahead > 1:
        parts.append(f"{ahead}-mal wart ihr dabei sogar in Überzahl.")
    return " ".join(parts)


def strengths(metrics) -> list[str]:
    value = lambda k: (metrics.get(k) or {}).get("wert")
    out = []
    if (v := value("Saubere erste Schüsse")) is not None and v >= 80:
        out.append(f"du stehst bei {v} % deiner ersten Schüsse sauber")
    if (v := value("Fadenkreuz-Abstand beim Kontakt")) is not None and v <= 4:
        out.append("dein Fadenkreuz ist beim Kontakt meistens schon nah am Gegner")
    if (v := value("Wirksame Flashes")) is not None and v >= 60:
        out.append(f"{v} % deiner Flashes blenden einen Gegner")
    if (v := value("Getradete Tode")) is not None and v >= 50:
        out.append(f"{v} % deiner Tode werden getradet")
    return out


def summary(report) -> str | None:
    if not report["weaknesses"]:
        return None
    w = report["weaknesses"][0]
    lost = {r["num"] for r in report["rounds"] if not r["won"]}
    hit = len(lost & set(w["rounds"]))
    text = f"Deine größte Baustelle ist „{w['title']}“, {'einmal' if w['count'] == 1 else str(w['count']) + '-mal'} in diesem Match."
    if hit:
        text += f" Das passierte in {hit} von {len(lost)} verlorenen Runden."
    good = strengths(report["metrics"])
    return text + (f" Gut läuft: {' und '.join(good[:2])}." if good else "")


def apply(report) -> None:
    by_id = {s["id"]: s for s in report["scenes"]}
    report["tips"] = {i: tip(s) for i, s in by_id.items()}
    for w in report["weaknesses"]:
        w["analysis"] = pattern(w, [s for s in report["scenes"] if s["type"] == w["type"]])
        w["goal"] = TYPES[w["type"]]["goal"]
    report["summary"] = summary(report)


# --- Fragen ohne KI -------------------------------------------------------
TOPICS = {
    r"aim|fadenkreuz|crosshair|ziel|headshot|kopf": ["crosshair", "moving_shot"],
    r"movement|bewegung|lauf|strafe|strafing|stopp|spray|schie|schuss": ["moving_shot"],
    r"stellung|position|winkel|deckung|flank|rücken": ["multi_angle", "static", "isolated"],
    r"trade|allein|team|mitspieler|zusammen": ["isolated"],
    r"peek": ["repeek"],
    r"flash|blend": ["bad_flash"],
    r"granate|utility|smoke|molo|nade|\bhe\b": ["unused_util", "bad_flash"],
}


def _round_answer(report, num: int) -> str:
    r = next((r for r in report["rounds"] if r["num"] == num), None)
    if not r:
        nums = [r["num"] for r in report["rounds"]]
        return f"Runde {num} ist in diesem Replay nicht ausgewertet. Vorhanden sind die Runden {nums[0]} bis {nums[-1]}."
    out = [f"Runde {num}, {r['side']}-Seite, {'gewonnen' if r['won'] else 'verloren'}."]
    mine = [x for x in r["timeline"] if "DU" in x and "tötet" in x]
    mine = [re.sub(r"mit (\w+)", lambda m: "mit " + WEAPONS.get(m[1], m[1]), x) for x in mine]
    out += [re.sub(r"^(\d+)s: (.*)$", r"Nach \1 s: \2", x).replace("DU tötet", "du tötest").replace("tötet DU", "tötet dich") + "." for x in mine]
    scenes = [s for s in report["scenes"] if s["round"] == num]
    if scenes:
        out += [f"[{s['id']}] {s['text']} {report['tips'].get(s['id'], '')}" for s in sorted(scenes, key=lambda s: (-s["severity"], s["tick"]))]
    else:
        out.append("In dieser Runde kam keine der geprüften Fehlerarten vor.")
    return "\n".join(out)


def _topic_answer(report, kinds) -> str:
    out = []
    for kind in kinds:
        found = sorted((s for s in report["scenes"] if s["type"] == kind), key=lambda s: (-s["severity"], s["tick"]))
        if found:
            k = TYPES[kind]
            out.append(f"{k['title']}, {len(found)}-mal: {k['fix']}\n" + "\n".join(f"[{s['id']}] {s['text']}" for s in found[:3]) + f"\nÜbung: {k['drill']}")
    titles = " und ".join(f"„{TYPES[k]['title']}“" for k in kinds)
    return "\n\n".join(out) or f"Dazu habe ich in diesem Match nichts gefunden. Geprüft habe ich {titles}."


def answer(report, question: str, round_num: int | None = None) -> str:
    q = question.lower()
    asked = [int(n) for n in dict.fromkeys(re.findall(r"runde\s*(\d+)", q))]
    if not asked and round_num and re.search(r"diese[rn]? runde|\bhier\b", q):
        asked = [round_num]
    if asked:
        return "\n\n".join(_round_answer(report, n) for n in asked[:3])
    if re.search(r"stärke|gut gemacht|was war gut|lief gut", q):
        good = strengths(report["metrics"])
        return f"Gut läuft: {' und '.join(good)}." if good else "Keiner deiner Messwerte sticht in diesem Match nach oben heraus."
    if re.search(r"übung|üben|train|verbesser|besser werden|schwäche|fehler", q) and not any(re.search(p, q) for p in TOPICS):
        return "\n\n".join(f"{w['title']}, {w['count']}-mal.\nRegel: {w.get('goal') or w['fix']}\nÜbung: {w['drill']}" for w in report["weaknesses"]) or "Ich habe keine der geprüften Fehlerarten gefunden."
    kinds = list(dict.fromkeys(k for p, ks in TOPICS.items() if re.search(p, q) for k in ks))
    if kinds:
        return _topic_answer(report, kinds)
    return ("Das kann ich aus den Messwerten nicht beantworten. Frag mich nach einer Runde („Was war in Runde 3?“), nach einem Thema wie Aim, Movement, "
            "Stellung, Trades oder Flashes, nach deinen Stärken oder nach Übungen.")

"""Eingebauter Coach: leitet Tipps, Muster und Antworten ohne KI aus den Messwerten ab.

Alle Funktionen bekommen einen Bericht in einer Sprache; L(deutsch, englisch) wählt den passenden Text.
"""
import re
from collections import Counter

from .knowledge import TYPES
from .lang import T, pick

WEAPONS = {"ak47": "AK-47", "m4a1": "M4A4", "m4a1_silencer": "M4A1-S", "awp": "AWP", "ssg08": "Scout", "deagle": "Deagle", "usp_silencer": "USP-S",
           "hkp2000": "P2000", "glock": "Glock", "famas": "FAMAS", "galilar": "Galil", "p250": "P250", "fiveseven": "Five-SeveN", "tec9": "Tec-9",
           "cz75a": "CZ75", "elite": "Dual Berettas", "revolver": "Revolver", "aug": "AUG", "sg556": "SG 553", "scar20": "SCAR-20", "g3sg1": "G3SG1"}
PISTOLS = {"deagle", "usp_silencer", "hkp2000", "glock", "p250", "fiveseven", "tec9", "cz75a", "elite", "revolver"}
USE = {"Flash": T("die Flash direkt vor dem Peek", "the flash right before the peek"), "Smoke": T("die Smoke auf den zweiten offenen Winkel", "the smoke on the second open angle"),
       "HE": T("die HE auf eine vermutete Gegnerposition", "the HE at a likely enemy position"), "Molotov": T("den Molotow in eine ungeprüfte Ecke", "the molotov into an unchecked corner")}


def chooser(lang):
    return (lambda de, en: en) if lang == "en" else (lambda de, en: de)


def balance(scene) -> tuple[int, int]:
    mine, foes = re.findall(r"\d+", scene["facts"]["Lage"])
    return int(mine), int(foes)


def _numbers_game(scene, L) -> str:
    """Was die Überzahl oder Unterzahl in dieser Szene bedeutet."""
    mine, foes = balance(scene)
    lage = scene["facts"]["Lage"]
    if mine == 1:
        return L(f"Allein im {lage} zählt jedes Einzelduell: Hol dir die Gegner nacheinander, nie zwei zugleich.",
                 f"Alone in a {lage}, every single duel counts: take the enemies one by one, never two at once.")
    if mine > foes:
        return L(f"Bei {lage} wart ihr vorne. Dann muss der Gegner kommen, nicht du.", f"At {lage} you were ahead. Then the enemy has to come to you, not the other way round.")
    if foes - mine >= 3:
        return L(f"Bei {lage} ist die Runde kaum noch zu holen. Eine gute Waffe zu retten bringt hier mehr als das Duell.",
                 f"At {lage} the round is almost lost. Saving a good weapon is worth more here than the duel.")
    if mine < foes:
        return L(f"Bei {lage} ist ein Einzelduell zu teuer. Ihr braucht den Trade, also bleibt zu zweit.", f"At {lage} a solo duel is too expensive. You need the trade, so stay in pairs.")
    return ""


def moving_shot(s, L):
    f = s["facts"]
    gun, pct, dist = f["Waffe"], f["Tempo beim Schuss in Prozent"], f["Abstand in Metern"]
    name = WEAPONS.get(gun, gun)
    if f["Im Sprung"] == "ja":
        return L(f"Im Sprung trifft die {name} fast nur durch Glück. Lande erst, stopp mit der Gegentaste und schieß dann.",
                 f"In mid-air the {name} only hits by luck. Land first, stop with the opposite key, then shoot.")
    if gun in ("awp", "ssg08", "scar20", "g3sg1"):
        first = L(f"Mit der {name} zählt nur der stehende Schuss: Gegentaste, kurz stehen, dann abdrücken.", f"With the {name} only a standing shot counts: opposite key, stand still for a moment, then fire.")
    elif pct >= 75:
        first = L(f"Du bist noch voll gelaufen ({pct} %). Tippe vor dem Schuss die Gegentaste an, dann stehst du sofort.",
                  f"You were still running at full speed ({pct}%). Tap the opposite key before the shot and you stop instantly.")
    else:
        first = L(f"Der Schuss kam zu früh, du warst noch nicht zum Stehen gekommen ({pct} %). Gegentaste, ganz kurz warten, dann feuern.",
                  f"The shot came too early, you had not stopped yet ({pct}%). Opposite key, wait a split second, then fire.")
    if dist >= 25:
        return first + L(f" Auf {dist} m reichen kurze, einzelne Schüsse, ein Spray streut zu weit.", f" At {dist} m use short single shots, a spray spreads too much.")
    if dist <= 8:
        return first + L(f" Auf {dist} m darfst du danach sprayen und dich ducken.", f" At {dist} m you can spray and crouch after that.")
    return first + (L(" Mit der Pistole lieber zwei ruhige Schüsse als fünf schnelle.", " With a pistol, two calm shots beat five quick ones.") if gun in PISTOLS else "")


def crosshair(s, L):
    f, foe = s["facts"], s["others"][0] if s["others"] else L("Der Gegner", "the enemy")
    cm, deg, dist = f["Höhenfehler in cm"], f["Fadenkreuz-Fehler in Grad"], f["Abstand in Metern"]
    if deg > 20:
        first = L(f"Du hast {deg}° an {foe} vorbeigeschaut, also einen anderen Winkel erwartet. Prüf erst den Winkel, der dir am nächsten ist, und dreh dich dann weiter.",
                  f"You were looking {deg}° past {foe}, so you expected a different angle. Check the angle closest to you first, then turn further.")
    elif f["Höhe"] in ("zu tief", "too low"):
        first = L(f"Dein Fadenkreuz war {cm} cm zu tief. Such dir an der Wand eine Linie auf Kopfhöhe und lauf mit dem Fadenkreuz daran entlang.",
                  f"Your crosshair was {cm} cm too low. Find a line at head height on the wall and move your crosshair along it.")
    else:
        first = L(f"Dein Fadenkreuz war {cm} cm zu hoch. Achte auf Höhenunterschiede: Steht der Gegner tiefer, muss es vor dem Peek nach unten.",
                  f"Your crosshair was {cm} cm too high. Watch the height difference: if the enemy stands lower, move it down before you peek.")
    return first + (L(f" Auf {dist} m hast du Zeit: erst ausrichten, dann schießen.", f" At {dist} m you have time: line up first, then shoot.") if dist >= 25 else "")


def isolated(s, L):
    f = s["facts"]
    mate, dist = f["Mitspieler"], f["Nächster Mitspieler in Metern"]
    if f["Erster Tod der Runde"] == "ja":
        first = (L(f"Als Erster reingehen ist in Ordnung, aber nicht allein: {mate} war {dist} m weg. Warte, bis jemand direkt hinter dir ist.",
                   f"Going in first is fine, but not alone: {mate} was {dist} m away. Wait until someone is right behind you.")
                 if f["Seite"] == "T" else
                 L(f"Als CT darfst du beim ersten Kontakt zurückfallen. {mate} war {dist} m weg, also Info geben, Deckung nehmen und auf Hilfe warten.",
                   f"As CT you can fall back at first contact. {mate} was {dist} m away, so call it out, take cover and wait for help."))
    else:
        first = L(f"{mate} war {dist} m weg, zu weit für einen sofortigen Trade. ", f"{mate} was {dist} m away, too far for an instant trade. ") + (
            L("Halte die Position, bis jemand aufgeschlossen hat, und nimm erst dann ein Duell.", "Hold your position until someone has caught up, and only then take a duel.") if f["Seite"] == "CT"
            else L("Geht den nächsten Winkel gemeinsam, einer peekt, der andere direkt danach.", "Take the next angle together: one peeks, the other follows right after."))
    if f["Leben"] <= 40:
        first += L(f" Mit {f['Leben']} HP gehört der erste Peek ohnehin deinem Mitspieler.", f" With {f['Leben']} HP the first peek belongs to your teammate anyway.")
    return f"{first} {_numbers_game(s, L)}".strip()


def multi_angle(s, L):
    f = s["facts"]
    off, spread, n = f["Killer neben Blickrichtung in Grad"], f["Winkel zwischen ihnen in Grad"], f["Gegner mit Sicht auf dich"]
    if n < 2:
        who = s["others"][0] if s["others"] else L("Der Gegner", "The enemy")
        if off >= 130:
            return L(f"{who} kam in deinen Rücken. Stell dich mit dem Rücken an eine Wand oder lass einen Mitspieler die Flanke halten, wenn du länger in eine Richtung schaust.",
                     f"{who} got behind you. Stand with your back to a wall or have a teammate hold the flank if you look in one direction for longer.")
        return L(f"{who} kam {off}° neben deiner Blickrichtung. Geh einen Schritt weiter in Deckung, bis dieser zweite Winkel zu ist, und halte dann nur noch einen.",
                 f"{who} came from {off}° off your line of sight. Step further into cover until that second angle is closed, then hold just one.")
    first = L(f"{n} Gegner sahen dich aus {spread}° Unterschied, beide Duelle zugleich kannst du nicht gewinnen. Tritt zurück, bis nur noch einer dich sieht.",
              f"{n} enemies saw you from angles {spread}° apart. You cannot win both duels at once. Step back until only one can see you.")
    return first + (L(" Eine Smoke auf den zweiten Winkel löst das auch.", " A smoke on the second angle solves it too.") if balance(s)[0] > 1 else "")


def repeek(s, L):
    f = s["facts"]
    mine, foes = balance(s)
    first = L(f"Nach {f['Vorher']} wusste der Gegner genau, wo du stehst. ", f"After {f['Vorher']} the enemy knew exactly where you were. ")
    if f["Vorher"].startswith(("dem Kill", "the kill")) and mine >= foes:
        first += L(f"Dein Job war schon erledigt, bei {f['Lage']} hättest du in Deckung bleiben können.", f"Your job was already done, at {f['Lage']} you could have stayed in cover.")
    elif f["Leben"] < 50:
        first += L(f"Mit {f['Leben']} HP verlierst du dieses Duell fast immer. Zieh dich zurück und spiel auf den Trade.", f"With {f['Leben']} HP you almost always lose this duel. Fall back and play for the trade.")
    else:
        first += L("Wechsle erst die Position und peek dann aus einem anderen Winkel.", "Change position first, then peek from a different angle.")
    return first + (L(" Wenn du sofort wieder raus musst, dann nur mit Flash.", " If you have to go out again right away, only do it with a flash.") if f["Sekunden nach erstem Kontakt"] <= 3 else "")


def static(s, L):
    f = s["facts"]
    first = L(f"{f['Sekunden am selben Platz']} s reichen dem Gegner, um sich auf deine Position bei {f['Ort']} einzustellen. ",
              f"{f['Sekunden am selben Platz']} s are enough for the enemy to prepare for your position at {f['Ort']}. ")
    first += (L("Als CT nach den ersten Schüssen eine Position weiter zurück gehen.", "As CT, drop back one position after your first shots.") if f["Seite"] == "CT"
              else L("Als T nach dem Kontakt weiterziehen oder den Winkel an einen Mitspieler übergeben.", "As T, move on after contact or hand the angle to a teammate."))
    return f"{first} {_numbers_game(s, L)}".strip()


def bad_flash(s, L):
    f = s["facts"]
    hit = f["Geblendete Mitspieler"]
    if hit not in ("keine", "none"):
        if hit in ("dich selbst", "yourself"):
            return L("Du hast dich selbst geblendet. Dreh dich direkt nach dem Wurf weg oder wirf über eine Kante, sodass die Flash außerhalb deiner Sicht aufgeht.",
                     "You blinded yourself. Turn away right after the throw or throw over an edge so the flash pops out of your view.")
        return L(f"Geblendet waren {hit}. Sag die Flash vorher an und wirf sie über deine Mitspieler hinweg, nicht an ihnen vorbei.",
                 f"Blinded: {hit}. Call the flash out first and throw it over your teammates, not past them.")
    if f["Sekunden seit Rundenstart"] <= 20:
        return L("So früh in der Runde steht dort oft noch niemand. Heb die Flash für den Moment auf, in dem ihr wirklich peekt.",
                 "This early in the round there is often nobody there yet. Save the flash for the moment you actually peek.")
    return L("Wirf die Flash so, dass sie erst direkt im Winkel des Gegners aufgeht, und peek sofort danach.", "Throw the flash so it pops right in the enemy's angle and peek immediately after.")


def unused_util(s, L):
    f = s["facts"]
    uses = [USE[k] for k in USE if k in f["Welche"]][:2]
    return L(f"Vor diesem Duell hättest du {' und '.join(u['de'] for u in uses)} werfen können. ", f"Before this duel you could have thrown {' and '.join(u['en'] for u in uses)}. ") + (
        L("Als CT hält das den Gegner auf, bis Hilfe da ist.", "As CT that holds the enemy up until help arrives.") if f["Seite"] == "CT"
        else L("Als T machst du dir so den Weg frei.", "As T that clears the way for you."))


RULES = {r.__name__: r for r in (moving_shot, crosshair, isolated, multi_angle, repeek, static, bad_flash, unused_util)}


def tip(scene, lang="de") -> str:
    return RULES[scene["type"]](scene, chooser(lang))


def times(n, L) -> str:
    return L("einmal", "once") if n == 1 else L(f"{n}-mal", f"{n} times")


def pattern(weak, scenes, lang="de") -> str:
    """Was die Szenen einer Fehlerart gemeinsam haben."""
    L, n = chooser(lang), len(scenes)
    if n == 1:
        s = scenes[0]
        return f"{weak['why']} " + L(f"Das kam einmal vor, in Runde {s['round']} bei {s['facts']['Ort']}.", f"This happened once, in round {s['round']} at {s['facts']['Ort']}.")
    facts = [s["facts"] for s in scenes]
    side, side_n = Counter(f["Seite"] for f in facts).most_common(1)[0]
    place, place_n = Counter(f["Ort"] for f in facts).most_common(1)[0]
    if side_n == n:
        spread = L(f"{'Beide' if n == 2 else f'Alle {n}'} Fälle passierten auf der {side}-Seite.", f"{'Both' if n == 2 else f'All {n}'} cases happened on the {side} side.")
    else:
        spread = L(f"{side_n} der {n} Fälle passierten auf der {side}-Seite.", f"{side_n} of the {n} cases happened on the {side} side.")
    parts = [weak["why"], spread]
    if place_n > 1:
        parts.append(L(f"Auffällig oft bei {place} ({place_n}-mal).", f"Strikingly often at {place} ({place_n} times)."))
    lost = sum(f.get("Duell verloren") == "ja" for f in facts)
    first = sum(f.get("Erster Tod der Runde") == "ja" for f in facts)
    ahead = sum(balance(s)[0] > balance(s)[1] for s in scenes)
    if lost:
        parts.append(L(f"{times(lost, L).capitalize()} hast du das Duell dadurch verloren.", f"It cost you the duel {times(lost, L)}."))
    elif first:
        parts.append(L(f"{times(first, L).capitalize()} warst du dabei der erste Tote der Runde.", f"You were the first death of the round {times(first, L)}."))
    elif ahead > 1:
        parts.append(L(f"{ahead}-mal wart ihr dabei sogar in Überzahl.", f"{ahead} times you even had more players alive."))
    return " ".join(parts)


def strengths(metrics, lang="de") -> list[str]:
    L, value, out = chooser(lang), lambda k: (metrics.get(k) or {}).get("wert"), []
    if (v := value("Saubere erste Schüsse")) is not None and v >= 80:
        out.append(L(f"du stehst bei {v} % deiner ersten Schüsse sauber", f"you stand still for {v}% of your first shots"))
    if (v := value("Fadenkreuz-Abstand beim Kontakt")) is not None and v <= 4:
        out.append(L("dein Fadenkreuz ist beim Kontakt meistens schon nah am Gegner", "your crosshair is usually close to the enemy at first contact"))
    if (v := value("Wirksame Flashes")) is not None and v >= 60:
        out.append(L(f"{v} % deiner Flashes blenden einen Gegner", f"{v}% of your flashes blind an enemy"))
    if (v := value("Getradete Tode")) is not None and v >= 50:
        out.append(L(f"{v} % deiner Tode werden getradet", f"{v}% of your deaths are traded"))
    return out


def praise(metrics, lang="de") -> str | None:
    good = strengths(metrics, lang)[:2]
    return chooser(lang)(f"Gut läuft: {' und '.join(good)}.", f"Going well: {' and '.join(good)}.") if good else None


def summary(report, lang="de") -> str | None:
    if not report["weaknesses"]:
        return None
    L, w = chooser(lang), report["weaknesses"][0]
    lost = {r["num"] for r in report["rounds"] if not r["won"]}
    hit = len(lost & set(w["rounds"]))
    text = L(f"Deine größte Baustelle ist „{w['title']}“, {times(w['count'], L)} in diesem Match.", f"Your biggest issue is “{w['title']}”, {times(w['count'], L)} in this match.")
    if hit:
        text += L(f" Das passierte in {hit} von {len(lost)} verlorenen Runden.", f" It happened in {hit} of {len(lost)} lost rounds.")
    return " ".join(filter(None, (text, praise(report["metrics"], lang))))


def apply(report, lang="de") -> None:
    report["tips"] = {s["id"]: tip(s, lang) for s in report["scenes"]}
    for w in report["weaknesses"]:
        w["analysis"] = pattern(w, [s for s in report["scenes"] if s["type"] == w["type"]], lang)
        w["goal"] = pick(TYPES[w["type"]]["goal"], lang)
    report["summary"] = summary(report, lang)
    report["praise"] = praise(report["metrics"], lang)


# --- Fragen ohne KI, in beiden Sprachen verständlich ------------------------
TOPICS = {
    r"aim|fadenkreuz|crosshair|ziel|headshot|kopf|\bhead\b": ["crosshair", "moving_shot"],
    r"movement|bewegung|lauf|strafe|strafing|stopp|spray|schie|schuss|moving|running|shoot|\bshots?\b": ["moving_shot"],
    r"stellung|position|winkel|deckung|flank|rücken|angle|cover|behind": ["multi_angle", "static", "isolated"],
    r"trade|allein|team|mitspieler|zusammen|alone|together": ["isolated"],
    r"peek": ["repeek"],
    r"flash|blend|blind": ["bad_flash"],
    r"granate|utility|smoke|molo|nade|\bhe\b": ["unused_util", "bad_flash"],
}


def _round_answer(report, num: int, L) -> str:
    r = next((r for r in report["rounds"] if r["num"] == num), None)
    if not r:
        nums = [r["num"] for r in report["rounds"]]
        return L(f"Runde {num} ist in diesem Replay nicht ausgewertet. Vorhanden sind die Runden {nums[0]} bis {nums[-1]}.",
                 f"Round {num} was not analysed in this replay. Rounds {nums[0]} to {nums[-1]} are available.")
    out = [L(f"Runde {num}, {r['side']}-Seite, {'gewonnen' if r['won'] else 'verloren'}.", f"Round {num}, {r['side']} side, {'won' if r['won'] else 'lost'}.")]
    me, kills = L("DU", "YOU"), L("tötet", "kills")
    for x in r["timeline"]:
        if me not in x or f" {kills} " not in x:
            continue
        x = re.sub(L(r"mit (\w+)", r"with (\w+)"), lambda m: L("mit ", "with ") + WEAPONS.get(m[1], m[1]), x)
        x = re.sub(r"^(\d+)s: (.*)$", L(r"Nach \1 s: \2", r"After \1 s: \2"), x)
        out.append(L(x.replace("DU tötet", "du tötest").replace("tötet DU", "tötet dich"), x.replace("YOU kills", "you kill").replace("kills YOU", "kills you")) + ".")
    scenes = [s for s in report["scenes"] if s["round"] == num]
    if scenes:
        out += [f"[{s['id']}] {s['text']} {report['tips'].get(s['id'], '')}" for s in sorted(scenes, key=lambda s: (-s["severity"], s["tick"]))]
    else:
        out.append(L("In dieser Runde kam keine der geprüften Fehlerarten vor.", "None of the checked mistakes happened in this round."))
    return "\n".join(out)


def _topic_answer(report, kinds, lang, L) -> str:
    out, types = [], pick(TYPES, lang)
    for kind in kinds:
        found = sorted((s for s in report["scenes"] if s["type"] == kind), key=lambda s: (-s["severity"], s["tick"]))
        if found:
            k = types[kind]
            out.append(f"{k['title']}, {times(len(found), L)}: {k['fix']}\n" + "\n".join(f"[{s['id']}] {s['text']}" for s in found[:3]) + f"\n{L('Übung', 'Drill')}: {k['drill']}")
    titles = L(" und ".join(f"„{types[k]['title']}“" for k in kinds), " and ".join(f"“{types[k]['title']}”" for k in kinds))
    return "\n\n".join(out) or L(f"Dazu habe ich in diesem Match nichts gefunden. Geprüft habe ich {titles}.", f"I found nothing on that in this match. I checked {titles}.")


def answer(report, question: str, round_num: int | None = None, lang="de") -> str:
    q, L = question.lower(), chooser(lang)
    asked = [int(n) for n in dict.fromkeys(re.findall(r"(?:runde|round)\s*(\d+)", q))]
    if not asked and round_num and re.search(r"diese[rn]? runde|\bhier\b|this round|\bhere\b", q):
        asked = [round_num]
    if asked:
        return "\n\n".join(_round_answer(report, n, L) for n in asked[:3])
    if re.search(r"stärke|gut gemacht|was war gut|lief gut|strength|well\b|good at|did i do good", q):
        good = strengths(report["metrics"], lang)
        return L(f"Gut läuft: {' und '.join(good)}.", f"Going well: {' and '.join(good)}.") if good else L(
            "Keiner deiner Messwerte sticht in diesem Match nach oben heraus.", "None of your values stands out in this match.")
    if re.search(r"übung|üben|train|verbesser|besser werden|schwäche|fehler|drill|practi[cs]e|improve|get better|weakness|mistake", q) and not any(re.search(p, q) for p in TOPICS):
        return "\n\n".join(f"{w['title']}, {times(w['count'], L)}.\n{L('Regel', 'Rule')}: {w.get('goal') or w['fix']}\n{L('Übung', 'Drill')}: {w['drill']}" for w in report["weaknesses"]) or L(
            "Ich habe keine der geprüften Fehlerarten gefunden.", "I found none of the checked mistakes.")
    kinds = list(dict.fromkeys(k for p, ks in TOPICS.items() if re.search(p, q) for k in ks))
    if kinds:
        return _topic_answer(report, kinds, lang, L)
    return L("Das kann ich aus den Messwerten nicht beantworten. Frag mich nach einer Runde („Was war in Runde 3?“), nach einem Thema wie Aim, Movement, "
             "Stellung, Trades oder Flashes, nach deinen Stärken oder nach Übungen.",
             "I cannot answer that from the measurements. Ask me about a round (“What happened in round 3?”), a topic such as aim, movement, "
             "positioning, trades or flashes, your strengths or drills.")

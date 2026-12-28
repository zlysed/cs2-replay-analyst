"""Feste Trainertexte. Sie gelten auch ohne KI und dienen der KI als Fachwissen."""
import re

from .lang import T

TYPES = {
    "moving_shot": {
        "title": T("Schießen in Bewegung", "Shooting while moving"), "area": "Movement", "weight": 1.0,
        "why": T("Gewehre und Pistolen treffen erst zuverlässig, wenn du fast stehst (unter etwa einem Drittel des Lauftempos).",
                "Rifles and pistols only become accurate once you are almost standing still (below about a third of your running speed)."),
        "fix": T("Tippe kurz die Gegenrichtung an (bei D also A), dann erst schießen. Erst stoppen, dann feuern.",
                "Tap the opposite key briefly (A if you are holding D), then shoot. Stop first, then fire."),
        "goal": T("Erst stehen, dann schießen.", "Stop first, then shoot."),
        "drill": T("10 Minuten in einer Aim-Map: seitlich laufen, Gegentaste antippen, genau eine Kugel schießen. Danach 10 Minuten Deathmatch nur mit Einzelschüssen.",
                  "10 minutes on an aim map: strafe, tap the opposite key, fire exactly one bullet. Then 10 minutes of deathmatch with single shots only."),
    },
    "crosshair": {
        "title": T("Fadenkreuz nicht vorbereitet", "Crosshair not ready"), "area": "Aim", "weight": 1.0,
        "why": T("Muss die Maus beim Auftauchen des Gegners noch weit wandern, schießt er zuerst.",
                "If your mouse still has a long way to go when the enemy appears, they shoot first."),
        "fix": T("Halte das Fadenkreuz beim Laufen auf Kopfhöhe und genau dort, wo der nächste Gegner erscheinen kann.",
                "Keep your crosshair at head height while you move, exactly where the next enemy can appear."),
        "goal": T("Vor jedem Peek liegt das Fadenkreuz schon auf Kopfhöhe am Winkel.", "Before every peek, your crosshair is already at head height on the angle."),
        "drill": T("10 Minuten Prefire-Map deiner Map: langsam jeden Winkel ablaufen, Fadenkreuz vor dem Peek auf den Kopfpunkt legen.",
                  "10 minutes on a prefire map: clear every angle slowly and place your crosshair on the head spot before you peek."),
    },
    "isolated": {
        "title": T("Zu weit weg für Trades", "Too far away to trade"), "area": "Stellung", "weight": 1.0,
        "why": T("Stirbst du allein, bekommt der Gegner den Kill gratis, weil niemand sofort zurückschießen kann.",
                "If you die alone, the enemy gets the kill for free because nobody can shoot back right away."),
        "fix": T("Nimm Duelle nur, wenn ein Mitspieler in etwa 2 Sekunden denselben Winkel peeken kann. Sonst warten oder zurückfallen.",
                "Only take duels if a teammate can peek the same angle within about 2 seconds. Otherwise wait or fall back."),
        "goal": T("Kein Duell, wenn niemand traden kann.", "No duel if nobody can trade."),
        "drill": T("Eine Session lang vor jedem Peek auf das Radar schauen: Ist jemand nah genug? Wenn nicht, nicht peeken.",
                  "For one session, check the radar before every peek: is anyone close enough? If not, do not peek."),
    },
    "multi_angle": {
        "title": T("Von mehreren Seiten angreifbar", "Exposed to several angles"), "area": "Stellung", "weight": 1.1,
        "why": T("Du kannst nur eine Richtung halten. Sind zwei Winkel offen, verlierst du gegen den zweiten.",
                "You can only hold one direction. If two angles are open, you lose to the second one."),
        "fix": T("Stell dich so, dass immer nur ein Winkel offen ist, und arbeite Winkel nacheinander ab.",
                "Position yourself so that only one angle is open at a time, and clear angles one after another."),
        "goal": T("Immer nur ein offener Winkel.", "Only one open angle at a time."),
        "drill": T("Leerer Server: an deinen Standardpositionen zählen, aus wie vielen Richtungen du sichtbar bist. Position verschieben, bis es nur eine ist.",
                  "Empty server: at your usual positions, count how many directions you can be seen from. Move until it is only one."),
    },
    "repeek": {
        "title": T("Unnötiger Re-Peek", "Unnecessary re-peek"), "area": "Stellung", "weight": 1.3,
        "why": T("Nach dem ersten Kontakt kennt der Gegner deine Position und wartet mit fertigem Fadenkreuz.",
                "After first contact the enemy knows your position and waits with their crosshair ready."),
        "fix": T("Nach Kill oder Treffer in Deckung bleiben und die Position wechseln, oder nur mit Flash oder Mitspieler erneut peeken.",
                "After a kill or a hit, stay in cover and change position, or only peek again with a flash or a teammate."),
        "goal": T("Nach jedem Kontakt erst die Position wechseln, dann wieder peeken.", "After every contact, change position before you peek again."),
        "drill": T("Eine Session mit fester Regel: nach jedem Kontakt mindestens 3 Schritte versetzen, bevor du wieder peekst.",
                  "One session with a fixed rule: after every contact, move at least 3 steps before you peek again."),
    },
    "static": {
        "title": T("Zu lange am selben Platz", "Too long in the same spot"), "area": "Stellung", "weight": 1.0,
        "why": T("Sobald du geschossen hast, wissen die Gegner, wo du stehst, und kommen vorbereitet.",
                "As soon as you have fired, the enemies know where you are and come prepared."),
        "fix": T("Lege dir zu jeder Position eine zweite fest und wechsle nach dem ersten Kontakt dorthin.",
                "Pick a second position for every spot and move there after first contact."),
        "goal": T("Nach den ersten Schüssen weiterziehen.", "Move on after your first shots."),
        "drill": T("Für jeden Spot deiner Map zwei Positionen mit Rückweg aufschreiben und im nächsten Match bewusst wechseln.",
                  "Write down two positions with a way back for every spot on your map and switch deliberately in your next match."),
    },
    "bad_flash": {
        "title": T("Wirkungslose Flashes", "Flashes without effect"), "area": "Granaten", "weight": 0.6,
        "why": T("Eine Flash ohne geblendeten Gegner kostet Geld und verrät dich. Trifft sie Mitspieler, schwächt sie das Team.",
                "A flash that blinds no enemy costs money and gives you away. If it hits teammates, it weakens your team."),
        "fix": T("Wirf Flashes so, dass sie erst direkt im Winkel des Gegners aufgehen, sag sie an und peeke sofort danach.",
                "Throw flashes so that they pop right in the enemy's angle, call them out and peek immediately after."),
        "goal": T("Flash nur, wenn sofort jemand peekt.", "Only flash if someone peeks right away."),
        "drill": T("Pro Map drei Pop-Flashes für deine Hauptpositionen lernen und auf einem leeren Server je 10-mal werfen.",
                  "Learn three pop flashes per map for your main positions and throw each one 10 times on an empty server."),
    },
    "unused_util": {
        "title": T("Granaten beim Tod noch übrig", "Grenades left when you die"), "area": "Granaten", "weight": 0.5,
        "why": T("Granaten in der Tasche helfen niemandem. Früher geworfen hätten sie das Duell leichter gemacht.",
                "Grenades in your pocket help nobody. Thrown earlier, they would have made the duel easier."),
        "fix": T("Plane schon in der Freeze-Time, wofür jede Granate ist, und wirf sie vor dem ersten Duell.",
                "Plan what each grenade is for during freeze time and throw it before the first duel."),
        "goal": T("Mindestens eine Granate vor dem ersten Duell werfen.", "Throw at least one grenade before the first duel."),
        "drill": T("Ein Match lang Ziel: nie mit mehr als einer Granate sterben.",
                  "Goal for one match: never die with more than one grenade."),
    },
}

NEEDS_SIGHT = ("crosshair", "repeek")

PLACES = {
    "BombsiteA": T("A-Spot", "A site"), "BombsiteB": T("B-Spot", "B site"), "CTSpawn": T("CT-Spawn", "CT spawn"), "TSpawn": T("T-Spawn", "T spawn"),
    "TopofMid": T("Top Mid", "Top Mid"), "Middle": T("Mid", "Mid"), "MidDoors": T("Mid Doors", "Mid Doors"), "": T("unbekannter Ort", "unknown spot"),
}


def place_name(raw: str) -> dict:
    if raw in PLACES:
        return PLACES[raw]
    name = re.sub(r"(?<=[a-z])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])", " ", raw)
    return T(name, name)

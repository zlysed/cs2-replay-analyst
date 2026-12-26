"""Feste Trainertexte. Sie gelten auch ohne KI und dienen der KI als Fachwissen."""
import re

TYPES = {
    "moving_shot": {
        "title": "Schießen in Bewegung", "area": "Movement", "weight": 1.0,
        "why": "Gewehre und Pistolen treffen erst zuverlässig, wenn du fast stehst (unter etwa einem Drittel des Lauftempos).",
        "fix": "Tippe kurz die Gegenrichtung an (bei D also A), dann erst schießen. Erst stoppen, dann feuern.",
        "goal": "Erst stehen, dann schießen.",
        "drill": "10 Minuten in einer Aim-Map: seitlich laufen, Gegentaste antippen, genau eine Kugel schießen. Danach 10 Minuten Deathmatch nur mit Einzelschüssen.",
    },
    "crosshair": {
        "title": "Fadenkreuz nicht vorbereitet", "area": "Aim", "weight": 1.0,
        "why": "Muss die Maus beim Auftauchen des Gegners noch weit wandern, schießt er zuerst.",
        "fix": "Halte das Fadenkreuz beim Laufen auf Kopfhöhe und genau dort, wo der nächste Gegner erscheinen kann.",
        "goal": "Vor jedem Peek liegt das Fadenkreuz schon auf Kopfhöhe am Winkel.",
        "drill": "10 Minuten Prefire-Map deiner Map: langsam jeden Winkel ablaufen, Fadenkreuz vor dem Peek auf den Kopfpunkt legen.",
    },
    "isolated": {
        "title": "Zu weit weg für Trades", "area": "Stellung", "weight": 1.0,
        "why": "Stirbst du allein, bekommt der Gegner den Kill gratis, weil niemand sofort zurückschießen kann.",
        "fix": "Nimm Duelle nur, wenn ein Mitspieler in etwa 2 Sekunden denselben Winkel peeken kann. Sonst warten oder zurückfallen.",
        "goal": "Kein Duell, wenn niemand traden kann.",
        "drill": "Eine Session lang vor jedem Peek auf das Radar schauen: Ist jemand nah genug? Wenn nicht, nicht peeken.",
    },
    "multi_angle": {
        "title": "Von mehreren Seiten angreifbar", "area": "Stellung", "weight": 1.1,
        "why": "Du kannst nur eine Richtung halten. Sind zwei Winkel offen, verlierst du gegen den zweiten.",
        "fix": "Stell dich so, dass immer nur ein Winkel offen ist, und arbeite Winkel nacheinander ab.",
        "goal": "Immer nur ein offener Winkel.",
        "drill": "Leerer Server: an deinen Standardpositionen zählen, aus wie vielen Richtungen du sichtbar bist. Position verschieben, bis es nur eine ist.",
    },
    "repeek": {
        "title": "Unnötiger Re-Peek", "area": "Stellung", "weight": 1.3,
        "why": "Nach dem ersten Kontakt kennt der Gegner deine Position und wartet mit fertigem Fadenkreuz.",
        "fix": "Nach Kill oder Treffer in Deckung bleiben und die Position wechseln, oder nur mit Flash oder Mitspieler erneut peeken.",
        "goal": "Nach jedem Kontakt erst die Position wechseln, dann wieder peeken.",
        "drill": "Eine Session mit fester Regel: nach jedem Kontakt mindestens 3 Schritte versetzen, bevor du wieder peekst.",
    },
    "static": {
        "title": "Zu lange am selben Platz", "area": "Stellung", "weight": 1.0,
        "why": "Sobald du geschossen hast, wissen die Gegner, wo du stehst, und kommen vorbereitet.",
        "fix": "Lege dir zu jeder Position eine zweite fest und wechsle nach dem ersten Kontakt dorthin.",
        "goal": "Nach den ersten Schüssen weiterziehen.",
        "drill": "Für jeden Spot deiner Map zwei Positionen mit Rückweg aufschreiben und im nächsten Match bewusst wechseln.",
    },
    "bad_flash": {
        "title": "Wirkungslose Flashes", "area": "Granaten", "weight": 0.6,
        "why": "Eine Flash ohne geblendeten Gegner kostet Geld und verrät dich. Trifft sie Mitspieler, schwächt sie das Team.",
        "fix": "Wirf Flashes so, dass sie erst direkt im Winkel des Gegners aufgehen, sag sie an und peeke sofort danach.",
        "goal": "Flash nur, wenn sofort jemand peekt.",
        "drill": "Pro Map drei Pop-Flashes für deine Hauptpositionen lernen und auf einem leeren Server je 10-mal werfen.",
    },
    "unused_util": {
        "title": "Granaten beim Tod noch übrig", "area": "Granaten", "weight": 0.5,
        "why": "Granaten in der Tasche helfen niemandem. Früher geworfen hätten sie das Duell leichter gemacht.",
        "fix": "Plane schon in der Freeze-Time, wofür jede Granate ist, und wirf sie vor dem ersten Duell.",
        "goal": "Mindestens eine Granate vor dem ersten Duell werfen.",
        "drill": "Ein Match lang Ziel: nie mit mehr als einer Granate sterben.",
    },
}

NEEDS_SIGHT = ("crosshair", "repeek")

PLACES = {
    "BombsiteA": "A-Spot", "BombsiteB": "B-Spot", "CTSpawn": "CT-Spawn", "TSpawn": "T-Spawn",
    "TopofMid": "Top Mid", "Middle": "Mid", "MidDoors": "Mid Doors", "": "unbekannter Ort",
}


def place_name(raw: str) -> str:
    if raw in PLACES:
        return PLACES[raw]
    return re.sub(r"(?<=[a-z])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])", " ", raw)

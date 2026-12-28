from pathlib import Path

import pytest

from coach import advice
from coach.llm import grounded

DEMO = Path(__file__).parent.parent / "testdata" / "test_demo.dem"


def scene(kind, **facts):
    base = {"Seite": "CT", "Ort": "Mid", "Sekunden seit Rundenstart": 40, "Lage": "3 gegen 2", "Leben": 80, "Waffe": "ak47"}
    return {"id": "S1", "type": kind, "round": 4, "severity": 2, "tick": 1, "text": "x", "others": ["Gegner"], "facts": base | facts}


def test_repeek_tip_follows_the_situation():
    done = advice.tip(scene("repeek", Vorher="dem Kill an X", **{"Sekunden nach erstem Kontakt": 5}))
    hurt = advice.tip(scene("repeek", Vorher="dem ersten Treffer auf dich", Leben=20, **{"Sekunden nach erstem Kontakt": 5}))
    assert "3 gegen 2" in done and "20 HP" in hurt and done != hurt


def test_hopeless_rounds_suggest_saving():
    f = lambda lage: advice.tip(scene("isolated", Lage=lage, Mitspieler="X", **{"Nächster Mitspieler in Metern": 30, "Erster Tod der Runde": "nein"}))
    assert "retten" in f("2 gegen 5") and "retten" not in f("3 gegen 4") and "vorne" in f("4 gegen 2")


def test_place_names_are_readable():
    from coach.knowledge import place_name
    assert [place_name(x)["de"] for x in ("TRamp", "PalaceInterior", "BombsiteA", "Shop")] == ["T Ramp", "Palace Interior", "A-Spot", "Shop"]


def test_moving_shot_tip_depends_on_speed_and_jump():
    f = lambda pct, air="nein", gun="ak47": advice.tip(scene("moving_shot", Waffe=gun, **{"Tempo beim Schuss in Prozent": pct, "Im Sprung": air, "Abstand in Metern": 15}))
    assert "voll gelaufen" in f(95) and "zu früh" in f(45) and "Sprung" in f(95, "ja") and "AWP" in f(95, gun="awp")


@pytest.fixture(scope="module", params=["de", "en"])
def reports(request):
    if not DEMO.exists():
        pytest.skip("Test-Replay fehlt")
    from coach.demo import load_match
    from coach.report import build_report, localize
    from coach.sight import load_checker
    m = load_match(DEMO)
    c = load_checker(m.map_name)
    return [localize(build_report(m, p["steamid"], c), request.param) for p in m.players]


def test_every_real_scene_gets_a_grounded_tip(reports):
    for r in reports:
        assert set(r["tips"]) == {s["id"] for s in r["scenes"]}
        for s in r["scenes"]:
            assert grounded(r["tips"][s["id"]], s), (s["text"], r["tips"][s["id"]])


def test_answers_in_english(reports):
    r = max(reports, key=lambda r: len(r["scenes"]))
    ask = lambda q, n=None: advice.answer(r, q, n, "en")
    assert "not analysed" in ask("What happened in round 30?") and ask("round 2").startswith("Round 2")
    assert "Drill" in ask("How can I improve?") and ask("What went wrong in this round?", 3).startswith("Round 3")
    assert "cannot answer" in ask("What is the capital of France?")
    assert ask("How is my aim?") != ask("Did I throw good flashes?")


def test_answers(reports):
    r = max(reports, key=lambda r: len(r["scenes"]))
    assert "nicht ausgewertet" in advice.answer(r, "Was war in Runde 30?")
    assert "tötet" in advice.answer(r, "wer hat mich in runde 2 getötet") or "Runde 2" in advice.answer(r, "runde 2")
    assert "Übung" in advice.answer(r, "Wie kann ich mich verbessern?")
    assert "Runde 3" in advice.answer(r, "Was war in dieser Runde los?", 3)
    assert "kann ich aus den Messwerten nicht" in advice.answer(r, "Wie wird das Wetter?")

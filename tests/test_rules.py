import numpy as np

from coach.rules import Analysis


def dead_after(tick, *players):
    def fn(h):
        for p in players:
            h[tick:, p - 1] = 0
    return fn


def run_x(speed):
    def fn(x):
        x[:, 0] = np.arange(len(x)) * speed / 64 - 500
    return fn


def test_moving_shot_hit_and_near_miss(make, world, shot):
    fast = make(events={"shots": [shot(500)]}, y=lambda y: y.__setitem__((slice(None), 0), np.arange(len(y)) * 200 / 64 - 1562))
    s = Analysis(fast, "1", world()).moving_shot()
    assert len(s) == 1 and s[0].facts["Tempo beim Schuss in Prozent"] == 93 and s[0].severity == 2
    slow = make(events={"shots": [shot(500)]}, y=lambda y: y.__setitem__((slice(None), 0), np.arange(len(y)) * 60 / 64 - 468))
    a = Analysis(slow, "1", world())
    assert a.moving_shot() == [] and a.metrics["Saubere erste Schüsse"]["wert"] == 100


def test_moving_shot_ignores_sprays_hits_and_prefire(make, world, shot, hurt):
    move = lambda y: y.__setitem__((slice(None), 0), np.arange(len(y)) * 200 / 64 - 1562)
    spray = make(events={"shots": [shot(500), shot(506), shot(512)]}, y=move)
    assert len(Analysis(spray, "1", world()).moving_shot()) == 1
    assert Analysis(make(events={"shots": [shot(500)], "damages": [hurt(501, 1, 3)]}, y=move), "1", world()).moving_shot() == []
    assert Analysis(make(events={"shots": [shot(500)]}, y=move), "1", world(lambda a, b: True)).moving_shot() == []


def crosshair_match(make, kill, hurt, pitch):
    return make(events={"damages": [hurt(1030, 3, 1)], "kills": [kill(1040, 3, 1)]}, health=dead_after(1040, 1),
                x=lambda x: x[:1000].__setitem__((slice(None), slice(2, 4)), 5000), pitch=lambda p: p.__setitem__((slice(None), 0), pitch))


def test_crosshair_too_low_and_ok(make, world, kill, hurt):
    hidden = world(lambda a, b: b[0] > 4000 or b[1] > 50)
    s = Analysis(crosshair_match(make, kill, hurt, 8), "1", hidden).crosshair()
    assert len(s) == 1 and s[0].tick == 1000 and s[0].severity == 3 and "zu tief" in s[0].text["de"] and "too low" in s[0].text["en"]
    a = Analysis(crosshair_match(make, kill, hurt, 1), "1", hidden)
    assert a.crosshair() == [] and a.metrics["Höhenfehler beim Kontakt"]["wert"] == 1.0


def test_isolated(make, kill):
    far = lambda x: x.__setitem__((slice(None), 1), -900)
    s = Analysis(make(events={"kills": [kill(1000, 3, 1)]}, x=far, health=dead_after(1000, 1)), "1").isolated()
    assert len(s) == 1 and s[0].severity == 3 and s[0].facts["Nächster Mitspieler in Metern"] == 17
    near = make(events={"kills": [kill(1000, 3, 1)]}, health=dead_after(1000, 1))
    traded = make(events={"kills": [kill(1000, 3, 1, True)]}, x=far, health=dead_after(1000, 1))
    alone = make(events={"kills": [kill(1000, 3, 1)]}, x=far, health=dead_after(900, 1, 2))
    for m in (near, traded, alone):
        assert Analysis(m, "1").isolated() == []


def test_multi_angle(make, world, kill):
    ev = {"kills": [kill(1000, 3, 1)]}
    behind = lambda x: x.__setitem__((slice(None), 3), -1000)
    s = Analysis(make(events=ev, x=behind, health=dead_after(1000, 1)), "1", world()).multi_angle()
    assert len(s) == 1 and s[0].facts["Gegner mit Sicht auf dich"] == 2 and s[0].severity == 3
    assert Analysis(make(events=ev, health=dead_after(1000, 1)), "1", world()).multi_angle() == []
    turned = make(events=ev, yaw=lambda y: y.__setitem__((slice(None), 0), 180), health=dead_after(1000, 1))
    assert "von hinten" in Analysis(turned, "1").multi_angle()[0].text["de"]


def test_repeek_and_static_exclude_each_other(make, world, kill, hurt):
    ev = {"damages": [hurt(700, 1, 4)], "kills": [kill(700, 1, 4), kill(1000, 3, 1)]}
    hide = lambda x: x[720:950].__setitem__((slice(None), 2), 5000)
    gone = lambda h: (h[700:].__setitem__((slice(None), 3), 0), h[1000:].__setitem__((slice(None), 0), 0))
    wall = world(lambda a, b: b[0] > 4000)
    a = Analysis(make(events=ev, x=hide, health=gone), "1", wall)
    s = a.repeek()
    assert len(s) == 1 and s[0].severity == 3 and "Kill an P4" in s[0].text["de"] and a.static() == []
    never_hidden = Analysis(make(events=ev, health=gone), "1", wall)
    assert never_hidden.repeek() == []


def test_static(make, world, kill, shot):
    ev = {"shots": [shot(500)], "kills": [kill(1200, 3, 1)]}
    a = Analysis(make(events=ev, health=dead_after(1200, 1)), "1", world())
    a.repeek()
    assert a.static()[0].facts["Sekunden am selben Platz"] == 10
    moved = Analysis(make(events=ev, x=run_x(60), health=dead_after(1200, 1)), "1", world())
    moved.repeek()
    assert moved.static() == []


def test_bad_flash(make):
    g = {"type": "flashbang", "thrower_steamid": "1", "end_tick": 600}
    blind = lambda v, side, d: {"tick": 600, "attacker_steamid": "1", "attacker_side": "T", "victim_steamid": v, "victim_side": side, "victim_name": f"P{v}", "duration": d}
    run = lambda *b: Analysis(make(events={"grenades": [g], "blinds": list(b)}), "1").bad_flash()
    assert run()[0].severity == 1
    assert run(blind("2", "T", 2.0))[0].severity == 3
    assert run(blind("3", "CT", 2.0)) == []


def test_unused_util(make, kill):
    two = lambda f: f.__setitem__((slice(None), 0), 2)
    late, early = {"kills": [kill(2000, 3, 1)]}, {"kills": [kill(600, 3, 1)]}
    assert Analysis(make(events=late, flashbangs=two, health=dead_after(2000, 1)), "1").unused_util()[0].facts["Übrige Granaten"] == 2
    assert Analysis(make(events=early, flashbangs=two, health=dead_after(600, 1)), "1").unused_util() == []


def test_smoke_blocks_sight(make, world):
    m = make(events={"smokes": [{"start_tick": 0, "end_tick": 500, "x": 500.0, "y": 0.0, "z": 0.0}]})
    sight = Analysis(m, "1", world()).sight
    assert sight.matrix(np.array([200, 600]), 0, [2]).ravel().tolist() == [False, True]


def test_run_without_geometry_numbers_scenes(make, kill):
    s = Analysis(make(events={"kills": [kill(1000, 3, 1)]}, x=lambda x: x.__setitem__((slice(None), 1), -900), health=dead_after(1000, 1)), "1").run()
    assert [x.id for x in s] == [f"S{n}" for n in range(1, len(s) + 1)] and s


def test_player_without_rounds_gets_an_empty_report(make):
    from coach.report import build_report, scoreboard
    def gone(side): side[:, 0] = ""
    m = make(side=gone)
    reports = {p["steamid"]: build_report(m, p["steamid"]) for p in m.players}
    row = scoreboard(m, reports)[0]
    assert reports["1"]["scenes"] == [] and row["won"] == 0 and row["ratings"] == {"Aim": None, "Stellung": None, "Granaten": None}


def test_ratings_count_rounds_without_mistakes(make, kill):
    from coach.report import build_report
    def far(x): x[:, 1] = 5000
    rep = build_report(make(x=far, events={"kills": [kill(1000, 3, 1)]}), "1")
    assert "isolated" in {s["type"] for s in rep["scenes"]} and rep["ratings"]["Stellung"] == 0 and rep["rounds"][0]["died"]

import gzip
import importlib
import json
import re
import time
from pathlib import Path

import pytest

from coach.lang import T

DEMO = Path(__file__).parent.parent / "testdata" / "test_demo.dem"
SCENE = {"id": "S1", "type": "repeek", "round": 7, "text": "3 s nach dem Kill", "facts": {"Leben": 42, "Ort": "Mid", "Lage": "1 gegen 3"}, "others": []}


def test_check_tips_drops_unknown_scenes_and_invented_numbers():
    from coach.llm import check_tips
    s = {"S1": SCENE}
    tip = lambda i, t: {"tipps": [{"szene": i, "tipp": t}]}
    assert check_tips(tip("S1", "Mit 42 HP bleibst du in Deckung."), s) == {"S1": "Mit 42 HP bleibst du in Deckung."}
    assert check_tips(tip("S9", "Text"), s) == {}
    assert check_tips(tip("S1", "Du hattest 87 HP."), s) == {}
    assert check_tips(tip("S1", 'Die tats{"ä}che ist, warte.'), s) == {}
    heart = {"S1": SCENE | {"others": ["Trahun <3 V"]}}
    assert check_tips(tip("S1", "Trahun <3 V wartet auf dich."), heart)
    for junk in (None, [], {"tipps": None}, {"tipps": ["x", {"szene": "S1"}]}):
        assert check_tips(junk, s) == {}


def test_batches_never_mix_mistake_types():
    from coach.llm import batches
    scenes = [{"id": n, "type": t} for n, t in enumerate(["a", "b"] * 5 + ["c"])]
    got = batches(scenes)
    assert all(len({s["type"] for s in b}) == 1 and len(b) <= 4 for b in got)
    assert sorted(s["id"] for b in got for s in b) == list(range(11))


def test_chat_flags_invented_numbers(monkeypatch):
    from coach import llm
    class Reply:
        def __init__(self, text): self.text = text
        def __enter__(self): return self
        def __exit__(self, *a): pass
        def raise_for_status(self): pass
        def iter_lines(self): return ["data: " + json.dumps({"choices": [{"delta": {"content": self.text}}]}), "data: [DONE]"]
    monkeypatch.setattr(llm, "ensure_model", lambda: "m")
    ask = lambda text: "".join(llm.chat_stream([{"role": "user", "content": "Runde 5, 42 HP"}]))
    for text, flagged in (("In Runde 5 hattest du 42 HP.", False), ("Du hattest 87 HP.", True)):
        monkeypatch.setattr(llm.httpx, "stream", lambda *a, _t=text, **k: Reply(_t))
        assert ("Hinweis:" in ask(text)) is flagged


def test_map_setup_stays_in_its_folder(tmp_path):
    import io
    import zipfile
    from coach.maps import unpack
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        for name in ("de_mirage.mesh", "../../evil.mesh", "note.txt"):
            z.writestr(name, "x")
    assert unpack(buf.getvalue(), tmp_path / "a" / "b") == 2
    assert sorted(f.name for f in tmp_path.rglob("*") if f.is_file()) == ["de_mirage.mesh", "evil.mesh"]
    assert not (tmp_path / "evil.mesh").exists()


def test_overview_levels():
    from coach.radar import parse_overview
    o = parse_overview('"x"{ "pos_x" "-3453" // c\n "pos_y" "2887" "scale" "7" "verticalsections" { "default" { "AltitudeMax" "10000" "AltitudeMin" "-495" } "lower" { "AltitudeMax" "-495" "AltitudeMin" "-10000" } } }')
    assert o["x"] == -3453 and o["levels"][1] == {"name": "lower", "max": -495.0, "min": -10000.0}


@pytest.fixture
def client(tmp_path, monkeypatch):
    from starlette.testclient import TestClient
    from coach import config, radar, server, store
    for mod in (config, radar, server, store):
        monkeypatch.setattr(mod, "DATA", tmp_path)
    return TestClient(server.app, base_url="http://127.0.0.1:8765", headers={"x-lang": "de"})


def test_foreign_host_and_origin_rejected(client):
    assert client.get("/api/matches").status_code == 200
    assert client.get("/api/matches", headers={"host": "evil.example"}).status_code == 403
    assert client.get("/api/matches", headers={"origin": "http://evil.example"}).status_code == 403


def test_bad_uploads_are_explained_and_cleaned_up(client, tmp_path):
    for body in (b"", b"hello world", gzip.compress(b"nope"), b"\x1f\x8bkaputt", b"PBDEMS2\0" + b"\1" * 99):
        r = client.post("/api/matches", content=body, headers={"x-filename": "a.dem"})
        assert r.status_code == 422 and r.json()["detail"]
    assert client.get("/api/matches").json() == [] and list((tmp_path / "matches").iterdir()) == []


@pytest.mark.skipif(not DEMO.exists(), reason="Test-Replay fehlt")
def test_full_flow_without_ai(client, monkeypatch):
    from coach import llm
    def off(*a, **k):
        raise AssertionError("Ohne Zustimmung darf keine KI starten")
    monkeypatch.setattr(llm, "ensure_model", off)
    monkeypatch.setattr(llm, "_lms", off)
    r = client.post("/api/matches", content=gzip.compress(DEMO.read_bytes(), 1), headers={"x-filename": "..%2F..%2Fx.dem.gz"})
    assert r.status_code == 200, r.text
    m = r.json()
    assert m["map"] == "de_mirage" and m["file"] == "x.dem.gz" and len(m["info"]["players"]) == 10
    me = next(p["steamid"] for p in m["info"]["players"] if p["name"] == "Dog")
    url = f"/api/matches/{m['id']}"
    players = {p["steamid"]: p for p in m["info"]["players"]}
    for sid, p in players.items():  # alle Analysen sind nach dem Hochladen fertig
        ready = client.get(f"{url}/report/{sid}").json()
        assert ready["ratings"] == p["ratings"] and all(0 <= v <= 100 for v in p["ratings"].values())
        assert sum(r["kills"] for r in ready["rounds"]) <= p["kills"]
    assert {p["won"] for p in players.values()} == {2, 7}
    assert client.get("/api/app").json()["me"] is None
    assert client.post(f"{url}/me/123").status_code == 404 and client.post(f"{url}/me/{me}").status_code == 200
    assert client.get("/api/app").json()["me"] == me

    def run(query=""):
        client.post(f"{url}/analyse/{me}{query}")
        for _ in range(200):
            if client.get(f"{url}/status/{me}").json()["state"] != "running":
                break
            time.sleep(0.1)
        return client.get(f"{url}/report/{me}").json()
    rep = run()
    ids = {s["id"] for s in rep["scenes"]}
    assert len(rep["weaknesses"]) == 3 and all(set(w["scenes"]) <= ids and w["analysis"] and w["goal"] for w in rep["weaknesses"])
    assert set(rep["tips"]) == ids and rep["summary"] and rep["ai"] == {"used": False, "note": ""}
    rnd = client.get(f"{url}/rounds/1").json()
    assert len(rnd["players"]) == 10 and len(rnd["ticks"]) == len(rnd["players"][0]["x"])
    english = client.get(f"{url}/report/{me}", headers={"x-lang": "en"}).json()
    assert {s["id"]: s["facts"]["Seite"] for s in english["scenes"]} == {s["id"]: s["facts"]["Seite"] for s in rep["scenes"]}
    assert not re.search(r"[äöüß„]|\b(der|und|nicht|Runde|Gegner|gegen|Mitspieler|bei)\b", ohne_namen(english, players)), "Deutsch im englischen Bericht"
    assert "Round 9" in client.post(f"{url}/chat/{me}", json={"text": "What happened in round 9?"}, headers={"x-lang": "en"}).json()["t"]
    said = client.post(f"{url}/chat/{me}", json={"text": "Was war in Runde 9?"}).json()["t"]
    assert "Runde 9" in said and "[S" in said

    def missing():
        raise llm.LLMError(T("Modell fehlt.", "Model missing."))
    monkeypatch.setattr(llm, "ensure_model", missing)
    again = run("?ai=true")
    assert "Modell fehlt." in again["ai"]["note"] and again["tips"] == rep["tips"]
    assert client.delete(url).status_code == 200 and client.get("/api/matches").json() == []


def ohne_namen(report, players) -> str:
    """Alle angezeigten Texte, ohne Spielernamen und ohne die internen Schlüssel."""
    def texts(x):
        if isinstance(x, str):
            yield x
        elif isinstance(x, dict):
            yield from (t for k, v in x.items() if k not in ("area", "Im Sprung", "Duell verloren") for t in texts(v))
        elif isinstance(x, list):
            yield from (t for v in x for t in texts(v))
    text = "\n".join(texts(report))
    for p in sorted(players.values(), key=lambda p: -len(p["name"])):
        text = text.replace(p["name"], "X")
    return text


def test_first_language_comes_from_windows(monkeypatch):
    winreg = pytest.importorskip("winreg")
    from coach.lang import pick, system_lang
    for names, want in ((["en-US", "de-DE"], "de"), (["de-CH"], "de"), (["fr-FR", "en-GB"], "en"), ([], "en")):
        monkeypatch.setattr(winreg, "QueryValueEx", lambda key, name, names=names: (names, 7))
        assert system_lang() == want
    monkeypatch.setattr(winreg, "QueryValueEx", lambda key, name: (_ for _ in ()).throw(OSError()))
    assert system_lang() == "en"
    assert pick({"a": [T("eins", "one")], "de": 1}, "en") == {"a": ["one"], "de": 1}


def test_language_is_remembered_and_errors_follow_it(client):
    assert client.post("/api/lang/en").status_code == 200 and client.get("/api/app").json()["lang"] == "en"
    assert client.post("/api/lang/xx").status_code == 404
    assert client.delete("/api/matches/nix").json()["detail"] == "Match nicht gefunden."
    assert client.delete("/api/matches/nix", headers={"x-lang": "en"}).json()["detail"] == "Match not found."
    assert client.delete("/api/matches/nix", headers={"x-lang": "fr"}).json()["detail"] == "Match not found."  # dann gilt die gespeicherte


@pytest.mark.skipif(not DEMO.exists(), reason="Test-Replay fehlt")
def test_old_matches_are_upgraded_when_opened(client, tmp_path):
    from coach import store
    m = client.post("/api/matches", content=DEMO.read_bytes()).json()
    me, url = m["info"]["players"][0]["steamid"], f"/api/matches/{m['id']}"
    store.save_report(m["id"], me, {"scenes": [], "tips": {}})  # Aufbau aus Version 2.2 und älter
    (store.folder(m["id"]) / "rounds" / "1.json").write_text("{}")
    assert client.get(f"{url}/status/{me}").json()["state"] == "none" and client.get(f"{url}/report/{me}").status_code == 404
    client.post(f"{url}/analyse/{me}")
    for _ in range(200):
        if client.get(f"{url}/status/{me}").json()["state"] != "running":
            break
        time.sleep(0.1)
    assert client.get(f"{url}/report/{me}").json()["tips"] is not None and client.get(f"{url}/rounds/1").json()["nades"]


def test_map_download_is_checked(tmp_path, monkeypatch):
    from contextlib import contextmanager
    from coach import maps
    class Reply:
        def raise_for_status(self): pass
        def iter_bytes(self, n): return [b"falsch"]
    monkeypatch.setattr(maps, "GEOMETRY", tmp_path)
    monkeypatch.setattr(maps.httpx, "stream", contextmanager(lambda *a, **k: iter([Reply()])))
    monkeypatch.setattr(maps, "state", {"state": "running", "done": 0, "size": 1, "error": ""})
    maps._work()
    assert maps.state["state"] == "error" and "verändert" in maps.state["error"]["de"] and not maps.installed()


@pytest.mark.skipif(not DEMO.exists(), reason="Test-Replay fehlt")
def test_truncated_demo_does_not_crash(client):
    r = client.post("/api/matches", content=DEMO.read_bytes()[:20_000_000], headers={"x-filename": "cut.dem"})
    assert r.status_code in (200, 422)

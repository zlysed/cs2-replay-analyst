import pytest
from fastapi.testclient import TestClient

GAME = "steamapps/common/Counter-Strike Global Offensive/game/csgo"


@pytest.fixture
def steam(tmp_path, monkeypatch):
    """Steam in einem Ordner, CS2 in einer zweiten Bibliothek."""
    from coach import steam
    main, extra = tmp_path / "Steam", tmp_path / "Spiele ü"
    (main / "steamapps").mkdir(parents=True)
    (extra / GAME).mkdir(parents=True)
    entry = lambda n, p: f'"{n}"\n{{\n\t"path"\t\t"{str(p).replace(chr(92), chr(92) * 2)}"\n}}\n'
    (main / "steamapps" / "libraryfolders.vdf").write_text('"libraryfolders"\n{\n' + entry(0, main) + entry(1, tmp_path / "weg") + entry(2, extra) + "}", "utf8")
    monkeypatch.setattr(steam, "steam_roots", lambda: [main])
    return steam, extra / GAME


def test_finds_replays_in_second_library(steam):
    mod, game = steam
    (game / "replays").mkdir()
    assert mod.replay_folder() == game / "replays"


def test_says_why_there_is_no_folder(steam, monkeypatch, tmp_path):
    mod, _ = steam
    with pytest.raises(FileNotFoundError, match="noch kein Replay"):
        mod.replay_folder()
    monkeypatch.setattr(mod, "steam_roots", lambda: [tmp_path / "leer"])
    with pytest.raises(FileNotFoundError, match="nicht gefunden"):
        mod.replay_folder()


def test_open_only_for_the_app_itself(steam, monkeypatch):
    from coach import server
    mod, game = steam
    opened = []
    monkeypatch.setattr(mod.os, "startfile", opened.append, raising=False)
    client = TestClient(server.app, base_url=f"http://127.0.0.1:{server.PORT}", headers={"x-lang": "de"})
    assert client.post("/api/replays/open").status_code == 404
    (game / "replays").mkdir()
    assert client.post("/api/replays/open", headers={"origin": "https://example.com"}).status_code == 403
    assert opened == []
    assert client.post("/api/replays/open").status_code == 200
    assert opened == [game / "replays"]

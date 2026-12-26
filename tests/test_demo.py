from pathlib import Path

import numpy as np
import pytest

from coach.demo import DemoError, load_match

DEMO = Path(__file__).parent.parent / "testdata" / "test_demo.dem"


@pytest.fixture(scope="module")
def match():
    if not DEMO.exists():
        pytest.skip("Test-Replay fehlt")
    return load_match(DEMO)


def test_real_demo_basics(match):
    assert match.map_name == "de_mirage"
    assert len(match.players) == 10
    assert all(p["steamid"] != "0" for p in match.players)
    assert [r["num"] for r in match.rounds] == list(range(1, 10))


def test_speed_is_plausible(match):
    live = match.i(match.rounds[0]["live"]), match.i(match.rounds[0]["end"])
    s = match.speed[live[0]:live[1]]
    assert 200 < np.percentile(s, 99) < 330


def test_teams_are_five_each(match):
    r = match.rounds[0]
    assert len(match.enemies(r, 0)) == 5 and len(match.mates(r, 0)) == 4


def test_broken_file_gives_readable_error(tmp_path):
    f = tmp_path / "x.dem"
    f.write_bytes(b"PBDEMS2\0" + b"\1" * 500)
    with pytest.raises(DemoError):
        load_match(f)

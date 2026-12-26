import numpy as np
import pytest

from coach.demo import Match


class OpenWorld:
    """Ersatz-Geometrie: alles frei, außer blocked(a, b) sagt nein."""
    def __init__(self, blocked=lambda a, b: False):
        self.blocked = blocked

    def is_visible_many(self, a, b, threads=None):
        return [not self.blocked(x, y) for x, y in zip(a, b)]


@pytest.fixture
def world():
    return OpenWorld


@pytest.fixture
def make():
    """Ich (id 1, T) und id 2 (T) gegen id 3 und 4 (CT). Eine Runde, 64 Ticks/s, 40 s."""
    def build(T=2560, events=None, **fields):
        P = 4
        zeros = lambda t=np.float32: np.zeros((T, P), t)
        data = {k: zeros() for k in ("x", "y", "z", "yaw", "pitch")}
        data |= {k: zeros(np.int32) for k in ("armor", "equipment_value", "flashbangs", "smoke_grenades", "he_grenades", "fire_grenades")}
        data |= {k: zeros(bool) for k in ("is_crouched", "is_jumping", "is_scoped")}
        data["health"] = np.full((T, P), 100, np.int32)
        data["x"][:] = [0, 100, 1000, 1000]
        data["y"][:, 3] = 100
        data["side"] = np.array([["T", "T", "CT", "CT"]] * T, object)
        data["active_weapon"] = np.full((T, P), "ak47", object)
        data["place"] = np.full((T, P), "BombsiteA", object)
        for name, fn in fields.items():
            fn(data[name])
        ev = {k: [] for k in ("kills", "damages", "shots", "blinds", "smokes", "fires", "bomb", "grenades")} | (events or {})
        return Match("test", 64.0, [{"steamid": str(n), "name": f"P{n}"} for n in range(1, 5)],
                     [{"num": 1, "start": 0, "live": 0, "end": T - 1, "winner": "T", "reason": ""}], np.arange(T), data, ev)
    return build


def _side(n):
    return "T" if n < 3 else "CT"


@pytest.fixture
def kill():
    return lambda tick, a, v, traded=False: {"tick": tick, "attacker_steamid": str(a), "victim_steamid": str(v), "attacker_side": _side(a),
                                             "victim_side": _side(v), "victim_name": f"P{v}", "victim_traded": traded, "weapon": "ak47"}


@pytest.fixture
def hurt():
    return lambda tick, a, v: {"tick": tick, "attacker_steamid": str(a), "victim_steamid": str(v), "attacker_side": _side(a),
                               "victim_side": _side(v), "weapon": "ak47"}


@pytest.fixture
def shot():
    return lambda tick, n=1, weapon="ak47": {"tick": tick, "steamid": str(n), "weapon": weapon, "scoped": False}

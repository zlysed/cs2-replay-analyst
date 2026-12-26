"""Wer kann wen sehen? Kartengeometrie plus aktive Smokes."""
import numpy as np

from .config import geometry_file

EYE, EYE_CROUCH, CHEST = 64.0, 46.0, 40.0
SMOKE_RADIUS, SMOKE_HEIGHT = 130.0, 60.0


def load_checker(map_name: str):
    path = geometry_file(map_name)
    if not path:
        return None
    from awpy import VisibilityChecker
    try:
        return VisibilityChecker(path)
    except Exception:
        return None


def view_vector(yaw, pitch) -> np.ndarray:
    y, p = np.radians(yaw), np.radians(pitch)
    return np.stack([np.cos(p) * np.cos(y), np.cos(p) * np.sin(y), -np.sin(p)], axis=-1)


def angle_between(a, b) -> np.ndarray:
    a, b = np.asarray(a, float), np.asarray(b, float)
    n = np.linalg.norm(a, axis=-1) * np.linalg.norm(b, axis=-1)
    return np.degrees(np.arccos(np.clip((a * b).sum(-1) / np.maximum(n, 1e-6), -1, 1)))


class Sight:
    def __init__(self, match, checker=None):
        self.m, self.checker = match, checker
        self.known = checker is not None
        self.smokes = [s for s in match.events.get("smokes", []) if s.get("x") is not None]

    def eye(self, i, p) -> np.ndarray:
        d = self.m.data
        h = np.where(d["is_crouched"][i, p], EYE_CROUCH, EYE)
        return np.stack([d["x"][i, p], d["y"][i, p], d["z"][i, p] + h], axis=-1).astype(float)

    def matrix(self, idx: np.ndarray, me: int, others: list[int]) -> np.ndarray:
        """(len(idx), len(others)) – freie Sichtlinie zu Kopf oder Brust, beide am Leben."""
        out = np.zeros((len(idx), len(others)), bool)
        if not self.known or not len(idx) or not others:
            return out
        hp = self.m.data["health"]
        a = self.eye(idx, me)
        for c, q in enumerate(others):
            head = self.eye(idx, q)
            ok = (hp[idx, me] > 0) & (hp[idx, q] > 0) & np.isfinite(a).all(1) & np.isfinite(head).all(1)
            if not ok.any():
                continue
            s, h = a[ok], head[ok]
            chest = h.copy()
            chest[:, 2] -= EYE - CHEST
            vis = self._clear(s, h) | self._clear(s, chest)
            vis &= ~self._smoked(s, h, self.m.ticks[idx[ok]])
            out[ok, c] = vis
        return out

    def _clear(self, a, b) -> np.ndarray:
        return np.asarray(self.checker.is_visible_many(a, b, threads=4), dtype=bool)

    def _smoked(self, a, b, ticks) -> np.ndarray:
        hit = np.zeros(len(a), bool)
        d = b - a
        dd = np.maximum((d * d).sum(1), 1e-6)
        for s in self.smokes:
            on = (ticks >= s["start_tick"] + self.m.sec(0.6)) & (ticks <= (s["end_tick"] or 0))
            if on.any():
                c = np.array([s["x"], s["y"], s["z"] + SMOKE_HEIGHT])
                t = np.clip(((c - a) * d).sum(1) / dd, 0, 1)
                hit |= on & (np.linalg.norm(a + d * t[:, None] - c, axis=1) < SMOKE_RADIUS)
        return hit

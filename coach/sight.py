"""Wer kann wen sehen? Kartengeometrie plus aktive Smokes."""
import os

import numpy as np

from .config import geometry_file

RAYS, FOV, FAR = 15, 90.0, 3000.0  # Sichtkegel: Strahlen, Öffnung in Grad, Reichweite in Units
THREADS = max(2, (os.cpu_count() or 4) // 2)  # höchstens der halbe Prozessor, falls CS2 nebenher läuft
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

    def cones(self, idx: np.ndarray, p: int) -> np.ndarray:
        """(len(idx), RAYS) – wie weit jeder Strahl im Blickfeld bis zur nächsten Wand reicht, 255 = FAR."""
        out = np.zeros((len(idx), RAYS), np.uint8)
        d = self.m.data
        eye = self.eye(idx, p)
        ok = np.flatnonzero((d["health"][idx, p] > 0) & np.isfinite(eye).all(1))
        if not self.known or not len(ok):
            return out
        yaw = np.radians(np.nan_to_num(d["yaw"][idx[ok], p])[:, None] + np.linspace(FOV / 2, -FOV / 2, RAYS))
        # Waagerecht schauen, an Rampen und Treppen zusätzlich entlang der echten Blickhöhe
        slope = np.clip(-np.tan(np.radians(np.nan_to_num(d["pitch"][idx[ok], p]))), -0.35, 0.35)
        best = self._reach(eye[ok], yaw, np.zeros(len(ok)))
        tilted = np.flatnonzero(np.abs(slope) > 0.04)
        if len(tilted):
            best[tilted] = np.maximum(best[tilted], self._reach(eye[ok[tilted]], yaw[tilted], slope[tilted]))
        out[ok] = np.round(best * 255)
        return out

    def _reach(self, eye, yaw, slope) -> np.ndarray:
        """Anteil von FAR bis zum ersten Hindernis, durch Halbieren auf etwa 12 Units genau."""
        n = yaw.shape[1]
        a = np.repeat(eye, n, axis=0)
        way = np.stack([np.cos(yaw), np.sin(yaw), np.repeat(slope[:, None], n, 1)], -1).reshape(-1, 3) * FAR
        lo, hi = np.zeros(len(a)), np.ones(len(a))
        for _ in range(8):
            mid = (lo + hi) / 2
            free = self._clear(a, a + way * mid[:, None])
            lo, hi = np.where(free, mid, lo), np.where(free, hi, mid)
        return lo.reshape(-1, n)

    def _clear(self, a, b) -> np.ndarray:
        return np.asarray(self.checker.is_visible_many(a, b, threads=THREADS), dtype=bool)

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

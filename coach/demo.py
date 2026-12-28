"""Liest ein CS2-Replay in kompakte Tick-Matrizen und Ereignislisten."""
from dataclasses import dataclass, field

import numpy as np
import polars as pl

from .lang import T

FLOATS = ("x", "y", "z", "yaw", "pitch")
INTS = ("health", "armor", "equipment_value", "flashbangs", "smoke_grenades", "he_grenades", "fire_grenades")
BOOLS = ("is_crouched", "is_jumping", "is_scoped", "has_defuser")
STRINGS = ("active_weapon", "side", "place", "inventory", "primary_weapon", "secondary_weapon")
EVENTS = ("kills", "damages", "shots", "blinds", "smokes", "fires", "bomb")


class DemoError(Exception):
    """Replay nicht lesbar; das Textpaar ist für den Nutzer bestimmt."""


@dataclass
class Match:
    map_name: str
    tick_rate: float
    players: list[dict]                 # {"steamid": str, "name": str}
    rounds: list[dict]                  # num, start, live, end, winner, reason
    ticks: np.ndarray                   # (T,)
    data: dict[str, np.ndarray]         # Feld -> (T, P)
    events: dict[str, list[dict]] = field(default_factory=dict)
    stats: dict[str, dict] = field(default_factory=dict)

    def __post_init__(self):
        self._index = {p["steamid"]: n for n, p in enumerate(self.players)}
        self.speed = horizontal_speed(self.data["x"], self.data["y"], self.ticks, self.tick_rate)

    def i(self, tick: float) -> int:
        """Index des letzten aufgezeichneten Ticks <= tick."""
        return int(np.clip(np.searchsorted(self.ticks, tick, side="right") - 1, 0, len(self.ticks) - 1))

    def p(self, steamid) -> int | None:
        return self._index.get(str(steamid)) if steamid is not None else None

    def sec(self, seconds: float) -> int:
        return int(round(seconds * self.tick_rate))

    def get(self, name: str, tick: float, player: int):
        return self.data[name][self.i(tick), player]

    def pos(self, tick: float, player: int) -> np.ndarray:
        i = self.i(tick)
        return np.array([self.data[a][i, player] for a in "xyz"], dtype=float)

    def alive(self, tick: float) -> np.ndarray:
        return np.nan_to_num(self.data["health"][self.i(tick)]) > 0

    def round_at(self, tick: float) -> dict | None:
        for r in self.rounds:
            if r["live"] <= tick <= r["end"]:
                return r
        return None

    def side(self, rnd: dict, player: int) -> str:
        return self.data["side"][self.i(rnd["live"]), player] or ""

    def enemies(self, rnd: dict, player: int) -> list[int]:
        me = self.side(rnd, player)
        return [q for q in range(len(self.players)) if self.side(rnd, q) not in ("", me)]

    def mates(self, rnd: dict, player: int) -> list[int]:
        me = self.side(rnd, player)
        return [q for q in range(len(self.players)) if q != player and self.side(rnd, q) == me]


def horizontal_speed(x, y, ticks, rate) -> np.ndarray:
    """Tempo in Units/s über zwei Ticks. Replays enthalten es selbst nicht."""
    out = np.zeros_like(x, dtype=np.float32)
    if len(ticks) > 2:
        dt = (ticks[2:] - ticks[:-2])[:, None] / rate
        out[2:] = np.hypot(x[2:] - x[:-2], y[2:] - y[:-2]) / dt
    out = np.nan_to_num(out)
    out[out > 1000] = 0  # Respawn/Teleport
    return out


def _side(name) -> str:
    return {"terrorist": "T", "counter-terrorist": "CT"}.get(name, "")


def _clean(row: dict) -> dict:
    out = {}
    for k, v in row.items():
        if k.endswith("steamid"):
            v = str(v) if v else None
        elif k.endswith("side"):
            v = _side(v)
        elif k == "weapon" and v:
            v = v.removeprefix("weapon_")
        out[k] = v
    return out


def load_match(path) -> Match:
    from awpy import Demo

    try:
        demo = Demo(str(path))
        demo.load("rounds", "players", "kills", "damages", "shots", "blinds", "smokes", "fires", "grenades", "bomb", "stats")
        header, rate = demo.header, float(demo.tick_rate or 64)
        rounds = [
            {"num": r["round_num"], "start": r["start_tick"] or r["freeze_end_tick"], "live": r["freeze_end_tick"],
             "end": r["end_tick"], "winner": _side(r["winner_side"]), "reason": r["reason_name"]}
            for r in demo.rounds.iter_rows(named=True)
            if r["freeze_end_tick"] is not None and not r["is_knife_round"] and r["end_tick"] > r["freeze_end_tick"]
        ]
        if not rounds:
            raise DemoError(T("Im Replay ist keine vollständige Runde enthalten.", "The replay does not contain a complete round."))
        first, last = rounds[0]["start"], rounds[-1]["end"] + int(5 * rate)
        snaps = demo.snapshots(start_tick=first, end_tick=last)
        places = demo.ticks(["m_szLastPlaceName"])
    except DemoError:
        raise
    except Exception as exc:  # awpy meldet defekte Dateien mit verschiedenen Typen
        raise DemoError(T(f"Das Replay ist beschädigt oder unvollständig ({type(exc).__name__}).",
                          f"The replay is damaged or incomplete ({type(exc).__name__}).")) from exc

    roster = [{"steamid": str(r["steamid"]), "name": r["name"] or "?"}
              for r in demo.players.iter_rows(named=True) if r["steamid"]]
    seen = set(snaps.filter(pl.col("health") > 0)["steamid"].cast(pl.String).unique().to_list())
    players = [p for p in {p["steamid"]: p for p in roster}.values() if p["steamid"] in seen]
    if not players:
        raise DemoError(T("Im Replay wurden keine Spieler gefunden.", "No players were found in the replay."))

    ticks = snaps["tick"].unique().sort().to_numpy().astype(np.int64)
    col = {p["steamid"]: n for n, p in enumerate(players)}
    snaps = (snaps.with_columns(pl.col("steamid").cast(pl.String))
             .filter(pl.col("steamid").is_in(list(col)))
             .join(places.select(pl.col("tick").cast(pl.Int32), pl.col("steamid").cast(pl.String),
                                 pl.col("m_szLastPlaceName").alias("place")), on=["tick", "steamid"], how="left"))
    row = np.searchsorted(ticks, snaps["tick"].to_numpy())
    pcol = snaps["steamid"].replace_strict(col, return_dtype=pl.Int64).to_numpy()
    shape = (len(ticks), len(players))
    data = {}
    for f in FLOATS:
        data[f] = np.full(shape, np.nan, np.float32)
        data[f][row, pcol] = snaps[f].to_numpy()
    for f in INTS:
        data[f] = np.zeros(shape, np.int32)
        data[f][row, pcol] = snaps[f].fill_null(0).to_numpy()
    for f in BOOLS:
        data[f] = np.zeros(shape, bool)
        data[f][row, pcol] = snaps[f].fill_null(False).to_numpy()
    for f in STRINGS:
        data[f] = np.full(shape, "", object)
        data[f][row, pcol] = snaps[f].fill_null("").to_numpy()
    side = np.full(shape, "", object)
    side[data["side"] == "terrorist"], side[data["side"] == "counter-terrorist"] = "T", "CT"
    data["side"] = side

    events = {n: [_clean(r) for r in getattr(demo, n).iter_rows(named=True)] for n in EVENTS}
    # Ein Eintrag je Granate: Endpunkt und Flugbahn bis zum Aufgehen
    nades = (demo.grenades.sort("tick").group_by("entity_id", "entity_serial", "start_tick", maintain_order=True)
             .agg(pl.col("type", "thrower_steamid", "thrower_side", "end_tick").first(),
                  pl.col("x", "y", "z").last(), pl.concat_list("tick", "x", "y", "z").alias("path")))
    events["grenades"] = [_clean(r) for r in nades.iter_rows(named=True)]
    stats = {str(r["steamid"]): r for r in demo.stats.iter_rows(named=True)}
    return Match(header.get("map_name") or "?", rate, players, rounds, ticks, data, events, stats)

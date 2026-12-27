"""Lokale Schnittstelle für die Oberfläche."""
import bz2
import gzip
import json
import re
import shutil
import threading
import uuid
from pathlib import Path
from urllib.parse import unquote

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, JSONResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from starlette.concurrency import run_in_threadpool

from . import __version__, advice, llm, maps, steam, store
from .config import DATA, PORT, STATIC
from .demo import DemoError, load_match
from .knowledge import TYPES
from .radar import radar
from .report import build_report, replay_round, scoreboard
from .sight import load_checker

LIMIT = 3 * 1024**3
HOSTS = {f"127.0.0.1:{PORT}", f"localhost:{PORT}"}
app = FastAPI(title="CS2 Replay Analyst", docs_url=None, redoc_url=None, openapi_url=None)
jobs: dict[tuple[str, str], dict] = {}
work = threading.Lock()  # eine Analyse zur Zeit, das schont den PC


@app.middleware("http")
async def local_only(request: Request, call_next):
    """Fremde Webseiten im Browser dürfen den lokalen Server nicht benutzen."""
    origin = request.headers.get("origin")
    if request.headers.get("host") not in HOSTS or (origin and origin.removeprefix("http://") not in HOSTS):
        return JSONResponse({"detail": "Nur lokal erreichbar."}, 403)
    response = await call_next(request)
    response.headers.setdefault("Cache-Control", "no-cache")  # nach einem Update nie alte Oberfläche mischen
    return response


def _unpack(src: Path, dst: Path):
    """Entpackt .zst/.gz/.bz2 anhand der ersten Bytes und prüft das Demo-Format."""
    magic = src.open("rb").read(8)
    if magic[:4] == b"\x28\xb5\x2f\xfd":
        from compression import zstd
        opener = zstd.open
    elif magic[:2] == b"\x1f\x8b":
        opener = gzip.open
    elif magic[:3] == b"BZh":
        opener = bz2.open
    else:
        opener = open
    size = 0
    try:
        with opener(src, "rb") as a, dst.open("wb") as b:
            while chunk := a.read(1 << 20):
                size += len(chunk)
                if size > LIMIT:
                    raise DemoError("Die Datei ist größer als 3 GB.")
                b.write(chunk)
    except DemoError:
        raise
    except Exception as exc:
        raise DemoError("Die Datei konnte nicht entpackt werden. Ist der Download vollständig?") from exc
    if dst.open("rb").read(7) != b"PBDEMS2":
        raise DemoError("Das ist kein CS2-Replay. Erwartet wird eine .dem-Datei (auch als .zst, .gz oder .bz2).")


def _evaluate(match_id: str, m) -> dict:
    """Wertet alle Spieler aus, speichert ihre Berichte und liefert die Match-Übersicht."""
    checker = load_checker(m.map_name)
    reports = {p["steamid"]: build_report(m, p["steamid"], checker) for p in m.players}
    for steamid, rep in reports.items():
        store.save_report(match_id, steamid, rep)
    return {"players": scoreboard(m, reports), "rounds": [{"num": r["num"], "winner": r["winner"]} for r in m.rounds]}


def _ingest(match_id: str, raw: Path, name: str) -> dict:
    folder = store.folder(match_id)
    demo = folder / "demo.dem"
    _unpack(raw, demo)
    raw.unlink()
    m = load_match(demo)
    (folder / "rounds").mkdir()
    for r in m.rounds:
        (folder / "rounds" / f"{r['num']}.json").write_text(json.dumps(replay_round(m, r)), "utf8")
    store.add_match(match_id, name, m.map_name, _evaluate(match_id, m))
    radar(m.map_name)
    return store.match(match_id)


@app.post("/api/matches")
async def upload(request: Request):
    name = Path(unquote(request.headers.get("x-filename", "replay.dem"))).name[:120]
    match_id = uuid.uuid4().hex[:12]
    folder = store.folder(match_id)
    folder.mkdir(parents=True)
    raw, size = folder / "upload.bin", 0
    try:
        with raw.open("wb") as f:
            async for chunk in request.stream():
                size += len(chunk)
                if size > LIMIT:
                    raise DemoError("Die Datei ist größer als 3 GB.")
                f.write(chunk)
        return await run_in_threadpool(_ingest, match_id, raw, name)
    except DemoError as exc:
        shutil.rmtree(folder, ignore_errors=True)
        raise HTTPException(422, str(exc)) from exc
    except BaseException:
        shutil.rmtree(folder, ignore_errors=True)
        raise


@app.get("/api/matches")
def list_matches():
    return store.matches()


def _match(match_id: str) -> dict:
    m = store.match(match_id)
    if not m:
        raise HTTPException(404, "Match nicht gefunden.")
    return m


@app.delete("/api/matches/{match_id}")
def remove(match_id: str):
    _match(match_id)
    if any(k[0] == match_id and j["state"] == "running" for k, j in jobs.items()):
        raise HTTPException(409, "Dieses Match wird gerade analysiert.")
    store.delete(match_id)
    return {"ok": True}


def _analyse(match_id: str, steamid: str, job: dict, ai: bool):
    with work:
        try:
            if not ai:
                job["text"] = "Alle Spieler werden ausgewertet"
                store.set_info(match_id, _evaluate(match_id, load_match(store.folder(match_id) / "demo.dem")))
            else:
                rep = _report(match_id, steamid)
                try:
                    job["text"] = "KI wird geladen"
                    llm.enrich(rep, lambda t: job.update(text=t))
                except llm.LLMError as exc:
                    rep["ai"] = {"used": False, "note": f"{exc} Du siehst die Tipps des eingebauten Coachs."}
                store.save_report(match_id, steamid, rep)
            job["state"] = "done"
        except DemoError as exc:
            job.update(state="error", text=str(exc))
        except Exception as exc:
            job.update(state="error", text=f"Unerwarteter Fehler bei der Analyse ({type(exc).__name__}).")
            raise


@app.post("/api/matches/{match_id}/analyse/{steamid}")
def analyse(match_id: str, steamid: str, ai: bool = False):
    if steamid not in {p["steamid"] for p in _match(match_id)["info"]["players"]}:
        raise HTTPException(404, "Spieler nicht im Replay.")
    key = (match_id, steamid)
    if jobs.get(key, {}).get("state") != "running":
        jobs[key] = {"state": "running", "text": "Wartet auf eine andere Analyse" if work.locked() else "Startet"}
        threading.Thread(target=_analyse, args=(*key, jobs[key], ai), daemon=True).start()
    return jobs[key]


@app.get("/api/matches/{match_id}/status/{steamid}")
def status(match_id: str, steamid: str):
    return jobs.get((match_id, steamid)) or {"state": "done" if store.report(match_id, steamid) else "none", "text": ""}


def _report(match_id: str, steamid: str) -> dict:
    rep = store.report(match_id, steamid)
    if not rep:
        raise HTTPException(404, "Noch keine Analyse vorhanden.")
    return rep


@app.get("/api/matches/{match_id}/report/{steamid}")
def get_report(match_id: str, steamid: str):
    return _report(match_id, steamid)


@app.get("/api/matches/{match_id}/rounds/{num}")
def get_round(match_id: str, num: int):
    _match(match_id)
    path = store.folder(match_id) / "rounds" / f"{num}.json"
    if not path.exists():
        raise HTTPException(404, "Runde nicht gefunden.")
    return FileResponse(path, media_type="application/json")


@app.get("/api/app")
def app_info():
    return {"version": __version__, "me": store.me(), "maps": maps.installed(), "licenses": (STATIC / "lizenzen.txt").exists()}


@app.post("/api/matches/{match_id}/me/{steamid}")
def choose_me(match_id: str, steamid: str):
    if steamid not in {p["steamid"] for p in _match(match_id)["info"]["players"]}:
        raise HTTPException(404, "Spieler nicht im Replay.")
    store.set_me(steamid)
    return {"ok": True}


@app.post("/api/replays/open")
def open_replays():
    """Öffnet den Replay-Ordner von CS2 im Explorer."""
    try:
        steam.open_replays()
    except FileNotFoundError as exc:
        raise HTTPException(404, str(exc)) from exc
    except OSError as exc:
        raise HTTPException(500, "Windows konnte den Replay-Ordner nicht öffnen.") from exc
    return {"ok": True}


@app.get("/api/setup")
def setup_state():
    return maps.state


@app.post("/api/setup")
def setup_start():
    return maps.start()


@app.get("/api/ai")
def ai_model():
    """Freiwillige KI: nur anbieten, wenn das Modell schon installiert ist."""
    return {"model": llm.available()}


@app.get("/api/types")
def types():
    return TYPES


@app.get("/api/radar/{file}.png")
def get_radar_image(file: str):
    path = DATA / "radar" / f"{file}.png"
    if not re.fullmatch(r"[a-z0-9_]+", file) or not path.exists():
        raise HTTPException(404)
    return FileResponse(path)


@app.get("/api/radar/{map_name}")
def get_radar(map_name: str):
    return radar(map_name) or {}


class Turn(BaseModel):
    role: str = Field(pattern="^(user|assistant)$")
    content: str = Field(max_length=6000)


class Question(BaseModel):
    text: str = Field(min_length=1, max_length=1000)
    round: int | None = None
    history: list[Turn] = Field(default=[], max_length=40)


@app.post("/api/matches/{match_id}/chat/{steamid}")
def chat(match_id: str, steamid: str, q: Question):
    rep = _report(match_id, steamid)
    if not rep["ai"]["used"]:
        line = json.dumps({"t": advice.answer(rep, q.text, q.round)}) + "\n"
        return StreamingResponse(iter([line]), media_type="application/x-ndjson")
    msgs = llm.chat_messages(rep, [t.model_dump() for t in q.history], q.text, q.round)

    def stream():
        try:
            for piece in llm.chat_stream(msgs):
                yield json.dumps({"t": piece}) + "\n"
        except llm.LLMError as exc:
            yield json.dumps({"error": str(exc)}) + "\n"
    return StreamingResponse(stream(), media_type="application/x-ndjson")


app.mount("/", StaticFiles(directory=STATIC, html=True), name="static")

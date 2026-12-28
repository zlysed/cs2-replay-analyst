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
from starlette.exceptions import HTTPException as AnyHTTPException
from pydantic import BaseModel, Field
from starlette.concurrency import run_in_threadpool

from . import __version__, advice, llm, maps, steam, store
from .config import DATA, PORT, STATIC
from .demo import DemoError, load_match
from .knowledge import TYPES
from .lang import LANGS, T, pick
from .radar import icons, radar
from .report import VERSION, build_report, localize, replay_round, scoreboard
from .sight import Sight, load_checker

LIMIT = 3 * 1024**3
TOO_BIG = T("Die Datei ist größer als 3 GB.", "The file is larger than 3 GB.")
HOSTS = {f"127.0.0.1:{PORT}", f"localhost:{PORT}"}
app = FastAPI(title="CS2 Replay Analyst", docs_url=None, redoc_url=None, openapi_url=None)
jobs: dict[tuple[str, str], dict] = {}
work = threading.Lock()  # eine Analyse zur Zeit, das schont den PC


def _lang(request: Request) -> str:
    """Die Oberfläche schickt ihre Sprache mit, sonst gilt die gespeicherte."""
    wish = request.headers.get("x-lang")
    return wish if wish in LANGS else store.lang()


@app.exception_handler(AnyHTTPException)
async def failed(request: Request, exc: AnyHTTPException):
    return JSONResponse({"detail": pick(exc.detail, _lang(request))}, exc.status_code)


@app.middleware("http")
async def local_only(request: Request, call_next):
    """Fremde Webseiten im Browser dürfen den lokalen Server nicht benutzen."""
    origin = request.headers.get("origin")
    if request.headers.get("host") not in HOSTS or (origin and origin.removeprefix("http://") not in HOSTS):
        return JSONResponse({"detail": pick(T("Nur lokal erreichbar.", "Only available locally."), _lang(request))}, 403)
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
                    raise DemoError(TOO_BIG)
                b.write(chunk)
    except DemoError:
        raise
    except Exception as exc:
        raise DemoError(T("Die Datei konnte nicht entpackt werden. Ist der Download vollständig?", "The file could not be unpacked. Is the download complete?")) from exc
    if dst.open("rb").read(7) != b"PBDEMS2":
        raise DemoError(T("Das ist kein CS2-Replay. Erwartet wird eine .dem-Datei (auch als .zst, .gz oder .bz2).",
                          "This is not a CS2 replay. A .dem file is expected (also as .zst, .gz or .bz2)."))


def _evaluate(match_id: str, m) -> dict:
    """Wertet alle Spieler aus, speichert Berichte und Rundendaten und liefert die Match-Übersicht."""
    checker = load_checker(m.map_name)
    rounds, sight = store.folder(match_id) / "rounds", Sight(m, checker)
    rounds.mkdir(exist_ok=True)
    for r in m.rounds:
        (rounds / f"{r['num']}.json").write_text(json.dumps(replay_round(m, r, sight), separators=(",", ":")), "utf8")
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
                    raise DemoError(TOO_BIG)
                f.write(chunk)
        return await run_in_threadpool(_ingest, match_id, raw, name)
    except DemoError as exc:
        shutil.rmtree(folder, ignore_errors=True)
        raise HTTPException(422, exc.args[0]) from exc
    except BaseException:
        shutil.rmtree(folder, ignore_errors=True)
        raise


@app.get("/api/matches")
def list_matches():
    return store.matches()


def _match(match_id: str) -> dict:
    m = store.match(match_id)
    if not m:
        raise HTTPException(404, T("Match nicht gefunden.", "Match not found."))
    return m


def _player(match_id: str, steamid: str):
    if steamid not in {p["steamid"] for p in _match(match_id)["info"]["players"]}:
        raise HTTPException(404, T("Spieler nicht im Replay.", "Player is not in the replay."))


@app.delete("/api/matches/{match_id}")
def remove(match_id: str):
    _match(match_id)
    if any(k[0] == match_id and j["state"] == "running" for k, j in jobs.items()):
        raise HTTPException(409, T("Dieses Match wird gerade analysiert.", "This match is being analysed right now."))
    store.delete(match_id)
    return {"ok": True}


def _analyse(match_id: str, steamid: str, job: dict, ai: bool, lang: str):
    with work:
        try:
            if not ai:
                job["text"] = T("Alle Spieler werden ausgewertet", "Analysing all players")
                store.set_info(match_id, _evaluate(match_id, load_match(store.folder(match_id) / "demo.dem")))
            else:
                raw = _report(match_id, steamid)
                rep = localize(raw, lang)
                try:
                    job["text"] = T("KI wird geladen", "Loading the AI")
                    llm.enrich(rep, lambda t: job.update(text=t), lang)
                    raw["ai"] = rep["ai"] | {"lang": lang, "tips": rep["tips"], "summary": rep["summary"],
                                             "weak": {w["type"]: {k: w[k] for k in ("analysis", "goal")} for w in rep["weaknesses"]}}
                except llm.LLMError as exc:
                    raw["ai"] = {"used": False, "note": T(f"{exc.args[0]['de']} Du siehst die Tipps des eingebauten Coachs.",
                                                          f"{exc.args[0]['en']} You see the tips of the built-in coach.")}
                store.save_report(match_id, steamid, raw)
            job["state"] = "done"
        except DemoError as exc:
            job.update(state="error", text=exc.args[0])
        except Exception as exc:
            job.update(state="error", text=T(f"Unerwarteter Fehler bei der Analyse ({type(exc).__name__}).", f"Unexpected error during the analysis ({type(exc).__name__})."))
            raise


@app.post("/api/matches/{match_id}/analyse/{steamid}")
def analyse(match_id: str, steamid: str, request: Request, ai: bool = False):
    _player(match_id, steamid)
    lang, key = _lang(request), (match_id, steamid)
    if jobs.get(key, {}).get("state") != "running":
        jobs[key] = {"state": "running", "text": T("Wartet auf eine andere Analyse", "Waiting for another analysis") if work.locked() else T("Startet", "Starting")}
        threading.Thread(target=_analyse, args=(*key, jobs[key], ai, lang), daemon=True).start()
    return pick(jobs[key], lang)


@app.get("/api/matches/{match_id}/status/{steamid}")
def status(match_id: str, steamid: str, request: Request):
    job = jobs.get((match_id, steamid))
    return pick(job, _lang(request)) if job else {"state": "done" if _current(match_id, steamid) else "none", "text": ""}


def _current(match_id: str, steamid: str) -> dict | None:
    """Gespeicherter Bericht, aber nur im aktuellen Aufbau."""
    rep = store.report(match_id, steamid)
    return rep if rep and rep.get("v") == VERSION else None


def _report(match_id: str, steamid: str) -> dict:
    rep = _current(match_id, steamid)
    if not rep:
        raise HTTPException(404, T("Noch keine Analyse vorhanden.", "There is no analysis yet."))
    return rep


@app.get("/api/matches/{match_id}/report/{steamid}")
def get_report(match_id: str, steamid: str, request: Request):
    return localize(_report(match_id, steamid), _lang(request))


@app.get("/api/matches/{match_id}/rounds/{num}")
def get_round(match_id: str, num: int):
    _match(match_id)
    path = store.folder(match_id) / "rounds" / f"{num}.json"
    if not path.exists():
        raise HTTPException(404, T("Runde nicht gefunden.", "Round not found."))
    return FileResponse(path, media_type="application/json")


@app.get("/api/app")
def app_info():
    return {"version": __version__, "lang": store.lang(), "me": store.me(), "maps": maps.installed(), "licenses": (STATIC / "lizenzen.txt").exists()}


@app.post("/api/matches/{match_id}/me/{steamid}")
def choose_me(match_id: str, steamid: str):
    _player(match_id, steamid)
    store.set_me(steamid)
    return {"ok": True}


@app.post("/api/lang/{lang}")
def choose_lang(lang: str):
    if lang not in LANGS:
        raise HTTPException(404)
    store.set_pref("lang", lang)
    return {"ok": True}


@app.post("/api/replays/open")
def open_replays():
    """Öffnet den Replay-Ordner von CS2 im Explorer."""
    try:
        steam.open_replays()
    except FileNotFoundError as exc:
        raise HTTPException(404, exc.args[0]) from exc
    except OSError as exc:
        raise HTTPException(500, T("Windows konnte den Replay-Ordner nicht öffnen.", "Windows could not open the replay folder.")) from exc
    return {"ok": True}


@app.get("/api/setup")
def setup_state(request: Request):
    return pick(maps.state, _lang(request))


@app.post("/api/setup")
def setup_start(request: Request):
    return pick(maps.start(), _lang(request))


@app.get("/api/ai")
def ai_model():
    """Freiwillige KI: nur anbieten, wenn das Modell schon installiert ist."""
    return {"model": llm.available()}


@app.get("/api/types")
def types(request: Request):
    return pick(TYPES, _lang(request))


@app.get("/api/icons")
def get_icons():
    return icons()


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
def chat(match_id: str, steamid: str, q: Question, request: Request):
    lang = _lang(request)
    rep = localize(_report(match_id, steamid), lang)
    if not rep["ai"]["used"]:
        line = json.dumps({"t": advice.answer(rep, q.text, q.round, lang)}) + "\n"
        return StreamingResponse(iter([line]), media_type="application/x-ndjson")
    msgs = llm.chat_messages(rep, [t.model_dump() for t in q.history], q.text, q.round, lang)

    def stream():
        try:
            for piece in llm.chat_stream(msgs, lang):
                yield json.dumps({"t": piece}) + "\n"
        except llm.LLMError as exc:
            yield json.dumps({"error": pick(exc.args[0], lang)}) + "\n"
    return StreamingResponse(stream(), media_type="application/x-ndjson")


app.mount("/", StaticFiles(directory=STATIC, html=True), name="static")

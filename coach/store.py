"""SQLite für Matches und Berichte, Rundendaten als Dateien."""
import json
import shutil
import sqlite3
import time

from .config import DATA
from .lang import system_lang


def db() -> sqlite3.Connection:
    DATA.mkdir(parents=True, exist_ok=True)
    c = sqlite3.connect(DATA / "coach.db")
    c.row_factory = sqlite3.Row
    c.executescript("""
        CREATE TABLE IF NOT EXISTS matches(id TEXT PRIMARY KEY, created REAL, file TEXT, map TEXT, info TEXT);
        CREATE TABLE IF NOT EXISTS reports(match_id TEXT, steamid TEXT, created REAL, body TEXT, PRIMARY KEY(match_id, steamid));
        CREATE TABLE IF NOT EXISTS prefs(key TEXT PRIMARY KEY, value TEXT);
    """)
    return c


def run(sql, *args) -> list[dict]:
    c = db()
    try:
        with c:
            return [dict(r) for r in c.execute(sql, args)]
    finally:
        c.close()


def folder(match_id):
    return DATA / "matches" / match_id


def set_info(match_id, info):
    run("UPDATE matches SET info=? WHERE id=?", json.dumps(info, ensure_ascii=False), match_id)


def add_match(match_id, file, map_name, info):
    run("INSERT INTO matches VALUES(?,?,?,?,?)", match_id, time.time(), file, map_name, json.dumps(info, ensure_ascii=False))


def matches():
    rows = run("SELECT m.*, (SELECT group_concat(steamid) FROM reports r WHERE r.match_id = m.id) AS reports FROM matches m ORDER BY created DESC")
    return [r | {"info": json.loads(r["info"]), "reports": (r["reports"] or "").split(",") if r["reports"] else []} for r in rows]


def match(match_id):
    return next((m for m in matches() if m["id"] == match_id), None)


def save_report(match_id, steamid, body):
    run("INSERT OR REPLACE INTO reports VALUES(?,?,?,?)", match_id, steamid, time.time(), json.dumps(body, ensure_ascii=False))


def report(match_id, steamid):
    rows = run("SELECT body FROM reports WHERE match_id=? AND steamid=?", match_id, steamid)
    return json.loads(rows[0]["body"]) if rows else None


def pref(key):
    rows = run("SELECT value FROM prefs WHERE key=?", key)
    return rows[0]["value"] if rows else None


def set_pref(key, value):
    run("INSERT OR REPLACE INTO prefs VALUES(?, ?)", key, value)


def me():
    """SteamID, die der Nutzer als seine eigene gewählt hat."""
    return pref("me")


def set_me(steamid):
    set_pref("me", steamid)


def lang():
    """Gewählte Sprache, sonst die von Windows."""
    return pref("lang") or system_lang()


def delete(match_id):
    run("DELETE FROM reports WHERE match_id=?", match_id)
    run("DELETE FROM matches WHERE id=?", match_id)
    shutil.rmtree(folder(match_id), ignore_errors=True)

<div align="center">

# CS2 Replay Coach

### Kostenlos. Open Source. Kein Abo, kein Konto.

Lade dein Counter-Strike-2-Replay hoch und sieh auf der Karte, was du besser machen kannst.<br>
Viele Analyse-Tools kosten jeden Monat Geld. Dieses hier gehört allen und läuft komplett auf deinem PC.

[![Kostenlos](https://img.shields.io/badge/Preis-0_%E2%82%AC-7fcf9d?style=for-the-badge)](#kostenlos-und-das-bleibt-so)
[![Open Source, MIT](https://img.shields.io/badge/Open_Source-MIT-7bb8ea?style=for-the-badge)](LICENSE)
[![Windows](https://img.shields.io/badge/Windows-10_%7C_11-e6b655?style=for-the-badge)](#in-drei-schritten-starten)
[![Ohne KI-Download](https://img.shields.io/badge/KI--Download-nicht_n%C3%B6tig-ff7a66?style=for-the-badge)](#ki-nur-wenn-du-willst)

<img src="docs/bilder/karte.gif" width="460" alt="Die 2D-Karte spielt eine Runde ab und kreist die Stelle ein, an der der Fehler passiert ist">

</div>

## Kostenlos, und das bleibt so

| | CS2 Replay Coach |
| --- | --- |
| **Preis** | 0 €, ohne Abo und ohne gesperrte Funktionen |
| **Konto** | keins nötig, auch kein Steam-Login |
| **Limit** | so viele Matches, wie du willst |
| **Deine Daten** | bleiben auf deinem PC, nichts wird hochgeladen |
| **Code** | offen unter MIT: ansehen, ändern, weitergeben |

## So sieht es aus

**Deine drei größten Schwächen**, jede mit echten Szenen, einer klaren Regel und einer Übung. Ein Klick spielt die Szene ab.

![Übersicht mit Karte, größter Baustelle und Beispielszenen](docs/bilder/uebersicht.png)

**Frag den Coach** nach einer Runde, deinem Aim, deinen Stärken oder nach Übungen.

![Antwort des Coachs auf die Frage nach dem Fehler in Runde 5](docs/bilder/fragen.png)

## Was der Coach erkennt

| Movement und Aim | Stellung | Granaten |
| --- | --- | --- |
| Schießen in Bewegung | Zu weit weg für Trades | Wirkungslose Flashes |
| Fadenkreuz nicht vorbereitet | Von mehreren Seiten angreifbar | Granaten beim Tod noch übrig |
| | Unnötiger Re-Peek | |
| | Zu lange am selben Platz | |

Dazu kommen Messwerte wie saubere erste Schüsse, Fadenkreuz-Abstand beim Kontakt und getradete Tode.

## In drei Schritten starten

Du brauchst Windows und CS2 über Steam. Python und alle Pakete holt [uv](https://docs.astral.sh/uv/) selbst.

**1. uv installieren**

```powershell
winget install astral-sh.uv
```

**2. Projekt holen:** beim [neuesten Release](https://github.com/zlysed/cs2-replay-coach/releases/latest) „Source code (zip)“ laden und
entpacken, oder:

```powershell
git clone https://github.com/zlysed/cs2-replay-coach.git
```

**3. Im Projektordner einmalig die Kartendaten laden (47 MB)**

```powershell
uv run python -m coach.maps
```

Danach reicht ein Doppelklick auf **`Start.bat`**. Der Browser öffnet sich, zum Beenden das Startfenster schließen.

### Replay finden

- **CS2:** „Ansehen“ → „Deine Matches“ → Herunterladen. Die `.dem` liegt dann unter
  `…\Counter-Strike Global Offensive\game\csgo\replays`.
- **FACEIT:** Demo im Matchraum herunterladen. `.dem.zst` und `.dem.gz` gehen direkt, ohne Entpacken.

## KI? Nur wenn du willst

Der eingebaute Coach leitet seine Tipps mit festen Regeln aus deinen Messwerten ab. Er braucht **kein KI-Modell, keinen
Gigabyte-Download und keine starke Grafikkarte**.

Wer möchte, kann die Texte zusätzlich von einer lokalen KI ausformulieren lassen: [LM Studio](https://lmstudio.ai) installieren
und dort `gemma-4-12B-it-QAT` laden (7 GB, Grafikkarte ab etwa 12 GB). Dann erscheint in der Übersicht ein Knopf dafür und
der Chat antwortet freier. KI-Tipps zu unbekannten Szenen oder mit erfundenen Zahlen werden verworfen, inhaltlich kann eine KI
trotzdem falschliegen. Ein anderes Modell stellst du in `data/config.json` ein: `{ "llm_model": "name-aus-lm-studio" }`

## Wie es funktioniert

```mermaid
flowchart LR
    A[Replay] --> B[Positionen, Schüsse,<br>Kills, Granaten]
    B --> C[Regeln finden<br>Fehlerszenen]
    C --> D[Eingebauter Coach<br>schreibt Tipps]
    C -. freiwillig .-> E[Lokale KI<br>formuliert aus]
    D --> F[Karte, Übersicht, Chat]
    E -.-> F
```

| Datei | Aufgabe |
| --- | --- |
| `coach/demo.py` | Replay einlesen |
| `coach/sight.py` | Sichtlinien durch Karte und Smokes prüfen |
| `coach/rules.py` | Fehlerregeln und Schwellenwerte |
| `coach/advice.py`, `coach/knowledge.py` | Tipps, Übungen und Antworten des eingebauten Coachs |
| `coach/llm.py` | freiwillige KI und Prüfung ihrer Antworten |
| `coach/server.py`, `coach/static/` | lokaler Server und Oberfläche |

## Ehrliche Grenzen

- Erkannt wird nur, wofür es eine Regel gibt. Geräusche und Absprachen stehen nicht im Replay.
- Die Sichtprüfung kennt Wände und Smokes, aber keine Türen, Flammen oder andere Spieler.
- Einige Nebenkarten wie Italy werden ohne Radarbild angezeigt.

## Mitmachen

Eine Szene ist falsch bewertet, oder dir fehlt eine Regel? Öffne ein
[Issue](https://github.com/zlysed/cs2-replay-coach/issues) mit Karte und Runde oder schick einen Pull Request.
Die Regeln stehen in `coach/rules.py`, jede hat Tests.

```powershell
uv run pytest
```

Tests mit echtem Replay laufen nur, wenn `testdata/test_demo.dem` vorhanden ist, zum Beispiel das
[Test-Replay von demoparser](https://github.com/LaihoE/demoparser/blob/main/src/parser/test_demo.dem).

## Lizenz und Dank

[MIT](LICENSE). Replay-Parser, Sichtprüfung und Kartendaten kommen von [awpy](https://github.com/pnxenopoulos/awpy).
Die Bilder zeigen ein öffentliches Test-Replay mit geänderten Namen. Dieses Projekt gehört nicht zu Valve,
Counter-Strike ist eine Marke der Valve Corporation.

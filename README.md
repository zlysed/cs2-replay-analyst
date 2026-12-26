# CS2 Replay Coach

Lade ein Counter-Strike-2-Replay hoch und sieh auf der Karte, was du besser machen kannst. Das Programm misst deine
Fehler exakt aus den Replay-Daten, eine lokale KI erklärt sie. Alles läuft auf deinem PC.

## Was es kann

- **Drei größte Schwächen** mit Zahlen, Beispielszenen und einer passenden Übung
- **2D-Karte zum Abspielen**, Fehler sind eingekreist, ein Klick auf einen Tipp springt zur Stelle
- **Chat** für Fragen wie „Was hätte ich in Runde 12 machen sollen?“

| Bereich | Erkannte Fehler |
| --- | --- |
| Movement und Aim | Schießen in Bewegung, Fadenkreuz nicht vorbereitet |
| Stellung | zu weit weg für Trades, von mehreren Seiten angreifbar, unnötiger Re-Peek, zu lange am selben Platz |
| Granaten | wirkungslose Flashes, ungenutzte Granaten beim Tod |

## Voraussetzungen

- Windows 10 oder 11
- [uv](https://docs.astral.sh/uv/) (holt Python 3.14 und alle Pakete selbst)
- Counter-Strike 2 über Steam installiert, daraus liest das Programm die Radarbilder
- Für KI-Texte: [LM Studio](https://lmstudio.ai) mit einem Sprachmodell. Voreingestellt ist `gemma-4-12B-it-QAT` (7 GB, für
  Grafikkarten ab etwa 12 GB). Ohne KI zeigt das Programm feste Trainertipps.

## Einrichten

```powershell
winget install astral-sh.uv
```

```powershell
git clone https://github.com/zlysed/cs2-replay-coach.git
```

Im Projektordner einmalig die Kartendaten laden (47 MB):

```powershell
uv run python -m coach.maps
```

Ohne diesen Schritt läuft die Analyse auch, kann aber Fadenkreuz und Re-Peeks nicht prüfen.

## Benutzen

1. `Start.bat` doppelklicken. Der Browser öffnet sich. Zum Beenden das Startfenster schließen.
2. Replay in CS2 unter „Ansehen“ → „Deine Matches“ herunterladen und in die App ziehen. Die Datei liegt unter
   `…\Counter-Strike Global Offensive\game\csgo\replays`. FACEIT-Demos (`.dem.zst`, `.dem.gz`) gehen direkt.
3. Deinen Namen auswählen.

LM Studio startet automatisch und gibt den Grafikspeicher nach 15 Minuten Pause wieder frei. Ein anderes Modell stellst du in
`data/config.json` ein:

```json
{ "llm_model": "name-aus-lm-studio" }
```

## Wie es funktioniert

Replay → Positionen, Schüsse, Kills und Granaten → feste Regeln finden Fehlerszenen → KI formuliert Tipps dazu.

Die KI sieht nur gemessene Szenen. Tipps zu unbekannten Szenen oder mit Zahlen, die nicht in den Daten stehen, werden verworfen.
Inhaltlich kann sie trotzdem falschliegen, besonders kleine Modelle. Messwerte, Szenen und Übungen stammen nicht von der KI.

| Datei | Aufgabe |
| --- | --- |
| `coach/demo.py` | Replay einlesen |
| `coach/sight.py` | Sichtlinien durch Karte und Smokes prüfen |
| `coach/rules.py` | Fehlerregeln und Schwellenwerte |
| `coach/knowledge.py` | feste Trainertexte und Übungen |
| `coach/llm.py` | LM Studio und Prüfung der KI-Antworten |
| `coach/server.py`, `coach/static/` | lokaler Server und Oberfläche |

## Grenzen

- Erkannt wird nur, wofür es eine Regel gibt. Geräusche und Absprachen stehen nicht im Replay.
- Die Sichtprüfung kennt Wände und Smokes, aber keine Türen, Flammen oder andere Spieler.
- Einige Nebenkarten wie Italy werden ohne Radarbild angezeigt.

## Datenschutz

Der Server ist nur auf deinem PC erreichbar (`127.0.0.1`). Replays und Analysen liegen in `data/` und werden nirgendwohin
gesendet. Löschen kannst du sie in der App.

## Tests

```powershell
uv run pytest
```

Tests mit echtem Replay laufen nur, wenn `testdata/test_demo.dem` vorhanden ist, zum Beispiel das
[Test-Replay von demoparser](https://github.com/LaihoE/demoparser/blob/main/src/parser/test_demo.dem).

## Dank

Replay-Parser, Sichtprüfung und Kartendaten kommen von [awpy](https://github.com/pnxenopoulos/awpy).
Dieses Projekt gehört nicht zu Valve. Counter-Strike ist eine Marke der Valve Corporation.

## Lizenz

[MIT](LICENSE)

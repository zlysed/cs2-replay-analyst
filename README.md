<div align="center">

<img src="coach/static/icon.svg" width="84" alt="">

# Counter-Strike 2 Replay Analyst

### Kostenlos. Open Source. Kein Abo, kein Konto.

Lade dein CS2-Replay in das Programm und sieh auf der Karte, was du besser machen kannst.<br>
Viele Analyse-Tools kosten jeden Monat Geld. Dieses hier gehört allen und läuft komplett auf deinem PC.

**English:** Free and open source CS2 replay analysis that runs entirely on your PC. No subscription, no account.<br>
The whole program is available in English, switch at the bottom left.

[![Herunterladen](https://img.shields.io/badge/Herunterladen-f%C3%BCr_Windows-ffe14a?style=for-the-badge)](https://github.com/zlysed/cs2-replay-analyst/releases/latest/download/CS2-Replay-Analyst.exe)

[![Kostenlos](https://img.shields.io/badge/Preis-0_%E2%82%AC-46c79a?style=flat-square)](#kostenlos-und-das-bleibt-so)
[![Open Source, MIT](https://img.shields.io/badge/Open_Source-MIT-7bb8ea?style=flat-square)](LICENSE)
[![Windows](https://img.shields.io/badge/Windows-10_%7C_11-e6b655?style=flat-square)](#loslegen)

![Analyse: der größte Fehler als Standbild auf der Karte, darunter alle Runden und drei Werte](docs/bilder/analyse.png)

</div>

## Loslegen

1. **[CS2-Replay-Analyst.exe herunterladen](https://github.com/zlysed/cs2-replay-analyst/releases/latest/download/CS2-Replay-Analyst.exe)** und doppelklicken. Eine Installation ist nicht nötig.
2. Beim ersten Start einmal auf **Laden** klicken. Das holt die Kartendaten (47 MB).
3. Auf **CS2-Replay-Ordner öffnen** klicken, Replay ins Fenster ziehen und deinen Namen anklicken. Fertig.

> **Windows warnt beim ersten Start?** Das Programm hat keine gekaufte Signatur, deshalb kennt Windows den Herausgeber
> nicht. Klicke auf „Weitere Informationen“ und „Trotzdem ausführen“. Der komplette Code steht hier offen, und du kannst
> das Programm auch [selbst bauen](#selbst-bauen).

**Wo finde ich mein Replay?** In CS2 unter „Ansehen“ → „Deine Matches“ → Herunterladen. Der Link **CS2-Replay-Ordner öffnen**
im Programm bringt dich direkt zur `.dem`, auch wenn CS2 auf einem anderen Laufwerk liegt. Von Hand findest du sie unter
`…\Counter-Strike Global Offensive\game\csgo\replays`. FACEIT-Demos gehen direkt als `.dem.zst` oder `.dem.gz`.

## Kostenlos, und das bleibt so

| | |
| --- | --- |
| **Preis** | 0 €, ohne Abo und ohne gesperrte Funktionen |
| **Konto** | keins nötig, auch kein Steam-Login |
| **Limit** | so viele Matches, wie du willst |
| **Deine Daten** | bleiben auf deinem PC, nichts wird hochgeladen |
| **Code** | offen unter MIT: ansehen, ändern, weitergeben |

## Was du bekommst

<table>
<tr>
<td width="50%" valign="top">

**Alle Spieler im Vergleich**

K/D, ADR, KAST und dazu Aim, Stellung und Granaten für beide Teams. Der beste Wert im Match ist fett.

<img src="docs/bilder/uebersicht.png" alt="Übersicht mit beiden Teams und ihren Werten">

</td>
<td width="50%" valign="top">

**2D-Replay mit allem, was zählt**

Sichtkegel, Smokes, Mollys, Flashes und HEs, dazu über jedem Spieler alle Waffen und Granaten, die er gerade hat.

<img src="docs/bilder/replay.png" alt="2D-Karte mit Sichtkegeln, Smokes, Flugbahnen und der Ausrüstung über jedem Spieler">

</td>
</tr>
</table>

<div align="center"><img src="docs/bilder/karte.gif" width="760" alt="Die Szene läuft auf der Karte und friert beim Fehler ein, der Abstand zum Mitspieler ist eingezeichnet"></div>

- **Dein größter Fehler zuerst:** die Szene als Standbild auf der Karte, mit eingezeichnetem Abstand oder Winkel
- **Karte zum Anfassen:** zoomen, verschieben und drehen, A- und B-Spot sind eingezeichnet
- **Alle Fehlerarten** mit echten Szenen, einer klaren Regel und einer Übung
- **Runde für Runde:** Schaden, Kills und Fehler auf einen Blick
- **Coach fragen:** zu Runden, Aim, Stärken oder Übungen
- **Fehler-Lexikon** mit einer Skizze, der Regel und einer Übung zu jedem Fehler
- **Deutsch und Englisch**, jederzeit umschaltbar

### Karte bedienen

| | Maus | Taste |
| --- | --- | --- |
| Zoomen | Mausrad (über dem Standbild mit Strg) oder Doppelklick | `+` `-` |
| Verschieben | ziehen | |
| Drehen | mit der rechten Maustaste ziehen | `Q` `E` |
| Zurücksetzen | Knopf rechts oben | `0` |

Die Tasten gelten im 2D-Replay. Sichtkegel und Ausrüstung lassen sich rechts oben auf der Karte ausblenden.

### Diese Fehler erkennt das Programm

| Aim und Movement | Stellung | Granaten |
| --- | --- | --- |
| Schießen in Bewegung | Zu weit weg für Trades | Wirkungslose Flashes |
| Fadenkreuz nicht vorbereitet | Von mehreren Seiten angreifbar | Granaten beim Tod noch übrig |
| | Unnötiger Re-Peek | |
| | Zu lange am selben Platz | |

**Aim, Stellung und Granaten** sind keine geheime Formel: Sie zeigen, in wie viel Prozent deiner Runden kein Fehler dieser Art
gemessen wurde.

## KI? Nur wenn du willst

Alle Tipps entstehen mit festen Regeln aus deinen Messwerten. Du brauchst **kein KI-Modell und keine starke Grafikkarte**.

Wer möchte, kann die Texte zusätzlich von einer lokalen KI ausformulieren lassen: [LM Studio](https://lmstudio.ai) installieren
und dort `gemma-4-12B-it-QAT` laden (7 GB, Grafikkarte ab etwa 12 GB). Dann erscheint in der Analyse ein Knopf dafür. Tipps mit
erfundenen Zahlen werden verworfen, inhaltlich kann eine KI trotzdem falschliegen. Ein anderes Modell stellst du in
`%LOCALAPPDATA%\CS2 Replay Analyst\config.json` ein: `{ "llm_model": "name-aus-lm-studio" }`

## Ehrliche Grenzen

- Erkannt wird nur, wofür es eine Regel gibt. Geräusche und Absprachen stehen nicht im Replay.
- Die Sichtprüfung kennt Wände und Smokes, aber keine Türen, Flammen oder andere Spieler. Das gilt auch für die Sichtkegel.
- Kartenbilder, Waffensymbole und die genauen Bombenplätze kommen aus deinem installierten CS2. Ohne CS2 stehen dort Namen, und ohne CS2 auf einigen Nebenkarten wie Italy fehlt das Bild.

## Selbst bauen

Du brauchst [uv](https://docs.astral.sh/uv/), Python und alle Pakete holt es selbst.

```powershell
git clone https://github.com/zlysed/cs2-replay-analyst.git
cd cs2-replay-analyst
uv run python -m coach                        # direkt starten
uv run pyinstaller --noconfirm programm.spec  # dist\CS2-Replay-Analyst.exe bauen
uv run python -m pytest                       # Tests
```

Tests mit echtem Replay laufen nur, wenn `testdata/test_demo.dem` vorhanden ist, zum Beispiel das
[Test-Replay von demoparser](https://github.com/LaihoE/demoparser/blob/main/src/parser/test_demo.dem).

```mermaid
flowchart LR
    A[Replay] --> B[Positionen, Schüsse,<br>Kills, Granaten]
    B --> C[Regeln finden<br>Fehlerszenen]
    C --> D[Tipps, Muster<br>und Übungen]
    D --> E[Übersicht, 2D-Replay,<br>Coach fragen]
```

| Datei | Aufgabe |
| --- | --- |
| `coach/demo.py`, `coach/sight.py` | Replay einlesen, Sichtlinien prüfen |
| `coach/radar.py`, `coach/sites.py` | Karten, Symbole und Bombenplätze aus CS2 lesen |
| `coach/rules.py` | Fehlerregeln und Schwellenwerte |
| `coach/advice.py`, `coach/knowledge.py` | Tipps, Übungen und Antworten |
| `coach/server.py`, `coach/static/` | lokaler Server und Oberfläche |
| `coach/__main__.py`, `programm.spec` | Fenster und Bau des Windows-Programms |

## Mitmachen

Eine Szene ist falsch bewertet, oder dir fehlt eine Regel? Öffne ein
[Issue](https://github.com/zlysed/cs2-replay-analyst/issues) mit Karte und Runde oder schick einen Pull Request.

## Lizenz und Dank

[MIT](LICENSE). Replay-Parser, Sichtprüfung und Kartendaten kommen von [awpy](https://github.com/pnxenopoulos/awpy).
Die Schrift ist [Schibsted Grotesk](https://github.com/schibsted/schibsted-grotesk) (SIL OFL 1.1).
Die Lizenzen aller mitgelieferten Pakete findest du im Programm unten links. Die Bilder zeigen ein öffentliches Test-Replay mit
geänderten Namen. Dieses Projekt gehört nicht zu Valve, Counter-Strike ist eine Marke der Valve Corporation.

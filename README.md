# Esports-Spielplan

Spielplan und Ergebnisse für CS2, VALORANT und League of Legends in deutscher Zeit, auf einer Seite und fürs Handy gemacht.

**Seite:** https://p00pinsquirrel.github.io/esports-spielplan/

## Problem

Wer mehrere Esports-Titel verfolgt, springt zwischen HLTV, VLR.gg und Liquipedia hin und her. Jede Seite zeigt nur ein Spiel, oft in einer anderen Zeitzone, und Ergebnisse stehen offen da, auch wenn man ein Spiel erst später anschauen will.

## Lösung

Eine schlanke Website, die alle wichtigen Matches automatisch sammelt:

- **Spielplan** für die nächsten Wochen als Liste (2 Wochen, Monat oder einzelner Tag), mit Tagesleiste
- **Ergebnisse** von heute und den letzten 7 Tagen, auch als eigene Ansicht „Results“
- **Spoilerschutz:** Ergebnisse sind in der Liste und in den Match-Details verdeckt, bis man draufklickt. Die Seite merkt sich pro Gerät, was schon aufgedeckt ist.
- **Brackets und Tabellen** der laufenden Turniere
- **Match-Details** mit Stream-Links und gemeldeten Kadern
- **Filter** nach Spiel und „nur Lieblingsteams“
- Optional **Radrennen** (Kalender 2027, von Hand gepflegt)
- Lässt sich als App auf den Startbildschirm legen

Nur Tier-1-Wettbewerbe: CS2-Turniere der Stufe S und A, VALORANT VCT (ohne Challengers und Game Changers), LoL LCK, LEC, LCS, LPL und die internationalen Turniere.

## Aufbau

```
cron-job.org (alle 10 Min)
   → GitHub Actions (Workflow „Spielplan aktualisieren“)
      → scripts/fetch.mjs ruft die PandaScore-API ab
         → data/*.json wird ins Repo geschrieben
            → GitHub Pages liefert index.html aus, die nur diese JSON-Dateien liest
```

| Datei | Aufgabe |
|---|---|
| `index.html` | Die komplette Seite (HTML, CSS, JavaScript in einer Datei) |
| `scripts/fetch.mjs` | Holt Matches und Turniere von PandaScore, filtert auf Tier 1, schreibt `data/matches.json` und `data/tournaments.json` |
| `.github/workflows/update.yml` | Startet das Skript und speichert die neuen Daten |
| `data/cycling.json` | Radsport-Kalender, von Hand gepflegt |
| `data/leagues.json` | Übersicht aller gefundenen Wettbewerbe, hilft beim Anpassen der Filter |
| `manifest.webmanifest`, `icon-*.png` | Damit die Seite als App installierbar ist |

### Aktualisierung

- Ein externer Dienst (**cron-job.org**) stößt den Workflow alle 10 Minuten über die GitHub-API an (`workflow_dispatch`).
- GitHubs eigener Zeitplan (`schedule`) wird bewusst **nicht** genutzt: Geplante Workflows starten bei hoher Last verspätet oder fallen aus.
- Der Workflow läuft zusätzlich bei jeder Änderung an `scripts/` oder am Workflow und per Hand unter **Actions → Run workflow**.
- Ein Lauf braucht etwa 40 API-Anfragen (Free-Plan: 1000 pro Stunde). Fällt die Zahl der übrigen Anfragen unter 50, bricht das Skript ab.

### Sicherheit

- Der PandaScore-Schlüssel liegt nur als GitHub-Secret `PANDASCORE_TOKEN` vor, nie im Code und nie auf der Seite.
- cron-job.org nutzt ein **fine-grained Token** mit minimalen Rechten: nur dieses Repo, nur „Actions: Read and write“ und „Metadata: Read“, Laufzeit 1 Jahr.

### Überwachung

- Die Seite zeigt, wann die Daten zuletzt aktualisiert wurden. Nach 2 Stunden ohne Update erscheint „⚠ not updated for a while“.
- Fällt ein einzelnes Spiel beim Abruf aus, bleiben dessen alte Daten erhalten und es steht in `failed` in `data/matches.json`. Dort stehen auch `requests` und `rateLeft`.

## Grenzen

- **Kein Ersatz-Auslöser:** Fällt cron-job.org aus oder läuft das Token ab (ca. Dezember 2027), stoppen die Updates. Das sieht man nur an der Warnung auf der Seite.
- **Free-Plan:** Daten von PandaScore, also nur so gut und so schnell wie deren Einträge. Keine Live-Ergebnisse in Echtzeit, Aktualisierung alle 10 Minuten.

## Anpassen

- **Welche Wettbewerbe:** oben in `scripts/fetch.mjs` im Block `GAMES`
- **Zeitraum:** `DAYS_BACK` (Ergebnisse, Standard 7 Tage) und `DAYS_AHEAD` (Spielplan, Standard 32 Tage) in `scripts/fetch.mjs`
- **Lieblingsteams:** in `index.html` die Zeile `const FAV=…`
- **Radrennen:** `data/cycling.json`
- **Wie oft aktualisiert wird:** im Job bei cron-job.org (nicht im Workflow)

## Einrichtung (einmalig)

1. PandaScore-Token anlegen und bei GitHub unter **Settings → Secrets and variables → Actions → New repository secret** als `PANDASCORE_TOKEN` speichern.
2. **Settings → Pages:** Source „Deploy from a branch“, Branch `main`, Ordner `/ (root)`.
3. Fine-grained Personal Access Token anlegen: nur dieses Repo, „Actions: Read and write“ und „Metadata: Read“.
4. Bei cron-job.org einen Job anlegen, der alle 10 Minuten diese Anfrage schickt:
   - `POST https://api.github.com/repos/<user>/esports-spielplan/actions/workflows/update.yml/dispatches`
   - Header: `Authorization: Bearer <token>`, `Accept: application/vnd.github+json`
   - Body: `{"ref":"main"}`
5. **Actions → Spielplan aktualisieren → Run workflow**, um den ersten Abruf sofort zu starten.

## Entstehung

Privates Projekt, mit KI-Unterstützung (Claude) gebaut. Anforderungen, Konten, Secrets, Token-Rechte und der externe Auslöser kamen von mir, der Code größtenteils von Claude.

Daten: [PandaScore](https://pandascore.co) (Free-Plan). Radsport-Links: [ProCyclingStats](https://www.procyclingstats.com).

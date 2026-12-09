# Esports-Spielplan

Eine Übersicht über CS2, VALORANT und League of Legends: alle wichtigen Matches der nächsten Wochen in deutscher Zeit, auf einer Seite.

## So funktioniert es

```
GitHub Action (alle 30 Min)  →  PandaScore-API  →  data/matches.json  →  GitHub Pages (index.html)
```

- `scripts/fetch.mjs` holt die Matches, filtert auf Tier-1-Wettbewerbe und schreibt `data/matches.json`.
- `.github/workflows/update.yml` startet das Skript alle 30 Minuten und speichert die neue Datei.
- `index.html` liest nur die fertige JSON-Datei. Der PandaScore-Schlüssel liegt als **Secret** bei GitHub und ist nie auf der Seite sichtbar.

## Anpassen

- **Welche Wettbewerbe:** oben in `scripts/fetch.mjs` im Block `GAMES`
- **Lieblingsteams:** in `index.html` die Zeile `const FAV=…`
- **Wie oft aktualisiert wird:** die `cron`-Zeile in `.github/workflows/update.yml`

## Einrichtung (einmalig)

1. PandaScore-Token anlegen und bei GitHub unter **Settings → Secrets and variables → Actions → New repository secret** als `PANDASCORE_TOKEN` speichern.
2. **Settings → Pages**: Source „Deploy from a branch“, Branch `main`, Ordner `/ (root)`.
3. **Actions → Spielplan aktualisieren → Run workflow**, um den ersten Abruf sofort zu starten.

Daten: [PandaScore](https://pandascore.co) (Free-Plan).

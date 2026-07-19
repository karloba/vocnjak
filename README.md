# Voćnjak 🍏

Personal orchard tracker — a small offline-first PWA for keeping records of ~70 fruit trees
(apples, pears, plums, peaches, figs, apricots, nectarines).

**Live app:** https://karloba.github.io/vocnjak/

## What it does

- Tree registry with bulk-add (species, variety, planting year, rootstock, row/position)
- Records per tree or per group: harvests (kg), spraying (with pre-harvest interval /
  *karenca* warnings), fertilizing, pruning, care, pest/disease observations
- Photos (compressed, stored locally), SVG orchard map, yield stats
- English / Croatian interface
- **All data stays in the browser (IndexedDB).** Nothing is uploaded anywhere.
  Backup/restore via a JSON file in Settings.

## Tech

Plain HTML/CSS/JS (ES modules) — no build step, no dependencies, no backend.
Hash routing, IndexedDB, service worker for offline, installable PWA.

## Development

Serve the folder with any static server (service workers don't work from `file://`):

```
python -m http.server 8123
```

then open http://localhost:8123.

## Deploying an update

1. Commit your changes.
2. **Bump `CACHE_VERSION` in `sw.js`** (e.g. `orchard-v1` → `orchard-v2`) — otherwise
   installed phones keep the old cached version.
3. `git push`. GitHub Pages redeploys automatically (~1 minute; phones pick it up
   within ~10 minutes on next load).

## Privacy note

The repo is public (required for free GitHub Pages) but contains only app code.
Personal orchard data lives only in the browser of whoever uses the app.
Never commit `*.backup.json` files (blocked via `.gitignore`).

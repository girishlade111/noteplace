# Noteplace

A digital storage with the characteristics of a physical space — navigate using your real-world intuition, but practically infinite, with search and filtering. A place for your notes.

## Features

- (Near-)infinite zoom canvas — pan and zoom through your notes
- Markdown notes (including URL-based images), with scale/rotate
- Fully private — no server side; only libraries and the images you link are downloaded
- Save to / load from local files (works offline once the page is downloaded)
- Optional Google Drive save/load via AppFolder (does not see any of your files)
- Freehand drawing support
- Search and filter your notes

## Tech Stack

- Vanilla JavaScript + jQuery
- HTML5 canvas
- localStorage for client-side persistence
- Google Drive API (AppFolder) for optional cloud sync

## Quick Start

This is a fully static site — no build step required.

Option 1 — just open `index.html` in a browser (local files only).

Option 2 — serve locally:

```bash
npx serve .
# or
python3 -m http.server 8000
```

## Project Structure

```
├── index.html     # App entry
├── main.js        # Core app logic
├── nodes.js       # Note-node rendering and management
├── view.js        # Canvas/viewport handling
├── search.js      # Search and filtering
├── gdrive.js      # Google Drive AppFolder sync
├── localStorage.js# Local persistence
├── style.css      # Styles
└── img/           # Icons and assets
```

## Deploy

No build needed — serve the repo root as-is on any static host (GitHub Pages, Cloudflare Pages, Netlify).

---

Built by Girish Lade — https://ladestack.in

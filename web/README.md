# Scholar Trivia web edition

Open `docs/index.html` in a modern browser. That single file includes all of the questions, fonts, icons, styles and game logic. For the offline cache after visiting the hosted game, serve the whole docs directory over HTTPS or localhost. No API, accounts, analytics, cloud database or AI key are needed.

The site stores seen question IDs, the active round, settings and the last 50 completed sessions in localStorage. Storage is local to this site and browser profile. File URL storage varies by browser. Anyone can inspect answers in a static build. This edition is intended for casual play.

## Build and test from the repository root

Use Python 3.10+ and npm. The compiler combines the original 238 seed questions in backend/seed_data.py with the 53 web additions and 868 recovered questions in web/questions.json. The latter contains only gameplay fields from the Emergent export. The identical seed records and internal database fields are omitted. No remote data is needed. Question IDs are derived from the exact prompt text to preserve saved progress. Questions with the same answer are spaced apart when the filters allow it. Rebuild after changing the source or bank.

```sh
npm ci --ignore-scripts --prefix web
python3 web/build.py
python3 -m http.server 8000 --directory docs
```

Browse to http://localhost:8000/ . For the browser tests install Playwright for Python and Chromium, then run `python3 web/test_browser.py` from the root. Set CHROME to use a system Chromium executable.

## Publish

The gh-pages branch contains just the contents of docs. In repository Settings → Pages, choose Deploy from a branch, gh-pages, /(root). For automatic publication of future committed builds from main instead, choose main and /docs as the single Pages source. Include docs in each commit that updates the game. The original Expo and FastAPI project remains separate.

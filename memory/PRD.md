# Scholar Trivia — PRD

## Original problem statement
Expand Scholar Trivia on web/iOS/Android, keep instant guest play, local history, academic style, single/multi-category filters, levels 1–5/Random, finite games and endless practice. Default to typed free recall with flexible answer matching; optionally reveal four plausible shuffled multiple-choice answers, permanently halving that question's credit. Correct free recall = level points, correct MC = level/2, incorrect = 0; show correct/total, earned/possible weighted points, assisted vs unassisted counts. Grow toward 25,000+ original fact-checked unique Q&As, prioritising levels 2–4, no duplicate facts across sessions. Jeopardy-like breadth, smooth five-level progression, ~20 broad disciplines worldwide. Distinct interface.

User choices: starter set + AI-written batches; allow typos plus AI review of close calls.

## Architecture
- Backend FastAPI + MongoDB: `server.py` (routes), `grading.py` (normalise, typo/alias/number matching, close-call detection), `grower.py` (background AI writer: generate → AI fact-check & level recalibration → outlier drop → dedupe by qnorm/fact_key/answer+Jaccard), `seed_data.py` (20 categories, ~238 hand-checked questions).
- AI: Emergent LLM key, claude-sonnet-5-5 (generation, fact-check, close-call review). Writer backs off on errors/budget limits.
- Frontend Expo Router: tabs (Play setup / Ledger / Bank), stack `game`, `results`. Local history + device id in `@/src/utils/storage`. Seen questions tracked server-side per device id.

## Implemented (2026-12-31)
- Setup: Examination (10/20/30) or Endless; multi-select disciplines; level 1–5 / Random (weighted to 2–4)
- Game: free recall, Reveal choices (½ credit, irreversible), Pass, feedback with answer/explanation, live metrics header, end-confirm modal, exhausted state with recycle/finish
- Results certificate + per-question review; Ledger history with lifetime summary; Bank stats with writer status, auto-grow toggle, commission batch
- Tested: iteration_1 (21/21 backend, frontend flows pass); follow-up fixes applied

## Backlog
- P1: Per-question "report an error" flag that feeds back into fact-checking
- P1: Shareable certificate image
- P2: Daily challenge, streaks; optional account sync of history across devices
- P2: Server-side enforcement of assisted flag

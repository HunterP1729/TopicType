# Topic Typer

Flask app (Python 3.12), plain JS frontend, no build step. Use the venv: `.venv/bin/python`.

- Tests: `.venv/bin/python -m pytest` (Wikipedia is mocked via monkeypatching `wiki._get`).
- Dev server: `.venv/bin/python app.py` on :5000.
- The UI deliberately imitates a LaTeX paper (Latin Modern, booktabs table, pgfplots-style chart).
  Keep new UI in that style; all styling lives in `topictyper/static/style.css`.
- Typing stats are computed client-side in `app.js` (`computeStats`).

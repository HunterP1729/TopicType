# TopicType

Static site (HTML, CSS and ES-module JS) with no build step and no backend. Hosted on GitHub Pages
from `main` at the repo root.

- Tests: `node --test tests/`. These are Node built-in tests with no dependencies. Wikipedia is
  mocked by replacing `globalThis.fetch`.
- Benchmark: `node bench/random-load.mjs [runs] [words]` times random-article clicks against live
  Wikipedia by component and compares them with `bench/baseline.json`. Keep the runs small.
- Local preview: `python -m http.server 8000`. ES modules don't load from `file://`.
- The browser calls the Wikipedia Action API directly. It needs `origin=*` for CORS and sends an
  `Api-User-Agent` header to identify the app.
- The UI deliberately imitates a LaTeX paper (Latin Modern, booktabs table, pgfplots-style chart).
  Keep new UI in that style. All styling lives in `css/style.css`.
- Visual style only, not paper-style wording. Don't add mock-academic prose (abstracts, "the
  subject", numbered sections, Table/Figure captions). Keep the wording short and put the focus on
  the typing text.
- Typing stats are computed in `js/app.js` (`computeStats`). Finished tests are saved through
  `js/store.js` (IndexedDB, browser-only) and summarized by the pure functions in `js/records.js`.
  The record shape is documented at the top of `records.js`. Exports use format
  `topictype-history` v1. Bump the version if the shape changes, and keep importing v1.

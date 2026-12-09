# TopicType

**[Try it →](https://hunterp1729.github.io/TopicType/)**

Typing tests made from informative text. Pick any topic, and TopicType pulls an excerpt from the
matching English Wikipedia article. When you finish, it reports your speed and accuracy and graphs
your speed over the test. The page is styled like a LaTeX paper.

- Pick a preset length: **50 / 100 / 200 / 300 words** or **15 / 30 / 60 / 120 seconds**. Excerpts
  always end on a full sentence, so word counts land near the preset rather than exactly on it.
- Search for any topic, or click **random article** to get an excerpt from one of Wikipedia's
  ~50,000 Featured and Good articles.
- **Results:**
  - Net and raw WPM.
  - Accuracy, where errors you fixed still count against you.
  - Errors, words correct and characters correct.
  - A chart of speed over time with errors marked.
- Esc restarts. Tab then Enter jumps to a new random excerpt.
- **History page:** every finished test is saved in your browser. The page shows:
  - overall statistics, and speed and accuracy trends;
  - a log of every test;
  - a synopsis of each article you've typed, with the excerpts you typed.
  
  History never leaves your device. Use **Export** and **Import** to back it up or move it.

## How it works

It's a static site with no build step and no server. The browser calls the Wikipedia API directly.

| File | Purpose |
| --- | --- |
| `js/wiki.js` | Searches Wikipedia and fetches plaintext article extracts. |
| `js/articles.js` | Turns extracts into excerpts. Prefetches random articles so they load without waiting. |
| `js/textclean.js` | Removes headings and reference sections. Converts quotes, dashes and accents to ASCII so every character can be typed on a US keyboard. |
| `js/excerpt.js` | Picks a run of whole sentences that starts at a paragraph and is close to the target length. Lead paragraphs are favoured. Time mode sizes the text at 2.5 words/s. |
| `js/app.js` | Typing engine, stats and chart. |
| `js/store.js` | Saves test history in IndexedDB. |
| `js/records.js` | History summaries, article synopses and export/import (pure functions). |
| `js/history.js` | The history page (`history.html`). |
| `js/plot.js` | Shared pgfplots-style Chart.js setup. |

Net WPM = correct characters / 5 / minutes. Raw WPM counts every keystroke.

## Development

The site uses ES modules, so serve it over HTTP. Opening `index.html` directly from disk won't work.

```sh
python -m http.server 8000      # then open http://127.0.0.1:8000
node --test tests/              # unit tests, no npm install needed
node bench/random-load.mjs      # random-article load times against live Wikipedia
```

## Credits and licences

- Code: [MIT](LICENSE).
- Excerpt text comes from Wikipedia under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
  The page credits the source article for every test.
- [Chart.js](https://www.chartjs.org/) 4.4.1 (MIT) is included in `vendor/`.
- The Latin Modern fonts (GUST Font License) are included in `vendor/fonts/`. They come from
  [latex-css](https://github.com/vincentdoerig/latex-css).

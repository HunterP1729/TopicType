# Topic Typer

Typing tests made from informative text. Pick a topic, and Topic Typer pulls an excerpt from the
matching English Wikipedia article. Then it measures your speed and accuracy, and graphs your speed
over the test. The page is styled like a LaTeX article.

## Run

```sh
python -m venv .venv
.venv/bin/python -m pip install -r requirements-dev.txt   # .venv\Scripts\python on Windows
.venv/bin/python app.py                                    # http://127.0.0.1:5000
.venv/bin/python -m pytest
```

## How it works

- `topictyper/wiki.py` searches Wikipedia and fetches plaintext extracts through the Action API.
  It caches up to 64 articles in memory.
- `topictyper/textclean.py` removes headings and reference sections. It converts quotes, dashes and
  accents to ASCII so every character can be typed on a US keyboard.
- `topictyper/excerpt.py` picks a run of whole sentences that starts at a paragraph and is close to
  the target length. Lead paragraphs are favoured.
  - Words mode accepts 50–300 words.
  - Time mode accepts 15–120 s and sizes the text at 2.5 words/s, so you won't run out.
- `topictyper/static/app.js` is the typing engine, stats and Chart.js figure.
  - Net WPM = correct characters / 5 / minutes.
  - Raw WPM counts every keystroke.
  - Accuracy = correct keystrokes / all keystrokes, so errors you fixed still count.

Chart.js 4.4.1 and the Latin Modern fonts (GUST Font License, from
[latex-css](https://github.com/vincentdoerig/latex-css)) are vendored in `static/vendor/`.

Excerpt text comes from Wikipedia under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
The page credits the source article for every test.

import { LIMITS, pickExcerpt, splitSentences, targetWords } from "./excerpt.js";
import { GREY, INK, RED, applyChartDefaults, axis, crossSample, lineSample, pgfFrame, tooltip } from "./plot.js";
import { allTests, saveTest } from "./store.js";
import { cleanExtract } from "./textclean.js";
import * as wiki from "./wiki.js";

(() => {
  const $ = (id) => document.getElementById(id);

  // localStorage is a convenience only; every access may throw (private mode, blocked storage).
  const store = {
    get(key, fallback) {
      try { const v = localStorage.getItem("topictyper:" + key); return v ? JSON.parse(v) : fallback; }
      catch { return fallback; }
    },
    set(key, value) {
      try { localStorage.setItem("topictyper:" + key, JSON.stringify(value)); } catch { /* ignore */ }
    },
  };

  const settings = Object.assign({ mode: "words", words: 100, seconds: 60 }, store.get("settings", {}));

  const el = {
    setup: $("setup"), topic: $("topic"), mode: $("mode"), length: $("length"), range: $("length-range"),
    rangeNote: $("range-note"), status: $("status"), results: $("results"),
    placeholder: $("placeholder"), typing: $("typing"), capture: $("capture"), hint: $("hint"),
    clock: $("clock"), liveWpm: $("live-wpm"), secResults: $("sec-results"), summary: $("summary"),
    statsBody: $("stats-body"), legend: $("legend"), footnote: $("footnote"),
  };

  let article = null;   // { title, url, description, synopsis, text, words, truncated }
  let test = null;      // state of the current attempt
  let spans = [];
  let chart = null;

  // ---------------------------------------------------------------- setup form

  $("date").textContent = new Date().toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });

  function applyMode() {
    const lim = LIMITS[settings.mode];
    for (const input of [el.length, el.range]) {
      input.min = lim.min; input.max = lim.max; input.step = lim.step;
      input.value = settings[settings.mode];
    }
    el.mode.value = settings.mode;
    el.rangeNote.innerHTML = `<span>${lim.min} ${settings.mode}</span><span>${lim.max} ${settings.mode}</span>`;
  }

  function setLength(value) {
    const lim = LIMITS[settings.mode];
    const n = Math.max(lim.min, Math.min(lim.max, Math.round(Number(value) || lim.min)));
    settings[settings.mode] = n;
    el.length.value = n;
    el.range.value = n;
    store.set("settings", settings);
  }

  // A new length only takes effect once the field settles, then a fresh excerpt is fetched.
  function lengthCommitted() {
    if (article && !(test && test.start && !test.done)) loadExcerpt(article.title);
  }

  el.mode.addEventListener("change", () => {
    settings.mode = el.mode.value;
    store.set("settings", settings);
    applyMode();
    lengthCommitted();
  });
  el.range.addEventListener("input", () => setLength(el.range.value));
  el.range.addEventListener("change", lengthCommitted);
  el.length.addEventListener("change", () => { setLength(el.length.value); lengthCommitted(); });

  // Grow the topic field with its text so long article titles aren't clipped.
  function fitTopic() {
    el.topic.size = Math.max(14, el.topic.value.length + 2);
  }
  el.topic.addEventListener("input", fitTopic);

  function setStatus(text, isError = false) {
    el.status.textContent = text;
    el.status.classList.toggle("error", isError);
  }

  el.setup.addEventListener("submit", async (e) => {
    e.preventDefault();
    const q = el.topic.value.trim();
    if (!q) { el.topic.focus(); return; }
    setStatus("Searching Wikipedia…");
    el.results.hidden = true;
    try {
      const results = await wiki.search(q);
      if (!results.length) { setStatus(`No articles found for “${q}”.`, true); return; }
      renderSearchResults(results);
      setStatus("Select an article:");
    } catch (err) {
      setStatus(err.message, true);
    }
  });

  function renderSearchResults(results) {
    el.results.replaceChildren(...results.map((r) => {
      const li = document.createElement("li");
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "pick";
      btn.textContent = r.title;
      btn.addEventListener("click", () => loadExcerpt(r.title));
      const snip = document.createElement("span");
      snip.className = "snip";
      snip.textContent = r.snippet ? ` — ${r.snippet}…` : "";
      li.append(btn, snip);
      return li;
    }));
    el.results.hidden = false;
  }

  function currentTarget() {
    return settings.mode === "words"
      ? targetWords({ words: settings.words })
      : targetWords({ seconds: settings.seconds });
  }

  // Fetch an article and cut an excerpt from it; null if it has no usable prose.
  async function buildArticle(title, target) {
    const page = await wiki.fetchExtract(title);
    const paragraphs = cleanExtract(page.extract);
    const excerpt = pickExcerpt(paragraphs, target);
    if (!excerpt.text) return null;
    return {
      title: page.title,
      url: wiki.articleUrl(page.title),
      description: page.description,
      // The opening of the lead section doubles as a synopsis on the history page.
      synopsis: splitSentences(paragraphs[0] ?? "").slice(0, 2).join(" "),
      ...excerpt,
    };
  }

  async function loadExcerpt(title) {
    setStatus(`Retrieving an excerpt from “${title}”…`);
    let next;
    try {
      next = await buildArticle(title, currentTarget());
    } catch (err) {
      setStatus(err.message, true);
      return;
    }
    if (!next) {
      setStatus(`“${title}” has no usable prose. Try another article.`, true);
      return;
    }
    showArticle(next);
  }

  // Try a few random articles and take the first long enough for the requested length.
  let randomLoading = false;
  async function loadRandom() {
    if (randomLoading) return;
    randomLoading = true;
    // Freeze any attempt in progress so keystrokes and the clock don't run during the fetch.
    if (test && !test.done) { clearInterval(test.timer); test.done = true; }
    setStatus("Choosing a random article…");
    el.results.hidden = true;
    const target = currentTarget();
    let next = null;
    try {
      for (const title of await wiki.randomArticles(5)) {
        const candidate = await buildArticle(title, target);
        next ??= candidate;
        if (candidate && !candidate.truncated) { next = candidate; break; }
      }
      if (next) showArticle(next, true);
      else setStatus("Couldn’t find a suitable random article. Try again.", true);
    } catch (err) {
      setStatus(err.message, true);
    } finally {
      randomLoading = false;
      // On failure, give back a usable test on the previous excerpt.
      if (!next && article) prepareTest();
    }
  }

  // Tab then Enter loads a random excerpt. Only armed while the typing area (or nothing) has
  // focus, so Tab still moves between fields and buttons everywhere else.
  let tabArmedAt = 0;
  document.addEventListener("keydown", (e) => {
    const typingFocus = document.activeElement === el.capture || document.activeElement === document.body;
    if (e.key === "Tab" && !e.shiftKey && typingFocus) {
      e.preventDefault();
      tabArmedAt = performance.now();
      return;
    }
    if (e.key === "Enter" && performance.now() - tabArmedAt < 1500 && typingFocus) {
      e.preventDefault();
      e.stopPropagation();
      tabArmedAt = 0;
      loadRandom();
      return;
    }
    tabArmedAt = 0;
  }, true);

  function showArticle(next, random = false) {
    article = next;
    if (random) { el.topic.value = article.title; fitTopic(); }
    el.results.hidden = true;
    document.title = `TopicType — ${article.title}`;
    el.footnote.innerHTML = "";
    el.footnote.append(
      "Text from the Wikipedia article “", link(article.url, article.title), "” (",
      Object.assign(document.createElement("span"), { className: "url", textContent: decodeURI(article.url) }),
      "), licensed under ", link("https://creativecommons.org/licenses/by-sa/4.0/", "CC BY-SA 4.0"),
      `. Retrieved ${$("date").textContent}; lightly normalized for typing.`,
    );
    let note = random
      ? `A random excerpt of ${article.words} words from “${article.title}”.`
      : `An excerpt of ${article.words} words.`;
    if (article.truncated) note = `The article is short, so the whole of it (${article.words} words) is used.`;
    setStatus(note);
    prepareTest();
  }

  function link(href, text) {
    return Object.assign(document.createElement("a"), { href, textContent: text, target: "_blank", rel: "noopener" });
  }

  // ---------------------------------------------------------------- typing engine

  function prepareTest() {
    if (test && test.timer) clearInterval(test.timer);
    test = {
      text: article.text,
      mode: settings.mode,
      seconds: settings.seconds,
      typed: [],
      keys: [],        // { t: ms since start, ok: bool } for every character keystroke
      start: null,
      timer: null,
      done: false,
    };
    el.typing.replaceChildren(...[...test.text].map((ch) => {
      const s = document.createElement("span");
      s.textContent = ch;
      if (ch === " ") s.className = "sp";
      return s;
    }));
    spans = [...el.typing.children];
    el.typing.classList.remove("running", "done");
    el.typing.scrollTop = 0;
    el.placeholder.hidden = true;
    el.typing.hidden = false;
    el.hint.hidden = false;
    el.secResults.hidden = true;
    el.clock.textContent = test.mode === "seconds" ? `${test.seconds} s` : "0.0 s";
    el.liveWpm.textContent = "";
    moveCaret();
    focusTyping();
  }

  function focusTyping() {
    el.capture.focus({ preventScroll: true });
  }

  function startClock() {
    test.start = performance.now();
    el.typing.classList.add("running");
    test.timer = setInterval(tick, 100);
  }

  function elapsed() {
    return test.start ? performance.now() - test.start : 0;
  }

  function tick() {
    const ms = elapsed();
    if (test.mode === "seconds") {
      const left = test.seconds * 1000 - ms;
      el.clock.textContent = `${Math.max(0, Math.ceil(left / 1000))} s`;
      if (left <= 0) { finish(true); return; }
    } else {
      el.clock.textContent = `${(ms / 1000).toFixed(1)} s`;
    }
    if (ms > 1000) el.liveWpm.textContent = `${Math.round(correctChars() / 5 / (ms / 60000))} wpm`;
  }

  function correctChars() {
    let n = 0;
    for (let i = 0; i < test.typed.length; i++) if (test.typed[i] === test.text[i]) n++;
    return n;
  }

  function typeChar(ch) {
    if (!test || test.done) return;
    const i = test.typed.length;
    if (i >= test.text.length) return;
    if (!test.start) startClock();
    const ok = ch === test.text[i];
    test.typed.push(ch);
    test.keys.push({ t: elapsed(), ok });
    spans[i].classList.add(ok ? "ok" : "bad");
    moveCaret();
    if (test.typed.length === test.text.length) finish(false);
  }

  function deleteChar() {
    if (!test || test.done || !test.typed.length) return;
    const i = test.typed.length - 1;
    test.typed.pop();
    spans[i].classList.remove("ok", "bad");
    moveCaret();
  }

  function deleteWord() {
    while (test && test.typed.length && test.text[test.typed.length - 1] === " ") deleteChar();
    while (test && test.typed.length && test.text[test.typed.length - 1] !== " ") deleteChar();
  }

  function moveCaret() {
    el.typing.querySelector(".cur")?.classList.remove("cur");
    const span = spans[test.typed.length];
    if (!span) return;
    span.classList.add("cur");
    // Keep the caret on the second visible line once the text starts to scroll.
    const lineH = parseFloat(getComputedStyle(el.typing).lineHeight) || 30;
    const wanted = Math.max(0, span.offsetTop - el.typing.offsetTop - lineH);
    if (Math.abs(wanted - el.typing.scrollTop) > lineH / 2) el.typing.scrollTo({ top: wanted, behavior: "smooth" });
  }

  el.capture.addEventListener("keydown", (e) => {
    if (!test || test.done) return;
    if (e.key === "Escape") { e.preventDefault(); prepareTest(); return; }
    if (e.key === "Backspace") {
      e.preventDefault();
      if (e.ctrlKey || e.altKey || e.metaKey) deleteWord(); else deleteChar();
      return;
    }
    if (e.key.length !== 1 || e.metaKey || (e.ctrlKey && !e.altKey)) return;
    e.preventDefault();
    typeChar(e.key);
  });
  // Fallback for virtual keyboards that report keydown as "Unidentified".
  el.capture.addEventListener("beforeinput", (e) => {
    e.preventDefault();
    if (e.inputType === "insertText" && e.data) [...e.data].forEach(typeChar);
    else if (e.inputType === "deleteContentBackward") deleteChar();
  });
  el.capture.addEventListener("blur", () => { if (test && !test.done) el.typing.classList.add("blurred"); });
  el.capture.addEventListener("focus", () => el.typing.classList.remove("blurred"));
  el.typing.addEventListener("click", focusTyping);

  // ---------------------------------------------------------------- results

  function finish(timedOut) {
    test.done = true;
    clearInterval(test.timer);
    el.typing.classList.remove("running", "blurred");
    el.typing.classList.add("done");
    el.typing.scrollTop = 0;
    el.typing.querySelector(".cur")?.classList.remove("cur");
    el.capture.blur();
    el.hint.hidden = true;

    const last = test.keys.length ? test.keys[test.keys.length - 1].t : 0;
    const durMs = timedOut ? test.seconds * 1000 : Math.max(last, 1);
    el.clock.textContent = `${(durMs / 1000).toFixed(1)} s`;
    const stats = computeStats(test, durMs);
    el.liveWpm.textContent = `${Math.round(stats.net)} wpm`;
    record(stats);
  }

  // Save the finished test, comparing against earlier ones for the personal-best note.
  async function record(stats) {
    let prior = [];
    try { prior = await allTests(); } catch { /* history unavailable; still show results */ }
    renderResults(stats, prior);
    const { title, url, description, synopsis } = article;
    const { net, raw, accuracy, errors, seconds, wordsCorrect, wordsAttempted } = stats;
    saveTest({
      date: new Date().toISOString(),
      mode: test.mode,
      length: test.mode === "words" ? settings.words : test.seconds,
      article: { title, url, description, synopsis },
      text: test.text,
      net, raw, accuracy, errors, seconds, wordsCorrect, wordsAttempted,
    }).catch((err) => console.warn("Could not save to history:", err));
  }

  function computeStats(t, durMs) {
    const minutes = durMs / 60000;
    const total = t.keys.length;
    const okKeys = t.keys.filter((k) => k.ok).length;
    const correct = correctChars();

    // Words of the excerpt that were reached, and those typed without a standing error.
    let wordsAttempted = 0, wordsCorrect = 0, start = 0;
    for (const w of t.text.split(" ")) {
      const end = start + w.length;
      if (t.typed.length > start) {
        wordsAttempted++;
        if (t.typed.length >= end && t.typed.slice(start, end).join("") === w) wordsCorrect++;
      }
      start = end + 1;
    }

    // Per-second buckets for the chart.
    const n = Math.max(1, Math.ceil(durMs / 1000));
    const buckets = Array.from({ length: n }, () => ({ keys: 0, ok: 0, errors: 0 }));
    for (const k of t.keys) {
      const b = buckets[Math.min(n - 1, Math.floor(k.t / 1000))];
      b.keys++;
      if (k.ok) b.ok++; else b.errors++;
    }
    const raw = [], cumulative = [], errors = [];
    let cumOk = 0;
    buckets.forEach((b, s) => {
      const end = Math.min(durMs, (s + 1) * 1000);
      const span = (end - s * 1000) / 1000;
      cumOk += b.ok;
      raw.push({ x: end / 1000, y: span > 0.2 ? b.keys / 5 / (span / 60) : null });
      cumulative.push({ x: end / 1000, y: cumOk / 5 / (end / 60000) });
    });
    const smooth = raw.map((p, i) => {
      const win = raw.slice(Math.max(0, i - 1), i + 2).filter((q) => q.y !== null);
      return { x: p.x, y: win.length ? win.reduce((a, q) => a + q.y, 0) / win.length : null };
    });
    buckets.forEach((b, s) => {
      if (b.errors) errors.push({ x: smooth[s].x, y: smooth[s].y ?? cumulative[s].y, count: b.errors });
    });

    return {
      net: correct / 5 / minutes,
      raw: total / 5 / minutes,
      accuracy: total ? (okKeys / total) * 100 : 0,
      errors: total - okKeys,
      seconds: durMs / 1000,
      wordsCorrect, wordsAttempted,
      correct, typed: t.typed.length,
      series: { smooth, cumulative, errors },
    };
  }

  function renderResults(stats, prior) {
    const best = prior.length ? Math.max(...prior.map((t) => t.net)) : null;
    const net = Math.round(stats.net);
    let sentence = "";
    if (best !== null) {
      sentence = stats.net > best
        ? " This is the subject’s best result to date."
        : ` The subject’s best result to date is ${Math.round(best)} wpm.`;
    }
    el.summary.innerHTML = "";
    el.summary.append(
      `The subject transcribed ${stats.wordsCorrect} words of the article on `,
      Object.assign(document.createElement("em"), { textContent: article.title }),
      ` in ${stats.seconds.toFixed(1)} s, a net speed of ${net} words per minute at `
        + `${stats.accuracy.toFixed(1)}% accuracy (Table 1). Figure 1 traces speed over the course of the test.`
        + sentence,
    );

    const rows = [
      ["Net speed (wpm)", stats.net.toFixed(1)],
      ["Raw speed (wpm)", stats.raw.toFixed(1)],
      ["Accuracy (%)", stats.accuracy.toFixed(1)],
      ["Errors", stats.errors],
      ["Duration (s)", stats.seconds.toFixed(1)],
      ["Words correct", `${stats.wordsCorrect} / ${stats.wordsAttempted}`],
      ["Characters correct", `${stats.correct} / ${stats.typed}`],
    ];
    el.statsBody.replaceChildren(...rows.map(([k, v]) => {
      const tr = document.createElement("tr");
      tr.innerHTML = `<td></td><td class="r"></td>`;
      tr.children[0].textContent = k;
      tr.children[1].textContent = v;
      return tr;
    }));

    el.secResults.hidden = false;
    drawChart(stats);
    el.secResults.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  // ---------------------------------------------------------------- chart

  function drawChart(stats) {
    const { smooth, cumulative, errors } = stats.series;
    applyChartDefaults();

    if (chart) chart.destroy();
    chart = new Chart(document.getElementById("chart"), {
      type: "line",
      data: {
        datasets: [
          { label: "Net wpm (cumulative)", data: cumulative, borderColor: INK, borderWidth: 1.4,
            pointRadius: 0, tension: 0 },
          { label: "Raw wpm (per second)", data: smooth, borderColor: GREY, borderWidth: 1,
            borderDash: [4, 3], pointRadius: 0, tension: 0.3, spanGaps: true },
          { label: "Errors", data: errors, showLine: false, pointStyle: "crossRot",
            pointRadius: errors.map((p) => 4 + Math.min(p.count, 3)), pointHoverRadius: 7,
            borderColor: RED, borderWidth: 1.4, backgroundColor: RED },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        layout: { padding: { top: 6, right: 10 } },
        interaction: { mode: "nearest", axis: "x", intersect: false },
        plugins: {
          legend: { display: false },
          tooltip: tooltip({
            title: (items) => `t = ${items[0].parsed.x.toFixed(1)} s`,
            label: (item) => item.dataset.label === "Errors"
              ? `${item.raw.count} error${item.raw.count > 1 ? "s" : ""}`
              : `${item.dataset.label}: ${Math.round(item.parsed.y)}`,
          }),
        },
        scales: {
          x: { ...axis("Time (s)"), type: "linear", min: 0, max: Math.ceil(stats.seconds) },
          y: { ...axis("Words per minute"), beginAtZero: true, suggestedMax: Math.ceil(stats.raw / 20) * 20 + 20 },
        },
      },
      plugins: [pgfFrame],
    });

    el.legend.innerHTML =
      `<div class="row">${lineSample(INK)}Net wpm (cumulative)</div>`
      + `<div class="row">${lineSample(GREY, true)}Raw wpm (per second)</div>`
      + (errors.length ? `<div class="row">${crossSample()}Errors</div>` : "");
  }

  // ---------------------------------------------------------------- actions

  $("btn-retry").addEventListener("click", prepareTest);
  $("btn-new").addEventListener("click", () => loadExcerpt(article.title));
  $("btn-random").addEventListener("click", loadRandom);
  $("btn-random-again").addEventListener("click", () => {
    window.scrollTo({ top: 0, behavior: "smooth" });
    loadRandom();
  });
  $("btn-topic").addEventListener("click", () => {
    window.scrollTo({ top: 0, behavior: "smooth" });
    el.topic.value = "";
    fitTopic();
    el.topic.focus({ preventScroll: true });
  });

  applyMode();
  fitTopic();
})();

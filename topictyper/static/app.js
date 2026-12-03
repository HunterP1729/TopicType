(() => {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const LIMITS = { words: { min: 50, max: 300, step: 10 }, seconds: { min: 15, max: 120, step: 5 } };
  const INK = "#111", GREY = "#777", RED = "#b3261e";
  const SERIF = getComputedStyle(document.documentElement).getPropertyValue("--serif").trim();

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
    rangeNote: $("range-note"), status: $("status"), results: $("results"), titleTopic: $("title-topic"),
    placeholder: $("placeholder"), typing: $("typing"), capture: $("capture"), hint: $("hint"),
    clock: $("clock"), liveWpm: $("live-wpm"), secResults: $("sec-results"), summary: $("summary"),
    statsBody: $("stats-body"), legend: $("legend"), footnote: $("footnote"),
  };

  let article = null;   // { title, url, text, words, truncated }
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

  function setStatus(text, isError = false) {
    el.status.textContent = text;
    el.status.classList.toggle("error", isError);
  }

  async function getJSON(url) {
    let resp;
    try { resp = await fetch(url); }
    catch { throw new Error("Could not reach the server."); }
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) throw new Error(data.error || `Request failed (${resp.status}).`);
    return data;
  }

  el.setup.addEventListener("submit", async (e) => {
    e.preventDefault();
    const q = el.topic.value.trim();
    if (!q) { el.topic.focus(); return; }
    setStatus("Searching Wikipedia…");
    el.results.hidden = true;
    try {
      const { results } = await getJSON(`/api/search?q=${encodeURIComponent(q)}`);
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

  async function loadExcerpt(title) {
    setStatus(`Retrieving an excerpt from “${title}”…`);
    const param = settings.mode === "words" ? `words=${settings.words}` : `seconds=${settings.seconds}`;
    try {
      article = await getJSON(`/api/excerpt?title=${encodeURIComponent(title)}&${param}`);
    } catch (err) {
      setStatus(err.message, true);
      return;
    }
    el.results.hidden = true;
    el.titleTopic.textContent = article.title;
    document.title = `Topic Typer — ${article.title}`;
    el.footnote.innerHTML = "";
    el.footnote.append(
      "Text from the Wikipedia article “", link(article.url, article.title), "” (",
      Object.assign(document.createElement("span"), { className: "url", textContent: decodeURI(article.url) }),
      "), licensed under ", link("https://creativecommons.org/licenses/by-sa/4.0/", "CC BY-SA 4.0"),
      `. Retrieved ${$("date").textContent}; lightly normalized for typing.`,
    );
    let note = `An excerpt of ${article.words} words.`;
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
    renderResults(stats);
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

  function renderResults(stats) {
    const best = store.get("best", null);
    const isBest = !best || stats.net > best.wpm;
    if (isBest) store.set("best", { wpm: stats.net, title: article.title });

    const net = Math.round(stats.net);
    const sentence = isBest
      ? (best ? " This is the subject’s best result to date." : "")
      : ` The subject’s best result to date is ${Math.round(best.wpm)} wpm.`;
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

  // ---------------------------------------------------------------- pgfplots-style chart

  // Closed axis box with short inward ticks on all four sides, as pgfplots draws by default.
  const pgfFrame = {
    id: "pgfFrame",
    afterDraw(c) {
      const { ctx, chartArea: a, scales } = c;
      const tick = 4;
      ctx.save();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 0.8;
      ctx.strokeRect(a.left, a.top, a.right - a.left, a.bottom - a.top);
      ctx.beginPath();
      scales.x.ticks.forEach((t) => {
        const px = scales.x.getPixelForValue(t.value);
        ctx.moveTo(px, a.bottom); ctx.lineTo(px, a.bottom - tick);
        ctx.moveTo(px, a.top); ctx.lineTo(px, a.top + tick);
      });
      scales.y.ticks.forEach((t) => {
        const py = scales.y.getPixelForValue(t.value);
        ctx.moveTo(a.left, py); ctx.lineTo(a.left + tick, py);
        ctx.moveTo(a.right, py); ctx.lineTo(a.right - tick, py);
      });
      ctx.stroke();
      ctx.restore();
    },
  };

  function drawChart(stats) {
    const { smooth, cumulative, errors } = stats.series;
    Chart.defaults.font.family = SERIF;
    Chart.defaults.font.size = 13;
    Chart.defaults.color = INK;

    const axis = (title) => ({
      title: { display: true, text: title, font: { size: 14 } },
      grid: { display: false },
      border: { display: false },
      ticks: { padding: 6, color: INK, includeBounds: false },
    });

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
          tooltip: {
            backgroundColor: "#fffffe", borderColor: INK, borderWidth: 0.8, cornerRadius: 0,
            titleColor: INK, bodyColor: INK, titleFont: { weight: "400" }, displayColors: false,
            callbacks: {
              title: (items) => `t = ${items[0].parsed.x.toFixed(1)} s`,
              label: (item) => item.dataset.label === "Errors"
                ? `${item.raw.count} error${item.raw.count > 1 ? "s" : ""}`
                : `${item.dataset.label}: ${Math.round(item.parsed.y)}`,
            },
          },
        },
        scales: {
          x: { ...axis("Time (s)"), type: "linear", min: 0, max: Math.ceil(stats.seconds) },
          y: { ...axis("Words per minute"), beginAtZero: true, suggestedMax: Math.ceil(stats.raw / 20) * 20 + 20 },
        },
      },
      plugins: [pgfFrame],
    });

    const sample = (stroke, dash) =>
      `<svg width="26" height="8" aria-hidden="true"><line x1="0" y1="4" x2="26" y2="4" stroke="${stroke}" stroke-width="1.4" ${dash ? 'stroke-dasharray="4 3"' : ""}/></svg>`;
    const cross = `<svg width="26" height="8" aria-hidden="true"><path d="M10 1 L16 7 M16 1 L10 7" stroke="${RED}" stroke-width="1.3"/></svg>`;
    el.legend.innerHTML =
      `<div class="row">${sample(INK)}Net wpm (cumulative)</div>`
      + `<div class="row">${sample(GREY, true)}Raw wpm (per second)</div>`
      + (errors.length ? `<div class="row">${cross}Errors</div>` : "");
  }

  // ---------------------------------------------------------------- actions

  $("btn-retry").addEventListener("click", prepareTest);
  $("btn-new").addEventListener("click", () => loadExcerpt(article.title));
  $("btn-topic").addEventListener("click", () => {
    window.scrollTo({ top: 0, behavior: "smooth" });
    el.topic.value = "";
    el.topic.focus({ preventScroll: true });
  });

  applyMode();
})();

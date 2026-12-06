import { GREY, INK, applyChartDefaults, axis, circleSample, lineSample, pgfFrame, tooltip } from "./plot.js";
import { byArticle, exportData, formatDuration, movingAverage, parseImport, summarize } from "./records.js";
import { addTests, allTests, clearTests } from "./store.js";

const $ = (id) => document.getElementById(id);
const longDate = (iso) => new Date(iso).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
const shortDate = (iso) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

const charts = [];
let tests = [];

$("date").textContent = longDate(new Date().toISOString());

function h(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter((c) => c !== null && c !== undefined && c !== false));
  return node;
}

function setStatus(text, isError = false) {
  $("data-status").textContent = text;
  $("data-status").classList.toggle("error", isError);
}

async function load() {
  try {
    tests = await allTests();
  } catch (err) {
    $("abstract").textContent = `History is unavailable in this browser (${err.message}).`;
    return;
  }
  render();
}

function render() {
  const s = summarize(tests);
  $("content").hidden = !s;
  if (!s) {
    $("abstract").replaceChildren(
      "No tests have been recorded in this browser yet. ",
      h("a", { href: "./", textContent: "Take a test" }),
      " and it will appear here.",
    );
    return;
  }

  const span = s.first.slice(0, 10) === s.last.slice(0, 10)
    ? `on ${longDate(s.first)}`
    : `between ${longDate(s.first)} and ${longDate(s.last)}`;
  $("abstract").textContent =
    `This report covers ${s.count} typing test${s.count === 1 ? "" : "s"} taken ${span}, `
    + `totalling ${formatDuration(s.seconds)} of typing across ${s.articles} Wikipedia article${s.articles === 1 ? "" : "s"}. `
    + `Mean net speed was ${Math.round(s.meanNet)} wpm (best ${Math.round(s.bestNet)} wpm) `
    + `at ${s.meanAccuracy.toFixed(1)}% accuracy`
    + (s.count > s.recentN ? `; over the most recent ${s.recentN} tests it was ${Math.round(s.recentNet)} wpm.` : ".");

  renderSummary(s);
  renderCharts();
  renderArticles();
  renderLog();
}

function renderSummary(s) {
  const rows = [
    ["Tests taken", s.count],
    ["Time spent typing", formatDuration(s.seconds)],
    ["Words typed", s.words.toLocaleString("en-US")],
    ["Articles read", s.articles],
    ["Mean net speed (wpm)", s.meanNet.toFixed(1)],
    [`Mean of last ${s.recentN} (wpm)`, s.recentNet.toFixed(1)],
    ["Best net speed (wpm)", s.bestNet.toFixed(1)],
    ["Mean accuracy (%)", s.meanAccuracy.toFixed(1)],
  ];
  $("summary-body").replaceChildren(...rows.map(([k, v]) =>
    h("tr", {}, h("td", { textContent: k }), h("td", { className: "r", textContent: String(v) }))));
}

function renderCharts() {
  charts.splice(0).forEach((c) => c.destroy());
  const enough = tests.length >= 2;
  $("figures").hidden = !enough;
  $("figures-note").hidden = enough;
  if (!enough) return;

  applyChartDefaults();
  const xs = tests.map((_, i) => i + 1);
  const label = (i) => `Test ${i + 1}: ${tests[i].article.title}, ${shortDate(tests[i].date)}`;

  const series = (key, title, yMin) => {
    const values = tests.map((t) => t[key]);
    const avg = movingAverage(values, 5);
    return new Chart(key === "net" ? $("chart-speed") : $("chart-accuracy"), {
      type: "line",
      data: {
        datasets: [
          { label: title, data: xs.map((x, i) => ({ x, y: values[i] })), showLine: false,
            pointStyle: "circle", pointRadius: 3, pointHoverRadius: 5, borderColor: GREY,
            backgroundColor: "#fffffe", borderWidth: 1 },
          { label: "Moving average", data: xs.map((x, i) => ({ x, y: avg[i] })), borderColor: INK,
            borderWidth: 1.4, pointRadius: 0, tension: 0 },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        layout: { padding: { top: 6, right: 10 } },
        interaction: { mode: "index", intersect: false },
        plugins: {
          legend: { display: false },
          tooltip: tooltip({
            title: (items) => label(items[0].dataIndex),
            label: (item) => `${item.dataset.label}: ${item.parsed.y.toFixed(1)}`,
          }),
        },
        scales: {
          // Half a test of margin either side so the first and last points clear the frame.
          x: { ...axis("Test number"), type: "linear", min: 0.5, max: tests.length + 0.5,
               ticks: { ...axis("").ticks, precision: 0, callback: (v) => (Number.isInteger(v) ? v : "") } },
          y: { ...axis(title), ...yMin },
        },
      },
      plugins: [pgfFrame],
    });
  };

  charts.push(series("net", "Net wpm", { beginAtZero: true }));
  charts.push(series("accuracy", "Accuracy (%)", { suggestedMin: 80, max: 100 }));

  const legend = (name) =>
    `<div class="row">${circleSample(GREY)}${name}</div><div class="row">${lineSample(INK)}Five-test moving average</div>`;
  $("legend-speed").innerHTML = legend("Net wpm");
  $("legend-accuracy").innerHTML = legend("Accuracy");
}

function renderArticles() {
  const articles = byArticle(tests);
  $("articles").replaceChildren(...articles.map((a, i) => {
    const heading = h("h3", { className: "subsection" },
      h("span", { className: "secnum", textContent: `2.${i + 1}` }),
      h("a", { href: a.url, target: "_blank", rel: "noopener", textContent: a.title }));

    const synopsis = h("p", { className: "indent" });
    if (a.description) synopsis.append(h("em", { textContent: capitalize(a.description) + "." }), " ");
    synopsis.append(a.synopsis || "");

    const facts = h("p", { className: "indent facts", textContent:
      `Typed ${a.count} time${a.count === 1 ? "" : "s"} (${a.words.toLocaleString("en-US")} words), `
      + `most recently on ${longDate(a.last)}, at a mean net speed of ${Math.round(a.meanNet)} wpm.` });

    const excerpts = h("details", { className: "excerpts" },
      h("summary", { className: "sc-link", textContent: `excerpts typed (${a.excerpts.length})` }),
      ...a.excerpts.map((text) => h("blockquote", { className: "quote", textContent: text })));

    return h("article", { className: "article-entry" }, heading, synopsis, facts, excerpts);
  }));
}

function capitalize(s) {
  return s ? s[0].toUpperCase() + s.slice(1) : s;
}

function renderLog() {
  const rows = [...tests].reverse().map((t) => h("tr", {},
    h("td", { textContent: shortDate(t.date) }),
    h("td", {}, h("em", { textContent: t.article.title })),
    h("td", { textContent: `${t.length} ${t.mode === "words" ? "words" : "s"}` }),
    h("td", { className: "r", textContent: t.net.toFixed(1) }),
    h("td", { className: "r", textContent: t.accuracy.toFixed(1) }),
    h("td", { className: "r", textContent: String(t.errors) })));
  $("log-body").replaceChildren(...rows);
}

// ---------------------------------------------------------------- data appendix

$("btn-export").addEventListener("click", () => {
  if (!tests.length) { setStatus("There is no history to export yet."); return; }
  const blob = new Blob([JSON.stringify(exportData(tests), null, 2)], { type: "application/json" });
  const a = h("a", { href: URL.createObjectURL(blob), download: `topictype-history-${new Date().toISOString().slice(0, 10)}.json` });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  setStatus(`Exported ${tests.length} test${tests.length === 1 ? "" : "s"}.`);
});

$("btn-import").addEventListener("click", () => $("import-file").click());

$("import-file").addEventListener("change", async (e) => {
  const file = e.target.files[0];
  e.target.value = "";
  if (!file) return;
  try {
    const { tests: fresh, duplicates, invalid } = parseImport(await file.text(), tests);
    if (fresh.length) await addTests(fresh);
    const parts = [`Imported ${fresh.length} test${fresh.length === 1 ? "" : "s"}`];
    if (duplicates) parts.push(`skipped ${duplicates} already recorded`);
    if (invalid) parts.push(`ignored ${invalid} unreadable`);
    setStatus(parts.join("; ") + ".");
    await load();
  } catch (err) {
    setStatus(err.message, true);
  }
});

$("btn-clear").addEventListener("click", async () => {
  if (!tests.length) { setStatus("History is already empty."); return; }
  if (!confirm(`Delete all ${tests.length} recorded tests from this browser? Export first if you want a backup.`)) return;
  try {
    await clearTests();
    setStatus("History cleared.");
    await load();
  } catch (err) {
    setStatus(err.message, true);
  }
});

load();

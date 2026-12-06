// Pure helpers for summarizing saved tests (no DOM or storage, so they run under node:test).
//
// A record looks like:
// { date: ISO string, mode: "words" | "seconds", length: number,
//   article: { title, url, description, synopsis },
//   text: excerpt, net, raw, accuracy, errors, seconds, wordsCorrect, wordsAttempted }

export const EXPORT_FORMAT = "topictype-history";
export const EXPORT_VERSION = 1;

const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

export function summarize(tests, recentN = 10) {
  if (!tests.length) return null;
  const recent = tests.slice(-recentN);
  return {
    count: tests.length,
    articles: new Set(tests.map((t) => t.article.title)).size,
    seconds: tests.reduce((a, t) => a + t.seconds, 0),
    words: tests.reduce((a, t) => a + t.wordsAttempted, 0),
    meanNet: mean(tests.map((t) => t.net)),
    bestNet: Math.max(...tests.map((t) => t.net)),
    meanAccuracy: mean(tests.map((t) => t.accuracy)),
    recentN: recent.length,
    recentNet: mean(recent.map((t) => t.net)),
    first: tests[0].date,
    last: tests.at(-1).date,
  };
}

// One entry per article, most recently typed first. Synopsis fields come from the latest test.
export function byArticle(tests) {
  const groups = new Map();
  for (const t of tests) {
    const g = groups.get(t.article.title) ?? { ...t.article, tests: [] };
    Object.assign(g, t.article);
    g.tests.push(t);
    groups.set(t.article.title, g);
  }
  return [...groups.values()]
    .map((g) => ({
      ...g,
      count: g.tests.length,
      words: g.tests.reduce((a, t) => a + t.wordsAttempted, 0),
      meanNet: mean(g.tests.map((t) => t.net)),
      last: g.tests.at(-1).date,
      // Distinct excerpts, in the order they were first typed.
      excerpts: [...new Set(g.tests.map((t) => t.text))],
    }))
    .sort((a, b) => b.last.localeCompare(a.last));
}

// Trailing moving average; early points average over what exists so far.
export function movingAverage(values, n = 5) {
  return values.map((_, i) => mean(values.slice(Math.max(0, i - n + 1), i + 1)));
}

export function formatDuration(seconds) {
  const s = Math.round(seconds);
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  if (h) return `${h} h ${m} min`;
  if (m) return `${m} min ${r} s`;
  return `${r} s`;
}

export function exportData(tests, now = new Date()) {
  return {
    format: EXPORT_FORMAT,
    version: EXPORT_VERSION,
    exported: now.toISOString(),
    tests: tests.map(({ id, ...rest }) => rest),
  };
}

const isNum = (x) => typeof x === "number" && Number.isFinite(x);

function validRecord(t) {
  return t && typeof t === "object"
    && typeof t.date === "string" && !Number.isNaN(Date.parse(t.date))
    && t.article && typeof t.article.title === "string"
    && typeof t.text === "string"
    && ["net", "raw", "accuracy", "errors", "seconds", "wordsCorrect", "wordsAttempted"].every((k) => isNum(t[k]));
}

/**
 * Parse an export file and return the records not already present (matched on date + article).
 * Throws with a readable message if the file isn't a TopicType export.
 */
export function parseImport(json, existing = []) {
  let data;
  try { data = JSON.parse(json); } catch { throw new Error("That file isn't valid JSON."); }
  if (data?.format !== EXPORT_FORMAT || !Array.isArray(data.tests)) {
    throw new Error("That file isn't a TopicType history export.");
  }
  const seen = new Set(existing.map((t) => `${t.date}|${t.article.title}`));
  const fresh = [];
  let invalid = 0;
  for (const t of data.tests) {
    if (!validRecord(t)) { invalid++; continue; }
    const key = `${t.date}|${t.article.title}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const { id, ...rest } = t;
    fresh.push(rest);
  }
  return { tests: fresh, duplicates: data.tests.length - fresh.length - invalid, invalid };
}

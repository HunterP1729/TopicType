import assert from "node:assert/strict";
import { test } from "node:test";

import {
  byArticle, exportData, formatDuration, movingAverage, parseImport, summarize,
} from "../js/records.js";

function rec(date, title, net, extra = {}) {
  return {
    date, mode: "words", length: 50,
    article: { title, url: `https://en.wikipedia.org/wiki/${title}`, description: `about ${title}`, synopsis: `${title} is.` },
    text: `${title} excerpt.`, net, raw: net + 2, accuracy: 95, errors: 3, seconds: 30,
    wordsCorrect: 48, wordsAttempted: 50, ...extra,
  };
}

const tests = [
  rec("2026-12-01T10:00:00.000Z", "Heart", 60),
  rec("2026-12-02T10:00:00.000Z", "Lung", 70),
  rec("2026-12-03T10:00:00.000Z", "Heart", 80, { text: "Another heart excerpt." }),
];

test("summarize totals, means and recent window", () => {
  const s = summarize(tests, 2);
  assert.equal(s.count, 3);
  assert.equal(s.articles, 2);
  assert.equal(s.seconds, 90);
  assert.equal(s.words, 150);
  assert.equal(s.meanNet, 70);
  assert.equal(s.bestNet, 80);
  assert.equal(s.recentNet, 75);
  assert.equal(s.first, tests[0].date);
  assert.equal(s.last, tests[2].date);
  assert.equal(summarize([]), null);
});

test("byArticle groups, orders by most recent, keeps distinct excerpts", () => {
  const groups = byArticle(tests);
  assert.deepEqual(groups.map((g) => g.title), ["Heart", "Lung"]);
  const heart = groups[0];
  assert.equal(heart.count, 2);
  assert.equal(heart.words, 100);
  assert.equal(heart.meanNet, 70);
  assert.equal(heart.synopsis, "Heart is.");
  assert.deepEqual(heart.excerpts, ["Heart excerpt.", "Another heart excerpt."]);
});

test("movingAverage trails over available points", () => {
  assert.deepEqual(movingAverage([10, 20, 30, 40], 2), [10, 15, 25, 35]);
});

test("formatDuration picks units", () => {
  assert.equal(formatDuration(42.4), "42 s");
  assert.equal(formatDuration(125), "2 min 5 s");
  assert.equal(formatDuration(3 * 3600 + 120), "3 h 2 min");
});

test("export round-trips through import, skipping duplicates", () => {
  const withIds = tests.map((t, i) => ({ id: i + 1, ...t }));
  const file = JSON.stringify(exportData(withIds, new Date("2026-12-06T00:00:00Z")));
  assert.ok(!file.includes('"id"'));

  const intoEmpty = parseImport(file, []);
  assert.equal(intoEmpty.tests.length, 3);
  assert.deepEqual(intoEmpty.tests[0], tests[0]);

  const intoExisting = parseImport(file, tests.slice(0, 2));
  assert.equal(intoExisting.tests.length, 1);
  assert.equal(intoExisting.duplicates, 2);
});

test("import rejects foreign files and drops malformed records", () => {
  assert.throws(() => parseImport("not json"), /valid JSON/);
  assert.throws(() => parseImport('{"tests": []}'), /TopicType history export/);
  const file = JSON.stringify({ format: "topictype-history", version: 1, tests: [tests[0], { date: "x" }] });
  const result = parseImport(file);
  assert.equal(result.tests.length, 1);
  assert.equal(result.invalid, 1);
});

import assert from "node:assert/strict";
import { afterEach, test } from "node:test";

import { createRandomSource, cutExcerpt, preparePage } from "../js/articles.js";

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

const SENTENCE = "The quick brown fox jumps over the lazy dog near the river bank today.";  // 14 words
const prose = (sentences) => Array(sentences).fill(SENTENCE).join(" ");

// Mock the API: `batches` are successive random-search responses; `extracts` maps title -> text.
function mockWiki(batches, extracts = {}) {
  const calls = [];
  globalThis.fetch = async (url) => {
    const params = new URL(url).searchParams;
    calls.push(params);
    let body;
    if (params.has("generator")) {
      const batch = batches.shift();
      if (!batch) throw new Error("offline");
      body = { query: { pages: batch.map((p, i) => ({ index: i + 1, ...p })) } };
    } else {
      const title = params.get("titles");
      body = { query: { pages: [{ title, extract: extracts[title] }] } };
    }
    return { ok: true, status: 200, json: async () => body };
  };
  return calls;
}

test("cutExcerpt builds an article from a prepared page", () => {
  const prepared = preparePage({ title: "Fox", description: "Animal", extract: prose(10) });
  const article = cutExcerpt(prepared, 50, () => 0);
  assert.equal(article.title, "Fox");
  assert.equal(article.url, "https://en.wikipedia.org/wiki/Fox");
  assert.equal(article.synopsis, `${SENTENCE} ${SENTENCE}`);
  assert.equal(article.truncated, false);
  assert.ok(article.words >= 45);
  assert.equal(cutExcerpt(preparePage({ title: "X", extract: "== Notes ==" }), 50), null);
});

test("a prefetched batch is served without waiting on the network, then refilled", async () => {
  const calls = mockWiki([
    [{ title: "Owl Article", extract: prose(10) }, { title: "B" }],
    [{ title: "Iris Article", extract: prose(10) }],
  ]);
  const source = createRandomSource();
  source.prefetch();
  source.prefetch();  // a second call reuses the batch in flight
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(calls.length, 1);

  const article = await source.next(50);
  assert.equal(article.title, "Owl Article");
  assert.equal(calls.length, 1);  // the excerpt came from the prefetched extract
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(calls.length, 2);  // then the batch is refilled
  assert.equal((await source.next(50)).title, "Iris Article");
});

test("short included extract: the rest are fetched in parallel and a long one wins", async () => {
  const calls = mockWiki([[{ title: "Short", extract: prose(2) }, { title: "Also short" }, { title: "Long" }]],
    { "Also short": prose(1), Long: prose(10) });
  const article = await createRandomSource().next(50);
  assert.equal(article.title, "Long");
  assert.equal(article.truncated, false);
  assert.deepEqual(calls.filter((p) => p.has("titles")).map((p) => p.get("titles")).sort(), ["Also short", "Long"]);
});

test("when nothing is long enough, the first usable article is returned whole", async () => {
  mockWiki([[{ title: "Short", extract: prose(2) }, { title: "Other" }]], { Other: prose(1) });
  const article = await createRandomSource().next(50);
  assert.equal(article.title, "Short");
  assert.equal(article.truncated, true);
});

test("a failed prefetch is retried on the next pick; a failed pick throws", async () => {
  mockWiki([]);
  const source = createRandomSource();
  source.prefetch();
  await assert.rejects(source.next(50), /Could not reach Wikipedia/);
  mockWiki([[{ title: "Owl Article", extract: prose(10) }]]);
  assert.equal((await source.next(50)).title, "Owl Article");
});

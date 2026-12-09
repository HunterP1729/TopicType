import assert from "node:assert/strict";
import { afterEach, test } from "node:test";

import { articleUrl, fetchExtract, randomPages, search } from "../js/wiki.js";

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

function mockFetch(handler) {
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push({ url: new URL(url), init });
    return { ok: true, status: 200, json: async () => handler(new URL(url).searchParams) };
  };
  return calls;
}

test("search drops disambiguation pages and sends CORS + identity params", async () => {
  const calls = mockFetch(() => ({ query: { search: [
    { title: "Heart", snippet: 'The <span class="searchmatch">heart</span>' },
    { title: "Heart (disambiguation)", snippet: "" },
  ] } }));
  const strip = (html) => html.replace(/<[^>]+>/g, "");
  const results = await search("heart", 6, strip);
  assert.deepEqual(results, [
    { title: "Heart", snippet: "The heart", url: "https://en.wikipedia.org/wiki/Heart" },
  ]);
  assert.equal(calls[0].url.searchParams.get("origin"), "*");
  assert.match(calls[0].init.headers["Api-User-Agent"], /TopicType/);
});

test("fetchExtract returns canonical title and caches", async () => {
  const calls = mockFetch(() => ({ query: { pages: [{ title: "Heart", extract: "Some text.", description: "Organ" }] } }));
  assert.deepEqual(await fetchExtract("heart"), { title: "Heart", extract: "Some text.", description: "Organ" });
  assert.equal(calls[0].url.searchParams.get("prop"), "extracts|description");
  await fetchExtract("heart");
  assert.equal(calls.length, 1);
});

test("fetchExtract rejects missing pages", async () => {
  mockFetch(() => ({ query: { pages: [{ title: "Nope", missing: true }] } }));
  await assert.rejects(fetchExtract("Nope"), /No article found/);
});

test("articleUrl encodes titles", () => {
  assert.equal(articleUrl("José Martí"), "https://en.wikipedia.org/wiki/Jos%C3%A9_Mart%C3%AD");
  assert.equal(articleUrl("AC/DC"), "https://en.wikipedia.org/wiki/AC/DC");
});

test("randomPages samples Featured and Good articles in random order, with one extract", async () => {
  const calls = mockFetch(() => ({ query: { pages: [
    { title: "Western barn owl", index: 2, description: "Bird" },
    { title: "Hurricane Iris", index: 1, description: "Storm", extract: "Iris text." },
  ] } }));
  assert.deepEqual(await randomPages(2), [
    { title: "Hurricane Iris", description: "Storm", extract: "Iris text." },
    { title: "Western barn owl", description: "Bird" },
  ]);
  const params = calls[0].url.searchParams;
  assert.equal(params.get("gsrsort"), "random");
  assert.equal(params.get("gsrsearch"), "incategory:Featured_articles|Good_articles");
  assert.equal(params.get("gsrlimit"), "2");
  assert.equal(params.get("explaintext"), "1");
  // The included extract is cached, so loading the same article again needs no request.
  assert.equal((await fetchExtract("Hurricane Iris")).extract, "Iris text.");
  assert.equal(calls.length, 1);
});

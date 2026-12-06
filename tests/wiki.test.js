import assert from "node:assert/strict";
import { afterEach, test } from "node:test";

import { articleUrl, fetchExtract, randomArticles, search } from "../js/wiki.js";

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

test("randomArticles samples Featured and Good articles in random order", async () => {
  const calls = mockFetch(() => ({ query: { search: [{ title: "Western barn owl" }, { title: "Hurricane Iris" }] } }));
  assert.deepEqual(await randomArticles(2), ["Western barn owl", "Hurricane Iris"]);
  const params = calls[0].url.searchParams;
  assert.equal(params.get("srsort"), "random");
  assert.equal(params.get("srsearch"), "incategory:Featured_articles|Good_articles");
  assert.equal(params.get("srlimit"), "2");
});

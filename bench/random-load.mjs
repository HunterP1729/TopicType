// Benchmark: how long a "random article" click waits, split by component, against live Wikipedia.
//
//   node bench/random-load.mjs [runs=15] [words=100]
//
// Components, measured as time the click spends waiting on each:
//   search   the random-title search (now the same request that carries the first extract)
//   fetch    extra extract requests for candidates the search didn't include
//   process  everything else: cleaning text and cutting the excerpt
// "cold" is a click with nothing prefetched (e.g. clicked the instant the page opened);
// "warm" is the normal case, where the batch prefetched on page load or after the last pick has
// landed. Requests run one at a time with a pause between runs, to go easy on the API.
// Medians are compared with bench/baseline.json (the sequential loader this replaced).

import { readFile } from "node:fs/promises";

import { createRandomSource } from "../js/articles.js";
import { targetWords } from "../js/excerpt.js";

const runs = Number(process.argv[2] ?? 15);
const target = targetWords({ words: Number(process.argv[3] ?? 100) });
const baseline = JSON.parse(await readFile(new URL("./baseline.json", import.meta.url), "utf8"));

// Node may set User-Agent (browsers can't); Wikimedia asks scripted clients to.
const realFetch = globalThis.fetch;
let requests = [];
globalThis.fetch = async (url, init = {}) => {
  const kind = new URL(url).searchParams.has("generator") ? "search" : "fetch";
  const req = { kind, start: performance.now(), end: Infinity };
  requests.push(req);
  const headers = { ...init.headers, "User-Agent": "TopicType-bench/1.0 (https://github.com/HunterP1729/TopicType)" };
  try {
    const resp = await realFetch(url, { ...init, headers });
    const body = await resp.arrayBuffer();
    return new Response(body, { status: resp.status });
  } finally {
    req.end = performance.now();
  }
};

// Time inside [from, to] covered by at least one request (parallel requests overlap).
function waited(reqs, from, to) {
  const spans = reqs.map((r) => [Math.max(r.start, from), Math.min(r.end, to)]).filter(([a, b]) => b > a)
    .sort((x, y) => x[0] - y[0]);
  let total = 0, until = from;
  for (const [a, b] of spans) {
    if (b > until) { total += b - Math.max(a, until); until = b; }
  }
  return total;
}

async function click(source) {
  requests = [];
  const t0 = performance.now();
  const article = await source.next(target);
  const t1 = performance.now();
  const awaited = requests.filter((r) => r.end <= t1);  // not the background refill
  const search = waited(awaited.filter((r) => r.kind === "search"), t0, t1);
  const fetch = waited(awaited.filter((r) => r.kind === "fetch"), t0, t1);
  const net = waited(awaited, t0, t1);
  if (!article) throw new Error("no article");
  return { search, fetch, process: t1 - t0 - net, total: t1 - t0 };
}

const pause = (ms) => new Promise((r) => setTimeout(r, ms));
// Wait for the background refill without counting it, as a user typing a test would.
const settle = async () => { while (requests.some((r) => r.end === Infinity)) await pause(20); };

const results = { cold: [], warm: [] };
for (let i = 0; i < runs; i++) {
  results.cold.push(await click(createRandomSource()));
  await settle();
  const source = createRandomSource();
  source.prefetch();
  await pause(10);
  await settle();
  results.warm.push(await click(source));
  await settle();
  await pause(200);
}

const median = (xs) => { const v = [...xs].sort((a, b) => a - b); return v.length % 2 ? v[v.length >> 1] : (v[v.length / 2 - 1] + v[v.length / 2]) / 2; };
const fmt = (ms) => `${ms.toFixed(ms < 10 ? 2 : 0)} ms`.padStart(10);
console.log(`${runs} runs, ${target}-word target, medians\n`);
console.log(`${"".padEnd(9)}${"baseline".padStart(10)}${"cold".padStart(10)}${"warm".padStart(10)}${"warm cut".padStart(10)}`);
for (const key of ["search", "fetch", "process", "total"]) {
  const cold = median(results.cold.map((r) => r[key]));
  const warm = median(results.warm.map((r) => r[key]));
  const cut = `${Math.round((1 - warm / baseline[key]) * 100)}%`;
  console.log(`${key.padEnd(9)}${fmt(baseline[key])}${fmt(cold)}${fmt(warm)}${cut.padStart(10)}`);
}

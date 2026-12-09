// Turn Wikipedia extracts into typing excerpts, and serve random ones from a prefetched batch.

import { pickFromSentences, toSentences } from "./excerpt.js";
import { cleanExtract } from "./textclean.js";
import * as wiki from "./wiki.js";

// Clean and split a page once; excerpts of any length can then be cut from it cheaply.
export function preparePage(page) {
  const sentences = toSentences(cleanExtract(page.extract));
  return {
    title: page.title,
    description: page.description ?? "",
    sentences,
    // The opening of the lead section doubles as a synopsis on the history page.
    synopsis: sentences.filter(([p]) => p === 0).slice(0, 2).map(([, s]) => s).join(" "),
  };
}

// Cut an excerpt of about `target` words; null if the page has no usable prose.
export function cutExcerpt(prepared, target, random = Math.random) {
  const excerpt = pickFromSentences(prepared.sentences, target, random);
  if (!excerpt.text) return null;
  return {
    title: prepared.title,
    url: wiki.articleUrl(prepared.title),
    description: prepared.description,
    synopsis: prepared.synopsis,
    ...excerpt,
  };
}

// Fetch an article and cut an excerpt from it; null if it has no usable prose.
export async function loadArticle(title, target) {
  return cutExcerpt(preparePage(await wiki.fetchExtract(title)), target);
}

// Resolve with the first promise to fulfil with a value passing `ok`, or undefined once all settle.
function firstMatch(promises, ok) {
  return new Promise((resolve) => {
    let left = promises.length;
    if (!left) resolve(undefined);
    for (const p of promises) {
      p.then((v) => { if (ok(v)) resolve(v); }, () => {})
        .finally(() => { if (--left === 0) resolve(undefined); });
    }
  });
}

/**
 * Random Featured/Good article excerpts. A batch (random titles, plus one cleaned extract) is
 * fetched ahead of time, so `next` usually needs no network round trip. Call `prefetch` early;
 * `next` refills the batch after every pick.
 */
export function createRandomSource({ batchSize = 5 } = {}) {
  let pending = null;  // Promise of the next batch: [{ title, prepared? }]

  async function fetchBatch() {
    const pages = await wiki.randomPages(batchSize);
    return pages.map((p) => (p.extract ? { title: p.title, prepared: preparePage(p) } : { title: p.title }));
  }

  function prefetch() {
    if (pending) return;
    const batch = fetchBatch();
    pending = batch;
    batch.catch(() => { if (pending === batch) pending = null; });
  }

  // The first candidate long enough for `target`; failing that, the first usable one; null if none.
  async function choose(batch, target) {
    const ready = batch.filter((c) => c.prepared).map((c) => cutExcerpt(c.prepared, target)).filter(Boolean);
    const long = ready.find((a) => !a.truncated);
    if (long) return long;
    // The order is random anyway, so fetch the rest at once and take whichever suitable one lands first.
    const rest = batch.filter((c) => !c.prepared).map((c) => loadArticle(c.title, target));
    const first = await firstMatch(rest, (a) => a && !a.truncated);
    if (first) return first;
    const settled = await Promise.allSettled(rest);
    const fallback = ready[0] ?? settled.find((s) => s.status === "fulfilled" && s.value)?.value;
    if (fallback) return fallback;
    const failure = settled.find((s) => s.status === "rejected");
    if (failure) throw failure.reason;
    return null;
  }

  async function next(target) {
    let batch;
    if (pending) {
      const prefetched = pending;
      pending = null;
      // A failed prefetch shouldn't surface as an error; just try again now.
      batch = await prefetched.catch(() => fetchBatch());
    } else {
      batch = await fetchBatch();
    }
    try {
      return await choose(batch, target);
    } finally {
      // Refill after this pick is shown rather than delaying it.
      setTimeout(prefetch, 0);
    }
  }

  return { prefetch, next };
}

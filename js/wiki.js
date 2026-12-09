// Thin client for the English Wikipedia Action API, called directly from the browser.

const API_URL = "https://en.wikipedia.org/w/api.php";
const ARTICLE_URL = "https://en.wikipedia.org/wiki/";
// Browsers can't set User-Agent; Wikimedia reads this header instead to identify API clients.
const HEADERS = { "Api-User-Agent": "TopicType/1.0 (https://github.com/HunterP1729/TopicType)" };

const cache = new Map();

async function get(params) {
  // origin=* enables anonymous CORS requests.
  const query = new URLSearchParams({ format: "json", formatversion: "2", origin: "*", ...params });
  let resp;
  try {
    resp = await fetch(`${API_URL}?${query}`, { headers: HEADERS });
  } catch {
    throw new Error("Could not reach Wikipedia. Check your connection.");
  }
  if (!resp.ok) throw new Error(`Wikipedia request failed (${resp.status}).`);
  return resp.json();
}

export function articleUrl(title) {
  return ARTICLE_URL + encodeURIComponent(title.replaceAll(" ", "_")).replace(/%2F/g, "/");
}

function stripHtml(html) {
  const doc = new DOMParser().parseFromString(html, "text/html");
  return doc.body.textContent ?? "";
}

export async function search(query, limit = 6, toText = stripHtml) {
  const data = await get({ action: "query", list: "search", srsearch: query,
                           srlimit: String(limit), srnamespace: "0", srprop: "snippet" });
  return (data.query?.search ?? [])
    .filter((hit) => !hit.title.endsWith("(disambiguation)"))
    .map((hit) => ({ title: hit.title, snippet: toText(hit.snippet ?? ""), url: articleUrl(hit.title) }));
}

// A random sample of Featured and Good articles: long, well-written prose, unlike most random pages.
// The same round trip returns the full extract of one of them (the API gives whole-article extracts
// for one page per request). Returns [{ title, description, extract? }] in random order; pages
// without an extract still need fetchExtract.
export async function randomPages(limit = 5) {
  const data = await get({ action: "query", generator: "search", gsrsearch: "incategory:Featured_articles|Good_articles",
                           gsrsort: "random", gsrlimit: String(limit), gsrnamespace: "0",
                           prop: "extracts|description", explaintext: "1", exlimit: "1" });
  return (data.query?.pages ?? [])
    .sort((a, b) => a.index - b.index)
    .map((page) => {
      const result = { title: page.title, description: page.description ?? "" };
      if (page.extract) {
        result.extract = page.extract;
        cache.set(page.title, result);
      }
      return result;
    });
}

// Return { title, extract, description } for an article, following redirects. Results are cached per page load.
export async function fetchExtract(title) {
  if (cache.has(title)) return cache.get(title);
  const data = await get({ action: "query", prop: "extracts|description", explaintext: "1", redirects: "1", titles: title });
  const page = data.query?.pages?.[0];
  if (!page || page.missing || !page.extract) throw new Error(`No article found for “${title}”.`);
  const result = { title: page.title, extract: page.extract, description: page.description ?? "" };
  cache.set(title, result);
  return result;
}

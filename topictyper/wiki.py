"""Thin client for the English Wikipedia Action API."""

import html
import re
from functools import lru_cache

import requests

API_URL = "https://en.wikipedia.org/w/api.php"
ARTICLE_URL = "https://en.wikipedia.org/wiki/"
# Wikimedia asks API clients to identify themselves.
HEADERS = {"User-Agent": "TopicTyper/0.1 (local typing-practice app; python-requests)"}
TIMEOUT = 10


class WikiError(Exception):
    pass


def _get(params: dict) -> dict:
    params = {"format": "json", "formatversion": 2, **params}
    try:
        resp = requests.get(API_URL, params=params, headers=HEADERS, timeout=TIMEOUT)
        resp.raise_for_status()
        return resp.json()
    except (requests.RequestException, ValueError) as exc:
        raise WikiError(f"Wikipedia request failed: {exc}") from exc


def article_url(title: str) -> str:
    return ARTICLE_URL + title.replace(" ", "_")


def search(query: str, limit: int = 6) -> list[dict]:
    data = _get({"action": "query", "list": "search", "srsearch": query,
                 "srlimit": limit, "srnamespace": 0, "srprop": "snippet"})
    results = []
    for hit in data.get("query", {}).get("search", []):
        if hit["title"].endswith("(disambiguation)"):
            continue
        snippet = html.unescape(re.sub(r"<[^>]+>", "", hit.get("snippet", "")))
        results.append({"title": hit["title"], "snippet": snippet, "url": article_url(hit["title"])})
    return results


@lru_cache(maxsize=64)
def fetch_extract(title: str) -> tuple[str, str]:
    """Return (canonical title, plaintext extract) for an article, following redirects."""
    data = _get({"action": "query", "prop": "extracts", "explaintext": 1,
                 "redirects": 1, "titles": title})
    pages = data.get("query", {}).get("pages", [])
    if not pages or pages[0].get("missing") or not pages[0].get("extract"):
        raise WikiError(f"No article found for {title!r}")
    return pages[0]["title"], pages[0]["extract"]

import pytest

from topictyper import create_app, wiki

PARA = ("The heart is a muscular organ found in most animals. It pumps blood through the blood vessels. "
        "Blood carries oxygen and nutrients to the body. It also carries away metabolic waste.")
EXTRACT = "\n".join([PARA] * 20)


@pytest.fixture
def client(monkeypatch):
    def fake_get(params):
        if params.get("list") == "search":
            return {"query": {"search": [
                {"title": "Heart", "snippet": 'The <span class="searchmatch">heart</span> is &amp; organ'},
            ]}}
        title = params["titles"]
        if title == "Missing":
            return {"query": {"pages": [{"title": "Missing", "missing": True}]}}
        return {"query": {"pages": [{"title": "Heart", "extract": EXTRACT}]}}

    monkeypatch.setattr(wiki, "_get", fake_get)
    wiki.fetch_extract.cache_clear()
    return create_app().test_client()


def test_index(client):
    assert b"Typing Proficiency" in client.get("/").data


def test_search_strips_html(client):
    data = client.get("/api/search?q=heart").get_json()
    assert data["results"][0] == {
        "title": "Heart", "snippet": "The heart is & organ", "url": "https://en.wikipedia.org/wiki/Heart",
    }


def test_search_requires_query(client):
    assert client.get("/api/search?q=").status_code == 400


def test_excerpt_by_words(client):
    data = client.get("/api/excerpt?title=heart&words=100").get_json()
    assert data["title"] == "Heart"
    assert data["target"] == 100
    assert 90 <= data["words"] <= 125
    assert data["text"].endswith(".")


def test_excerpt_by_seconds(client):
    data = client.get("/api/excerpt?title=Heart&seconds=30").get_json()
    assert data["target"] == 75


def test_excerpt_errors(client):
    assert client.get("/api/excerpt?title=Heart").status_code == 400
    assert client.get("/api/excerpt?words=100").status_code == 400
    assert client.get("/api/excerpt?title=Missing&words=100").status_code == 502

from flask import Blueprint, jsonify, render_template, request

from . import wiki
from .excerpt import pick_excerpt, target_words
from .textclean import clean_extract

bp = Blueprint("main", __name__)


@bp.get("/")
def index():
    return render_template("index.html")


@bp.get("/api/search")
def api_search():
    q = request.args.get("q", "").strip()
    if not q:
        return jsonify(error="Enter a topic."), 400
    try:
        return jsonify(results=wiki.search(q))
    except wiki.WikiError as exc:
        return jsonify(error=str(exc)), 502


@bp.get("/api/excerpt")
def api_excerpt():
    title = request.args.get("title", "").strip()
    if not title:
        return jsonify(error="Missing article title."), 400
    try:
        words = request.args.get("words", type=int)
        seconds = request.args.get("seconds", type=int)
        target = target_words(words=words, seconds=seconds)
    except ValueError:
        return jsonify(error="Give a length in words or seconds."), 400

    try:
        canonical, raw = wiki.fetch_extract(title)
    except wiki.WikiError as exc:
        return jsonify(error=str(exc)), 502

    excerpt = pick_excerpt(clean_extract(raw), target)
    if not excerpt.text:
        return jsonify(error=f"“{canonical}” has no usable prose. Try another article."), 422
    return jsonify(
        title=canonical,
        url=wiki.article_url(canonical),
        text=excerpt.text,
        words=excerpt.words,
        target=target,
        truncated=excerpt.truncated,
    )

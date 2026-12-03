import random

import pytest

from topictyper.excerpt import pick_excerpt, split_sentences, target_words


def make_paragraphs(n_paragraphs=12, sentences=5):
    words = "alpha beta gamma delta epsilon zeta eta theta iota kappa".split()
    paras = []
    for p in range(n_paragraphs):
        sents = []
        for s in range(sentences):
            length = 8 + (p * 3 + s * 5) % 15
            body = " ".join(words[(p + s + i) % len(words)] for i in range(length))
            sents.append(body.capitalize() + ".")
        paras.append(" ".join(sents))
    return paras


def test_split_sentences_respects_abbreviations_and_initials():
    text = 'J. R. R. Tolkien wrote it, e.g. in 1937. It sold well! Did it? "Yes." Then more.'
    assert split_sentences(text) == [
        "J. R. R. Tolkien wrote it, e.g. in 1937.",
        "It sold well!",
        "Did it?",
        '"Yes."',
        "Then more.",
    ]


@pytest.mark.parametrize("target", [50, 120, 300])
def test_excerpt_near_target_and_ends_on_sentence(target):
    paras = make_paragraphs()
    for seed in range(20):
        ex = pick_excerpt(paras, target, random.Random(seed))
        assert not ex.truncated
        assert ex.text.endswith(".")
        assert ex.words == len(ex.text.split())
        # Never well short; at most one (<= 22-word) sentence over.
        assert 0.9 * target <= ex.words < target + 22
        # Starts at the beginning of some paragraph.
        assert any(p.startswith(ex.text.split(".")[0]) for p in paras)


def test_short_article_uses_everything():
    paras = ["One short paragraph of prose. It has two sentences only."]
    ex = pick_excerpt(paras, 100)
    assert ex.truncated
    assert ex.text == paras[0]


def test_target_words_clamps_and_converts_seconds():
    assert target_words(words=10) == 50
    assert target_words(words=1000) == 300
    assert target_words(seconds=60) == 150
    assert target_words(seconds=5) == round(15 * 2.5)
    with pytest.raises(ValueError):
        target_words()

"""Pick a contiguous run of whole sentences close to a target word count."""

import random
import re
from dataclasses import dataclass

MIN_WORDS, MAX_WORDS = 50, 300
MIN_SECONDS, MAX_SECONDS = 15, 120
# Enough text that a 150 WPM typist never runs out in time mode.
WORDS_PER_SECOND = 2.5

# Split after . ! ? (optionally followed by a closing quote/paren) when the next token starts a sentence.
SENTENCE_RE = re.compile(r"(?<=[.!?])[\"')]?\s+(?=[A-Z0-9\"'(])")
ABBREVIATIONS = ("e.g.", "i.e.", "etc.", "vs.", "Mr.", "Mrs.", "Ms.", "Dr.", "St.", "c.", "ca.", "approx.", "No.")


@dataclass
class Excerpt:
    text: str
    words: int
    truncated: bool  # article was shorter than the requested length


def split_sentences(paragraph: str) -> list[str]:
    parts, buf = [], ""
    pos = 0
    for m in SENTENCE_RE.finditer(paragraph):
        piece = paragraph[pos:m.end()].strip()
        pos = m.end()
        buf = f"{buf} {piece}".strip()
        last = buf.split()[-1] if buf.split() else ""
        # Don't split on abbreviations or single initials like "J. R. R."
        if last in ABBREVIATIONS or re.fullmatch(r"[A-Z]\.", last):
            continue
        parts.append(buf)
        buf = ""
    tail = f"{buf} {paragraph[pos:].strip()}".strip()
    if tail:
        parts.append(tail)
    return parts


def target_words(words: int | None = None, seconds: int | None = None) -> int:
    if seconds is not None:
        seconds = max(MIN_SECONDS, min(MAX_SECONDS, seconds))
        return round(seconds * WORDS_PER_SECOND)
    if words is None:
        raise ValueError("give words or seconds")
    return max(MIN_WORDS, min(MAX_WORDS, words))


def pick_excerpt(paragraphs: list[str], target: int, rng: random.Random | None = None) -> Excerpt:
    """Start at a random paragraph and add whole sentences until `target` words are reached.

    The result never ends mid-sentence. It may run one sentence past the target, but stops short
    instead when it already has 90% of the target and the next sentence would overshoot by more.
    """
    rng = rng or random.Random()
    sentences: list[tuple[int, str]] = []  # (paragraph index, sentence)
    for i, p in enumerate(paragraphs):
        sentences.extend((i, s) for s in split_sentences(p))
    if not sentences:
        return Excerpt("", 0, True)

    total = sum(len(s.split()) for _, s in sentences)
    if total <= target:
        text = " ".join(s for _, s in sentences)
        return Excerpt(text, total, True)

    # Candidate starts: first sentence of each paragraph that still leaves enough text after it.
    starts, remaining = [], total
    for idx, (pi, s) in enumerate(sentences):
        if (idx == 0 or sentences[idx - 1][0] != pi) and remaining >= target:
            starts.append(idx)
        remaining -= len(s.split())
    # The lead section is the most self-contained summary, so it is favoured.
    start = rng.choices(starts, weights=[3 if s == 0 else 1 for s in starts])[0] if starts else 0

    chosen, count = [], 0
    for _, s in sentences[start:]:
        n = len(s.split())
        if count >= 0.9 * target and count + n - target > target - count:
            break
        chosen.append(s)
        count += n
        if count >= target:
            break
    return Excerpt(" ".join(chosen), count, False)

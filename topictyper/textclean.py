"""Normalize Wikipedia plaintext so every character is typeable on a US keyboard."""

import re
import unicodedata

# Sections that are lists of links/citations rather than prose; everything after one is dropped.
STOP_SECTIONS = {
    "see also", "references", "notes", "footnotes", "citations", "sources",
    "further reading", "external links", "bibliography", "works cited",
    "gallery", "notes and references", "references and notes", "explanatory notes",
}

ASCII_MAP = {
    "‘": "'", "’": "'", "‚": "'", "‛": "'", "′": "'",
    "“": '"', "”": '"', "„": '"', "″": '"',
    "–": "-", "—": " - ", "―": " - ", "−": "-", "‐": "-", "‑": "-",
    "…": "...", " ": " ", " ": " ", " ": " ", "​": "",
    "×": "x", "°": " degrees", "½": "1/2", "¼": "1/4", "¾": "3/4",
    "ß": "ss", "æ": "ae", "Æ": "AE", "œ": "oe", "Œ": "OE",
    "ø": "o", "Ø": "O", "ł": "l", "Ł": "L", "đ": "d", "Đ": "D",
    "þ": "th", "Þ": "Th", "ð": "d", "Ð": "D",
}

HEADING_RE = re.compile(r"^\s*(={2,})\s*(.*?)\s*\1\s*$")
TYPEABLE_RE = re.compile(r"[^\x20-\x7e]")


def to_ascii(text: str) -> str:
    """Map punctuation and accented letters to plain ASCII; drop anything left over."""
    text = "".join(ASCII_MAP.get(ch, ch) for ch in text)
    text = unicodedata.normalize("NFKD", text)
    text = "".join(ch for ch in text if not unicodedata.combining(ch))
    return TYPEABLE_RE.sub("", text)


def _tidy(paragraph: str) -> str:
    p = re.sub(r"\(\s*[;,]?\s*\)", "", paragraph)          # empty parens left by stripped IPA
    p = re.sub(r"\(\s*[;,]\s*", "(", p)
    p = re.sub(r"\s+", " ", p).strip()
    p = re.sub(r"\s+([,.;:!?)])", r"\1", p)
    p = re.sub(r"([(])\s+", r"\1", p)
    return p


def _is_prose(paragraph: str) -> bool:
    words = paragraph.split()
    if len(words) < 8 or not paragraph.rstrip().endswith((".", "!", "?", '"', "'")):
        return False
    alpha = sum(1 for w in words if any(c.isalpha() for c in w))
    return alpha / len(words) >= 0.75


def clean_extract(raw: str) -> list[str]:
    """Turn a raw `explaintext` extract into a list of clean prose paragraphs."""
    paragraphs = []
    for line in raw.splitlines():
        heading = HEADING_RE.match(line)
        if heading:
            if heading.group(2).strip().lower() in STOP_SECTIONS:
                break
            continue
        p = _tidy(to_ascii(line))
        if _is_prose(p):
            paragraphs.append(p)
    return paragraphs

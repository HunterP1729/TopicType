// Normalize Wikipedia plaintext so every character is typeable on a US keyboard.

// Sections that are lists of links/citations rather than prose; everything after one is dropped.
const STOP_SECTIONS = new Set([
  "see also", "references", "notes", "footnotes", "citations", "sources",
  "further reading", "external links", "bibliography", "works cited",
  "gallery", "notes and references", "references and notes", "explanatory notes",
]);

const ASCII_MAP = {
  "‘": "'", "’": "'", "‚": "'", "‛": "'", "′": "'",
  "“": '"', "”": '"', "„": '"', "″": '"',
  "–": "-", "—": " - ", "―": " - ", "−": "-", "‐": "-", "‑": "-",
  "…": "...", "⁄": "/", "∕": "/", " ": " ", " ": " ", " ": " ", "​": "",
  "×": "x", "°": " degrees", "½": "1/2", "¼": "1/4", "¾": "3/4",
  "ß": "ss", "æ": "ae", "Æ": "AE", "œ": "oe", "Œ": "OE",
  "ø": "o", "Ø": "O", "ł": "l", "Ł": "L", "đ": "d", "Đ": "D",
  "þ": "th", "Þ": "Th", "ð": "d", "Ð": "D",
};

const ASCII_MAP_RE = new RegExp(`[${Object.keys(ASCII_MAP).join("")}]`, "gu");
const NON_ASCII_RE = /[^\x20-\x7e]/;

const HEADING_RE = /^\s*(={2,})\s*(.*?)\s*\1\s*$/;

// Map punctuation and accented letters to plain ASCII; drop anything left over.
export function toAscii(text) {
  if (!NON_ASCII_RE.test(text)) return text;  // most lines are already plain ASCII
  return text.replace(ASCII_MAP_RE, (ch) => ASCII_MAP[ch])
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replace(/[^\x20-\x7e]/g, "");
}

function tidy(paragraph) {
  return paragraph
    .replace(/\(\s*[;,]?\s*\)/g, "")      // empty parens left by stripped IPA
    .replace(/\(\s*[;,]\s*/g, "(")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\s+([,.;:!?)])/g, "$1")
    .replace(/([(])\s+/g, "$1");
}

function isProse(paragraph) {
  const words = paragraph.split(" ").filter(Boolean);
  if (words.length < 8 || !/[.!?"']$/.test(paragraph)) return false;
  const alpha = words.filter((w) => /[A-Za-z]/.test(w)).length;
  return alpha / words.length >= 0.75;
}

// Turn a raw `explaintext` extract into a list of clean prose paragraphs.
export function cleanExtract(raw) {
  const paragraphs = [];
  for (const line of raw.split(/\r?\n/)) {
    const heading = line.match(HEADING_RE);
    if (heading) {
      if (STOP_SECTIONS.has(heading[2].trim().toLowerCase())) break;
      continue;
    }
    const p = tidy(toAscii(line));
    if (isProse(p)) paragraphs.push(p);
  }
  return paragraphs;
}

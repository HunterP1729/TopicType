// Pick a contiguous run of whole sentences close to a target word count.

export const LIMITS = { words: { min: 50, max: 300, step: 10 }, seconds: { min: 15, max: 120, step: 5 } };
// The lengths offered in the UI.
export const PRESETS = { words: [50, 100, 200, 300], seconds: [15, 30, 60, 120] };
// Enough text that a 150 WPM typist never runs out in time mode.
export const WORDS_PER_SECOND = 2.5;

// Split after . ! ? (optionally followed by a closing quote/paren) when the next token starts a sentence.
const SENTENCE_RE = /(?<=[.!?])["')]?\s+(?=[A-Z0-9"'(])/g;
const ABBREVIATIONS = new Set(["e.g.", "i.e.", "etc.", "vs.", "Mr.", "Mrs.", "Ms.", "Dr.", "St.", "c.", "ca.", "approx.", "No."]);

const countWords = (s) => s.split(/\s+/).filter(Boolean).length;
const clamp = (n, { min, max }) => Math.max(min, Math.min(max, n));

export function splitSentences(paragraph) {
  const parts = [];
  let buf = "", pos = 0;
  for (const m of paragraph.matchAll(SENTENCE_RE)) {
    const end = m.index + m[0].length;
    buf = `${buf} ${paragraph.slice(pos, end).trim()}`.trim();
    pos = end;
    const last = buf.split(/\s+/).at(-1) ?? "";
    // Don't split on abbreviations or single initials like "J. R. R."
    if (ABBREVIATIONS.has(last) || /^[A-Z]\.$/.test(last)) continue;
    parts.push(buf);
    buf = "";
  }
  const tail = `${buf} ${paragraph.slice(pos).trim()}`.trim();
  if (tail) parts.push(tail);
  return parts;
}

// Map any saved length (e.g. from the old free-form field) to the nearest preset.
export function nearestPreset(mode, value) {
  const options = PRESETS[mode] ?? PRESETS.words;
  return options.reduce((best, p) => (Math.abs(p - value) < Math.abs(best - value) ? p : best), options[0]);
}

export function targetWords({ words, seconds } = {}) {
  if (seconds != null) return Math.round(clamp(seconds, LIMITS.seconds) * WORDS_PER_SECOND);
  if (words == null) throw new Error("give words or seconds");
  return clamp(words, LIMITS.words);
}

/**
 * Start at a random paragraph and add whole sentences until `target` words are reached.
 *
 * The result never ends mid-sentence. It may run one sentence past the target, but stops short
 * instead when it already has 90% of the target and the next sentence would overshoot by more.
 * Returns { text, words, truncated } where truncated means the article was shorter than requested.
 */
export function pickExcerpt(paragraphs, target, random = Math.random) {
  return pickFromSentences(toSentences(paragraphs), target, random);
}

// Split paragraphs once into [paragraph index, sentence, word count], for any number of picks.
export function toSentences(paragraphs) {
  const sentences = [];
  paragraphs.forEach((p, i) => splitSentences(p).forEach((s) => sentences.push([i, s, countWords(s)])));
  return sentences;
}

// pickExcerpt on sentences already split by toSentences.
export function pickFromSentences(sentences, target, random = Math.random) {
  if (!sentences.length) return { text: "", words: 0, truncated: true };

  const total = sentences.reduce((n, [, , w]) => n + w, 0);
  if (total <= target) {
    return { text: sentences.map(([, s]) => s).join(" "), words: total, truncated: true };
  }

  // Candidate starts: first sentence of each paragraph that still leaves enough text after it.
  const starts = [];
  let remaining = total;
  sentences.forEach(([pi, , w], idx) => {
    if ((idx === 0 || sentences[idx - 1][0] !== pi) && remaining >= target) starts.push(idx);
    remaining -= w;
  });
  // The lead section is the most self-contained summary, so it is favoured.
  const start = starts.length ? weightedChoice(starts, starts.map((s) => (s === 0 ? 3 : 1)), random) : 0;

  const chosen = [];
  let count = 0;
  for (let i = start; i < sentences.length; i++) {
    const [, s, n] = sentences[i];
    if (count >= 0.9 * target && count + n - target > target - count) break;
    chosen.push(s);
    count += n;
    if (count >= target) break;
  }
  return { text: chosen.join(" "), words: count, truncated: false };
}

function weightedChoice(items, weights, random) {
  let r = random() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < items.length; i++) {
    r -= weights[i];
    if (r < 0) return items[i];
  }
  return items.at(-1);
}

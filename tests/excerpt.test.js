import assert from "node:assert/strict";
import { test } from "node:test";

import { LIMITS, PRESETS, nearestPreset, pickExcerpt, splitSentences, targetWords } from "../js/excerpt.js";

// Small seeded PRNG so runs are reproducible.
function mulberry32(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeParagraphs(nParagraphs = 12, sentences = 5) {
  const words = "alpha beta gamma delta epsilon zeta eta theta iota kappa".split(" ");
  const paras = [];
  for (let p = 0; p < nParagraphs; p++) {
    const sents = [];
    for (let s = 0; s < sentences; s++) {
      const length = 8 + ((p * 3 + s * 5) % 15);
      const body = Array.from({ length }, (_, i) => words[(p + s + i) % words.length]).join(" ");
      sents.push(body[0].toUpperCase() + body.slice(1) + ".");
    }
    paras.push(sents.join(" "));
  }
  return paras;
}

test("splitSentences respects abbreviations and initials", () => {
  const text = 'J. R. R. Tolkien wrote it, e.g. in 1937. It sold well! Did it? "Yes." Then more.';
  assert.deepEqual(splitSentences(text), [
    "J. R. R. Tolkien wrote it, e.g. in 1937.",
    "It sold well!",
    "Did it?",
    '"Yes."',
    "Then more.",
  ]);
});

for (const target of [50, 120, 300]) {
  test(`excerpt near ${target} words and ends on a sentence`, () => {
    const paras = makeParagraphs();
    for (let seed = 0; seed < 20; seed++) {
      const ex = pickExcerpt(paras, target, mulberry32(seed));
      assert.equal(ex.truncated, false);
      assert.ok(ex.text.endsWith("."));
      assert.equal(ex.words, ex.text.split(" ").length);
      // Never well short; at most one (<= 22-word) sentence over.
      assert.ok(ex.words >= 0.9 * target && ex.words < target + 22, `${ex.words} words`);
      // Starts at the beginning of some paragraph.
      assert.ok(paras.some((p) => p.startsWith(ex.text.split(".")[0])));
    }
  });
}

test("short article uses everything", () => {
  const paras = ["One short paragraph of prose. It has two sentences only."];
  const ex = pickExcerpt(paras, 100);
  assert.equal(ex.truncated, true);
  assert.equal(ex.text, paras[0]);
});

test("targetWords clamps and converts seconds", () => {
  assert.equal(targetWords({ words: 10 }), 50);
  assert.equal(targetWords({ words: 1000 }), 300);
  assert.equal(targetWords({ seconds: 60 }), 150);
  assert.equal(targetWords({ seconds: 5 }), Math.round(15 * 2.5));
  assert.throws(() => targetWords());
});

test("presets sit within the length limits", () => {
  for (const mode of ["words", "seconds"]) {
    for (const n of PRESETS[mode]) assert.ok(n >= LIMITS[mode].min && n <= LIMITS[mode].max, `${mode} ${n}`);
  }
});

test("nearestPreset snaps old free-form lengths", () => {
  assert.equal(nearestPreset("words", 120), 100);
  assert.equal(nearestPreset("words", 260), 300);
  assert.equal(nearestPreset("words", 50), 50);
  assert.equal(nearestPreset("seconds", 45), 30);
  assert.equal(nearestPreset("seconds", 100), 120);
  assert.equal(nearestPreset("words", undefined), 50);
});

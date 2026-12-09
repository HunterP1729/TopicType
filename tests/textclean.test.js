import assert from "node:assert/strict";
import { test } from "node:test";

import { cleanExtract, toAscii } from "../js/textclean.js";

const PROSE = "The mitochondrion is an organelle found in the cells of most eukaryotes, including animals.";

test("toAscii maps punctuation and accents", () => {
  assert.equal(toAscii("“Café” – naïve…"), '"Cafe" - naive...');
  assert.equal(toAscii("Straße æther"), "Strasse aether");
  assert.equal(toAscii("a mass of 1⁄81 of Earth's"), "a mass of 1/81 of Earth's");
  assert.equal(toAscii("中文 text"), " text");
});

test("toAscii leaves plain ASCII alone and still drops control characters", () => {
  assert.equal(toAscii(PROSE), PROSE);
  assert.equal(toAscii("tab\there"), "tabhere");
});

test("headings removed and stop sections truncate", () => {
  const raw = `${PROSE}\n\n== History ==\n${PROSE}\n\n== References ==\n${PROSE} Extra.`;
  assert.deepEqual(cleanExtract(raw), [PROSE, PROSE]);
});

test("empty parens from stripped pronunciation", () => {
  const raw = "Photosynthesis ( ) is a system of biological processes by which organisms convert light.";
  assert.deepEqual(cleanExtract(raw), [
    "Photosynthesis is a system of biological processes by which organisms convert light.",
  ]);
});

test("drops short lines and number tables", () => {
  const raw = [
    "Short line.",
    "1990 1991 1992 1993 1994 1995 1996 1997 1998 12 13.",
    "A list item without terminal punctuation that goes on for a while here",
    PROSE,
  ].join("\n");
  assert.deepEqual(cleanExtract(raw), [PROSE]);
});

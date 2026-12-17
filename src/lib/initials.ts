// Created on first use, as in validation.ts: a browser without Intl.Segmenter
// (Firefox < 125) falls back to code points instead of failing to load.
let graphemes: Intl.Segmenter | null | undefined;

/** The first `count` visible characters (graphemes) of `word`. */
function firstGraphemes(word: string, count: number): string {
  if (graphemes === undefined) {
    graphemes =
      typeof Intl.Segmenter === "function"
        ? new Intl.Segmenter(undefined, { granularity: "grapheme" })
        : null;
  }
  const parts = graphemes
    ? Array.from(graphemes.segment(word), (s) => s.segment)
    : Array.from(word);
  return parts.slice(0, count).join("");
}

/**
 * A name's initials for a small circle, upper-cased: the first character of
 * the first and last words ("Daw Mya" → "DM", "Bo Bo" → "BB"), or the first
 * two of a one-word name ("Aung" → "AU", "Su" → "SU"). Characters are
 * graphemes, so a Myanmar "ကို" stays whole. Blank → "".
 */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "";
  const text =
    words.length === 1
      ? firstGraphemes(words[0], 2)
      : firstGraphemes(words[0], 1) +
        firstGraphemes(words[words.length - 1], 1);
  return text.toUpperCase();
}

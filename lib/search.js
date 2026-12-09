// DOCUMENT SEARCH. When someone asks about your documents, this file finds the passages most likely to hold the answer.
// The documents were already cut into small pieces ("chunks") when the site was built (scripts/build-index.js).
// Each piece is scored by how well its words match the question, using a classic formula called BM25:
// rare words that appear often in a piece count for more than common words.
import fs from 'node:fs';
import path from 'node:path';

// Everyday words that say nothing about the topic ("the", "and", "what"...); they are ignored when matching.
const STOP = new Set(
  'the and for are with that this from what how does about you your can not was were has have into than then them who which when why its our'.split(
    ' ',
  ),
);
// A very light clean-up so "running", "runs" and "run" count as the same word.
const stem = w => (w.length > 4 ? w.replace(/(ing|ed|es|s)$/, '') : w);

/** Splits text into lower-case, stemmed words and drops short and filler words. */
export const tok = text =>
  (text.toLowerCase().match(/[a-z0-9]+/g) || []).filter(w => w.length > 2 && !STOP.has(w)).map(stem);

const K1 = 1.5,
  B = 0.75; // the two standard dials of the BM25 formula
const OVERLAP = 50; // how much neighbouring chunks share; must match scripts/build-index.js
export const WHOLE_LIMIT = 14000; // if all documents together are shorter than this (characters), the AI is given all of them

let index = null; // the prepared search index, built on first use and then reused

/** Reads the chunks file once and prepares what search needs: word counts per chunk and how common each word is. */
function load() {
  if (index) return index;
  let chunks = [];
  try {
    chunks = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'data', 'chunks.json'), 'utf8'));
  } catch {}

  const docFreq = new Map();
  const items = chunks.map(chunk => {
    const words = tok(chunk.text),
      counts = new Map();
    for (const w of words) counts.set(w, (counts.get(w) || 0) + 1);
    for (const w of counts.keys()) docFreq.set(w, (docFreq.get(w) || 0) + 1);
    return { ...chunk, counts, length: words.length };
  });
  const avgLength = items.reduce((sum, d) => sum + d.length, 0) / (items.length || 1);

  // Also rebuild each original document from its overlapping chunks (used when the AI gets the whole library).
  const byFile = new Map();
  for (const c of items) byFile.set(c.file, [...(byFile.get(c.file) || []), c]);
  const files = [...byFile].map(([file, parts]) => {
    parts.sort((a, b) => Number(a.id.split('-').pop()) - Number(b.id.split('-').pop()));
    return { file, text: parts.map((c, i) => (i ? c.text.slice(OVERLAP) : c.text)).join('') };
  });

  return (index = { items, docFreq, avgLength, files, size: files.reduce((n, f) => n + f.text.length, 0) });
}

/** Every document as full text, plus the total number of characters. */
export const wholeFiles = () => {
  const { files, size } = load();
  return { files, size };
};

/** The k best-matching passages for a question. Each has a score from 0 to 1, where 1 is the best match. */
export function search(question, k = 3) {
  const { items, docFreq, avgLength } = load();
  const terms = [...new Set(tok(question))];
  if (!items.length || !terms.length) return [];

  // Rarer words are worth more: a word in only one chunk says more than a word in every chunk.
  const idf = new Map(
    terms.map(w => {
      const df = docFreq.get(w) || 0;
      return [w, Math.log(1 + (items.length - df + 0.5) / (df + 0.5))];
    }),
  );

  const scored = items
    .map(d => {
      let score = 0;
      for (const w of terms) {
        const tf = d.counts.get(w);
        if (tf) score += (idf.get(w) * tf * (K1 + 1)) / (tf + K1 * (1 - B + (B * d.length) / avgLength));
      }
      return { file: d.file, text: d.text, score };
    })
    .filter(x => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, k);

  const best = scored[0]?.score || 1;
  return scored.map(s => ({ ...s, score: +(s.score / best).toFixed(2) }));
}

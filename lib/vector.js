// SEMANTIC SEARCH through an outside vector database (Upstash Vector).
//
// Keyword search (lib/search.js) only finds passages that share words with the question.
// Semantic search finds passages that share MEANING: "her work history" matches "experience at Keywords Studios".
// How it works: every passage is turned into a list of numbers (an "embedding") that captures its meaning,
// and the database returns the passages whose numbers are closest to the question's numbers.
// The Upstash index is created with a built-in embedding model, so we only send plain text and it does the rest.
//
// This is optional. Without the two settings below, Vox uses keyword search and works exactly as before.
//   UPSTASH_VECTOR_REST_URL    the index's address   (added by Vercel when you connect Upstash Vector)
//   UPSTASH_VECTOR_REST_TOKEN  the index's password
const MIN_SCORE = 0.3; // matches weaker than this are ignored (scores run from 0 to 1)
const TIMEOUT_MS = 4000; // if the database is slow, give up and use keyword search instead
const BATCH = 100; // how many passages to upload per request

const settings = () => ({
  url: (process.env.UPSTASH_VECTOR_REST_URL || '').replace(/\/$/, ''),
  token: process.env.UPSTASH_VECTOR_REST_TOKEN || '',
});

/** True when a vector database has been connected. */
export const vectorEnabled = () => Boolean(settings().url && settings().token);

/** Sends one request to the database and returns its JSON answer. */
async function call(path, body) {
  const { url, token } = settings();
  const response = await fetch(`${url}/${path}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT_MS * 5),
  });
  if (!response.ok) throw new Error(`Vector database answered ${response.status}`);
  return response.json();
}

/**
 * The best passages for a question, as [{ file, text, score }], or null if semantic search is off or failed
 * (the caller then falls back to keyword search).
 */
export async function vectorSearch(question, k) {
  if (!vectorEnabled()) return null;
  try {
    const { url, token } = settings();
    const response = await fetch(`${url}/query-data`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ data: question, topK: k, includeMetadata: true }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`status ${response.status}`);
    const { result } = await response.json();
    return (result || [])
      .filter(hit => hit.score >= MIN_SCORE && hit.metadata?.text)
      .map(hit => ({ file: hit.metadata.file, text: hit.metadata.text, score: Math.round(hit.score * 1000) / 1000 }));
  } catch (error) {
    console.warn('Semantic search failed, using keyword search:', error.message);
    return null;
  }
}

/** Replaces everything in the database with the given chunks (used by the build step on every deploy). */
export async function vectorUpload(chunks) {
  await call('reset', {}); // start clean so deleted documents don't linger
  for (let i = 0; i < chunks.length; i += BATCH) {
    const batch = chunks
      .slice(i, i + BATCH)
      .map(c => ({ id: c.id, data: c.text, metadata: { file: c.file, text: c.text } }));
    await call('upsert-data', batch);
  }
}

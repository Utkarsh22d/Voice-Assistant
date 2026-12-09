// THE SERVER: this is the one piece of Vox that runs on Vercel's computers instead of in the visitor's browser.
// The web page sends it a question; it works out the answer and sends it back.
//
// What the page sends:     { message, mode, history }   (the question, "chat" or "rag", and the recent conversation)
// What comes back:         { reply, route, sources, timings, sig }
//
// There are two ways it can answer ("routes"):
//   "documents" - look through your files for relevant passages, then ask the AI to answer using only those.
//   "ai"        - ordinary chat with the AI, no documents involved.
import { search, wholeFiles, WHOLE_LIMIT } from '../lib/search.js';
import { vectorSearch } from '../lib/vector.js';
import { groq, sign, cleanHistory, BusyError, RULES } from '../lib/llm.js';
import { guard } from '../lib/guard.js';

// The instructions given to the AI before every question. Think of them as a briefing note.
const DOCUMENT_PROMPT = `You answer questions using ONLY the documents below. The documents describe one person (the candidate): questions about "the candidate", "he", "his" or "the person" refer to them. If the answer truly is not in the documents, say you don't have that information in the documents. Stay accurate: humour never overrides the facts in the documents.`;
const CHAT_PROMPT = 'You are Vox, a helpful, friendly voice assistant.';

/**
 * Answers a question from the documents.
 * Step 1: find the passages that best match the question.
 * Step 2: hand them to the AI and ask it to answer using only that material.
 * In RAG mode, if all the documents together are small, the AI is given everything, so vague questions still work.
 */
async function answerFromDocuments(question, rag) {
  const timings = {}; // how long each step took (shown in the page's Details panel)
  let t = Date.now();
  const { files, size } = wholeFiles();
  // The best-matching passages: by meaning if a vector database is connected, otherwise (or if it fails) by keywords.
  const wanted = rag ? 4 : 3;
  let sources = await vectorSearch(question, wanted);
  timings.engine = sources?.length ? 'semantic' : 'keyword';
  if (!sources?.length) sources = search(question, wanted);
  let context;
  if (rag && size <= WHOLE_LIMIT) {
    context = files.map(f => `# File: ${f.file}\n${f.text}`).join('\n\n=====\n\n');
    // Also list the other files as low-ranked sources, so the visitor can see everything the AI was given.
    const shown = new Set(sources.map(s => s.file));
    for (const f of files)
      if (!shown.has(f.file)) sources.push({ file: f.file, text: f.text.slice(0, 300), score: 0.1 });
  } else {
    context = sources.map(s => `# File: ${s.file}\n${s.text}`).join('\n\n---\n\n');
  }
  timings.retrieve = Date.now() - t;
  if (!context.trim())
    return { reply: "I couldn't find anything relevant in the documents.", route: 'documents', sources: [], timings };

  t = Date.now();
  const reply = await groq(
    [
      { role: 'system', content: `${DOCUMENT_PROMPT}\n\n${RULES}\n\nDocuments:\n${context}` },
      { role: 'user', content: question },
    ],
    250,
  );
  timings.llm = Date.now() - t;
  return { reply, route: 'documents', sources, timings };
}

/** Ordinary chat. The recent conversation is included so the AI remembers what was said, and the reply is signed (see lib/llm.js). */
async function answerGeneral(text, history) {
  const t = Date.now();
  const reply = await groq(
    [
      { role: 'system', content: `${CHAT_PROMPT}\n\n${RULES}` },
      ...cleanHistory(history),
      { role: 'user', content: text },
    ],
    150,
  );
  return { reply, route: 'ai', sources: [], timings: { llm: Date.now() - t }, sig: sign(reply) };
}

/** Runs once for every question the page sends. */
export default async function handler(req, res) {
  // First the bouncer: wrong method, wrong website, or too many requests are turned away here.
  const blocked = await guard(req);
  if (blocked) return res.status(blocked.status).json({ error: blocked.error });

  const text = String(req.body?.message || '')
    .trim()
    .slice(0, 500); // questions are cut to 500 characters
  if (!text) return res.status(400).json({ error: 'Empty message' });
  const history = Array.isArray(req.body?.history) ? req.body.history : [];
  const rag = req.body?.mode === 'rag';

  try {
    // Documents mode, or a chat message that says "my documents" / "my files", is answered from the files.
    if (rag || /\b(my documents|my files)\b/i.test(text)) {
      const question = rag
        ? text
        : text.replace(/(search|ask) my (documents|files)/gi, '').replace(/^[\s,.:?-]+|[\s,.:?-]+$/g, '');
      if (!question)
        return res.json({
          reply: 'What would you like to know from your documents?',
          route: 'documents',
          sources: [],
          timings: {},
        });
      return res.json(await answerFromDocuments(question, rag));
    }
    return res.json(await answerGeneral(text, history));
  } catch (e) {
    console.error('chat error:', e.message);
    // The AI provider said "slow down": show a friendly message instead of a technical one.
    if (e instanceof BusyError)
      return res.status(503).json({ error: 'Vox is busy right now. Please try again in a minute.' });
    return res.status(500).json({ error: e.message });
  }
}

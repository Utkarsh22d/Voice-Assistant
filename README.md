# Vox: Voice Assistant

A voice assistant for the web with two modes: everyday **Chat**, and **RAG** (retrieval-augmented generation), which answers questions only from your own documents and shows its sources. It speaks and listens in the browser, has two animated 3D avatars, and runs entirely on free tiers.

**Live demo: https://voice-assistant-ui-six.vercel.app** (use Chrome or Edge for voice input)

## Features

- **Chat mode**: conversation with a glossy emoji avatar whose face reacts to the conversation; British female voice.
- **RAG mode**: answers grounded in the files in `documents/`, with a match score and passage for every source; portrait avatar; British male voice.
- **Live mode**: hands-free conversation. Vox listens, answers aloud, and listens again.
- **Built-in commands**: instant answers for the time and for opening about 40 popular websites ("open LinkedIn", "take me to Netflix").
- **Safe by design**: Vox's rules block private data and prompt injection, replies are signed so chat history cannot be forged, and each visitor is rate limited.

## How it works

```
Browser (index.html + assets/)                         Vercel serverless function
┌────────────────────────────────┐   POST /api/chat    ┌───────────────────────────────┐
│ type or speak                  │ ──────────────────▶ │ api/chat.js                   │
│ built-in commands (no server)  │                     │   lib/guard.js   rate limits  │
│ show answer, speak it, animate │ ◀────────────────── │   lib/search.js  BM25 search  │
└────────────────────────────────┘      reply          │   lib/llm.js     Groq call    │
                                                       └───────────────┬───────────────┘
                                                                       ▼
                                                        Groq API (gpt-oss-120b, free tier)
```

1. Simple commands are answered in the browser. Everything else goes to `/api/chat`.
2. The server checks the request came from the site itself and is within the rate limits.
3. In RAG mode it finds the best passages in your documents (BM25 keyword search; a small library is sent whole) and asks the model to answer using only those. In Chat mode it forwards the recent conversation.
4. The reply comes back with its route, sources and timings, and is shown, spoken and animated.

## Project structure

| Path                         | Purpose                                                                                         |
| ---------------------------- | ----------------------------------------------------------------------------------------------- |
| `index.html`                 | Page layout                                                                                     |
| `assets/styles.css`          | Colours, sizes and layout (light and dark)                                                      |
| `assets/app.js`              | Main program: sending messages, modes, wiring                                                   |
| `assets/chat-view.js`        | Message bubbles, typing effect, Play / Copy / Details                                           |
| `assets/voice-input.js`      | Speak button and hands-free Live mode                                                           |
| `assets/speech.js`           | Reading answers aloud and choosing the voice                                                    |
| `assets/commands.js`         | Built-in commands; add new websites here                                                        |
| `assets/mood.js`, `state.js` | Shared "what is Vox doing" state                                                                |
| `assets/*-avatar.js` and kit | The two 3D avatars (`emoji-avatar`, `face-avatar`, `face-painter`, `expressions`, `avatar-kit`) |
| `api/chat.js`                | The server function that answers questions                                                      |
| `lib/guard.js`               | Same-site check and per-visitor rate limits                                                     |
| `lib/llm.js`                 | Vox's rules, the Groq call, signed chat history                                                 |
| `lib/vector.js`              | Optional semantic search through Upstash Vector                                                 |
| `lib/search.js`              | Document search                                                                                 |
| `documents/`                 | Your source files (`.md` or `.txt`)                                                             |
| `scripts/build-index.js`     | Build step: copies the site to `public/`, indexes `documents/`                                  |
| `tests/`                     | Server tests (`npm test`)                                                                       |
| `python-assistant/`          | The original Python version (see its own README)                                                |

Every code file begins with a plain-English comment explaining its job.

## Deploy your own

1. Fork this repository and import it on [vercel.com](https://vercel.com) (Add New → Project). Leave the build settings alone; `vercel.json` sets them.
2. Add the environment variable `GROQ_API_KEY` ([free key](https://console.groq.com/keys)).
3. Deploy. Every later push to `main` is built and published automatically.

### Configuration

| Variable                                                              | Required    | Purpose                                            |
| --------------------------------------------------------------------- | ----------- | -------------------------------------------------- |
| `GROQ_API_KEY`                                                        | yes         | Groq API key                                       |
| `GROQ_MODEL`                                                          | no          | Model name (default `openai/gpt-oss-120b`)         |
| `UPSTASH_REDIS_REST_URL` / `_TOKEN` (or `KV_REST_API_URL` / `_TOKEN`, or `REDIS_URL`) | recommended | Shared rate-limit counters across server instances |

To get shared rate limiting, open **Storage** in your Vercel project, add **Redis** (free plan), connect it, and redeploy once.

### Add your own documents

Put `.md` or `.txt` files in `documents/` (convert PDFs to text first), commit and push. The build re-indexes them automatically. Anything in `documents/` is visible to anyone who can see the repository and to anyone who asks the live site, so never add private material.

### Optional: semantic search (vector database)

By default Vox finds passages by keywords. To search by meaning instead, create an **Upstash Vector** index in Vercel Storage (choose an index with a built-in embedding model such as `mixedbread-ai/mxbai-embed-large-v1`) and connect it to the project. Vercel adds `UPSTASH_VECTOR_REST_URL` and `UPSTASH_VECTOR_REST_TOKEN`; redeploy once. The build then uploads your document chunks to the index, and questions are matched by meaning. If the database is missing or slow, Vox quietly falls back to keyword search.

## Development

```bash
npm test          # builds the index and runs the server tests (no API key needed)
npm run build     # build public/ and data/chunks.json locally
npm run format    # format the code with Prettier
```

To try the page locally, run `npm run build` and serve `public/` with any static server (for example `python3 -m http.server -d public`). Voice input needs `localhost` or HTTPS, and the chat itself needs the deployed `/api/chat`.

## Limits

- 20 requests per minute and 150 per day per visitor; only requests from the site's own pages are accepted.
- Search is keyword based (BM25), not embedding based, so it fits in a serverless function.

## License

[MIT](LICENSE) © Utkarsh Dwivedi

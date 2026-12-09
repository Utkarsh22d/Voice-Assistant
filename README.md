# Vox: Voice Assistant

**Live demo: https://voice-assistant-ui-six.vercel.app**

Two modes, switched by the buttons at the top: **Chat** (everyday conversation, emoji avatar, British female voice) and **RAG** (answers only from your documents with sources shown, face avatar, British male voice).

**Adding documents:** put `.md` or `.txt` files in `documents/` and push. Vercel rebuilds the search index automatically on every deploy.

Chat and voice UI with a 3D avatar, a hands-free Live voice mode and document Q&A. gpt-oss-120b runs on Groq (free tier). The original Python version is in `python-assistant/`.

## Files
- `index.html` : the whole interface (chat, microphone, live pipeline panel)
- `api/chat.js` : serverless function (routing, document search, Groq and Wikipedia calls)
- `data/chunks.json` : the searchable document chunks (built from `documents/`)
- `documents/` : your source files (.md or .txt)
- `scripts/build-index.js` : rebuilds `data/chunks.json` after you change `documents/`
- `vercel.json` : function settings (30 second limit, bundles `data/`)

## Deploy
1. Push this folder to a GitHub repository.
2. On vercel.com choose Add New -> Project, and import the repository. Leave every build setting empty.
3. Before the first deploy, open Environment Variables and add `GROQ_API_KEY` with your Groq key.
4. Click Deploy. Vercel gives you an `https://...vercel.app` link.

The site must be opened over that https link for the microphone to work. Use Chrome or Edge for voice input.

## Add your own documents
1. Put `.md` or `.txt` files in `documents/` (convert PDFs to text first).
2. Run `node scripts/build-index.js`.
3. Commit and push. Vercel redeploys on its own.

## Limits
- Each visitor gets 20 requests per minute.
- Document search is keyword based (BM25), not embedding based, so it fits in a serverless function.

Auto-deploys: pushes to main are built and published by Vercel.

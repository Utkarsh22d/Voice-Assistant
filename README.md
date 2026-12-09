# Vox: Voice Assistant

**Live demo: https://voice-assistant-ui-six.vercel.app**

A free-stack voice assistant with two modes, switched by the buttons at the top:

- **Chat**: everyday conversation, emoji avatar with headphones, British female voice.
- **RAG**: answers only from your documents, with sources shown, face avatar, British male voice.

The AI is gpt-oss-120b on Groq (free tier). Voice input and output use the browser's built-in speech tools. The original Python version lives in `python-assistant/`.

## How it is deployed

The Vercel project is linked to this GitHub repository. **Every push to `main` is built and published automatically**, so the live site always matches the repo. There is nothing to run by hand.

During each build, Vercel runs `scripts/build-index.js`. It copies `index.html` and `assets/` into `public/` and cuts everything in `documents/` into search chunks in `data/chunks.json`.

## Add your own documents

1. Put `.md` or `.txt` files in `documents/` (convert PDFs to text first).
2. Commit and push to `main`.
3. Wait about a minute. Vercel rebuilds the index and the site goes live with the new documents.

Optional: run `node scripts/build-index.js` locally to preview the chunks. You do not need to commit `data/chunks.json` yourself; the build regenerates it.

## Files

Every code file starts with a plain-English comment explaining what it is for.

- `index.html`: the layout of the page (what is on the screen)
- `assets/styles.css`: colours, sizes and layout
- `assets/app.js`: the main program that connects everything (send a message, show the answer, switch modes)
- `assets/chat-view.js`: draws the conversation (bubbles, typing dots, Play / Copy / Details)
- `assets/voice-input.js`: the Speak button and hands-free Live mode
- `assets/speech.js`: reads answers aloud and picks the voice
- `assets/commands.js`: instant built-in commands (time, play music, open a website); add new websites here
- `assets/mood.js`, `assets/state.js`: the shared "what is Vox doing right now" state
- `assets/emoji-avatar.js`, `assets/face-avatar.js`, `assets/face-painter.js`, `assets/expressions.js`, `assets/avatar-kit.js`: the two 3D avatars
- `api/chat.js`: the server function that answers questions
- `lib/guard.js`: rate limits and the same-site check
- `lib/llm.js`: Vox's rules, the Groq call and signed chat history
- `lib/search.js`: document search
- `documents/`: your source files (`.md` or `.txt`)
- `data/chunks.json`: searchable chunks, generated from `documents/` at build time
- `scripts/build-index.js`: the build step described above
- `vercel.json`: build command, output folder `public`, and function settings (30 second limit, bundles `data/`)

## Set up from scratch

1. Fork or push this repository to your GitHub account.
2. On vercel.com choose Add New -> Project and import the repository.
3. Leave the build settings alone. `vercel.json` already sets the build command and output folder.
4. Before the first deploy, add the environment variable `GROQ_API_KEY` with your Groq key.
5. Deploy. Vercel gives you an `https://...vercel.app` link.

Open the site over that https link so the microphone works. Use Chrome or Edge for voice input.

## Limits

- Each visitor gets 20 requests per minute and 150 per day. Only requests from the site's own pages are accepted. The counts are shared across all server copies if a Redis store is connected (see below); otherwise each copy counts on its own, which is only best effort.
- Document search is keyword based (BM25), not embedding based, so it fits in a serverless function. While the library is small, the whole library is sent to the AI instead.
- Documents in this repository are visible to anyone who can see the repo, and the live site answers questions about them. Do not add private material.

## Protect the Groq quota (recommended, 2 minutes)

In the Vercel project open **Storage**, add **Upstash Redis** (free plan) and connect it to this project. Vercel adds the `KV_REST_API_URL` and `KV_REST_API_TOKEN` variables for you; redeploy once. The limiter uses them automatically.

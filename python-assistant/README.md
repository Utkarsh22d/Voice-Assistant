# Voice Assistant with RAG Document Q&A Agent

A Python voice assistant that listens to spoken commands, performs common tasks (opening websites, Wikipedia lookups, telling the time), answers general questions using a free LLM, and can answer questions about your own documents using Retrieval-Augmented Generation (RAG) — all running on **completely free** services, no paid API keys required.

## Features

- **Speech-to-text** — listens through your microphone and transcribes your voice (Google Speech Recognition, free)
- **Natural text-to-speech** — responds with realistic-sounding speech (Microsoft Edge neural voices via `edge-tts`, free, no API key)
- **General AI Q&A** — answers open-ended questions using Llama 3.3 70B via the Groq API (free tier, no credit card)
- **Document Q&A (RAG)** — index your own files (`.txt`, `.md`, `.pdf`) and ask the assistant questions grounded in their actual content
- **Built-in voice commands** — Wikipedia summaries, opening YouTube/Google/Spotify/LeetCode, telling the time

## Architecture

```mermaid
flowchart TD
    A[Microphone Input] --> B[SpeechRecognition + Google STT]
    B --> C{Command Router}
    C -->|"wikipedia ..."| D[Wikipedia API]
    C -->|"open youtube/google/leetcode"| E[webbrowser module]
    C -->|"play music"| E
    C -->|"time"| F[datetime]
    C -->|"search my documents ..."| G[RAG Agent: ChromaDB + Sentence-Transformers]
    C -->|anything else| H[Groq LLM API]
    D --> I[edge-tts Speech Synthesis]
    E --> I
    F --> I
    G --> I
    H --> I
    I --> J[playsound audio playback]
```

## Project Structure

```
voice-assistant/
├── voice_assistant.py    # Main assistant — run this
├── index_documents.py    # Run this once to index files for the RAG agent
├── requirements.txt      # Python dependencies
├── .env.example           # Template for your API key — copy to .env
├── documents/             # Drop .txt / .md / .pdf files here for the RAG agent
└── chroma_db/              # Auto-generated local vector database (not committed)
```

## Setup

### 1. Install Python
Requires Python 3.9+. [Download here](https://www.python.org/downloads/) if needed — check "Add Python to PATH" during install on Windows.

### 2. Clone this repo
```bash
git clone https://github.com/Utkarsh22d/voice-assistant.git
cd voice-assistant
```

### 3. Install dependencies
```bash
pip install -r requirements.txt
```

**If `pyaudio` fails to install:**
- Windows: `pip install pipwin` then `pipwin install pyaudio`
- Mac: `brew install portaudio` first, then retry
- Linux: `sudo apt-get install portaudio19-dev` first, then retry

### 4. Get a free Groq API key
1. Go to [console.groq.com/keys](https://console.groq.com/keys)
2. Sign up (no credit card required)
3. Create an API key (starts with `gsk_...`)

### 5. Configure your API key
```bash
cp .env.example .env
```
Then open `.env` and paste in your real key:
```
GROQ_API_KEY=gsk_your_actual_key_here
```

### 6. Run it
```bash
python voice_assistant.py
```
Allow microphone access if your OS prompts for it.

## Using the Document Q&A Agent (RAG)

1. Drop `.txt`, `.md`, or `.pdf` files into the `documents/` folder.
2. Build the search index (run this once, and again whenever your files change):
   ```bash
   python index_documents.py
   ```
3. While running `voice_assistant.py`, say:
   - *"Search my documents, [your question]"*
   - *"Ask my files, [your question]"*

The assistant will answer using only the content of your indexed files, and will tell you honestly if it can't find relevant information rather than guessing.

## Voice Commands Reference

| Say this | What happens |
|---|---|
| "wikipedia [topic]" | Reads a short Wikipedia summary |
| "open youtube" / "open google" / "open leetcode" | Opens the site in your browser |
| "play music" | Opens Spotify |
| "time" | Tells you the current time |
| "search my documents [question]" / "ask my files [question]" | Answers from your indexed documents |
| "exit" / "quit" / "go to sleep" / "goodbye" | Ends the program |
| Anything else | Answered by the general AI (Groq/Llama 3.3) |

## Tech Stack

| Component | Technology | Cost |
|---|---|---|
| Speech-to-text | Google Speech Recognition (via `SpeechRecognition`) | Free |
| Text-to-speech | Microsoft Edge neural voices (via `edge-tts`) | Free |
| LLM | Llama 3.3 70B via Groq API (OpenAI-compatible) | Free tier |
| Vector database | ChromaDB (local, persistent) | Free |
| Embeddings | `sentence-transformers` (`all-MiniLM-L6-v2`, runs locally) | Free |
| PDF parsing | `pypdf` | Free |

## Known Limitations

- The command router uses substring matching in a fixed priority order — a phrase like *"what time is the leetcode contest"* would trigger the LeetCode command before the time command, since that check comes first in the chain.
- Requires an internet connection for speech recognition, text-to-speech, and the LLM/RAG answer generation steps (only the embedding step runs fully offline).
- No automated test suite yet.

## License

MIT — feel free to fork and modify.

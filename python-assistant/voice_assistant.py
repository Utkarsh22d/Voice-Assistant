"""
Personal Voice Assistant with Groq (FREE) LLM + FREE TTS (edge-tts)
+ Document Q&A Agent (RAG, fully local & free)
-------------------------------------------------------------------------------
Requirements (install with pip):
    pip install openai python-dotenv SpeechRecognition pyaudio playsound==1.2.2 wikipedia edge-tts chromadb sentence-transformers pypdf

Setup:
    1. Get a free API key from https://console.groq.com/keys (no card needed).
    2. Create a file named ".env" in the same folder as this script.
    3. Add this line to it (with your real key):
         GROQ_API_KEY=gsk_your_actual_key_here
    4. Run this script normally: python voice_assistant.py

Document Q&A agent (optional):
    1. Put files (.txt, .md, .pdf) into a folder named "documents" next
       to this script.
    2. Run "python index_documents.py" once (and again any time you add
       or change files) to build the local search database.
    3. Say "search my documents [your question]" or "ask my files [your
       question]" while running this script to get answers grounded in
       your own files instead of general AI knowledge.

Notes:
    - PyAudio can be tricky to install on Windows. If "pip install pyaudio" fails, use:
         pip install pipwin
         pipwin install pyaudio
    - playsound 1.2.2 (not the latest) is used because newer versions have
      known bugs on Windows with file paths.
    - edge-tts is FREE and needs no API key — it uses Microsoft Edge's online
      neural voices. It does need an internet connection (it streams from
      Microsoft's service), but there's no cost or usage limit tied to it.
    - The LLM step uses Groq, which is free (generous daily quota, no card
      required). We reuse the "openai" Python library because Groq's API is
      OpenAI-compatible — we just point it at Groq's servers via base_url.
    - The document Q&A agent runs entirely locally and for free (embeddings
      are generated on your own machine via sentence-transformers), except
      for the final answer generation step which still uses Groq.
"""

import os
import asyncio
import datetime
import tempfile
from pathlib import Path

from dotenv import load_dotenv
from openai import OpenAI
import speech_recognition as sr
import wikipedia
import webbrowser
import edge_tts
from playsound import playsound
import chromadb
from sentence_transformers import SentenceTransformer

# ---------------------------------------------------------
# Setup
# ---------------------------------------------------------
load_dotenv()  # reads GROQ_API_KEY from your .env file

# Groq's API is free and OpenAI-compatible — we just point the OpenAI
# client at Groq's servers instead of OpenAI's.
client = OpenAI(
    api_key=os.getenv("GROQ_API_KEY"),
    base_url="https://api.groq.com/openai/v1",
)

ASSISTANT_NAME = "Assistant"
USER_NAME = "Sir"  # change to your name / preferred title

# Free Microsoft neural voice. Browse more options by running in a terminal:
#   edge-tts --list-voices
# A few good natural-sounding picks:
#   "en-US-AriaNeural"    (US female)
#   "en-US-GuyNeural"     (US male)
#   "en-GB-SoniaNeural"   (British female)
#   "en-IN-NeerjaNeural"  (Indian English female)
#   "en-IN-PrabhatNeural" (Indian English male)
TTS_VOICE = "en-US-AriaNeural"

# ---------------------------------------------------------
# RAG (document Q&A agent) setup
# ---------------------------------------------------------
DB_FOLDER = Path(__file__).parent / "chroma_db"
COLLECTION_NAME = "my_documents"

_rag_model = None       # loaded lazily, only if the document agent is used
_rag_collection = None  # loaded lazily, only if the document agent is used


def _load_rag():
    """Loads the embedding model and document database the first time
    the document Q&A agent is actually used, instead of slowing down
    every startup even when documents aren't asked about."""
    global _rag_model, _rag_collection

    if _rag_model is None:
        _rag_model = SentenceTransformer("all-MiniLM-L6-v2")

    if _rag_collection is None:
        if not DB_FOLDER.exists():
            return None  # no index has been built yet
        db_client = chromadb.PersistentClient(path=str(DB_FOLDER))
        try:
            _rag_collection = db_client.get_collection(COLLECTION_NAME)
        except Exception as e:
            print(f"RAG database error: {e}")
            return None  # collection doesn't exist yet

    return _rag_collection


# ---------------------------------------------------------
# Speak using edge-tts's free natural-sounding voices
# ---------------------------------------------------------
async def _generate_speech(text, path):
    communicate = edge_tts.Communicate(text, TTS_VOICE)
    await communicate.save(path)


def speak(text):
    print(f"{ASSISTANT_NAME}: {text}")
    try:
        with tempfile.NamedTemporaryFile(delete=False, suffix=".mp3") as tmp_file:
            speech_path = tmp_file.name

        asyncio.run(_generate_speech(text, speech_path))

        playsound(speech_path)
        os.remove(speech_path)

    except Exception as e:
        # Fallback: if TTS fails (e.g. no internet), just print the text
        print(f"[TTS error, spoken text shown instead]: {e}")


# ---------------------------------------------------------
# Greet the user based on time of day
# ---------------------------------------------------------
def wishMe():
    hour = datetime.datetime.now().hour
    if 0 <= hour < 12:
        greeting = "Good morning"
    elif 12 <= hour < 18:
        greeting = "Good afternoon"
    else:
        greeting = "Good evening"

    speak(f"{greeting}, {USER_NAME}. I am your voice assistant. How may I help you?")


# ---------------------------------------------------------
# Listen to the user's voice and convert to text
# ---------------------------------------------------------
def takeCommand():
    r = sr.Recognizer()
    with sr.Microphone() as source:
        print("Listening...")
        r.pause_threshold = 1
        r.adjust_for_ambient_noise(source, duration=0.5)
        audio = r.listen(source)

    try:
        print("Recognising...")
        query = r.recognize_google(audio, language="en-in")
        print(f"You said: {query}\n")
    except Exception:
        print("Sorry, I couldn't understand. Please say that again.")
        return "none"
    return query


# ---------------------------------------------------------
# Ask GPT anything that doesn't match a specific command
# ---------------------------------------------------------
def askGPT(prompt):
    try:
        response = client.chat.completions.create(
            model="openai/gpt-oss-120b",  # free model hosted on Groq
            messages=[
                {
                    "role": "system",
                    "content": (
                        "You are a helpful, friendly voice assistant. "
                        "Keep answers concise and conversational, "
                        "since they will be read aloud."
                    ),
                },
                {"role": "user", "content": prompt},
            ],
            max_tokens=550,  # extra headroom: gpt-oss reasons before it answers
            reasoning_effort="low",
        )
        return response.choices[0].message.content
    except Exception as e:
        print(f"GPT error: {e}")
        return "Sorry, I couldn't reach the assistant right now."


# ---------------------------------------------------------
# Document Q&A agent (RAG): answers using YOUR files, not just
# general knowledge. Requires index_documents.py to be run first.
# ---------------------------------------------------------
def askDocuments(question):
    collection = _load_rag()

    if collection is None:
        return (
            "I don't have any documents indexed yet. Add files to the "
            "documents folder and run index_documents.py first."
        )

    try:
        # Convert the question into the same kind of fingerprint used
        # for the document chunks, then find the closest matches.
        question_embedding = _rag_model.encode([question]).tolist()
        results = collection.query(
            query_embeddings=question_embedding,
            n_results=3,
        )

        chunks = results.get("documents", [[]])[0]
        if not chunks:
            return "I couldn't find anything relevant in your documents."

        context = "\n\n---\n\n".join(chunks)

        response = client.chat.completions.create(
            model="openai/gpt-oss-120b",
            messages=[
                {
                    "role": "system",
                    "content": (
                        "You answer questions using ONLY the context provided "
                        "below. If the answer isn't in the context, say you "
                        "don't have that information in the documents. Keep "
                        "answers concise since they will be read aloud.\n\n"
                        f"Context:\n{context}"
                    ),
                },
                {"role": "user", "content": question},
            ],
            max_tokens=600,
            reasoning_effort="low",
        )
        return response.choices[0].message.content

    except Exception as e:
        print(f"Document Q&A error: {e}")
        return "Sorry, I ran into a problem searching your documents."


# ---------------------------------------------------------
# Main loop
# ---------------------------------------------------------
if __name__ == "__main__":
    speak(f"Hello, {USER_NAME}.")
    wishMe()

    while True:
        query = takeCommand().lower()

        if query == "none":
            continue

        elif "wikipedia" in query:
            speak("Searching Wikipedia...")
            search_term = query.replace("wikipedia", "").strip()
            try:
                results = wikipedia.summary(search_term, sentences=2)
                speak("According to Wikipedia:")
                speak(results)
            except wikipedia.exceptions.DisambiguationError:
                speak("That query is too ambiguous. Please be more specific.")
            except wikipedia.exceptions.PageError:
                speak("I couldn't find anything on that topic.")

        elif "open youtube" in query:
            speak("Opening YouTube.")
            webbrowser.open("https://youtube.com")

        elif "open google" in query:
            speak("Opening Google.")
            webbrowser.open("https://google.com")

        elif "play music" in query:
            speak("Opening Spotify.")
            webbrowser.open("https://spotify.com")

        elif "open leetcode" in query:
            speak("Opening LeetCode.")
            webbrowser.open("https://leetcode.com")

        elif "time" in query:
            strTime = datetime.datetime.now().strftime("%H:%M:%S")
            speak(f"The time is {strTime}, {USER_NAME}.")

        elif any(word in query for word in ["exit", "quit", "go to sleep", "goodbye"]):
            speak(f"Logging off. Have a great day, {USER_NAME}!")
            break

        elif "my documents" in query or "my files" in query:
            speak("Let me check your documents.")
            # Strip out the trigger phrase, leaving just the actual question
            question = (
                query.replace("search my documents", "")
                .replace("ask my documents", "")
                .replace("ask my files", "")
                .replace("search my files", "")
                .strip()
            )
            if not question:
                speak("What would you like to know from your documents?")
            else:
                answer = askDocuments(question)
                speak(answer)

        else:
            # Fallback to GPT for any general question
            answer = askGPT(query)
            speak(answer)

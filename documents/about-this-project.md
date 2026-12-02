# About this voice assistant

This assistant lets you speak or type a question and hear a spoken answer. It was built in Python first, then given this web interface.

## How a question is handled
Your speech is turned into text by a speech service. A command router reads the text and picks one of three paths: built-in commands such as the time or opening a website, a search of your documents, or a general question for the AI model.

## How document search works
Documents are cut into chunks of 500 characters with a 50 character overlap, so no sentence is lost at the edges. In the Python version each chunk is turned into numbers that capture its meaning with the all-MiniLM-L6-v2 model and stored in ChromaDB. At question time the three closest chunks are retrieved. This web demo uses keyword search (BM25) over the same kind of chunks instead, so it can run on Vercel.

## How answers stay honest
The retrieved chunks and the question are sent to gpt-oss-120b on Groq. The prompt tells the model to answer only from those chunks and to say it does not know when the answer is missing. That rule reduces made-up answers.

## Speech and fallbacks
Replies are spoken aloud. Every external call has a fallback, so a speech, network or quota problem produces a clear message instead of a crash.

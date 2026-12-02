"""
Document Indexer for the Voice Assistant's RAG Agent
------------------------------------------------------
Run this script ANY TIME you add, remove, or change files inside the
"documents" folder. It reads every supported file, breaks it into small
chunks, converts each chunk into a numeric "fingerprint" (embedding), and
saves everything into a local database folder called "chroma_db".

You do NOT need to run this every time you use the voice assistant --
only when your documents change.

Requirements (install with pip):
    pip install chromadb sentence-transformers pypdf

Supported file types: .txt, .md, .pdf

Usage:
    1. Put your files inside a folder named "documents" (create it if it
       doesn't exist yet) in the same location as this script.
    2. Run:  python index_documents.py
    3. Wait for it to finish (first run downloads a small AI model, ~90MB,
       one time only -- this is normal and only happens once).
"""

import os
from pathlib import Path

import chromadb
from sentence_transformers import SentenceTransformer
from pypdf import PdfReader

# ---------------------------------------------------------
# Configuration
# ---------------------------------------------------------
DOCUMENTS_FOLDER = Path(__file__).parent / "documents"
DB_FOLDER = Path(__file__).parent / "chroma_db"
COLLECTION_NAME = "my_documents"

CHUNK_SIZE = 500       # characters per chunk
CHUNK_OVERLAP = 50     # overlap between chunks, so context isn't cut mid-thought


# ---------------------------------------------------------
# Read text out of a single file, depending on its type
# ---------------------------------------------------------
def read_file(file_path: Path) -> str:
    suffix = file_path.suffix.lower()

    if suffix in (".txt", ".md"):
        return file_path.read_text(encoding="utf-8", errors="ignore")

    elif suffix == ".pdf":
        reader = PdfReader(str(file_path))
        text_parts = []
        for page in reader.pages:
            page_text = page.extract_text()
            if page_text:
                text_parts.append(page_text)
        return "\n".join(text_parts)

    else:
        return ""  # unsupported file type, skipped


# ---------------------------------------------------------
# Split long text into overlapping chunks
# ---------------------------------------------------------
def chunk_text(text: str, chunk_size=CHUNK_SIZE, overlap=CHUNK_OVERLAP):
    chunks = []
    start = 0
    text = text.strip()
    while start < len(text):
        end = start + chunk_size
        chunks.append(text[start:end])
        start += chunk_size - overlap
    return [c for c in chunks if c.strip()]


# ---------------------------------------------------------
# Main indexing process
# ---------------------------------------------------------
def main():
    if not DOCUMENTS_FOLDER.exists():
        print(f"Creating empty 'documents' folder at: {DOCUMENTS_FOLDER}")
        DOCUMENTS_FOLDER.mkdir(parents=True)
        print("Add your files there, then run this script again.")
        return

    supported_files = [
        f for f in DOCUMENTS_FOLDER.iterdir()
        if f.suffix.lower() in (".txt", ".md", ".pdf") and f.is_file()
    ]

    if not supported_files:
        print(f"No supported files found in {DOCUMENTS_FOLDER}")
        print("Supported types: .txt, .md, .pdf")
        return

    print(f"Found {len(supported_files)} file(s) to index:")
    for f in supported_files:
        print(f"  - {f.name}")

    print("\nLoading embedding model (first run downloads it, ~90MB)...")
    model = SentenceTransformer("all-MiniLM-L6-v2")

    print("Setting up local database...")
    db_client = chromadb.PersistentClient(path=str(DB_FOLDER))

    # Start fresh each time we re-index, so deleted/changed files don't
    # leave stale chunks behind.
    try:
        db_client.delete_collection(COLLECTION_NAME)
    except Exception:
        pass  # collection didn't exist yet, that's fine
    collection = db_client.create_collection(COLLECTION_NAME)

    all_chunks = []
    all_metadatas = []
    all_ids = []

    for file_path in supported_files:
        print(f"Reading {file_path.name}...")
        text = read_file(file_path)
        if not text.strip():
            print(f"  (no readable text found, skipping)")
            continue

        chunks = chunk_text(text)
        print(f"  -> split into {len(chunks)} chunk(s)")

        for i, chunk in enumerate(chunks):
            all_chunks.append(chunk)
            all_metadatas.append({"source": file_path.name})
            all_ids.append(f"{file_path.name}-{i}")

    if not all_chunks:
        print("No text could be extracted from any file. Nothing indexed.")
        return

    print(f"\nGenerating embeddings for {len(all_chunks)} chunk(s)...")
    embeddings = model.encode(all_chunks).tolist()

    print("Saving to local database...")
    collection.add(
        documents=all_chunks,
        embeddings=embeddings,
        metadatas=all_metadatas,
        ids=all_ids,
    )

    print(f"\nDone! Indexed {len(all_chunks)} chunks from {len(supported_files)} file(s).")
    print("Your voice assistant can now answer questions about these documents.")


if __name__ == "__main__":
    main()

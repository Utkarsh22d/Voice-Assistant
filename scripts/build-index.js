// Runs automatically every time the site is built on Vercel (see vercel.json).
// To run it by hand: node scripts/build-index.js
//
// It does two jobs:
//   1. Copies the web page and its files into the "public" folder, which is what visitors are served.
//   2. Reads your documents and cuts them into small pieces ("chunks") so Vox can search them quickly.
import fs from 'node:fs';
import path from 'node:path';

const CHUNK_SIZE = 500; // each piece holds about 500 characters...
const OVERLAP = 50; // ...and repeats the last 50 of the previous piece, so no sentence is cut off from its context

// ---- 1. the web page --------------------------------------------------------------------
// Only the page itself is published. Your documents and these scripts stay private on the server.
fs.mkdirSync('public', { recursive: true });
fs.copyFileSync('index.html', 'public/index.html');
fs.cpSync('assets', 'public/assets', { recursive: true });

// ---- 2. the documents -------------------------------------------------------------------
if (!fs.existsSync('documents')) {
  console.log('No documents folder; keeping the existing index.');
  process.exit(0);
}

const chunks = [];
for (const file of fs.readdirSync('documents')) {
  if (!/\.(md|txt)$/i.test(file)) continue; // only plain text; convert PDFs to text first
  const text = fs.readFileSync(path.join('documents', file), 'utf8').trim();
  for (let start = 0, n = 0; start < text.length; start += CHUNK_SIZE - OVERLAP, n++) {
    chunks.push({ id: `${file}-${n}`, file, text: text.slice(start, start + CHUNK_SIZE) });
  }
}

fs.mkdirSync('data', { recursive: true });
fs.writeFileSync('data/chunks.json', JSON.stringify(chunks));
console.log(`Indexed ${chunks.length} chunks.`);

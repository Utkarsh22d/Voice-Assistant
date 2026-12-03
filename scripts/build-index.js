// Runs automatically on every Vercel build (see vercel.json). To run it locally: node scripts/build-index.js
// Reads .md and .txt files (convert PDFs to text first) and writes data/chunks.json.
import fs from 'node:fs';
import path from 'node:path';
const SIZE = 500, OVERLAP = 50, chunks = [];
// Publish only the web page (not documents/ or scripts/) as the static site.
fs.mkdirSync('public', { recursive: true });
fs.copyFileSync('index.html', 'public/index.html');
if (!fs.existsSync('documents')) { console.log('No documents folder; keeping the existing index.'); process.exit(0); }
for (const f of fs.readdirSync('documents')) {
  if (!/\.(md|txt)$/i.test(f)) continue;
  const t = fs.readFileSync(path.join('documents', f), 'utf8').trim();
  for (let s = 0, i = 0; s < t.length; s += SIZE - OVERLAP, i++) chunks.push({ id: `${f}-${i}`, file: f, text: t.slice(s, s + SIZE) });
}
fs.mkdirSync('data', { recursive: true });
fs.writeFileSync('data/chunks.json', JSON.stringify(chunks));
console.log(`Indexed ${chunks.length} chunks.`);

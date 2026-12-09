// VOX'S VOICE. Reads answers aloud using the voices already installed in the visitor's browser.
// Chat mode prefers a British female voice and RAG mode a British male one; the visitor can pick another in the drop-down.
import { $, S } from './state.js';

// Some browsers cannot speak at all; every function below checks this first.
const canSpeak = 'speechSynthesis' in window;

// Name patterns used to guess whether a voice sounds male or female (browsers do not tell us directly).
const MALE = /\bmale\b|daniel|george|ryan|thomas|oliver|arthur|james|rishi|en-gb-x-(gbb|gbd|rjs)/i;
const FEMALE =
  /female|libby|sonia|maisie|hazel|serena|kate|martha|stephanie|susan|fiona|samantha|en-gb-x-(gba|gbc|fis)/i;
const isBritish = voice => /^en[-_]GB$/i.test(voice.lang);
const isEnglish = voice => /^en/i.test(voice.lang);

// The chosen voice is remembered in the browser, separately for each mode.
const storageKey = () => 'vox.voice.' + S.mode;
const savedVoice = () => {
  try {
    return localStorage.getItem(storageKey()) || '';
  } catch {
    return '';
  }
};
const autoLabel = () => `Voice: Auto (British ${S.mode === 'rag' ? 'male' : 'female'})`;

/** How well a voice suits the current mode: British first, then the right gender, then natural-sounding ones. */
function score(voice) {
  const id = `${voice.name} ${voice.voiceURI}`;
  const female = FEMALE.test(id),
    male = MALE.test(id.replace(/female/gi, 'f'));
  const [wanted, unwanted] = S.mode === 'rag' ? [male, female] : [female, male];
  let points = isBritish(voice) ? 10 : isEnglish(voice) ? 1 : 0;
  if (wanted) points += 6;
  if (unwanted) points -= 8;
  if (/online|natural|neural/i.test(id)) points += 2;
  return points;
}

/** The voice picked in the drop-down, or else the best match for the current mode. */
function pickVoice() {
  const voices = speechSynthesis.getVoices(),
    saved = savedVoice();
  const chosen = saved && voices.find(v => v.voiceURI === saved);
  if (chosen) return chosen;
  return voices.reduce((best, v) => (!best || score(v) > score(best) ? v : best), null);
}

/** Fills the voice drop-down with English voices, British ones first. */
export function fillVoices() {
  const select = $('#voicesel');
  if (!canSpeak) {
    select.hidden = true;
    return;
  }
  const voices = speechSynthesis
    .getVoices()
    .filter(isEnglish)
    .sort((a, b) => isBritish(b) - isBritish(a) || a.name.localeCompare(b.name));
  select.replaceChildren(new Option(autoLabel(), ''));
  for (const v of voices)
    select.append(new Option(`${v.name.replace(/^Microsoft |^Google /, '')} (${v.lang})`, v.voiceURI));
  select.value = savedVoice();
  if (select.value !== savedVoice()) select.value = '';
}

/** Connects the drop-down: refill when the browser finishes loading voices, and preview a voice when picked. */
export function initVoicePicker() {
  $('#voicesel').addEventListener('change', e => {
    try {
      localStorage.setItem(storageKey(), e.target.value);
    } catch {}
    speak("Hello, I'm Vox. This is how I sound.");
  });
  if (canSpeak) speechSynthesis.addEventListener('voiceschanged', fillVoices);
  fillVoices();
}

// Each speak() call gets a number, so an older one can tell it was interrupted by a newer one.
let speakId = 0;
let voicesLoading = null; // remembers that we are already waiting for the browser to load its voices

/** Cuts off anything Vox is saying right now. */
export function stopSpeaking() {
  speakId++;
  S.talking = false;
  if (canSpeak) speechSynthesis.cancel();
}

/** Chrome loads voices late; wait for them (up to 1.5 s) before the first sentence. */
function voicesReady() {
  if (!canSpeak || speechSynthesis.getVoices().length) return Promise.resolve();
  return (voicesLoading ||= new Promise(resolve => {
    speechSynthesis.addEventListener('voiceschanged', () => resolve(), { once: true });
    setTimeout(resolve, 1500);
  }));
}

/** Removes things that sound silly read aloud: code blocks, links and markdown symbols. */
const cleanSpeech = text =>
  text
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/https?:\/\/\S+/g, ' link ')
    .replace(/[*_#`>~|[\]]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

/** Cuts text into sentence groups of at most about 170 characters. */
function sentenceChunks(text) {
  const sentences = text.match(/[^.!?\n]+[.!?]*\s*/g) || [text],
    chunks = [];
  let current = '';
  for (const s of sentences) {
    if (current && (current + s).length > 170) {
      chunks.push(current);
      current = s;
    } else current += s;
  }
  if (current) chunks.push(current);
  return chunks.map(c => c.trim()).filter(Boolean);
}

/**
 * Speaks text one chunk at a time (Chrome silently stops long utterances) and resolves when it is
 * finished or interrupted. A speak() straight after cancel() can be dropped, hence the short pause.
 */
export async function speak(text) {
  if (!canSpeak) return;
  const id = ++speakId,
    chunks = sentenceChunks(cleanSpeech(text));
  speechSynthesis.cancel();
  if (!chunks.length) return;
  await voicesReady();
  await new Promise(resolve => setTimeout(resolve, 90));
  if (id !== speakId) return;

  const voice = pickVoice();
  S.talking = true;
  for (const chunk of chunks) {
    if (id !== speakId) return;
    const outcome = await speakChunk(chunk, voice);
    if (outcome === 'interrupted') {
      if (id === speakId) S.talking = false;
      return;
    }
  }
  if (id === speakId) S.talking = false;
}

/** Speaks one chunk. Resolves "done", or "interrupted" when it was cancelled. */
function speakChunk(text, voice) {
  return new Promise(resolve => {
    const u = new SpeechSynthesisUtterance(text);
    if (voice) u.voice = voice;
    u.lang = voice?.lang || 'en-GB';
    u.rate = 1;
    u.pitch = S.mode === 'rag' ? 0.92 : 1.05;
    u.onboundary = () => {
      S.pulse = 1;
    };
    u.onend = () => resolve('done');
    u.onerror = e => resolve(e.error === 'canceled' || e.error === 'interrupted' ? 'interrupted' : 'done');
    speechSynthesis.speak(u);
  });
}

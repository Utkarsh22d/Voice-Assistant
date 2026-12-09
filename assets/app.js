// The main program of the web page. It connects the pieces together:
//   typing or speaking -> send to Vox -> show the answer, read it aloud, animate the avatar.
import { $, S } from './state.js';
import { setMood } from './mood.js';
import { localCommand } from './commands.js';
import { pickExpr } from './expressions.js';
import { speak, stopSpeaking, fillVoices, initVoicePicker } from './speech.js';
import {
  notice,
  addMessage,
  addActions,
  showTypingDots,
  typeOut,
  scrollToEnd,
  clearConversation,
  hasMessages,
} from './chat-view.js';
import { initVoiceInput } from './voice-input.js';
import { initEmojiAvatar } from './emoji-avatar.js';
import { initFaceAvatar } from './face-avatar.js';

const input = $('#text'),
  sendButton = $('#send');
const SERVER_TIMEOUT_MS = 45000; // give up waiting for the server after 45 seconds
const REMEMBERED_TURNS = 6; // how many recent messages are sent along so Vox remembers the conversation

let history = []; // the conversation so far, sent with each question so Vox has context
let working = false; // true while a question is being answered (so a second one cannot start)

// ---- the message box ----------------------------------------------------------------------

/** Makes the box grow as you type (up to a limit) and enables Send only when there is something to send. */
function resizeInput() {
  input.style.height = 'auto';
  input.style.height = Math.min(input.scrollHeight, 170) + 'px';
  sendButton.disabled = !input.value.trim();
}

function setInput(text) {
  input.value = text;
  resizeInput();
}

// ---- asking the server --------------------------------------------------------------------

/** Sends the question to our server (api/chat.js) and returns its answer. Throws an Error with a friendly message. */
async function askServer(text) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), SERVER_TIMEOUT_MS);
  try {
    const response = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: text,
        mode: S.mode,
        history: S.mode === 'rag' ? [] : history.slice(-REMEMBERED_TURNS),
      }),
      signal: controller.signal,
    });
    const answer = await response.json();
    if (!response.ok) throw new Error(answer.error || 'Server error ' + response.status);
    return answer;
  } catch (error) {
    throw new Error(
      error.name === 'AbortError'
        ? 'Vox took too long. Try again.'
        : error.message === 'Failed to fetch'
          ? 'Could not reach the server.'
          : 'Could not get an answer: ' + error.message,
    );
  } finally {
    clearTimeout(timer);
  }
}

// ---- the main flow: one question, one answer ----------------------------------------------

/**
 * Handles one message from start to finish. `forceSpeak` makes Vox read the answer aloud even if
 * the "Voice replies" switch is off (Live mode needs that).
 */
async function send(text, { forceSpeak = false } = {}) {
  text = text.trim();
  if (!text) return;
  if (working) {
    notice('Still working on your last message.');
    return;
  }

  working = true;
  setInput('');
  stopSpeaking();
  addMessage('user', text);
  setMood('thinking');
  const startedAt = performance.now();

  // 1. Simple commands ("open YouTube", "what time is it") are answered right here. Documents mode skips them.
  let answer = S.mode === 'rag' ? null : localCommand(text);

  // 2. Anything else goes to the server.
  if (!answer) {
    const typingDots = showTypingDots();
    try {
      answer = await askServer(text);
    } catch (error) {
      notice(error.message);
      working = false;
      setMood('idle');
      return;
    } finally {
      typingDots.remove();
    }
  }
  answer.ms = performance.now() - startedAt;

  // 3. Show the answer, read it aloud if wanted, and give the avatar a matching face.
  if (voice.isLive()) voice.liveCaption(answer.reply, 'vox');
  const speaking = forceSpeak || $('#speak').checked ? speak(answer.reply) : null;
  S.expr = S.mode === 'rag' ? 'idle' : pickExpr(answer.reply, text) || 'happy';
  setMood('speaking');
  S.talking = true;

  const { paragraph, body } = addMessage('bot');
  await typeOut(paragraph, answer.reply);
  addActions(body, answer, () => {
    // the "Play" button re-reads the answer
    setMood('speaking');
    S.talking = true;
    S.expr = pickExpr(answer.reply) || 'happy';
    speak(answer.reply).then(() => {
      if (S.mood === 'speaking') setMood('idle');
    });
  });
  scrollToEnd();

  // 4. Remember the exchange (not in documents mode, where every question stands alone).
  if (S.mode !== 'rag')
    history.push({ role: 'user', content: text }, { role: 'assistant', content: answer.reply, sig: answer.sig });
  if (answer.open) window.open(answer.open, '_blank');

  working = false;
  if (speaking) await speaking;
  else S.talking = false;
  if (S.mood === 'speaking') setMood('idle');
}

// ---- Chat / RAG mode ----------------------------------------------------------------------

const hour = new Date().getHours();
const timeGreeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';

// The wording on the screen for each mode.
const TEXT = {
  chat: {
    title: `${timeGreeting}, I'm Vox`,
    subtitle: 'Type below or press Speak and talk to me.',
    placeholder: 'Message Vox',
    footnote: 'Vox can make mistakes. Answers about your documents come from the files in this project.',
  },
  rag: {
    title: 'Ask your documents',
    subtitle: 'Answers come only from your files, with the sources shown.',
    placeholder: 'Ask about your documents',
    footnote: "RAG mode answers only from the files in this project's documents folder.",
  },
};

/** Switches between Chat and RAG. `byUser` is false for the automatic setup when the page first loads. */
function setMode(mode, byUser) {
  if (byUser && voice.isLive()) return; // no switching in the middle of a Live conversation

  S.mode = mode;
  document.body.dataset.mode = mode; // the stylesheet shows the matching avatar through this
  $('#m-chat').setAttribute('aria-selected', mode === 'chat');
  $('#m-rag').setAttribute('aria-selected', mode === 'rag');

  const text = TEXT[mode];
  $('#greet').textContent = text.title;
  $('#heropt').textContent = text.subtitle;
  input.placeholder = text.placeholder;
  $('#fine').textContent = text.footnote;

  if (byUser) {
    try {
      localStorage.setItem('vox.mode', mode);
    } catch {
      /* storage is blocked; the choice just isn't remembered */
    }
  }
  stopSpeaking();
  S.expr = 'idle';
  fillVoices(); // each mode has its own default voice
  if (byUser && hasMessages())
    notice(mode === 'rag' ? 'RAG mode: answers come from your documents.' : 'Chat mode: everyday conversation.');
}

// ---- start everything ---------------------------------------------------------------------

const voice = initVoiceInput({ send, notice, showInterim: setInput });
initVoicePicker();

$('#composer').addEventListener('submit', event => {
  event.preventDefault();
  send(input.value);
});
input.addEventListener('input', resizeInput);
input.addEventListener('keydown', event => {
  // Enter sends; Shift+Enter makes a new line
  if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
    event.preventDefault();
    send(input.value);
  }
});
$('#m-chat').addEventListener('click', () => setMode('chat', true));
$('#m-rag').addEventListener('click', () => setMode('rag', true));
$('#newchat').addEventListener('click', () => {
  stopSpeaking();
  history = [];
  working = false;
  clearConversation();
  setMood('idle');
  input.focus();
});

setMode(S.mode, false);
resizeInput();
if (location.protocol === 'file:')
  notice('Open the deployed site instead. This page cannot reach its server from a file.');

// The two 3D avatars load in the background; each one only animates while its own mode is showing.
initEmojiAvatar();
initFaceAvatar();

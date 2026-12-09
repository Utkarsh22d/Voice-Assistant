// Everything that draws on the conversation screen: message bubbles, the typing dots,
// the word-by-word typing effect and the small "Play / Copy / Details" buttons under each answer.
import { $ } from './state.js';

const messages = $('#col'); // the column that holds all the messages
const scroller = $('#log'); // the scrolling area around it

// What to call each way Vox can answer (shown in the Details panel).
const ROUTE_NAME = { command: 'Built-in command', documents: 'Your documents', ai: 'General AI' };

// Small icons for the buttons (drawn as inline SVG pictures).
const ICON = {
  play: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6 9H2v6h4l5 4zM15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14"/></svg>',
  copy: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/></svg>',
  info: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/></svg>',
};

/** Builds a plain element: element('div', 'pill', 'Search 12 ms'). */
function element(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

/** Scrolls to the newest message. */
export const scrollToEnd = () => {
  scroller.scrollTop = scroller.scrollHeight;
};

/** Starts showing the conversation layout (hides the big welcome heading, shows "New chat"). */
export function showConversation() {
  document.body.classList.add('chatting');
  $('#newchat').hidden = false;
}

/** Empties the conversation and goes back to the welcome screen. */
export function clearConversation() {
  messages.textContent = '';
  document.body.classList.remove('chatting');
  $('#newchat').hidden = true;
}

export const hasMessages = () => messages.children.length > 0;

/** A small grey note in the conversation (for errors and tips). */
export function notice(text) {
  messages.appendChild(element('div', 'notice', text));
  scrollToEnd();
}

/** Adds a message bubble. Returns the text element (so it can be filled in) and the bubble body. */
export function addMessage(role, text = '') {
  showConversation();
  const bubble = element('div', 'msg ' + role);
  const paragraph = element('p', '', text);
  let body = null;
  if (role === 'bot') {
    body = element('div', 'body');
    body.appendChild(paragraph);
    bubble.appendChild(body);
  } else bubble.appendChild(paragraph);
  messages.appendChild(bubble);
  scrollToEnd();
  return { paragraph, body };
}

/** The three bouncing dots shown while Vox is working. Call .remove() on the result to hide them. */
export function showTypingDots() {
  const dots = element('div', 'msg bot');
  dots.innerHTML = '<div class="dots"><span></span><span></span><span></span></div>';
  messages.appendChild(dots);
  scrollToEnd();
  return dots;
}

/** Reveals the text one word at a time, like someone typing. */
export function typeOut(paragraph, text) {
  return new Promise(resolve => {
    const words = text.split(/(\s+)/); // keeps the spaces so the text looks identical at the end
    let shown = 0;
    (function nextWord() {
      paragraph.textContent = words.slice(0, ++shown).join('');
      scrollToEnd();
      shown < words.length ? setTimeout(nextWord, 28) : resolve();
    })();
  });
}

function actionButton(icon, label, onClick) {
  const button = element('button');
  button.type = 'button';
  button.innerHTML = `${icon}<span>${label}</span>`;
  button.onclick = () => onClick(button);
  return button;
}

/** The "Details" panel: how the answer was made, how long it took, and which document passages were used. */
function detailsPanel(answer) {
  const panel = element('div', 'details');
  panel.hidden = true;

  const timings = answer.timings || {};
  const facts = [
    ROUTE_NAME[answer.route],
    timings.retrieve != null &&
      `${timings.engine === 'semantic' ? 'Semantic search' : 'Search'} ${timings.retrieve} ms`,
    timings.llm != null && `Model ${timings.llm} ms`,
    answer.ms && `Total ${(answer.ms / 1000).toFixed(1)} s`,
  ].filter(Boolean);
  const pills = element('div', 'kv');
  facts.forEach(fact => pills.appendChild(element('span', 'pill', fact)));
  panel.appendChild(pills);

  for (const source of answer.sources || []) {
    // one card per document passage that was used
    const percent = Math.round(source.score * 100);
    const bar = element('div', 'bar'),
      fill = element('i');
    bar.appendChild(fill);
    const card = element('div', 'src');
    card.append(
      element('b', '', `${source.file}  ·  match ${percent}%`),
      bar,
      element('div', '', source.text.slice(0, 160) + '...'),
    );
    panel.appendChild(card);
    // Wait two frames so the bar animates from empty to its final width.
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        fill.style.width = percent + '%';
      }),
    );
  }
  return panel;
}

/** Adds Play (read aloud), Copy and Details buttons under an answer. `onPlay` is what happens when Play is pressed. */
export function addActions(body, answer, onPlay) {
  const row = element('div', 'acts');
  const details = detailsPanel(answer);
  row.append(
    actionButton(ICON.play, 'Play', onPlay),
    actionButton(ICON.copy, 'Copy', button => {
      navigator.clipboard?.writeText(answer.reply).catch(() => {}); // ignore browsers that block copying
      const label = button.querySelector('span');
      label.textContent = 'Copied';
      setTimeout(() => {
        label.textContent = 'Copy';
      }, 1400);
    }),
    actionButton(ICON.info, 'Details', () => {
      details.hidden = !details.hidden;
      scrollToEnd();
    }),
  );
  body.append(row, details);
}

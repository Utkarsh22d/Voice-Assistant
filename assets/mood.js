// "Mood" = what Vox is doing right now: idle, listening, thinking or speaking.
// Changing it updates the status text, the page colours (through a CSS attribute) and the avatar's face.
import { $, S } from './state.js';

const STATUS_TEXT = { idle: 'Online', listening: 'Listening…', thinking: 'Thinking…', speaking: 'Speaking…' };
let calmTimer = 0;

/** Updates the small status line, and the big caption on the Live screen (which also knows about "Muted"). */
export function refreshStatus() {
  $('#status').textContent = STATUS_TEXT[S.mood];
  $('#livestatus').textContent = S.muted ? 'Muted' : STATUS_TEXT[S.mood];
}

export function setMood(mood) {
  S.mood = mood;
  document.body.dataset.mood = mood; // the stylesheet changes colours based on this
  refreshStatus();

  clearTimeout(calmTimer);
  if (mood === 'listening') S.expr = 'listen';
  else if (mood === 'thinking') S.expr = 'think';
  // After finishing, the avatar keeps its last expression for a moment and then calms down.
  else if (mood === 'idle')
    calmTimer = setTimeout(() => {
      if (S.mood === 'idle') S.expr = 'idle';
    }, 2800);
}

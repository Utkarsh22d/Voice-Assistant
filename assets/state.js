// Things the whole page shares: a tiny selector helper and one "current situation" object (S)
// that the chat screen, the voice code and both avatars all read from and write to.

/** Short for document.querySelector: $('#send') finds the element with id "send". */
export const $ = selector => document.querySelector(selector);

// Which mode the visitor used last time (the browser remembers it between visits).
const savedMode = (() => {
  try {
    return localStorage.getItem('vox.mode');
  } catch {
    return null;
  }
})();

export const S = {
  mode: savedMode === 'rag' ? 'rag' : 'chat', // "chat" = everyday conversation, "rag" = answers from your documents
  mood: 'idle', // what Vox is doing: idle, listening, thinking or speaking
  expr: 'idle', // which face the emoji avatar is pulling
  level: 0, // how loud the microphone is right now, from 0 to 1
  pulse: 0, // jumps to 1 on every spoken word, then fades (makes the avatar "bounce" with speech)
  talking: false, // true while a reply is being read aloud
  muted: false, // true while the microphone is muted in Live mode
};

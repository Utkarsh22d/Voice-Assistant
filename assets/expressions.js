// THE EMOJI AVATAR'S FACES, and the keyword rules that decide which face fits a reply.
// For example, if a reply contains "haha" or "funny", the avatar laughs; if it contains "sorry", it looks worried.

/** Each face: eyes, brows and mouth style, plus optional blush, tear, sweat, floating emoji (parts), spawn rate and head tint. */
export const EXPR = {
  idle: { eyes: 'dot', brows: 'none', mouth: 'smile' },
  listen: { eyes: 'wide', brows: 'up', mouth: 'smile' },
  think: { eyes: 'look', brows: 'asym', mouth: 'flat', parts: ['❓', '💭'], rate: 0.9 },
  happy: { eyes: 'happy', brows: 'none', mouth: 'grin', blush: 1 },
  laugh: { eyes: 'laugh', brows: 'up', mouth: 'grin', blush: 1, parts: ['😂', '💧'], rate: 1.6 },
  love: { eyes: 'heart', brows: 'none', mouth: 'smile', blush: 1, parts: ['❤️', '💖'], rate: 1.4, tint: 0xffb36b },
  star: { eyes: 'star', brows: 'up', mouth: 'grin', parts: ['✨', '⭐'], rate: 1.6 },
  cool: { eyes: 'shades', brows: 'none', mouth: 'smirk', parts: ['🔥', '✨'], rate: 1 },
  wow: { eyes: 'wide', brows: 'up', mouth: 'o', parts: ['❗', '⚡'], rate: 1.1 },
  sad: { eyes: 'dot', brows: 'worried', mouth: 'frown', tear: 1, parts: ['💧'], rate: 0.6, tint: 0xf2d26a },
  oops: { eyes: 'dot', brows: 'worried', mouth: 'wobble', sweat: 1, parts: ['💦'], rate: 0.6 },
  sleepy: { eyes: 'closed', brows: 'none', mouth: 'small', parts: ['💤'], rate: 0.8, tint: 0xffd86b },
  wink: { eyes: 'wink', brows: 'none', mouth: 'tongue', parts: ['💫'], rate: 1 },
  party: { eyes: 'happy', brows: 'up', mouth: 'grin', blush: 1, parts: ['🎉', '🎊'], rate: 1.8 },
  music: { eyes: 'happy', brows: 'none', mouth: 'smile', parts: ['🎵', '🎶'], rate: 1.4 },
  greet: { eyes: 'happy', brows: 'up', mouth: 'grin', blush: 1, parts: ['👋'], rate: 0.8 },
  thanks: { eyes: 'happy', brows: 'none', mouth: 'smile', blush: 1, parts: ['🙏', '💛'], rate: 1 },
};
// Rules are checked from top to bottom, and the first one that matches wins. Format: [face name, words to look for].
const EXPR_RULES = [
  ['sleepy', /good ?night|sleep|tired|bedtime|yawn/],
  ['party', /congrat|birthday|party|celebrat|well done|hooray|cheers/],
  ['laugh', /haha|lol|funny|joke|hilarious|laugh/],
  ['love', /\blove\b|adore|favou?rite|sweet|darling/],
  ['thanks', /thank|appreciate/],
  ['greet', /^(hi|hello|hey|namaste|yo)\b|good (morning|afternoon|evening)|nice to meet/],
  ['star', /amazing|wonderful|fantastic|brilliant|incredible|superb/],
  ['cool', /\b(cool|awesome|great|perfect|excellent|nice)\b/],
  ['wow', /\bwow\b|no way|\bwhoa\b|really\?|surpris|unbelievable/],
  ['sad', /\bsad\b|unfortunately|lonely|bad news|sorry to hear|miss you|depress/],
  ['oops', /error|couldn'?t|could not|failed|unable|sorry|oops|can'?t|cannot|problem|wrong/],
  ['music', /\b(music|song|sing|spotify|playlist)\b|play music/],
  ['wink', /\bwink\b|kidding|secret|flirt/],
  ['think', /\?|\b(why|how|what|explain|think|maybe|perhaps|wonder)\b/],
];

/** The first matching face for the given texts (checked in order), or null when nothing fits. */
export function pickExpr(...texts) {
  for (const text of texts) {
    const q = (text || '').toLowerCase();
    if (!q) continue;
    for (const [face, pattern] of EXPR_RULES) if (pattern.test(q)) return face;
  }
  return null;
}

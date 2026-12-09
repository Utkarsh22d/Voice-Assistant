// BUILT-IN COMMANDS. A few requests don't need the AI at all: "what time is it", "play music" and
// "open <website>". They are recognised right here in the browser, so the answer is instant and costs nothing.
// To teach Vox a new website, just add one line to the list below.

// Websites Vox can open by voice ("open linkedin"). Each row: label, address, then every name that should match.
const SITES = [
  ['YouTube', 'https://youtube.com', 'youtube', 'you tube'],
  ['Google', 'https://google.com', 'google', 'google search'],
  ['Gmail', 'https://mail.google.com', 'gmail', 'google mail', 'mail', 'email', 'my email'],
  ['Google Maps', 'https://maps.google.com', 'google maps', 'maps'],
  ['Google Drive', 'https://drive.google.com', 'google drive', 'drive'],
  ['Google Docs', 'https://docs.google.com', 'google docs', 'docs'],
  ['Google Calendar', 'https://calendar.google.com', 'google calendar', 'calendar'],
  ['Google Meet', 'https://meet.google.com', 'google meet', 'meet'],
  ['LinkedIn', 'https://linkedin.com', 'linkedin', 'linked in'],
  ['Instagram', 'https://instagram.com', 'instagram', 'insta'],
  ['Facebook', 'https://facebook.com', 'facebook'],
  ['X', 'https://x.com', 'x', 'twitter'],
  ['WhatsApp', 'https://web.whatsapp.com', 'whatsapp', 'whats app'],
  ['Telegram', 'https://web.telegram.org', 'telegram'],
  ['Snapchat', 'https://snapchat.com', 'snapchat'],
  ['Pinterest', 'https://pinterest.com', 'pinterest'],
  ['Reddit', 'https://reddit.com', 'reddit'],
  ['Netflix', 'https://netflix.com', 'netflix'],
  ['Prime Video', 'https://primevideo.com', 'prime video', 'amazon prime', 'prime'],
  ['JioHotstar', 'https://hotstar.com', 'hotstar', 'jio hotstar', 'jiohotstar', 'disney hotstar'],
  ['Spotify', 'https://open.spotify.com', 'spotify'],
  ['Twitch', 'https://twitch.tv', 'twitch'],
  ['Amazon', 'https://amazon.in', 'amazon'],
  ['Flipkart', 'https://flipkart.com', 'flipkart'],
  ['Swiggy', 'https://swiggy.com', 'swiggy'],
  ['Zomato', 'https://zomato.com', 'zomato'],
  ['IRCTC', 'https://irctc.co.in', 'irctc', 'train tickets'],
  ['Paytm', 'https://paytm.com', 'paytm'],
  ['Naukri', 'https://naukri.com', 'naukri'],
  ['Indeed', 'https://in.indeed.com', 'indeed'],
  ['GitHub', 'https://github.com', 'github', 'git hub'],
  ['LeetCode', 'https://leetcode.com', 'leetcode', 'leet code'],
  ['Stack Overflow', 'https://stackoverflow.com', 'stack overflow', 'stackoverflow'],
  ['ChatGPT', 'https://chatgpt.com', 'chatgpt', 'chat gpt'],
  ['Claude', 'https://claude.ai', 'claude'],
  ['Notion', 'https://notion.so', 'notion'],
  ['Canva', 'https://canva.com', 'canva'],
  ['Zoom', 'https://zoom.us', 'zoom'],
  ['Microsoft Teams', 'https://teams.microsoft.com', 'teams', 'microsoft teams'],
  ['Outlook', 'https://outlook.live.com', 'outlook'],
  ['Medium', 'https://medium.com', 'medium'],
];

// Prepared patterns, one per name: the name, optionally followed by "website", "app", ..., optionally followed by "and <anything>".
const MATCHERS = SITES.flatMap(([label, url, ...names]) =>
  names.map(name => ({
    label,
    url,
    pattern: new RegExp(`^${name}(\\s+(website|site|app|page|please))*(\\s+(and|then)\\s+.*)?$`),
  })),
);

// Different ways of asking for the time.
const TIME_QUESTIONS = ['time', 'what time is it', 'whats the time', 'what is the time', 'tell me the time'];
// Polite openers that are ignored, so "hey Vox, could you please open youtube" works like "open youtube".
const POLITE_PREFIX = /^((hey|ok|okay)\s+)?(vox\s+)?((can|could|would|will) you\s+)?(please\s+)?/;
// The words that mean "go to a website".
const OPEN_VERB = /^(open|go to|launch|visit|take me to)\s+/;

// Builds the answer object in the same shape the server uses, so the page treats both alike.
const reply = (text, open) => ({ route: 'command', reply: text, ...(open && { open }) });

/** Returns a ready answer (and maybe a website to open) for built-in requests, or null to ask the server. */
export function localCommand(text) {
  // Tidy the sentence: lower-case, no punctuation, no polite opener.
  const q = text
    .toLowerCase()
    .replace(/[?.!,]/g, '')
    .trim()
    .replace(POLITE_PREFIX, '');
  if (TIME_QUESTIONS.includes(q))
    return reply('It is ' + new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) + '.');
  if (q === 'play music') return reply('Opening Spotify.', 'https://open.spotify.com');
  if (!OPEN_VERB.test(q)) return null;

  // What comes after "open", without a leading "the" or "my" ("open my gmail" -> "gmail").
  const target = q.replace(OPEN_VERB, '').replace(/^(the|my)\s+/, '');
  const site = MATCHERS.find(m => m.pattern.test(target));
  return site ? reply(`Opening ${site.label}.`, site.url) : null;
}

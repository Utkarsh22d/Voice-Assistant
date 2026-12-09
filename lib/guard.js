// THE BOUNCER. Everyone who asks Vox a question uses up the owner's free AI allowance, so this file checks
// each request before any AI call is made:
//   - It must be a POST request.
//   - It must come from Vox's own website (not from someone else's script).
//   - The visitor must not have asked too many times: at most 20 per minute and 150 per day.
//
// To count visitors, a small online notepad (Redis, free through Vercel's Storage add-ons) is used, so every copy of the
// server shares the same tally. If that notepad is not set up, each copy keeps its own tally in memory, which is weaker.

// Where the shared notepad lives (the names differ depending on how it was added in Vercel).
const REDIS_URL = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
const REDIS_TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
// Some Vercel Redis add-ons only give an ordinary connection address (redis://...) instead of the web address above.
const REDIS_TCP_URL = process.env.REDIS_URL;
const PER_MINUTE = 20,
  PER_DAY = 150; // the limits for one visitor

// Fallback tally kept in the server's own memory: visitor+time-window -> { how many, when it expires }.
const memory = new Map();
function countInMemory(key, ttlSeconds) {
  const now = Date.now(),
    entry = memory.get(key);
  if (!entry || entry.expires < now) {
    memory.set(key, { n: 1, expires: now + ttlSeconds * 1000 });
    if (memory.size > 5000) for (const [k, v] of memory) if (v.expires < now) memory.delete(k);
    return 1;
  }
  return ++entry.n;
}

// The connection to the notepad is opened once and reused by later requests handled by the same server copy.
let tcpClient = null;
function tcpRedis() {
  tcpClient ||= import('redis')
    .then(async ({ createClient }) => {
      const client = createClient({ url: REDIS_TCP_URL, socket: { connectTimeout: 1500, reconnectStrategy: false } });
      client.on('error', () => {}); // errors are handled where the connection is used
      await client.connect();
      return client;
    })
    .catch(e => {
      tcpClient = null; // try again on the next request
      throw e;
    });
  return tcpClient;
}

/**
 * Adds one to this visitor's tally and returns { minute, day }: how many requests they have made this minute and today.
 * The visitor is identified by their internet address (IP). Each tally has its own expiry, so old ones vanish by themselves.
 */
async function count(ip) {
  const now = Date.now();
  const minuteKey = `rl:m:${ip}:${Math.floor(now / 60000)}`,
    dayKey = `rl:d:${ip}:${Math.floor(now / 86400000)}`;
  if (REDIS_URL && REDIS_TOKEN) {
    try {
      const response = await fetch(`${REDIS_URL}/pipeline`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${REDIS_TOKEN}`, 'Content-Type': 'application/json' },
        body: JSON.stringify([
          ['INCR', minuteKey],
          ['EXPIRE', minuteKey, 90],
          ['INCR', dayKey],
          ['EXPIRE', dayKey, 90000],
        ]),
        signal: AbortSignal.timeout(1500),
      });
      if (response.ok) {
        const out = await response.json();
        return { minute: out[0].result, day: out[2].result };
      }
    } catch (e) {
      console.error('redis limiter failed, using memory:', e.message);
    }
  }
  if (REDIS_TCP_URL) {
    try {
      const client = await tcpRedis();
      const out = await client.multi().incr(minuteKey).expire(minuteKey, 90).incr(dayKey).expire(dayKey, 90000).exec();
      return { minute: Number(out[0]), day: Number(out[2]) };
    } catch (e) {
      tcpClient = null;
      console.error('redis limiter failed, using memory:', e.message);
    }
  }
  return { minute: countInMemory(minuteKey, 90), day: countInMemory(dayKey, 90000) };
}

// True when the request was sent by a page on this same website.
// Scripts can fake this, so it only stops casual misuse; the per-visitor limits do the real protecting.
function fromOwnSite(req) {
  const host = String(req.headers.host || '').toLowerCase();
  try {
    return !!host && new URL(req.headers.origin || req.headers.referer || '').host.toLowerCase() === host;
  } catch {
    return false;
  }
}

/** The bouncer's verdict: null means "come in"; otherwise { status, error } is the refusal to send back. */
export async function guard(req) {
  if (req.method !== 'POST') return { status: 405, error: 'POST only' };
  if (!fromOwnSite(req)) return { status: 403, error: 'Please use Vox from its website.' };
  const ip =
    String(req.headers['x-vercel-forwarded-for'] || req.headers['x-forwarded-for'] || '')
      .split(',')[0]
      .trim() || 'x';
  const { minute, day } = await count(ip);
  if (minute > PER_MINUTE) return { status: 429, error: 'Too many requests. Wait a minute and try again.' };
  if (day > PER_DAY) return { status: 429, error: 'Daily limit reached for this visitor. Please come back tomorrow.' };
  return null;
}

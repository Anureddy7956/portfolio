// Like / dislike counts for blog posts.
// Storage: Upstash Redis (connect it to this project from the Vercel dashboard:
// Storage -> Upstash for Redis). Vercel then sets the env vars read below.
const crypto = require('crypto');

const POSTS = new Set(['can-ai-read-your-lips']); // add new post slugs here
const URL_ = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;

async function redis(commands) {
  const r = await fetch(`${URL_}/pipeline`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(commands),
  });
  if (!r.ok) throw new Error('redis ' + r.status);
  return (await r.json()).map(x => x.result);
}

async function counts(post) {
  const [l, d] = await redis([['GET', `likes:${post}`], ['GET', `dislikes:${post}`]]);
  return { likes: Math.max(0, +l || 0), dislikes: Math.max(0, +d || 0) };
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!URL_ || !TOKEN) return res.status(503).json({ error: 'storage not connected' });

  const post = (req.query.post || (req.body && req.body.post) || '').toString();
  if (!POSTS.has(post)) return res.status(400).json({ error: 'unknown post' });

  // One vote per visitor per post. The IP is hashed, never stored as-is.
  const ip = (req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'unknown';
  const voter = crypto.createHash('sha256').update(ip + ':' + post + ':' + (process.env.VOTE_SALT || 'blog')).digest('hex').slice(0, 32);
  const voteKey = `vote:${post}:${voter}`;

  try {
    if (req.method === 'GET') {
      const [mine] = await redis([['GET', voteKey]]);
      return res.json({ ...(await counts(post)), mine: mine || 'none' });
    }
    if (req.method === 'POST') {
      const vote = req.body && req.body.vote;
      if (!['like', 'dislike', 'none'].includes(vote)) return res.status(400).json({ error: 'bad vote' });
      const [prev] = await redis([['GET', voteKey]]);
      const cmds = [];
      if (prev && prev !== vote) cmds.push(['DECR', `${prev}s:${post}`]);
      if (vote !== 'none' && prev !== vote) cmds.push(['INCR', `${vote}s:${post}`]);
      cmds.push(vote === 'none' ? ['DEL', voteKey] : ['SET', voteKey, vote]);
      await redis(cmds);
      return res.json({ ...(await counts(post)), mine: vote });
    }
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'method not allowed' });
  } catch (e) {
    return res.status(500).json({ error: 'storage error' });
  }
};

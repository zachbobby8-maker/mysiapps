// Shared helpers for the SI Player hosted service (not a route: Vercel skips files starting with "_").
// Storage: an Upstash Redis database (free tier). Connect it in Vercel > Storage > Upstash
// and Vercel adds KV_REST_API_URL and KV_REST_API_TOKEN for you.
const crypto = require('crypto');

function kvConfig() {
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || '';
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || '';
  return url && token ? { url: url.replace(/\/$/, ''), token } : null;
}

async function kv(...command) {
  const cfg = kvConfig();
  if (!cfg) throw Object.assign(new Error('nocloud'), { status: 503 });
  const r = await fetch(cfg.url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${cfg.token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(command.map((x) => (typeof x === 'number' ? String(x) : x))),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok || data.error) throw Object.assign(new Error('kv'), { status: 502 });
  return data.result;
}

async function getJSON(key) {
  const raw = await kv('GET', key);
  if (!raw) return null;
  try { return JSON.parse(raw); } catch { return null; }
}

async function setJSON(key, value, ttlSeconds) {
  const args = ['SET', key, JSON.stringify(value)];
  if (ttlSeconds) args.push('EX', Math.max(60, Math.round(ttlSeconds)));
  return kv(...args);
}

function body(req) {
  let b = req.body;
  if (typeof b === 'string') { try { b = JSON.parse(b); } catch { b = null; } }
  return b && typeof b === 'object' ? b : {};
}

function ipOf(req) {
  return String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'anon').split(',')[0].trim();
}

// Returns true when this caller is still under `max` calls in the last hour for `bucket`.
async function allow(req, bucket, max) {
  const key = `bm:rl:${bucket}:${ipOf(req)}:${Math.floor(Date.now() / 3600000)}`;
  const n = await kv('INCR', key);
  if (Number(n) === 1) await kv('EXPIRE', key, 3700);
  return Number(n) <= max;
}

function code() {
  const alph = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(8);
  let s = '';
  for (const b of bytes) s += alph[b % alph.length];
  return `BM-${s.slice(0, 4)}-${s.slice(4)}`;
}

function normCode(input) {
  let c = String(input || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (c.startsWith('BM') && c.length === 10) c = c.slice(2);
  return c.length === 8 ? `BM-${c.slice(0, 4)}-${c.slice(4)}` : null;
}

// Sends an email with Resend when RESEND_API_KEY is set. Returns true when sent.
async function sendEmail(to, subject, text) {
  const key = process.env.RESEND_API_KEY;
  if (!key || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(to || ''))) return false;
  const from = process.env.PLAYER_MAIL_FROM || 'BraidMesh SI Player <onboarding@resend.dev>';
  try {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from, to: [to], subject: String(subject).slice(0, 150), text: String(text).slice(0, 4000) }),
    });
    return r.ok;
  } catch { return false; }
}

// Sends a phone push through ntfy (free app for iPhone and Android). Returns true when sent.
async function sendPush(topic, title, message, priority = 'default') {
  if (!/^[A-Za-z0-9_-]{6,64}$/.test(String(topic || ''))) return false;
  const server = (process.env.NTFY_SERVER || 'https://ntfy.sh').replace(/\/$/, '');
  try {
    const r = await fetch(`${server}/${topic}`, {
      method: 'POST',
      headers: { Title: encodeURIComponent(String(title).slice(0, 120)).replace(/%20/g, ' '), Priority: priority, Tags: 'satellite' },
      body: String(message).slice(0, 1000),
    });
    return r.ok;
  } catch { return false; }
}

function fail(res, err) {
  const status = err && err.status ? err.status : 500;
  res.status(status).json({ error: err && err.message ? err.message : 'server' });
}

module.exports = { kv, kvConfig, getJSON, setJSON, body, allow, code, normCode, sendEmail, sendPush, fail };

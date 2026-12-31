// Public: stores passphrase-locked Braid ID backups. The server never sees the passphrase —
// only a hash of (id + passphrase) used as a lookup, and the already-encrypted blob.
//   POST { id, lookup, blob } -> save (only the first lookup for an id may write)
//   GET  ?id=BID-XXXX-XXXX&lookup=... -> { blob }
// SI Player (mysiplayer.com) keeps its own copy beside the backup, under the same ID:
//   GET  ?id&lookup&slot=player&since=TIME -> { slot, at, blob } (blob is null when nothing newer)
//   POST { id, lookup, slot: 'player', base: TIME, blob } -> 409 'changed' if another device saved first
//   POST { id, lookup, action: 'delete' } -> removes the ID and both copies
const crypto = require('crypto');
const { kv, getJSON, setJSON, body, allow, fail } = require('./_kv');

const MAX_BYTES = 900 * 1024;
const KEEP = 2 * 365 * 86400;
const ID_RX = /^BID-[A-Z0-9]{4}-[A-Z0-9]{4}$/;
const HEX_RX = /^[a-f0-9]{64}$/;
const APP_SITES = ['https://mysiplayer.com', 'https://www.mysiplayer.com'];
const hash = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Vary', 'Origin');
  const origin = String(req.headers.origin || '');
  if (APP_SITES.includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    res.setHeader('Access-Control-Max-Age', '86400');
  }
  if (req.method === 'OPTIONS') return res.status(204).end();
  try {
    const b = req.method === 'POST' ? body(req) : req.query;
    const player = b.slot === 'player';
    // Signed-in players save every few minutes, so they get their own, larger allowance.
    if (!(await allow(req, player ? 'braid-player' : 'braid-id', player ? 300 : 60))) return res.status(429).json({ error: 'slow' });
    if (req.method !== 'GET' && req.method !== 'POST') return res.status(405).json({ error: 'method' });

    const id = String(b.id || '').toUpperCase();
    const lookup = String(b.lookup || '');
    if (!ID_RX.test(id) || !HEX_RX.test(lookup)) return res.status(400).json({ error: 'bad' });
    const key = `bm:bid:${id}`;
    const playerKey = `${key}:player`;
    const rec = await getJSON(key);
    const owner = !!rec && rec.check === hash(lookup);

    if (req.method === 'GET') {
      if (!owner) return res.status(404).json({ error: 'none' });
      if (!player) return res.status(200).json({ blob: rec.blob, at: rec.at });
      const saved = await getJSON(playerKey);
      const at = saved ? saved.at : 0;
      return res.status(200).json({ slot: 'player', at, blob: saved && at !== Number(b.since) ? saved.blob : null });
    }

    if (b.action === 'delete') {
      if (!owner) return res.status(404).json({ error: 'none' });
      await kv('DEL', key, playerKey);
      return res.status(200).json({ ok: true });
    }

    const blob = b.blob;
    const format = player ? 'braidmesh.si-player-sync' : 'braidmesh.braid-id-backup';
    if (!blob || blob.format !== format) return res.status(400).json({ error: 'bad' });
    const next = player ? { blob, at: Date.now() } : { check: hash(lookup), blob, at: Date.now() };
    if (JSON.stringify(next).length > MAX_BYTES) return res.status(413).json({ error: 'big' });

    if (player) {
      if (!owner) return res.status(404).json({ error: 'none' });
      const saved = await getJSON(playerKey);
      if (saved && saved.at !== Number(b.base)) return res.status(409).json({ error: 'changed' });
      await setJSON(playerKey, next, KEEP);
      await kv('EXPIRE', key, String(KEEP));
      return res.status(200).json({ ok: true, at: next.at });
    }

    if (rec && !owner) return res.status(409).json({ error: 'taken' });
    await setJSON(key, next, KEEP);
    return res.status(200).json({ ok: true, at: next.at });
  } catch (err) { return fail(res, err); }
};

// Braid ID: optional sign-in that keeps the same apps and readings on every device.
// Everything is locked with the passphrase on this device before it is sent, in the same way as
// Braid ID on the BraidMesh site, so one ID works in both places. The passphrase is never saved.
import { t } from './words.js';
import { forgetApp, restoreFeed } from '../player_runtime.js?v=5';

const $ = (id) => document.getElementById(id);
const BACKUP = 'braidmesh.braid-id-backup';
const SYNC = 'braidmesh.si-player-sync';
const EVERY = 5 * 60000;
const ERRORS = ['none', 'slow', 'big', 'offline', 'private'];
let ctx = null;
let session = null; // { id, name, lookup, base, at, sig, savedAt }
let busy = null;
let soon = 0;
let draftId = '';
let stateKey = '';

/* ---------- What changed, and when ---------- */
export const keyOf = (a) => (a.storeId ? `s:${a.storeId}` : a.sourceId ? `c:${a.sourceId}` : `i:${a.id}`);
const stampOf = (a) => a.editedAt || a.installedAt || 0;
const feedAt = (a) => Number(a.lastFeed?.at) || 0;
const rank = (a) => ({ sample: 0, trial: 1 }[a.licence] ?? 2);
const settingsOf = (a) => JSON.stringify([
  a.name, a.tone, a.alerts?.on, a.alerts?.level, a.pkg?.rules, a.version, a.source, a.feedUrl || '', a.licence,
  a.trialEndsAt || 0, !!a.lapsed, !!a.phone, a.session || '', a.sourceId || '',
]);
const byKey = (o) => Object.entries(o || {}).sort(([a], [b]) => (a < b ? -1 : 1));
const seen = new Map();
let lastShape = '';

function shapeOf(lib) {
  return JSON.stringify([
    lib.apps.filter((a) => a.licence !== 'sample').map((a) => [keyOf(a), settingsOf(a)]).sort(), byKey(lib.removed), byKey(lib.trials),
    lib.clearedAt || 0, lib.requests.filter((r) => r.status !== 'queued').map((r) => [r.localId || r.id, r.status, r.repliedAt || 0]).sort(),
  ]);
}
const sigOf = (lib) => JSON.stringify([
  shapeOf(lib), lib.apps.filter((a) => a.licence !== 'sample').map((a) => [keyOf(a), feedAt(a)]).sort(),
  lib.inbox.filter((m) => !m.sample).map((m) => [m.id, !!m.read]).sort(),
]);

export function primeChanges(lib) {
  seen.clear();
  lib.apps.forEach((a) => seen.set(a.id, settingsOf(a)));
  lastShape = shapeOf(lib);
}

// Called on every save. Dates the apps whose settings changed, so the newest choice wins between devices.
export function stampChanges(lib) {
  lib.apps.forEach((a) => {
    const now = settingsOf(a);
    if (seen.get(a.id) === now) return;
    if (seen.has(a.id) || !a.editedAt) a.editedAt = Date.now();
    seen.set(a.id, now);
  });
  const shape = shapeOf(lib);
  if (shape === lastShape) return;
  lastShape = shape;
  if (session) { clearTimeout(soon); soon = setTimeout(sync, 4000); }
}

/* ---------- Locking ---------- */
const b64 = (buf) => { let s = ''; new Uint8Array(buf).forEach((n) => { s += String.fromCharCode(n); }); return btoa(s); };
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const bytes = (s) => new TextEncoder().encode(s);
const lookupFor = async (id, pass) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes(`${id}:${pass}:braidmesh`))), (n) => n.toString(16).padStart(2, '0')).join('');
const baseFor = (pass) => crypto.subtle.importKey('raw', bytes(pass), 'PBKDF2', false, ['deriveKey']);
const keyFrom = (base, salt) => crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 150000, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);

async function lock(obj, base, format) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await keyFrom(base, salt), bytes(JSON.stringify(obj)));
  return { format, v: 1, salt: b64(salt), iv: b64(iv), data: b64(data) };
}
async function unlock(blob, base) {
  const data = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(blob.iv) }, await keyFrom(base, unb64(blob.salt)), unb64(blob.data));
  return JSON.parse(new TextDecoder().decode(data));
}

/* ---------- Staying signed in (the key can be used here but not read back) ---------- */
function vault(mode, value) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('siplayer', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('kv');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction('kv', mode === 'get' ? 'readonly' : 'readwrite');
      const box = tx.objectStore('kv');
      const req = mode === 'get' ? box.get('session') : mode === 'put' ? box.put(value, 'session') : box.delete('session');
      tx.oncomplete = () => { db.close(); resolve(req.result); };
      tx.onerror = () => { db.close(); reject(tx.error); };
      tx.onabort = () => { db.close(); reject(tx.error); };
    };
  });
}
const remember = () => vault('put', session).catch(() => {}); // private windows: signed in until closed

/* ---------- Talking to BraidMesh ---------- */
async function api({ query, body }) {
  if (navigator.onLine === false) throw new Error('offline');
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 20000);
  try {
    const r = await fetch(`${globalThis.SI_PLAYER_API || ''}api/braid-id${query ? `?${new URLSearchParams(query)}` : ''}`, {
      method: body ? 'POST' : 'GET', signal: ctrl.signal, cache: 'no-store',
      headers: body ? { 'Content-Type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined,
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(data.error || 'fail');
    return data;
  } finally { clearTimeout(timer); }
}
async function getSaved(id, lookup, since = 0) {
  const r = await api({ query: { id, lookup, slot: 'player', since } });
  if (r.slot !== 'player') throw new Error('fail'); // the BraidMesh site hasn't been updated yet
  return r;
}

/* ---------- Joining two copies ---------- */
// Nothing is dropped unless someone removed it. Newer settings and newer readings win; paid beats trial.
async function join(saved, first) {
  const lib = ctx.getLib();
  const from = ctx.tidy(saved || {});
  Object.entries(from.removed).forEach(([k, at]) => { lib.removed[k] = Math.max(lib.removed[k] || 0, Number(at) || 0); });
  Object.entries(from.trials).forEach(([k, at]) => { lib.trials[k] = Math.min(lib.trials[k] || Infinity, Number(at) || Infinity); });
  const gone = (a) => (lib.removed[keyOf(a)] || 0) > stampOf(a);

  if (first && from.apps.length) lib.apps = lib.apps.filter((a) => a.licence !== 'sample');
  for (const a of lib.apps.filter((x) => x.licence !== 'sample' && gone(x))) {
    await ctx.resetReadings(a);
    lib.apps = lib.apps.filter((x) => x !== a);
  }
  const used = new Set();
  for (const r of from.apps) {
    if (gone(r)) continue;
    const mine = lib.apps.find((a) => !used.has(a) && (a.id === r.id || keyOf(a) === keyOf(r)));
    if (!mine) { lib.apps.push(r); used.add(r); restoreFeed(r.id, r.lastFeed); continue; }
    used.add(mine);
    const take = rank(r) > rank(mine) || (rank(r) === rank(mine) && stampOf(r) > stampOf(mine));
    const rebuilt = take && (r.version !== mine.version || r.sourceId !== mine.sourceId);
    const feed = rebuilt || feedAt(r) > feedAt(mine) ? r.lastFeed : mine.lastFeed;
    if (take) Object.assign(mine, r, { id: mine.id, lastFeed: mine.lastFeed, lastState: mine.lastState, update: null, phone: !!r.phone, lapsed: !!r.lapsed, session: r.session || '' });
    if (mine.source !== 'live') { if (take) { await ctx.resetReadings(mine); mine.lastFeed = null; } } else if (feed !== mine.lastFeed) {
      mine.lastFeed = feed || null;
      forgetApp(mine.id);
      restoreFeed(mine.id, mine.lastFeed);
    } else if (take && feed) restoreFeed(mine.id, feed);
  }

  lib.clearedAt = Math.max(lib.clearedAt, from.clearedAt);
  const mail = new Map();
  [...from.inbox, ...lib.inbox].forEach((m) => mail.set(m.id, { ...m, read: !!(m.read || mail.get(m.id)?.read) }));
  lib.inbox = [...mail.values()].filter((m) => m.at > lib.clearedAt).sort((a, b) => b.at - a.at).slice(0, 80);

  // Only the device that sent a request can ask for its reply, so copies from elsewhere are marked "away".
  from.requests.forEach((r) => {
    const mine = lib.requests.find((x) => (r.localId ? x.localId === r.localId : x.id === r.id));
    if (!mine) lib.requests.push({ ...r, away: true });
    else if (mine.away && (r.repliedAt || 0) >= (mine.repliedAt || 0)) Object.assign(mine, r, { away: true });
  });
  lib.requests = lib.requests.sort((a, b) => b.at - a.at).slice(0, 30);
  if (!lib.contact?.contact) lib.contact = from.contact;
}

function packUp(lib) {
  return {
    apps: lib.apps.filter((a) => a.licence !== 'sample').map((a) => ({ ...a, update: null })),
    inbox: lib.inbox.filter((m) => !m.sample), requests: lib.requests.filter((r) => r.status !== 'queued').map(({ away, ...r }) => r),
    trials: lib.trials, contact: lib.contact, removed: lib.removed, clearedAt: lib.clearedAt,
  };
}

async function absorb(blob, base, first) {
  const got = await unlock(blob, base);
  stampChanges(ctx.getLib());
  await join(got.lib, first);
  primeChanges(ctx.getLib());
  await ctx.writeNow();
  ctx.settle();
  return got;
}

/* ---------- Keeping devices the same ---------- */
async function syncNow() {
  const s = session;
  setState('saving');
  try {
    for (let turn = 0; turn < 3; turn += 1) {
      const saved = await getSaved(s.id, s.lookup, s.at || 0);
      if (session !== s) return;
      if (saved.blob) { await absorb(saved.blob, s.base, false); s.at = saved.at; }
      const lib = ctx.getLib();
      const sig = sigOf(lib);
      if (sig === s.sig && s.at) break;
      const blob = await lock({ id: s.id, name: s.name, lib: packUp(lib) }, s.base, SYNC);
      if (session !== s) return;
      try {
        s.at = (await api({ body: { id: s.id, lookup: s.lookup, slot: 'player', base: s.at || 0, blob, meta: { name: s.name, source: 'SI Player' } } })).at;
        s.sig = sig;
        break;
      } catch (err) { if (err.message !== 'changed' || turn === 2) throw err; } // another device saved first: join and retry
    }
    s.savedAt = Date.now();
    await remember();
    setState('saved');
  } catch (err) {
    if (session === s) setState(navigator.onLine === false ? 'offline' : err.message === 'big' ? 'big' : 'fail');
  }
}
function sync() {
  if (!session) return Promise.resolve();
  if (navigator.onLine === false) { setState('offline'); return Promise.resolve(); }
  if (!busy) busy = syncNow().finally(() => { busy = null; });
  return busy;
}

/* ---------- Screens ---------- */
function setState(key) { stateKey = key; paint(); }
function paint() {
  const on = !!session;
  $('acctBtn').hidden = false;
  $('acctBtn').textContent = on ? session.name || t('msp.acct.you') : t('msp.acct.signIn');
  $('acctBand').hidden = on;
  $('acctOut').hidden = on;
  $('acctIn').hidden = !on;
  if (!on) return;
  $('acctName').textContent = session.name || t('msp.acct.you');
  $('acctId').textContent = session.id;
  $('acctState').textContent = t(`msp.acct.state.${stateKey || 'saved'}`, { time: session.savedAt ? new Date(session.savedAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : t('msp.app.never') });
}

function newId() {
  const letters = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const s = Array.from(crypto.getRandomValues(new Uint8Array(8)), (n) => letters[n % letters.length]).join('');
  return `BID-${s.slice(0, 4)}-${s.slice(4)}`;
}
function cleanId(value) {
  let c = String(value || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (c.length === 11 && c.startsWith('BID')) c = c.slice(3);
  return c.length === 8 ? `BID-${c.slice(0, 4)}-${c.slice(4)}` : '';
}

function openAccount(part = 'in') {
  ['in', 'new', 'done'].forEach((p) => { $(`acct-${p}`).hidden = p !== part; });
  $('acctDialog').setAttribute('aria-labelledby', `acctHead-${part}`);
  ['inPass', 'newPass', 'newPass2'].forEach((id) => { $(id).value = ''; });
  $('inMsg').textContent = '';
  $('newMsg').textContent = '';
  if (part === 'new') { draftId ||= newId(); $('newId').value = draftId; }
  if (part === 'done') $('doneId').textContent = session.id;
  if (!$('acctDialog').open) $('acctDialog').showModal();
  if (part !== 'done') $(part === 'in' ? 'inId' : 'newName').focus();
}
const problem = (err) => t(`msp.acct.err.${ERRORS.includes(err?.message) ? err.message : 'fail'}`);

async function run(button, note, words, job) {
  button.disabled = true;
  note.textContent = t(words);
  try {
    if (!crypto?.subtle) throw new Error('private');
    await job();
  } catch (err) { console.warn('Braid ID', err); note.textContent = problem(err); }
  button.disabled = false;
}

function signIn(event) {
  event.preventDefault();
  const id = cleanId($('inId').value);
  const pass = $('inPass').value;
  if (!id) { $('inMsg').textContent = t('msp.acct.err.id'); $('inId').focus(); return; }
  if (pass.length < 8) { $('inMsg').textContent = t('msp.acct.err.short'); $('inPass').focus(); return; }
  run($('inSend'), $('inMsg'), 'msp.acct.checking', async () => {
    const lookup = await lookupFor(id, pass);
    const base = await baseFor(pass);
    const saved = await getSaved(id, lookup);
    let name = '';
    if (saved.blob) name = (await absorb(saved.blob, base, true)).name;
    else {
      // First time here with an ID made on BraidMesh: bring over its name and any apps from the older player.
      const old = await unlock((await api({ query: { id, lookup } })).blob, base);
      name = old.bid?.name;
      let apps = {};
      try { apps = JSON.parse(old.data?.['player.library.v1'] || '{}'); } catch { /* no older apps */ }
      stampChanges(ctx.getLib());
      await join(apps, true);
      primeChanges(ctx.getLib());
      await ctx.writeNow();
    }
    session = { id, name: String(name || '').slice(0, 60), lookup, base, at: saved.at || 0, sig: '', savedAt: 0 };
    await remember();
    $('acctDialog').close();
    ctx.show('shelf');
    ctx.toast(t('msp.acct.welcome', { name: session.name || t('msp.acct.you') }));
    sync();
  });
}

function create(event) {
  event.preventDefault();
  const name = $('newName').value.trim().slice(0, 60);
  const pass = $('newPass').value;
  if (!name) { $('newMsg').textContent = t('msp.acct.err.name'); $('newName').focus(); return; }
  if (pass.length < 8) { $('newMsg').textContent = t('msp.acct.err.short'); $('newPass').focus(); return; }
  if (pass !== $('newPass2').value) { $('newMsg').textContent = t('msp.acct.err.match'); $('newPass2').focus(); return; }
  run($('newSend'), $('newMsg'), 'msp.acct.creating', async () => {
    const id = draftId;
    const lookup = await lookupFor(id, pass);
    const base = await baseFor(pass);
    const blob = await lock({ bid: { id, name, created: Date.now(), devices: [] }, data: {}, at: Date.now() }, base, BACKUP);
    try { await api({ body: { id, lookup, blob, meta: { name, createdAt: Date.now(), source: 'SI Player' } } }); } catch (err) { if (err.message === 'taken') { draftId = newId(); $('newId').value = draftId; } throw err; }
    session = { id, name, lookup, base, at: 0, sig: '', savedAt: 0 };
    draftId = '';
    await remember();
    openAccount('done');
    sync();
  });
}

async function copyId() {
  try { await navigator.clipboard.writeText(session.id); ctx.toast(t('msp.acct.copied')); } catch { window.prompt(t('msp.acct.id'), session.id); }
}

async function leave() {
  clearTimeout(soon);
  session = null;
  stateKey = '';
  try { await vault('delete'); } catch { /* nothing was saved */ }
  ctx.getLib().removed = {}; // so removals here never affect a different Braid ID
  primeChanges(ctx.getLib());
  await ctx.writeNow();
  paint();
}

async function signOut() {
  if (!window.confirm(t('msp.acct.outAsk'))) return;
  $('acctOutBtn').disabled = true;
  await sync();
  await leave();
  $('acctOutBtn').disabled = false;
  ctx.toast(t('msp.acct.outDone'));
}

async function deleteId() {
  if (!window.confirm(t('msp.acct.deleteAsk', { id: session.id }))) return;
  $('acctDelete').disabled = true;
  try {
    if (busy) await busy;
    await api({ body: { id: session.id, lookup: session.lookup, action: 'delete' } });
    await leave();
    ctx.toast(t('msp.acct.deleted'));
  } catch { ctx.toast(t('msp.acct.err.fail')); }
  $('acctDelete').disabled = false;
}

export async function initAccount(context) {
  ctx = context;
  $('acctBtn').addEventListener('click', () => (session ? ctx.show('you') : openAccount('in')));
  document.querySelectorAll('[data-acct]').forEach((b) => b.addEventListener('click', () => openAccount(b.dataset.acct)));
  $('acct-in').addEventListener('submit', signIn);
  $('acct-new').addEventListener('submit', create);
  document.querySelectorAll('[data-copy-id]').forEach((b) => b.addEventListener('click', copyId));
  $('acctSync').addEventListener('click', sync);
  $('acctOutBtn').addEventListener('click', signOut);
  $('acctDelete').addEventListener('click', deleteId);
  window.addEventListener('online', sync);
  window.addEventListener('offline', () => { if (session) setState('offline'); });
  document.addEventListener('visibilitychange', () => { if (session && document.visibilityState === 'visible' && Date.now() - (session.savedAt || 0) > 60000) sync(); });
  setInterval(() => { if (!document.hidden) sync(); }, EVERY);
  try { session = (await vault('get')) || null; } catch { session = null; }
  paint();
  await sync();
}

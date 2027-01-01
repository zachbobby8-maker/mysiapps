// The Store: trials, card checkout, requests to the creator, and unlock codes.
// Codes, requests and payments are handled by the BraidMesh site (see config.js).
import { IN_APP_STORE, TRIAL_DAYS } from './config.js';
import { t } from './words.js';
import { cloudStatus, cloudLatest, prices, startCheckout, verifyCheckout, sendRequest, requestReplies } from '../player_cloud.js?v=4';
import { decodePkg, findByCode } from '../player_delivery.js?v=3';
import { simOf } from '../player_runtime.js?v=5';
import { STORE, coverOf, itemOf, nameOf, packageFor } from './catalog.js';
import { createDial, drawDial } from './dial.js';
import { normalizeRoutine } from './routine.js?v=2';

const DAY = 86400000;
const CODE_ERRORS = ['badcode', 'unknowncode', 'expired', 'seats', 'slow', 'badlink'];
const $ = (id) => document.getElementById(id);
let ctx = null;
let status = { cloud: false, pay: false };
let priceList = null;
let itemId = '';   // the app shown in the item sheet
let codeFor = '';  // the store app a code is meant for, if any
let reqFor = '';
let sending = false;

const dateText = (ms) => new Date(ms).toLocaleDateString([], { day: 'numeric', month: 'long' });
const appOf = (storeId) => ctx.getLib().apps.find((a) => a.storeId === storeId);
export const daysLeft = (app) => Math.max(0, Math.ceil((app.trialEndsAt - Date.now()) / DAY));
export const isLocked = (app) => !!app.lapsed || (app.licence === 'trial' && !(app.trialEndsAt > Date.now()));

function make(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
}

/* ---------- List and item sheet ---------- */
export function renderStore() {
  const list = $('storeList');
  if (!list.children.length) {
    list.append(...STORE.map((item) => {
      const li = make('li');
      const b = make('button', 'sleeve');
      b.type = 'button';
      b.dataset.tone = item.tone;
      const dial = createDial();
      drawDial(dial, coverOf(item));
      const text = make('span', 'sleeve-text');
      text.append(make('b', '', nameOf(item.id)), make('span'));
      b.append(dial.svg, text);
      b.addEventListener('click', () => openItem(item.id));
      li.append(b);
      return li;
    }));
  }
  STORE.forEach((item, i) => {
    const app = appOf(item.id);
    const own = app && app.licence !== 'sample';
    list.children[i].querySelector('.sleeve-text span').textContent = own ? t('msp.store.own') : t(`msp.apps.${item.id}.what`);
  });
}

function priceText(id) {
  const p = priceList?.prices?.[id];
  if (!p || !status.pay || IN_APP_STORE) return '';
  let price;
  try { price = new Intl.NumberFormat(undefined, { style: 'currency', currency: priceList.currency || 'USD' }).format(p.cents / 100); } catch { return ''; }
  return t(p.licence === 'monthly' ? 'msp.item.buy' : 'msp.item.buyOnce', { price });
}

function paintItem() {
  const item = itemOf(itemId);
  if (!item) return;
  const app = appOf(itemId);
  const start = ctx.getLib().trials[itemId];
  const paid = !!app && !['sample', 'trial'].includes(app.licence) && !app.lapsed;
  const inTrial = !!app && app.licence === 'trial' && !isLocked(app);
  const canTry = !paid && !inTrial && !app?.lapsed && !start && app?.licence !== 'trial';
  $('itemTry').hidden = !canTry;
  $('itemOpen').hidden = !(paid || inTrial);
  const buy = priceText(itemId);
  $('itemBuy').hidden = paid || !buy;
  $('itemBuy').textContent = buy;
  $('itemRequest').hidden = paid;
  $('itemCode').hidden = paid;
  $('itemPlan').textContent = paid ? t('msp.item.owned') : inTrial ? t('msp.item.trialNow', { date: dateText(app.trialEndsAt) }) : canTry ? t('msp.item.trialText') : app?.lapsed ? t('msp.tag.lapsed') : start + TRIAL_DAYS * DAY > Date.now() ? t('msp.item.trialNow', { date: dateText(start + TRIAL_DAYS * DAY) }) : t('msp.item.trialUsed');
  // Removed during the trial: it can come back for the days that are left.
  if (!app && start && start + TRIAL_DAYS * DAY > Date.now()) $('itemTry').hidden = false;
}

export function openItem(id) {
  const item = itemOf(id);
  if (!item) return;
  itemId = id;
  const dial = createDial();
  drawDial(dial, coverOf(item));
  $('itemArt').dataset.tone = item.tone;
  $('itemArt').replaceChildren(dial.svg);
  $('itemName').textContent = nameOf(id);
  $('itemWhat').textContent = t(`msp.apps.${id}.what`);
  $('itemHow').textContent = t(`msp.item.how.${item.phone ? 'phone' : 'type'}`);
  $('itemMsg').textContent = '';
  $('itemBuy').disabled = false;
  paintItem();
  $('itemDialog').showModal();
}

function installItem(item, meta) {
  const lib = ctx.getLib();
  let app = appOf(item.id);
  if (app) Object.assign(app, meta);
  else { app = ctx.newApp(packageFor(item), { storeId: item.id, tone: item.tone, ...meta }); lib.apps.push(app); }
  ctx.save();
  return app;
}

function startTrial() {
  const item = itemOf(itemId);
  const lib = ctx.getLib();
  lib.trials[item.id] ||= Date.now(); // removing and adding an app again doesn't restart its trial
  const app = installItem(item, { licence: 'trial', trialEndsAt: lib.trials[item.id] + TRIAL_DAYS * DAY });
  $('itemDialog').close();
  ctx.openApp(app.id);
  ctx.toast(t('msp.item.started', { name: app.name, date: dateText(app.trialEndsAt) }));
}

/* ---------- Payments ---------- */
async function buy() {
  $('itemBuy').disabled = true;
  $('itemMsg').textContent = t('msp.item.going');
  try {
    await ctx.writeNow();
    await startCheckout(itemId);
  } catch {
    $('itemMsg').textContent = t('msp.item.payFail');
    $('itemBuy').disabled = false;
  }
}

async function finishPayment(session) {
  try {
    const r = await verifyCheckout(session);
    const item = itemOf(r.item);
    if (!item) throw new Error('item');
    const app = installItem(item, { licence: r.licence || 'monthly', session, lapsed: false, checkedAt: Date.now() });
    await ctx.writeNow();
    ctx.openApp(app.id);
    ctx.toast(t('msp.pay.thanks', { name: app.name }));
    return true;
  } catch (err) {
    ctx.toast(t(`msp.pay.${['used', 'unpaid'].includes(err?.message) ? err.message : 'fail'}`));
    return ['used', 'item'].includes(err?.message); // otherwise keep the link so a reload can try again
  }
}

// About once a day, ask whether a monthly plan is still active. No signal never locks an app.
async function checkPlans() {
  if (navigator.onLine === false) return;
  for (const app of ctx.getLib().apps.filter((a) => a.session && a.licence === 'monthly' && Date.now() - (a.checkedAt || 0) > DAY)) {
    try { await verifyCheckout(app.session); app.lapsed = false; app.checkedAt = Date.now(); } catch (err) {
      // "used" means the plan is active and was bought on another device with the same Braid ID.
      if (err?.message === 'used') { app.checkedAt = Date.now(); ctx.save(); }
      if (err?.message !== 'ended') continue;
      app.checkedAt = Date.now();
      if (!app.lapsed) { app.lapsed = true; ctx.post(t('msp.pay.lapsed', { name: app.name }), { app }); }
    }
    ctx.save();
  }
}

/* ---------- Codes ---------- */
async function addPackage(pkg, meta, storeId = '') {
  if (pkg?.format !== 'braidmesh.si-package') throw new Error('badlink');
  const lib = ctx.getLib();
  const item = itemOf(storeId);
  const licence = meta.licence === 'demo' ? 'trial' : meta.licence || 'oneTime';
  const sourceId = pkg.customer?.id || '';
  const known = lib.apps.find((a) => sourceId && a.sourceId === sourceId);
  const plan = { version: Number(meta.version) || 1, licence, sourceId, lapsed: false, session: '', ...(licence === 'trial' ? { trialEndsAt: known?.trialEndsAt || Date.now() + TRIAL_DAYS * DAY } : {}) };
  const old = known || (item && appOf(item.id));
  if (old) {
    const before = simOf(old).primary;
    if (plan.version < old.version && known) return old; // an older code never downgrades an app
    Object.assign(old, { pkg, update: null }, plan);
    if (pkg.routine) lib.routine = normalizeRoutine(pkg.routine);
    if (meta.name || pkg.customer?.name) old.name = meta.name || pkg.customer.name;
    if (simOf(old).primary !== before) { await ctx.resetReadings(old); Object.assign(old, { source: 'demo', feedUrl: '', lastFeed: null, phone: false }); }
    ctx.save();
    return old;
  }
  const app = ctx.newApp(pkg, { ...plan, ...(item ? { storeId: item.id, tone: item.tone } : {}) });
  if (pkg.routine) lib.routine = normalizeRoutine(pkg.routine);
  if (meta.name) app.name = meta.name;
  if (/^https:\/\//i.test(meta.feedUrl || '')) Object.assign(app, { feedUrl: meta.feedUrl, source: 'live' });
  lib.apps.push(app);
  ctx.save();
  return app;
}

async function redeem(raw, storeId) {
  const entry = await findByCode(raw);
  if (entry.type !== 'invite') return addPackage(entry.pkg, entry, storeId);
  let first = null;
  for (const a of entry.apps || []) { const app = await addPackage(a.pkg, a); first ||= app; }
  if (!first) throw new Error('unknowncode');
  return first;
}
const codeError = (err) => t(`msp.code.${CODE_ERRORS.includes(err?.message) ? err.message : 'fail'}`);

export function openCode(storeId = '', code = '') {
  codeFor = storeId;
  $('codeInput').value = code;
  $('codeMsg').textContent = '';
  document.querySelectorAll('dialog[open]').forEach((d) => d.close());
  $('codeDialog').showModal();
  $('codeInput').focus();
}

async function submitCode(event) {
  event.preventDefault();
  $('codeSend').disabled = true;
  $('codeMsg').textContent = t('msp.code.checking');
  try {
    const app = await redeem($('codeInput').value, codeFor);
    $('codeDialog').close();
    ctx.openApp(app.id);
    ctx.toast(t('msp.code.ok', { name: app.name }));
  } catch (err) { $('codeMsg').textContent = codeError(err); }
  $('codeSend').disabled = false;
}

// Links from Foundry (#claim, #pkg) and from checkout (#paid, #paycancel).
async function readLink() {
  const p = new URLSearchParams(window.location.hash.slice(1));
  let done = true;
  try {
    if (p.get('paid')) done = await finishPayment(p.get('paid'));
    else if (p.get('paycancel')) ctx.toast(t('msp.pay.cancelled'));
    else if (p.get('claim') || p.get('pkg')) {
      const app = p.get('claim') ? await redeem(p.get('claim')) : await addPackage(await decodePkg(p.get('pkg')), { version: p.get('v'), licence: p.get('lic') });
      ctx.openApp(app.id);
      ctx.toast(t('msp.code.ok', { name: app.name }));
    } else return;
  } catch (err) {
    if (p.get('claim')) { openCode('', p.get('claim')); $('codeMsg').textContent = codeError(err); } else ctx.toast(t('msp.code.badlink'));
  }
  if (done) window.history.replaceState(null, '', window.location.pathname + window.location.search);
}

/* ---------- New versions from the creator ---------- */
async function checkUpdates() {
  const apps = ctx.getLib().apps.filter((a) => a.sourceId && !a.sourceId.startsWith('store-'));
  if (!apps.length || !status.cloud) return;
  const latest = await cloudLatest(apps.map((a) => a.sourceId));
  for (const app of apps) {
    const rec = latest[app.sourceId];
    if (!rec || rec.version <= app.version || app.update?.version >= rec.version) continue;
    try { app.update = { version: rec.version, pkg: (await findByCode(rec.code)).pkg }; ctx.save(); } catch { /* needs a fresh code from the creator */ }
  }
}
export function applyUpdate(app) {
  if (!app?.update?.pkg) return;
  const { version, pkg } = app.update;
  Object.assign(app, { version, pkg, update: null });
  ctx.save();
  ctx.toast(t('msp.app.updated', { v: version }));
}

/* ---------- Requests ---------- */
function openRequest(storeId = '') {
  reqFor = storeId;
  const lib = ctx.getLib();
  $('reqFor').textContent = storeId ? t('msp.req.about', { name: nameOf(storeId) }) : t('msp.req.aboutNew');
  $('reqText').value = storeId ? t('msp.req.prefill', { name: nameOf(storeId) }) : '';
  $('reqName').value = lib.contact?.name || '';
  $('reqContact').value = lib.contact?.contact || '';
  $('reqMsg').textContent = '';
  document.querySelectorAll('dialog[open]').forEach((d) => d.close());
  $('reqDialog').showModal();
}

async function deliver(r) {
  try {
    const out = await sendRequest({ kind: 'new', name: r.name, contact: r.contact, message: r.message, app: r.app });
    r.id = out.id;
    r.status = 'sent';
    ctx.save();
    return 'sent';
  } catch (err) { return err?.message === 'slow' ? 'slow' : 'saved'; }
}

async function submitRequest(event) {
  event.preventDefault();
  const message = $('reqText').value.trim();
  const contact = $('reqContact').value.trim();
  const name = $('reqName').value.trim();
  if (message.length < 5) { $('reqMsg').textContent = t('msp.req.needText'); $('reqText').focus(); return; }
  if (!contact) { $('reqMsg').textContent = t('msp.req.needContact'); $('reqContact').focus(); return; }
  const lib = ctx.getLib();
  const r = { localId: `q${Date.now().toString(36)}`, id: '', storeId: reqFor, app: reqFor ? nameOf(reqFor) : '', name, contact, message, at: Date.now(), status: 'queued', reply: '', repliedAt: 0 };
  lib.contact = { name, contact };
  lib.requests = [r, ...lib.requests].slice(0, 30);
  ctx.save();
  sending = true;
  $('reqSend').disabled = true;
  $('reqMsg').textContent = t('msp.req.sending');
  const result = await deliver(r);
  sending = false;
  $('reqSend').disabled = false;
  $('reqDialog').close();
  ctx.show('inbox');
  ctx.toast(t(`msp.req.${result}`));
}

async function syncRequests() {
  if (sending || !status.cloud || navigator.onLine === false) return;
  sending = true;
  const lib = ctx.getLib();
  try {
    for (const r of lib.requests.filter((x) => x.status === 'queued')) if ((await deliver(r)) !== 'sent') break;
    const open = lib.requests.filter((x) => x.id && !x.away && x.status !== 'gone');
    const replies = open.length ? await requestReplies(open.map((x) => x.id)) : {};
    open.forEach((r) => {
      const now = replies[r.id];
      if (!now) return;
      if (now.status === 'gone') r.status = 'gone';
      else if (now.reply && now.repliedAt !== r.repliedAt) {
        Object.assign(r, { reply: now.reply, repliedAt: now.repliedAt, status: 'replied' });
        ctx.post(now.reply, { title: t('msp.req.from') });
      }
    });
    ctx.save();
    ctx.render();
  } catch { /* try again on the next round */ } finally { sending = false; }
}

export function renderRequests() {
  const list = ctx.getLib().requests;
  $('reqBlock').hidden = !list.length;
  $('reqList').replaceChildren(...list.map((r) => {
    const li = make('li');
    li.append(make('b', '', r.app || t('msp.req.aboutNew')), make('p', '', r.message), make('span', 'small', t(`msp.req.state.${['queued', 'replied', 'gone'].includes(r.status) ? r.status : 'sent'}`)));
    if (r.reply) {
      li.append(make('blockquote', '', r.reply));
      const code = r.reply.toUpperCase().match(/BM-[A-Z0-9]{4}-[A-Z0-9]{4}/)?.[0];
      if (code) {
        const b = make('button', 'btn btn-main', t('msp.req.useCode', { code }));
        b.type = 'button';
        b.addEventListener('click', () => openCode(r.storeId || '', code));
        li.append(b);
      }
    }
    return li;
  }));
}

export async function initStore(context) {
  ctx = context;
  $('itemTry').addEventListener('click', startTrial);
  $('itemOpen').addEventListener('click', () => { $('itemDialog').close(); ctx.openApp(appOf(itemId).id); });
  $('itemBuy').addEventListener('click', buy);
  $('itemRequest').addEventListener('click', () => openRequest(itemId));
  $('itemCode').addEventListener('click', () => openCode(itemId));
  $('codeForm').addEventListener('submit', submitCode);
  $('reqForm').addEventListener('submit', submitRequest);
  document.querySelectorAll('[data-code]').forEach((b) => b.addEventListener('click', () => openCode()));
  document.querySelectorAll('[data-request]').forEach((b) => b.addEventListener('click', () => openRequest()));
  window.addEventListener('hashchange', readLink);
  window.addEventListener('online', () => { syncRequests(); checkPlans(); });
  await Promise.resolve(); // let the first screen draw before going online
  status = await cloudStatus();
  if (status.pay) priceList = await prices();
  if ($('itemDialog').open) paintItem();
  await readLink();
  await syncRequests();
  await checkPlans();
  await checkUpdates().catch(() => {});
  setInterval(() => { if (!document.hidden) { syncRequests(); checkPlans(); } }, 5 * 60000);
}


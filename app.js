// SI Player: the shelf of apps, one open app, the inbox and settings.
import './config.js?v=2';
import { loadWords, t } from './words.js?v=6';
import { getRuntimeStorage } from './runtime_storage.js';
import { viewOf, tick, refreshLive, simOf, warnOf, metricName, fmtMetric, fmtHours, insightLine, forgetApp, setFeedListener, snapshotFeed, restoreFeed, addReading, STATE_RANK } from './player_runtime.js?v=5';
import { answer, SUGGESTIONS, suggestion } from './player_ask.js?v=6';
import { askCollective } from './player_extras.js?v=5';
import { downloadJSON } from './player_delivery.js?v=3';
import { startSource } from './si_sources.js';
import { TONES, itemOf, packageFor, turnOf } from './catalog.js';
import { createDial, drawDial, markDial, ageAt } from './dial.js';
import { renderHow } from './how.js';
import { renderBrain } from './player_brain.js?v=3-standalone-home';
import { policyDefaults, downloadPassport, downloadLearningPacket, policySummary, modelLabel } from './model_intelligence.js?v=1';
import { bindModelTools } from './model_tools.js?v=5';
import { bindFeedTools } from './feed_tools.js?v=2';
import { createLearningClient } from './learning_cloud.js?v=2';
import { initStore, isLocked, daysLeft, openCode, openItem, renderStore, renderRequests, applyUpdate } from './store.js?v=2';
import { initAccount, keyOf, primeChanges, stampChanges } from './account.js';
import { initRoutine, normalizeRoutine, render as renderRoutine, tick as tickRoutine } from './routine.js';

const KEY = 'siplayer.library.v1';
const LOOK_KEY = 'siplayer.look';
const $ = (id) => document.getElementById(id);
const storage = getRuntimeStorage();
const uid = (p) => `${p}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
const chats = new Map();
const tiles = new Map();
const phone = { id: null, source: null, timer: 0 };
let lib = { apps: [], inbox: [], requests: [], trials: {}, contact: {}, removed: {}, clearedAt: 0, learningPolicy: policyDefaults() };
let openId = null;
let view = 'today';
let bigDial = null;
let back = 0; // how many readings back the look-back control points
let saveTimer = 0;
let installEvent = null;
let deviceModelCheckedAt = 0;
let modelTools = null;
let feedTools = null;

const learning = createLearningClient({ storage, onStatus: (key) => {
  const messages = { sent: 'msp.devices.sent', private: 'msp.devices.private', offline: 'msp.devices.offline', refreshed: 'msp.devices.refreshed', fail: 'msp.devices.fail' };
  if ($('deviceMsg') && messages[key]) $('deviceMsg').textContent = t(messages[key]);
} });

const appById = (id) => lib.apps.find((a) => a.id === id);
const current = () => appById(openId);

function make(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
}

function toast(text) {
  $('toast').textContent = text;
  $('toast').hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { $('toast').hidden = true; }, 4000);
}

/* ---------- Saving ---------- */
async function writeNow() {
  clearTimeout(saveTimer);
  saveTimer = 0;
  stampChanges(lib);
  if (!(await storage?.setItem(KEY, JSON.stringify(lib)))) toast(t('msp.err.save'));
}
function save() { if (!saveTimer) saveTimer = setTimeout(writeNow, 500); }

function newApp(pkg, meta = {}) {
  return {
    id: uid('a'), storeId: '', sourceId: pkg.customer?.id || '', name: pkg.customer?.name || '', tone: TONES[lib.apps.length % TONES.length],
    units: 'metric', source: 'demo', feedUrl: '', wsSettings: { reconnect: true, reconnectAttempts: 6, reconnectDelayMs: 5000 }, alerts: { on: true, level: 'ADVISE' }, version: 1, licence: 'oneTime',
    pkg, lastState: 'SILENT', installedAt: Date.now(), ...meta,
  };
}

function tidy(data) {
  const apps = (Array.isArray(data?.apps) ? data.apps : []).filter((a) => a?.pkg?.format === 'braidmesh.si-package').map((a) => {
    const app = newApp(a.pkg, a);
    if (!TONES.includes(app.tone)) app.tone = TONES[0];
    if (app.licence === 'demo') { app.licence = 'trial'; app.trialEndsAt ||= Date.now() + 7 * 86400000; }
    app.alerts = { on: true, level: 'ADVISE', ...(a.alerts || {}) };
    app.wsSettings = { reconnect: true, reconnectAttempts: 6, reconnectDelayMs: 5000, ...(a.wsSettings || {}) };
    return app;
  });
  apps.forEach((a, i) => { if (!data.apps[i]?.tone) a.tone = TONES[i % TONES.length]; });
  return {
    apps, inbox: Array.isArray(data?.inbox) ? data.inbox.filter((m) => m?.id && m.text) : [],
    requests: Array.isArray(data?.requests) ? data.requests : [], trials: data?.trials || {}, contact: data?.contact || {},
    removed: { ...(data?.removed || {}) }, clearedAt: Number(data?.clearedAt) || 0, routine: normalizeRoutine(data?.routine),
    learningPolicy: policyDefaults(data?.learningPolicy), setupDismissed: Boolean(data?.setupDismissed),
  };
}

async function load() {
  let raw = null;
  try { raw = await storage?.getItem(KEY); } catch { /* start fresh */ }
  if (raw) {
    try { lib = tidy(JSON.parse(raw)); return; } catch { toast(t('msp.err.load')); }
  }
  // First visit: two samples, so there is something to look at. They never use up a trial.
  lib = tidy({});
  ['water', 'climate'].forEach((id) => {
    const item = itemOf(id);
    lib.apps.push(newApp(packageFor(item), { storeId: id, tone: item.tone, licence: 'sample' }));
  });
  save();
}

/* ---------- Reading an app ---------- */
// Phone sensors send a reading every few seconds, so the engine's hour-based forecast doesn't apply to them.
function look(app) {
  const v = viewOf(app);
  if (!app.phone || v.source !== 'live' || v.waiting) return v;
  const crossed = v.falling ? v.now <= v.warn : v.now >= v.warn;
  return { ...v, eta: crossed ? 0 : null, next: NaN, state: v.state === 'ADVISE' ? (v.maxZ >= 3 ? 'INFORM' : 'SILENT') : v.state };
}

function valueParts(app, v) { return fmtMetric(app, simOf(app).primary, v.now); }
function dialData(app, v) {
  return { series: v.series, turn: app.phone && v.source === 'live' ? 24 : turnOf(simOf(app)), warn: v.warn, falling: v.falling };
}
function tagOf(app, v) {
  if (app.lapsed) return t('msp.tag.lapsed');
  if (isLocked(app)) return t('msp.tag.ended');
  if (app.licence === 'sample') return t('msp.tag.sample');
  if (app.licence === 'trial') { const n = daysLeft(app); return n <= 1 ? t('msp.tag.trialOne') : t('msp.tag.trial', { n }); }
  return v.source === 'demo' ? t('msp.tag.demo') : t('msp.tag.own');
}
const stateWord = (app, v) => t(`msp.state.${isLocked(app) ? 'locked' : v.state}`);

/* ---------- Shelf ---------- */
function makeTile(app) {
  const li = make('li');
  const b = make('button', 'sleeve');
  b.type = 'button';
  const dial = createDial();
  const text = make('span', 'sleeve-text');
  const name = make('b');
  const value = make('strong');
  const state = make('span');
  text.append(name, value, state);
  b.append(dial.svg, text);
  b.addEventListener('click', () => openApp(app.id));
  li.append(b);
  return { li, b, dial, name, value, state };
}

function renderShelf() {
  const list = lib.apps.map((app) => ({ app, v: look(app), locked: isLocked(app) }))
    .sort((a, b) => (a.locked - b.locked) || (STATE_RANK[b.v.state] - STATE_RANK[a.v.state]) || (a.app.installedAt - b.app.installedAt));
  const active = list.filter((x) => !x.locked);
  const first = active[0];
  const key = { WARN: 'needs', ADVISE: 'soon', INFORM: 'odd' }[first?.v.state] || 'quiet';
  $('shelfHead').textContent = list.length ? t(`msp.shelf.${key}`, { name: first?.app.name || '' }) : t('msp.shelf.empty');
  $('shelfSub').textContent = list.length ? t('msp.shelf.sub', { n: active.length, live: active.filter((x) => x.v.source === 'live').length }) : '';
  $('shelfEmpty').hidden = list.length > 0;
  $('askAll').hidden = active.length < 2;
  tiles.forEach((tile, id) => { if (!appById(id)) { tile.li.remove(); tiles.delete(id); } });
  list.forEach(({ app, v, locked }, i) => {
    let tile = tiles.get(app.id);
    if (!tile) { tile = makeTile(app); tiles.set(app.id, tile); }
    tile.b.dataset.tone = app.tone;
    tile.b.classList.toggle('is-locked', locked);
    tile.name.textContent = app.name;
    tile.value.textContent = locked ? '' : valueParts(app, v);
    tile.state.textContent = locked ? tagOf(app, v) : `${stateWord(app, v)} · ${tagOf(app, v)}`;
    drawDial(tile.dial, dialData(app, v));
    // Only move a sleeve when its place changed, so keyboard focus isn't lost.
    if ($('shelf').children[i] !== tile.li) $('shelf').insertBefore(tile.li, $('shelf').children[i] || null);
  });
}

function askAll(question) {
  const apps = lib.apps.filter((a) => !isLocked(a));
  const r = askCollective(apps, question || t('msp.shelf.askPlaceholder'));
  $('allAnswer').hidden = false;
  $('allHead').textContent = r.headline;
  $('allBody').textContent = r.body;
  $('allList').replaceChildren(...r.evidence.map((e) => make('li', '', `${e.app.name}: ${e.line}`)));
}

/* ---------- Views ---------- */
function openTodayApp(action = 'open') {
  const app = lib.apps.find((item) => !isLocked(item)) || lib.apps[0];
  if (!app) { show('store'); return; }
  if (action !== 'open' && app.licence === 'sample') { Object.assign(app, { licence: 'trial', trialEndsAt: Date.now() + 7 * 86400000 }); save(); }
  openApp(app.id);
  if (action === 'reading') setTimeout(() => $('typeInput').focus(), 0);
  if (action === 'device') setTimeout(() => $(itemOf(app.storeId)?.phone ? 'phoneBtn' : 'feedInput').focus(), 0);
}
function renderToday() {
  const apps = lib.apps.filter((app) => !isLocked(app));
  const views = apps.map((app) => ({ app, v: look(app) }));
  const attention = views.filter(({ v }) => STATE_RANK[v.state] >= STATE_RANK.ADVISE).length;
  const primary = views.find(({ v }) => STATE_RANK[v.state] >= STATE_RANK.ADVISE) || views[0];
  const live = views.filter(({ v }) => v.source === 'live').length;
  const fresh = views.map(({ v }) => v.at).filter(Number.isFinite).sort((a, b) => b - a)[0];

  $('todayStatus').textContent = !views.length ? t('msp.today.noAppsShort') : attention ? t('msp.today.attention') : t('msp.today.calm');
  $('todayStatusDetail').textContent = !views.length
    ? t('msp.today.noAppsDetail')
    : attention ? t('msp.today.statusAttentionDetail', { n: attention }) : t('msp.today.statusCalmDetail', { n: views.length });
  $('todayAttention').textContent = String(attention);
  $('todayWatching').textContent = String(views.length);
  $('todayFresh').textContent = fresh ? t('msp.today.freshNow') : t('msp.today.freshWaiting');
  $('todayFreshDetail').textContent = fresh
    ? t('msp.today.lastReading', { time: new Date(fresh).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) })
    : t(live ? 'msp.today.localSource' : 'msp.today.sampleSource');
  $('todaySetup').hidden = Boolean(lib.setupDismissed);
  $('todayEmpty').hidden = views.length > 0;
  $('todayAppList').replaceChildren(...views.slice(0, 4).map(({ app, v }) => {
    const li = make('li', 'today-app-row');
    const button = make('button', 'today-app-button');
    button.type = 'button';
    button.dataset.tone = app.tone;
    const copy = make('span', 'today-app-copy');
    copy.append(make('strong', '', app.name), make('small', '', `${stateWord(app, v)} · ${tagOf(app, v)}`));
    const value = make('b', 'today-app-value', valueParts(app, v));
    button.append(copy, value);
    button.addEventListener('click', () => openApp(app.id));
    li.append(button);
    return li;
  }));
  if (primary) $('todayStatus').dataset.tone = primary.app.tone;
}
function show(next) {
  view = next;
  document.querySelectorAll('[data-panel]').forEach((p) => { p.hidden = p.dataset.panel !== next; });
  document.querySelectorAll('.tabs [data-view]').forEach((b) => {
    if (b.dataset.view === (next === 'app' ? 'shelf' : next)) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  });
  if (next !== 'app') openId = null;
  render();
  window.scrollTo(0, 0);
}

function render() {
  if (view === 'today') renderToday();
  if (view === 'shelf') renderShelf();
  if (view === 'store') renderStore();
  if (view === 'plan') renderRoutine();
  if (view === 'app') renderApp();
  if (view === 'inbox') { renderInbox(true); renderRequests(); }
  if (view === 'devices') renderDevices();
  if (view === 'you') renderLearningSettings();
  const n = lib.inbox.filter((m) => !m.read).length;
  $('inboxCount').hidden = !n;
  $('inboxCount').textContent = String(n);
}

/* ---------- One app ---------- */
function openApp(id) {
  const app = appById(id);
  if (!app) return;
  openId = id;
  back = 0;
  const sim = simOf(app);
  const unit = sim.metrics.find((m) => m.id === sim.primary)?.unit || '';
  const metric = metricName(sim.primary);
  $('typeLabel').textContent = unit ? t('msp.app.typeUnit', { metric, unit }) : t('msp.app.type', { metric });
  $('warnLabel').textContent = unit ? t('msp.app.limitUnit', { unit }) : t('msp.app.limit');
  $('warnInput').value = warnOf(app);
  $('feedInput').value = app.feedUrl || '';
  $('renameInput').value = app.name;
  $('alertOn').checked = app.alerts.on;
  $('alertLevel').value = app.alerts.level;
  $('dataMsg').textContent = '';
  $('askInput').value = '';
  $('howBlock').open = false;
  $('askChips').replaceChildren(...SUGGESTIONS.slice(0, 5).filter((s) => s !== 'whatif').map((s) => {
    const b = make('button', '', suggestion(app, s));
    b.type = 'button';
    b.addEventListener('click', () => ask(b.textContent));
    return b;
  }));
  renderChat();
  show('app');
  feedTools?.load(app);
  modelTools?.paint();
  $('main').focus({ preventScroll: true });
}

function renderApp() {
  const app = current();
  if (!app) return;
  const v = look(app);
  const locked = isLocked(app);
  const usable = !locked && app.licence !== 'sample';
  const value = valueParts(app, v);
  $('stage').dataset.tone = app.tone;
  $('stage').classList.toggle('is-locked', locked);
  $('appName').textContent = app.name;
  $('appValue').textContent = locked ? '' : value;
  $('appMetric').textContent = locked ? '' : metricName(v.primary);
  $('appLine').textContent = locked ? t('msp.app.lockedLine') : insightLine(app, v);
  $('appDial').setAttribute('role', 'img');
  $('appDial').setAttribute('aria-label', locked ? t('msp.state.locked') : t('msp.app.dial', { value }));
  drawDial(bigDial, dialData(app, v));
  paintLookBack(app, v);

  const item = itemOf(app.storeId);
  const offer = app.licence === 'sample' || app.licence === 'trial' || app.lapsed;
  $('appPlan').hidden = !offer;
  $('appPlanText').textContent = app.licence === 'sample' ? t('msp.app.sampleLine') : tagOf(app, v);
  $('appPlanBtn').textContent = t(app.licence === 'sample' ? 'msp.app.start' : 'msp.app.ways');

  ['appFacts', 'askBlock', 'howBlock'].forEach((id) => { $(id).hidden = locked; });
  if (!locked) {
    renderHow(app, v);
    renderBrain(v);
    learning.reportApp(app, v, policyDefaults(lib.learningPolicy)).catch(() => {});
  }
  ['dataBlock', 'alertBlock'].forEach((id) => { $(id).hidden = !usable; });
  $('fLimit').textContent = fmtHours(v.eta);
  $('fNext').textContent = Number.isFinite(v.next) ? fmtMetric(app, v.primary, v.next) : '—';
  $('fLast').textContent = v.source === 'demo' ? t('msp.app.sampleNow') : v.at ? new Date(v.at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : t('msp.app.never');
  $('phoneRow').hidden = !item?.phone;
  $('phoneBtn').textContent = t(phone.id === app.id ? 'msp.app.phoneOff' : 'msp.app.phoneOn');
  $('sampleBtn').hidden = app.source !== 'live';
  $('updateBtn').hidden = !app.update;
  if (app.update) $('updateBtn').textContent = t('msp.app.update', { v: app.update.version });
  modelTools?.paint();
}

function paintLookBack(app, v) {
  const n = bigDial.count;
  const slider = $('lookBack');
  slider.disabled = n < 2;
  slider.max = Math.max(1, n - 1);
  back = Math.min(back, Math.max(0, n - 1));
  slider.value = Math.max(1, n - 1) - back;
  markDial(bigDial, back);
  const list = (v.series || []).filter(Number.isFinite);
  const text = back ? t('msp.app.ago', { value: fmtMetric(app, v.primary, list[list.length - 1 - back]), n: back }) : t('msp.app.now');
  $('lookOut').textContent = text;
  slider.setAttribute('aria-valuetext', text);
}

function renderLearningSettings() {
  const p = policyDefaults(lib.learningPolicy);
  $('learnStats').checked = p.stats;
  $('learnUpdates').checked = p.updates;
  $('learnPolicy').textContent = policySummary(p);
  $('packetYouBtn').disabled = !p.stats && !p.updates;
}

function paintDeviceModels() {
  const list = $('deviceModels');
  if (!list) return;
  const apps = lib.apps.filter((app) => app.licence !== 'sample');
  const rows = apps.map((app) => {
    const model = learning.getLatest(app);
    const li = make('li');
    li.append(make('span', '', app.name));
    li.append(make('strong', '', model
      ? t('msp.devices.latestLine', { name: modelLabel(model.modelId), version: model.version })
      : t('msp.devices.latestEmpty')));
    return li;
  });
  list.replaceChildren(...(rows.length ? rows : [make('li', '', t('msp.devices.latestEmpty'))]));
}

function renderDevices() {
  $('deviceIdReadout').textContent = learning.getDeviceId() || '—';
  $('deviceStorageReadout').textContent = 'Local';
  $('deviceNetworkReadout').textContent = t(navigator.onLine === false ? 'msp.net.off' : 'msp.net.on');
  paintDeviceModels();
  if (navigator.onLine !== false && Date.now() - deviceModelCheckedAt > 60000) {
    deviceModelCheckedAt = Date.now();
    learning.refreshLatest(lib.apps).then(paintDeviceModels).catch(() => {});
  }
}

async function sendDeviceReport() {
  const p = policyDefaults(lib.learningPolicy);
  if (!p.stats && !p.updates) { $('deviceMsg').textContent = t('msp.devices.private'); return; }
  if (navigator.onLine === false) { $('deviceMsg').textContent = t('msp.devices.offline'); return; }
  const button = $('deviceReportBtn');
  button.disabled = true;
  $('deviceMsg').textContent = t('msp.devices.sending');
  let sent = 0;
  try {
    for (const app of lib.apps.filter((item) => item.licence !== 'sample' && item.source === 'live')) {
      const result = await learning.reportApp(app, look(app), p, true);
      if (!result.skipped) sent += 1;
    }
    $('deviceMsg').textContent = t(sent ? 'msp.devices.sent' : 'msp.devices.noData');
  } catch (err) {
    $('deviceMsg').textContent = t(err.message === 'offline' ? 'msp.devices.offline' : 'msp.devices.fail');
  }
  button.disabled = false;
}

function setLearningPolicy(field, value) {
  lib.learningPolicy = { ...policyDefaults(lib.learningPolicy), [field]: value, changedAt: Date.now() };
  save();
  renderLearningSettings();
  $('learningMsg').textContent = t('msp.learning.saved');
  learning.syncConsent(lib, lib.learningPolicy).then(() => {
    const app = packetApp();
    if (app?.source === 'live') return learning.reportApp(app, look(app), lib.learningPolicy, true);
    return null;
  }).catch(() => {
    if ($('deviceMsg')) $('deviceMsg').textContent = t('msp.devices.fail');
  });
}

function packetApp() {
  return current() || lib.apps.find((a) => !isLocked(a)) || lib.apps[0] || null;
}

async function exportPassport(app = packetApp(), target = 'learningMsg') {
  if (!app) { $(target).textContent = t('msp.learning.noApp'); return; }
  try {
    $(target).textContent = t('msp.learning.preparing');
    await downloadPassport(app, look(app), lib.learningPolicy);
    $(target).textContent = t('msp.learning.passportDone');
  } catch { $(target).textContent = t('msp.learning.exportFail'); }
}

async function exportPacket(app = packetApp(), target = 'learningMsg') {
  if (!app) { $(target).textContent = t('msp.learning.noApp'); return; }
  const p = policyDefaults(lib.learningPolicy);
  if (!p.stats && !p.updates) { $(target).textContent = t('msp.learning.needConsent'); return; }
  try {
    $(target).textContent = t('msp.learning.preparing');
    await downloadLearningPacket(app, look(app), p);
    $(target).textContent = t('msp.learning.packetDone');
  } catch { $(target).textContent = t('msp.learning.exportFail'); }
}

function installImportedPackage(pkg) {
  const sourceId = String(pkg?.customer?.id || '');
  if (!sourceId) return;
  const existing = lib.apps.find((app) => app.sourceId === sourceId);
  if (existing) {
    existing.pkg = pkg;
    existing.version = Math.max(existing.version || 1, Number(pkg.version) || 1);
    existing.name = pkg.customer?.name || existing.name;
    save(); render();
    toast(t('msp.learning.packageUpdated', { name: existing.name }));
    return;
  }
  const app = newApp(pkg, { sourceId, name: pkg.customer?.name || t('msp.untitled'), licence: 'oneTime' });
  lib.apps.push(app);
  save(); render();
  toast(t('msp.learning.packageInstalled', { name: app.name }));
}

function renderChat() {
  $('askLog').replaceChildren(...(chats.get(openId) || []).map((m) => make('li', m.me ? 'me' : '', m.text)));
  $('askLog').scrollTop = $('askLog').scrollHeight;
}
function ask(question) {
  const app = current();
  const q = String(question || '').trim();
  if (!app || !q || isLocked(app)) return;
  const reply = answer(app, look(app), q);
  chats.set(app.id, [...(chats.get(app.id) || []), { me: true, text: q }, { text: reply.text }].slice(-20));
  renderChat();
}

/* ---------- Readings ---------- */
async function stopPhone() {
  clearInterval(phone.timer);
  try { phone.source?.stop(); } catch { /* already stopped */ }
  Object.assign(phone, { id: null, source: null, timer: 0 });
}

async function togglePhone() {
  const app = current();
  const cfg = itemOf(app?.storeId)?.phone;
  if (!cfg) return;
  const wasOn = phone.id === app.id;
  await stopPhone();
  if (wasOn) { $('dataMsg').textContent = t('msp.app.phoneStopped'); renderApp(); return; }
  let batch = [];
  const fail = () => { stopPhone(); if (openId === app.id) { $('dataMsg').textContent = t('msp.app.phoneFail'); renderApp(); } };
  const push = () => {
    if (!batch.length || !appById(app.id) || isLocked(app)) { if (!appById(app.id) || isLocked(app)) stopPhone(); return; }
    const mean = batch.reduce((s, x) => s + x, 0) / batch.length;
    batch = [];
    if (!app.phone) { forgetApp(app.id); app.phone = true; app.feedUrl = ''; }
    addReading(app, Number(mean.toFixed(3)));
    checkAlerts();
    render();
  };
  $('phoneBtn').disabled = true;
  try {
    phone.source = await startSource('live', cfg, (v) => { const x = cfg.read(v); if (Number.isFinite(x)) batch.push(x); }, {}, fail);
    phone.id = app.id;
    phone.timer = setInterval(push, cfg.every);
    if (cfg.sensor === 'battery') push();
    $('dataMsg').textContent = t('msp.app.phoneLive');
  } catch { fail(); }
  $('phoneBtn').disabled = false;
  renderApp();
}

const parseNumber = (input) => { const s = input.value.trim().replace(',', '.'); return s === '' ? NaN : Number(s); };

function typeReading(event) {
  event.preventDefault();
  const app = current();
  const v = parseNumber($('typeInput'));
  if (!Number.isFinite(v)) { $('dataMsg').textContent = t('msp.app.typeBad'); $('typeInput').focus(); return; }
  if (app.phone) { stopPhone(); forgetApp(app.id); app.phone = false; }
  app.feedUrl = '';
  addReading(app, v);
  $('typeInput').value = '';
  $('dataMsg').textContent = t('msp.app.added', { value: fmtMetric(app, simOf(app).primary, v) });
  checkAlerts();
  renderApp();
}

async function connectFeed(event) {
  event.preventDefault();
  const app = current();
  const url = $('feedInput').value.trim();
  if (!/^https:\/\//i.test(url)) { $('dataMsg').textContent = t('msp.app.feedBad'); return; }
  const before = { source: app.source, feedUrl: app.feedUrl };
  $('dataMsg').textContent = t('msp.app.connecting');
  if (phone.id === app.id) await stopPhone();
  Object.assign(app, { source: 'live', feedUrl: url });
  let ok = true;
  try { await refreshLive(app); app.phone = false; } catch { ok = false; Object.assign(app, before); }
  save();
  if (openId !== app.id) return;
  $('dataMsg').textContent = t(ok ? 'msp.app.connected' : 'msp.app.feedFail');
  renderApp();
}

function refreshFeeds() {
  if (navigator.onLine === false) return;
  lib.apps.filter((a) => a.source === 'live' && a.feedUrl && !isLocked(a)).forEach((a) => refreshLive(a).catch(() => {}));
}

/* ---------- Alerts and inbox ---------- */
function post(text, { app = null, title = '', sample = false } = {}) {
  lib.inbox.unshift({ id: uid('m'), at: Date.now(), appId: app?.id || '', title: title || app?.name || '', text, sample, read: false });
  lib.inbox = lib.inbox.slice(0, 80);
  try { if (!sample && 'Notification' in window && Notification.permission === 'granted') new Notification(title || app?.name || 'SI Player', { body: text, icon: 'icon-192.png' }); } catch { /* some phones only allow this from installed apps */ }
  save();
}

function checkAlerts() {
  lib.apps.forEach((app) => {
    if (isLocked(app)) return;
    const v = look(app);
    const was = app.lastState || 'SILENT';
    if (v.state === was) return;
    app.lastState = v.state;
    save();
    const loud = STATE_RANK[v.state] > STATE_RANK[was] && v.state !== 'ABSTAIN' && STATE_RANK[v.state] >= STATE_RANK[app.alerts.level];
    if (app.alerts.on && loud) post(insightLine(app, v), { app, sample: v.source === 'demo' });
  });
}

function renderInbox(markRead) {
  $('inboxEmpty').hidden = lib.inbox.length > 0;
  $('inboxClear').hidden = !lib.inbox.length;
  $('inboxList').replaceChildren(...lib.inbox.map((m) => {
    const li = make('li', m.read ? '' : 'new');
    const app = appById(m.appId);
    const when = new Date(m.at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
    li.append(make('b', '', app?.name || m.title || m.label || 'SI Player'), make('p', '', m.text), make('span', 'small', m.sample ? `${when} · ${t('msp.inbox.sample')}` : when));
    if (app) { const b = make('button', 'link', t('msp.inbox.open')); b.type = 'button'; b.addEventListener('click', () => openApp(app.id)); li.append(b); }
    return li;
  }));
  if (markRead && lib.inbox.some((m) => !m.read)) { lib.inbox.forEach((m) => { m.read = true; }); save(); }
}

/* ---------- Settings ---------- */
function setLook(value) {
  const v = ['light', 'dark'].includes(value) ? value : 'auto';
  if (v === 'auto') delete document.documentElement.dataset.look; else document.documentElement.dataset.look = v;
  document.querySelectorAll('.pick [data-look]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.look === v)));
}
function paintNet() { $('net').textContent = t(navigator.onLine === false ? 'msp.net.off' : 'msp.net.on'); }

async function restoreBackup(event) {
  const file = event.target.files?.[0];
  event.target.value = '';
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    if (data?.format !== 'braidmesh.si-player-backup' || !Array.isArray(data.apps)) throw new Error('format');
    if (!window.confirm(t('msp.you.restoreAsk'))) return;
    await stopPhone();
    lib.apps.forEach((a) => forgetApp(a.id));
    lib = tidy(data);
    lib.apps.forEach((a) => { a.editedAt = Date.now(); restoreFeed(a.id, a.lastFeed); });
    await writeNow();
    toast(t('msp.you.restored', { n: lib.apps.length }));
    show('shelf');
  } catch { toast(t('msp.you.restoreFail')); }
}

function bind() {
  feedTools = bindFeedTools({ getApp: current, save, render });
  modelTools = bindModelTools({ getApp: current, getView: () => (current() ? look(current()) : null), render, onImport: installImportedPackage });
  document.querySelectorAll('button[data-view]').forEach((b) => b.addEventListener('click', () => show(b.dataset.view)));
  document.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => b.closest('dialog').close()));
  $('appBack').addEventListener('click', () => show('shelf'));
  $('todayOpenApp').addEventListener('click', () => openTodayApp());
  $('todayTypeReading').addEventListener('click', () => openTodayApp('reading'));
  $('todayConnectDevice').addEventListener('click', () => openTodayApp('device'));
  $('todayDismiss').addEventListener('click', () => { lib.setupDismissed = true; save(); renderToday(); });
  $('allForm').addEventListener('submit', (e) => { e.preventDefault(); askAll($('allInput').value.trim()); });
  $('askForm').addEventListener('submit', (e) => { e.preventDefault(); ask($('askInput').value); $('askInput').value = ''; });
  $('lookBack').addEventListener('input', (e) => { back = Number(e.target.max) - Number(e.target.value); const a = current(); if (a) paintLookBack(a, look(a)); });
  const scrub = (e) => { const a = current(); if (!a || !bigDial.place || (e.pointerType === 'mouse' && e.type === 'pointermove' && !e.buttons)) return; back = ageAt(bigDial, e); paintLookBack(a, look(a)); };
  $('appDial').addEventListener('pointerdown', scrub);
  $('appDial').addEventListener('pointermove', scrub);
  $('appPlanBtn').addEventListener('click', () => { const a = current(); if (a?.storeId) openItem(a.storeId); else openCode(); });
  $('phoneBtn').addEventListener('click', togglePhone);
  $('typeForm').addEventListener('submit', typeReading);
  $('feedForm').addEventListener('submit', connectFeed);
  $('sampleBtn').addEventListener('click', async () => {
    const a = current();
    if (phone.id === a.id) await stopPhone();
    forgetApp(a.id);
    Object.assign(a, { source: 'demo', feedUrl: '', lastFeed: null, phone: false });
    $('feedInput').value = '';
    $('dataMsg').textContent = t('msp.app.sampleBack');
    save(); renderApp();
  });
  $('alertOn').addEventListener('change', (e) => { current().alerts.on = e.target.checked; save(); });
  $('alertLevel').addEventListener('change', (e) => { current().alerts.level = e.target.value; save(); });
  $('warnForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const v = parseNumber($('warnInput'));
    if (!Number.isFinite(v)) { toast(t('msp.app.typeBad')); return; }
    const a = current();
    a.pkg.rules = { ...a.pkg.rules, warn: v };
    save(); renderApp(); toast(t('msp.app.limitSaved'));
  });
  $('notifyBtn').addEventListener('click', async () => {
    let ok = false;
    try { ok = (await Notification.requestPermission()) === 'granted'; } catch { /* not supported here */ }
    toast(t(ok ? 'msp.app.notifyOn' : 'msp.app.notifyOff'));
  });
  $('passportBtn').addEventListener('click', () => exportPassport(current(), 'intelligenceMsg'));
  $('packetBtn').addEventListener('click', () => exportPacket(current(), 'intelligenceMsg'));
  $('renameForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const name = $('renameInput').value.trim();
    if (!name) return;
    current().name = name; save(); renderApp(); toast(t('msp.app.renamed'));
  });
  $('updateBtn').addEventListener('click', () => { const a = current(); applyUpdate(a); openApp(a.id); });
  $('removeBtn').addEventListener('click', async () => {
    const a = current();
    if (!window.confirm(t('msp.app.removeAsk', { name: a.name }))) return;
    if (phone.id === a.id) await stopPhone();
    if (a.licence !== 'sample') lib.removed[keyOf(a)] = Date.now();
    lib.apps = lib.apps.filter((x) => x.id !== a.id);
    forgetApp(a.id); save(); show('shelf'); toast(t('msp.app.removed', { name: a.name }));
  });
  $('inboxClear').addEventListener('click', () => { if (window.confirm(t('msp.inbox.clearAsk'))) { lib.inbox = []; lib.clearedAt = Date.now(); save(); render(); } });
  document.querySelectorAll('.pick [data-look]').forEach((b) => b.addEventListener('click', () => { setLook(b.dataset.look); storage?.setItem(LOOK_KEY, b.dataset.look, { sync: false }); }));
  $('backupBtn').addEventListener('click', () => downloadJSON({ format: 'braidmesh.si-player-backup', version: 1, ...lib }, 'si-player-backup.json'));
  $('restoreInput').addEventListener('change', restoreBackup);
  $('learnStats').addEventListener('change', (e) => setLearningPolicy('stats', e.target.checked));
  $('learnUpdates').addEventListener('change', (e) => setLearningPolicy('updates', e.target.checked));
  $('deviceReportBtn').addEventListener('click', sendDeviceReport);
  $('deviceModelBtn').addEventListener('click', async () => {
    $('deviceModelBtn').disabled = true;
    await learning.refreshLatest(lib.apps);
    paintDeviceModels();
    $('deviceModelBtn').disabled = false;
  });
  $('packetYouBtn').addEventListener('click', () => exportPacket(packetApp()));
  $('passportYouBtn').addEventListener('click', () => exportPassport(packetApp()));
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvent = e; });
  $('installBtn').addEventListener('click', async () => {
    if (installEvent) { installEvent.prompt(); try { await installEvent.userChoice; } catch { /* closed */ } installEvent = null; return; }
    const installed = window.matchMedia('(display-mode: standalone)').matches;
    $('installMsg').textContent = t(installed ? 'msp.you.installed' : /iphone|ipad/i.test(navigator.userAgent) ? 'msp.you.installIos' : 'msp.you.installOther');
  });
  window.addEventListener('online', () => { paintNet(); refreshFeeds(); });
  window.addEventListener('offline', paintNet);
  document.addEventListener('visibilitychange', () => { if (document.hidden && saveTimer) writeNow(); });
}

/* ---------- Start ---------- */
function beat() {
  if (document.hidden) return;
  lib.apps.forEach((a) => { if (!isLocked(a)) tick(a); });
  checkAlerts();
  tickRoutine();
  // The store is still, so only the live screens redraw.
  if (view === 'shelf' || view === 'app') render();
}

export async function start() {
  await loadWords();
  document.title = t('msp.title');
  try { setLook(await storage?.getItem(LOOK_KEY)); } catch { setLook('auto'); }
  bigDial = createDial();
  $('appDial').append(bigDial.svg);
  await load();
  try { await learning.init(); } catch { /* local device reports can wait for the browser */ }
  if (lib.learningPolicy?.stats || lib.learningPolicy?.updates) learning.syncConsent(lib, lib.learningPolicy).catch(() => {});
  setFeedListener((app) => { const snap = snapshotFeed(app.id); if (snap) { app.lastFeed = snap; save(); } });
  lib.apps.forEach((a) => { restoreFeed(a.id, a.lastFeed); a.lastState = look(a).state; });
  primeChanges(lib);
  bind();
  paintNet();
  const settle = () => { if (view === 'app' && !current()) show('shelf'); else render(); };
  const shared = { getLib: () => lib, tidy, settle, save, writeNow, toast, newApp, openApp, show, render, post, resetReadings: async (a) => { if (phone.id === a.id) await stopPhone(); forgetApp(a.id); } };
  initAccount(shared).catch((err) => console.warn('Braid ID unavailable', err));
  initRoutine(shared);
  const store = initStore(shared);
  show('today');
  setInterval(beat, 4000);
  setInterval(refreshFeeds, 60000);
  refreshFeeds();
  try {
    if ('serviceWorker' in navigator && window.isSecureContext && window.top === window) await navigator.serviceWorker.register('./sw.js');
  } catch (err) { console.warn('Offline copy unavailable', err); }
  await store;
}

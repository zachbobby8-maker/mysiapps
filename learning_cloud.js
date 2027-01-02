// Opt-in learning bridge for the New SI Player.
// It sends aggregate metrics only. Raw readings never leave this browser.
const DEVICE_KEY = 'siplayer.learning.device.v1';
const REPORT_GAP = 6 * 60 * 60 * 1000;

const finite = (value, fallback = null) => Number.isFinite(Number(value)) ? Number(value) : fallback;
const appKey = (app) => String(app?.storeId || app?.sourceId || app?.pkg?.si?.kind || 'custom').slice(0, 100);
const apiRoot = () => String(globalThis.SI_PLAYER_API || window.location.origin + '/').replace(/\/$/, '');

function makeDeviceId() {
  if (globalThis.crypto?.randomUUID) return `device-${crypto.randomUUID()}`;
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return `device-${Array.from(bytes, (n) => n.toString(16).padStart(2, '0')).join('')}`;
}

async function request(path, options = {}) {
  if (navigator.onLine === false) throw new Error('offline');
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 20000);
  try {
    const response = await fetch(`${apiRoot()}${path}`, {
      ...options,
      cache: 'no-store',
      signal: ctrl.signal,
      headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || 'service');
    return data;
  } finally {
    clearTimeout(timer);
  }
}

function statsFor(view) {
  const series = (view?.series || []).map(Number).filter(Number.isFinite);
  if (!series.length) return null;
  const count = series.length;
  const mean = series.reduce((sum, value) => sum + value, 0) / count;
  const variance = series.reduce((sum, value) => sum + ((value - mean) ** 2), 0) / count;
  const brain = view?.brain || {};
  const models = Array.isArray(brain.models) ? brain.models : [];
  const champion = models.find((model) => model.id === brain.champion) || models.find((model) => model.status === 'champion');
  const baseline = models.find((model) => model.id === 'persist');
  const gateScore = finite(brain.gateScore, finite(view?.maxZ, 0));
  return {
    count,
    mean,
    variance,
    min: Math.min(...series),
    max: Math.max(...series),
    mae: finite(champion?.mae),
    rmse: finite(champion?.rmse),
    baselineMae: finite(baseline?.mae),
    confidence: finite(view?.confidence, finite(brain.confidence)),
    fallbackRate: String(brain.action || '').toLowerCase().includes('fallback') ? 1 : 0,
    score: gateScore,
    threshold: 0.18,
    horizon: finite(view?.horizon, 1),
    lastAt: finite(view?.at, Date.now()),
  };
}

export function createLearningClient({ storage, onStatus = () => {} } = {}) {
  let deviceId = '';
  const lastReports = new Map();
  const latest = new Map();

  const status = (key) => { try { onStatus(key); } catch { /* UI is optional */ } };

  async function init() {
    try { deviceId = await storage?.getItem(DEVICE_KEY) || ''; } catch { deviceId = ''; }
    if (!deviceId) {
      deviceId = makeDeviceId();
      try { await storage?.setItem(DEVICE_KEY, deviceId, { sync: false }); } catch { /* local ID is still usable */ }
    }
    return deviceId;
  }

  async function setConsent(appId, granted, version = '1') {
    await request('/api/learning/consent', {
      method: 'POST',
      body: JSON.stringify({ appId, deviceId, consent: !!granted, version }),
    });
  }

  async function syncConsent(lib, policy) {
    await init();
    const apps = (lib?.apps || []).filter((app) => app.licence !== 'sample');
    const ids = apps.length ? apps.map(appKey) : ['default'];
    const granted = policy?.stats === true || policy?.updates === true;
    for (const id of ids) await setConsent(id, granted);
    status(granted ? 'consented' : 'private');
  }

  async function reportApp(app, view, policy, force = false) {
    if (!deviceId) await init();
    if (!policy?.stats && !policy?.updates) return { skipped: true };
    if (app?.licence === 'sample' || view?.source !== 'live') return { skipped: true };
    const id = appKey(app);
    const now = Date.now();
    if (!force && now - (lastReports.get(id) || 0) < REPORT_GAP) return { skipped: true };
    const stats = statsFor(view);
    if (!stats) return { skipped: true };
    const result = await request('/api/learning/update', {
      method: 'POST',
      body: JSON.stringify({
        appId: id,
        deviceId,
        modelId: view?.brain?.champion || 'unknown',
        version: 1,
        stats,
      }),
    });
    lastReports.set(id, now);
    status('sent');
    return result;
  }

  async function reportAll(lib, policy, force = false, getView = () => null) {
    if (!policy?.stats && !policy?.updates) { status('private'); return; }
    const apps = (lib?.apps || []).filter((app) => app.licence !== 'sample' && app.source === 'live');
    for (const app of apps) {
      try { await reportApp(app, getView(app), policy, force); } catch (err) { status(err.message === 'offline' ? 'offline' : 'fail'); }
    }
  }

  async function latestFor(app) {
    const id = appKey(app);
    try {
      const result = await request(`/api/models/latest?appId=${encodeURIComponent(id)}`);
      latest.set(id, result.model || null);
      return result.model || null;
    } catch (err) {
      status(err.message === 'offline' ? 'offline' : 'fail');
      return latest.get(id) || null;
    }
  }

  async function refreshLatest(apps) {
    for (const app of (apps || []).filter((item) => item.licence !== 'sample')) await latestFor(app);
    status('refreshed');
    return latest;
  }

  return {
    init,
    syncConsent,
    reportApp,
    reportAll,
    latestFor,
    refreshLatest,
    getDeviceId: () => deviceId,
    getLatest: (app) => latest.get(appKey(app)) || null,
    getStats: statsFor,
  };
}


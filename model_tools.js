// Model package tools for the newer /mysiplayer/ app.
// Packages are declarative JSON: settings, mappings and model evidence, never code.
import { downloadJSON } from '../player_delivery.js?v=3';
import { validatePlayerPackage } from '../si_jepa_package.js?v=1';
import { t } from './words.js?v=6';

const finite = (v) => Number.isFinite(Number(v));
const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, Number(v) || 0));
const copy = (value) => {
  try { return structuredClone(value); } catch { return JSON.parse(JSON.stringify(value)); }
};

export function packageForPlayer(app, view) {
  const pkg = copy(app?.pkg || {});
  const metrics = Array.isArray(pkg?.si?.metrics) ? pkg.si.metrics : [];
  const mapping = Array.isArray(pkg?.si?.channelMap) && pkg.si.channelMap.length
    ? pkg.si.channelMap
    : metrics.map((metric, index) => ({
      index, id: String(metric.id || `channel${index + 1}`), label: String(metric.id || `Channel ${index + 1}`),
      unit: String(metric.unit || 'native'), source: 'SI Player feed', role: index ? 'support' : 'target', required: true,
    }));
  pkg.si = { ...(pkg.si || {}), channelMap: mapping, mappingVersion: 'BMSI-MAP/1' };
  pkg.player = {
    target: 'mysiplayer', runtime: 'local', exportedAt: new Date().toISOString(),
    feed: 'https-or-websocket', fallback: 'persistence', rawReadingsIncluded: false,
  };
  pkg.validation = {
    source: view?.source || 'sample', readings: Number(view?.series?.length) || 0,
    model: view?.brain?.champion || 'persist', lastReadingAt: Number(view?.at) || 0,
    holdout: pkg.testReport || { ready: false, reason: 'No holdout report in this package.' },
  };
  return pkg;
}

export function exportPlayerPackage(app, view) {
  if (!app?.pkg) throw new Error('no-package');
  const pkg = packageForPlayer(app, view);
  const slug = String(app.name || 'si-app').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'si-app';
  downloadJSON(pkg, `${slug}.si-package.json`);
  return pkg;
}

export async function validateImport(text) {
  let input;
  try { input = JSON.parse(text); } catch { throw new Error('json'); }
  const result = await validatePlayerPackage(input, { verifySignature: true });
  if (!result.ok) {
    const failed = result.checks.filter((check) => !check.ok).map((check) => check.key).join(', ');
    const error = new Error(`invalid:${failed || result.reason}`);
    error.result = result;
    throw error;
  }
  return result;
}

function colors() {
  const css = getComputedStyle(document.documentElement);
  return {
    ink: css.getPropertyValue('--ink').trim() || '#14161d',
    dim: css.getPropertyValue('--dim').trim() || '#575d6a',
    rule: css.getPropertyValue('--rule').trim() || '#c9cdd4',
    cobalt: css.getPropertyValue('--cobalt').trim() || '#2338d6',
    forest: css.getPropertyValue('--forest').trim() || '#0d4f3d',
    sheet: css.getPropertyValue('--sheet').trim() || '#f6f7f8',
  };
}
function text(ctx, value, x, y, color, size = 11, align = 'left') {
  ctx.fillStyle = color; ctx.font = `600 ${size}px Archivo, Arial, sans-serif`; ctx.textAlign = align; ctx.fillText(value, x, y);
}
function bar(ctx, x, y, w, h, value, color) {
  ctx.fillStyle = 'rgba(127, 135, 150, .16)'; ctx.fillRect(x, y, w, h);
  ctx.fillStyle = color; ctx.fillRect(x, y, w * clamp(value), h);
}

export function drawValidation(canvas, view, app, zoom = 1) {
  if (!canvas) return { hasData: false };
  const ratio = Math.max(1, Math.min(2, window.devicePixelRatio || 1));
  const width = Math.max(320, Math.floor(canvas.clientWidth || 640));
  const height = 248;
  canvas.width = width * ratio; canvas.height = height * ratio;
  const ctx = canvas.getContext('2d');
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  const c = colors(); ctx.clearRect(0, 0, width, height); ctx.fillStyle = c.sheet; ctx.fillRect(0, 0, width, height);
  const snap = view?.brain;
  const report = app?.pkg?.testReport;
  const models = Array.isArray(snap?.models) ? snap.models.filter((m) => finite(m.mae)) : [];
  const horizons = report?.byHorizon && typeof report.byHorizon === 'object'
    ? Object.entries(report.byHorizon).filter(([, row]) => finite(row?.accuracy)) : [];
  const data = models.length || horizons.length;
  if (!data) {
    text(ctx, t('msp.learning.chartWaiting'), width / 2, 116, c.dim, 13, 'center');
    text(ctx, t('msp.learning.chartWaitingDetail'), width / 2, 140, c.dim, 11, 'center');
    return { hasData: false };
  }
  const scale = Math.max(.65, Math.min(2.4, Number(zoom) || 1));
  const left = 112, right = width - 22, plot = Math.max(120, right - left);
  let y = 28;
  text(ctx, t('msp.learning.chartModel'), 16, 18, c.dim, 10);
  text(ctx, t('msp.learning.chartAccuracy'), right, 18, c.dim, 10, 'right');
  if (models.length) {
    const persist = models.find((m) => m.id === 'persist')?.mae;
    const maxMae = Math.max(...models.map((m) => Number(m.mae)), Number(persist) || 1e-9);
    models.slice(0, Math.max(3, Math.round(7 * scale))).forEach((model) => {
      const raw = finite(persist) && Number(persist) > 0 ? 1 - (Number(model.mae) / Number(persist)) : 1 - (Number(model.mae) / Math.max(maxMae, 1e-9));
      const score = clamp(raw);
      text(ctx, String(model.id || 'model').toUpperCase(), 16, y + 11, c.ink, 10);
      bar(ctx, left, y, plot, 14, score, model.id === snap?.champion ? c.cobalt : c.forest);
      text(ctx, `${Math.round(score * 100)}%`, right, y + 11, c.ink, 10, 'right');
      y += 28;
    });
  }
  if (horizons.length && y < height - 26) {
    text(ctx, t('msp.learning.chartHorizon'), 16, y + 10, c.dim, 10); y += 20;
    horizons.slice(0, Math.max(2, Math.round(5 * scale))).forEach(([h, row]) => {
      const score = clamp(row.accuracy);
      text(ctx, `H${h}`, 16, y + 11, c.ink, 10);
      bar(ctx, left, y, plot, 14, score, c.cobalt);
      text(ctx, `${Math.round(score * 100)}%`, right, y + 11, c.ink, 10, 'right');
      y += 28;
    });
  }
  return { hasData: true, models: models.length, horizons: horizons.length };
}

export function validationSummary(app, view) {
  const report = app?.pkg?.testReport;
  if (report?.ready) return t('msp.learning.summaryReport', { train: report.trainRows || 0, holdout: report.holdoutRows || 0, accuracy: Math.round((report.accuracy || 0) * 100) });
  const count = Number(view?.series?.length) || 0;
  return count ? t('msp.learning.summaryLive', { n: count }) : t('msp.learning.summaryEmpty');
}

export function bindModelTools({ getApp, getView, render, onImport }) {
  const canvas = document.getElementById('validationChart');
  const summary = document.getElementById('validationSummary');
  const msg = document.getElementById('packageMsg');
  let zoom = 1;
  const paint = () => {
    const app = getApp(); const view = getView();
    drawValidation(canvas, view, app, zoom);
    if (summary) summary.textContent = validationSummary(app, view);
  };
  document.getElementById('chartZoomOut')?.addEventListener('click', () => { zoom = Math.max(.65, zoom - .25); paint(); });
  document.getElementById('chartZoomReset')?.addEventListener('click', () => { zoom = 1; paint(); });
  document.getElementById('chartZoomIn')?.addEventListener('click', () => { zoom = Math.min(2.4, zoom + .25); paint(); });
  document.getElementById('packageExportBtn')?.addEventListener('click', () => {
    try { exportPlayerPackage(getApp(), getView()); msg.textContent = t('msp.learning.packageDone'); }
    catch { msg.textContent = t('msp.learning.packageNoApp'); }
  });
  document.getElementById('packageImportInput')?.addEventListener('change', async (event) => {
    const file = event.target.files?.[0]; event.target.value = '';
    if (!file) return;
    msg.textContent = t('msp.learning.packageChecking');
    try {
      const result = await validateImport(await file.text());
      msg.textContent = t('msp.learning.packageValid', { n: result.pkg?.si?.channelMap?.length || 1 });
      onImport?.(result.pkg, result);
    } catch (error) {
      msg.textContent = error.message === 'json' ? t('msp.learning.packageJson') : t('msp.learning.packageRejected', { reason: String(error.message || 'invalid').replace('invalid:', '') });
    }
  });
  window.addEventListener('resize', paint);
  return { paint };
}

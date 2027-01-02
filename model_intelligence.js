// Local model transparency and consent-aware exports for SI Player.
// This module never uploads readings. It only creates files after the person asks.
import { t } from './words.js';
import { signDoc, download } from './si_passport.js?v=2';

const MODEL_KEYS = ['persist', 'ma', 'ar', 'nano', 'hsi1', 'hsi2', 'chiral'];
const safe = (value, fallback = null) => Number.isFinite(value) ? value : fallback;

export function policyDefaults(value = {}) {
  return {
    stats: value.stats === true,
    updates: value.updates === true,
    selectedWindows: value.selectedWindows === true,
    changedAt: Number(value.changedAt) || 0,
  };
}

export function modelLabel(id) {
  const key = `siPlayer.brain.model.${id}`;
  const text = t(key);
  return text === key ? id : text;
}

export function championLabel(view) {
  return modelLabel(view?.brain?.champion || 'persist');
}

function modelScores(view) {
  return (view?.brain?.models || []).filter((m) => MODEL_KEYS.includes(m.id)).map((m) => ({
    id: m.id,
    name: modelLabel(m.id),
    bytes: safe(m.bytes, 0),
    mae: safe(m.mae),
    status: String(m.status || 'scoring'),
  }));
}

function baseBody(app, view, policy, format) {
  const snap = view?.brain || {};
  return {
    format,
    appKind: app?.pkg?.si?.template || app?.pkg?.si?.kind || 'custom',
    champion: snap.champion || 'persist',
    championName: championLabel(view),
    candidates: modelScores(view),
    readingsStudied: Number(snap.n) || 0,
    learningSamples: Number(snap.learnSamples) || 0,
    holdoutSamples: Number(snap.holdoutSamples) || 0,
    safetyGate: String(snap.action || 'warming'),
    regime: String(snap.regime || 'warming'),
    dataSource: view?.source === 'live' ? 'customer-device' : 'sample-data',
    rawReadingsIncluded: false,
    consent: {
      anonymousStats: policy.stats === true,
      encryptedModelUpdates: policy.updates === true,
      selectedWindowsOnly: policy.selectedWindows === true,
    },
    createdAt: new Date().toISOString(),
  };
}

export async function downloadPassport(app, view, policy = {}) {
  const body = baseBody(app, view, policyDefaults(policy), 'BMSI-LOCAL-PASSPORT/1');
  const doc = await signDoc(body);
  download(`si-player-${app?.id || 'app'}-passport.json`, doc);
  return doc;
}

export async function downloadLearningPacket(app, view, policy = {}) {
  const consent = policyDefaults(policy);
  if (!consent.stats && !consent.updates) throw new Error('consent');
  const body = baseBody(app, view, consent, 'BMSI-LEARNING-PACKET/1');
  body.trainingTargets = consent.updates ? ['HSI3', 'HSI4'] : [];
  body.packetMode = consent.updates ? 'encrypted-model-update-interest' : 'anonymous-metrics';
  body.uploadStatus = 'local-export-only';
  const doc = await signDoc(body);
  download(`si-player-${app?.id || 'app'}-learning-packet.json`, doc);
  return doc;
}

export function policySummary(policy) {
  const p = policyDefaults(policy);
  if (p.updates) return t('msp.learning.policyUpdates');
  if (p.stats) return t('msp.learning.policyStats');
  return t('msp.learning.policyPrivate');
}

export function tournamentText(view) {
  const snap = view?.brain;
  if (!snap?.models?.length) return t('msp.learning.noTournament');
  return t('msp.learning.leading', { model: championLabel(view) });
}


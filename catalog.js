// The 13 store apps. Each one follows a single reading on the shared BraidMesh engine.
import { demoPackage } from '../player_runtime.js?v=5';
import { createEngine, SIMS } from '../sil_engine.js?v=1';
import { INTENTS } from '../sil_lang.js?v=1';
import { cleanKind, cycleOf, defaultLimit, kindSim } from '../si_kind.js?v=1';
import { t } from './words.js';

// tone: sleeve colour. phone: which device sensor can feed it, and how to turn its output into one number.
export const STORE = [
  { id: 'water', tone: 'cobalt', template: 'water' },
  { id: 'climate', tone: 'marigold', kind: { unit: '°C', falling: false, hours: 1, low: 19, high: 24 } },
  { id: 'machine', tone: 'forest', template: 'machine' },
  { id: 'echo', tone: 'rose', kind: { unit: 'kHz', falling: false, hours: 1, low: 0.8, high: 1.6 }, phone: { sensor: 'audio', bands: 4, interval: 500, every: 5000, read: (v) => v[1] } },
  { id: 'battery', tone: 'sky', kind: { unit: '%', falling: true, hours: 1, low: 35, high: 95 }, limit: 20, phone: { sensor: 'battery', interval: 5000, every: 60000, read: (v) => v[0] } },
  { id: 'harvest', tone: 'plum', kind: { unit: '%', falling: true, hours: 1, low: 28, high: 42 } },
  { id: 'inventory', tone: 'marigold', template: 'inventory' },
  { id: 'sound', tone: 'cobalt', kind: { unit: '/100', falling: false, hours: 1, low: 30, high: 60 }, phone: { sensor: 'audio', bands: 4, interval: 500, every: 5000, read: (v) => Math.max(0, Math.min(100, v[0] + 100)) } },
  { id: 'solar', tone: 'rose', kind: { unit: '%', falling: true, hours: 1, low: 45, high: 95 }, limit: 25 },
  { id: 'motion', tone: 'forest', kind: { unit: 'm/s²', falling: true, hours: 1, low: 0.6, high: 2.4 }, limit: 0.2, phone: { sensor: 'motion', interval: 500, every: 5000, read: (v) => v[1] } },
  { id: 'traffic', tone: 'plum', kind: { unit: '/min', falling: false, hours: 1, low: 12, high: 45 } },
  { id: 'market', tone: 'sky', kind: { unit: '', falling: true, hours: 24, low: 92, high: 108 } },
  { id: 'mesh', tone: 'rose', kind: { unit: 'ms', falling: false, hours: 1, low: 25, high: 70 } },
];
export const TONES = ['cobalt', 'marigold', 'forest', 'rose', 'sky', 'plum'];
export const itemOf = (id) => STORE.find((x) => x.id === id) || null;
export const nameOf = (id) => t(`msp.apps.${id}.name`);

const kindOf = (item) => cleanKind({ ...item.kind, starter: item.id, name: t(`msp.apps.${item.id}.metric`) });

export function packageFor(item) {
  const name = nameOf(item.id);
  const rules = { advice: [t(`msp.apps.${item.id}.advice`)], never: [t('msp.never')], when: [] };
  if (item.template) {
    const pkg = demoPackage(item.template, { seed: 3, name, industry: '', purpose: t(`msp.apps.${item.id}.what`) });
    pkg.customer.id = `store-${item.id}`;
    pkg.rules = { ...pkg.rules, ...rules };
    pkg.testReport = null; // no made-up scores: this app hasn't been tested on this customer's data
    pkg.learnedNormal = null;
    return pkg;
  }
  const kind = kindOf(item);
  return {
    format: 'braidmesh.si-package', version: 1,
    customer: { id: `store-${item.id}`, name, industry: '', purpose: t(`msp.apps.${item.id}.what`) },
    si: { template: 'custom', kind, talksTo: 'operator', metrics: [{ id: kind.name, unit: kind.unit }], primary: kind.name },
    language: { model: 'SIL1 naive Bayes', intents: INTENTS, abstainBelow: 0.35, phrases: [] },
    rules: { warn: item.limit ?? defaultLimit(kind), ...rules },
    learnedNormal: null, tests: [], testReport: null, readiness: [], builtAt: '', passport: { sha256: '' },
  };
}

// How many readings make one turn of the groove: a day, a week or a month.
export const turnOf = (sim) => cycleOf(sim.hours || 1);

// Cover art for the store, drawn from the app's own sample readings.
export function coverOf(item) {
  const sim = item.template ? SIMS[item.template] : kindSim(kindOf(item), item.limit);
  const seed = [...item.id].reduce((s, c) => s * 31 + c.charCodeAt(0), 7) % 9973;
  const snap = createEngine(item.template || sim, seed).snapshot();
  return { series: snap.series, turn: turnOf(sim), warn: sim.limit, falling: sim.falling };
}

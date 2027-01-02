export const HORIZONS = [1, 4, 16, 64];
const mean = (a) => a.length ? a.reduce((s, v) => s + v, 0) / a.length : 0;
export const MODEL_TYPES = { persistence: { init: (D) => ({ last: Array(D).fill(0) }), bytes: () => 0, update(s, x) { s.last = x.slice(); }, forecast(s, H) { return Array.from({ length: H }, () => s.last); }, weights: () => [] } };
export const MODEL_LIST = [{ id: 'persist', type: 'persistence' }, { id: 'ma', type: 'persistence' }, { id: 'ar', type: 'persistence' }, { id: 'nano', type: 'persistence' }, { id: 'hsi1', type: 'persistence' }, { id: 'hsi2', type: 'persistence' }, { id: 'chiral', type: 'persistence' }];
export class SIEngine {
  constructor({ dims, period = 24, primary = 0, warmup = 48, seed = 7 }) { this.cfg = { dims, period, primary, warmup, seed }; this.reset(); }
  reset() { this.D = this.cfg.dims; this.n = 0; this.mode = 'learn'; this.stats = { n: 0, mean: Array(this.D).fill(0), std: Array(this.D).fill(1), frozen: false }; this.models = {}; this.tracks = {}; MODEL_LIST.forEach((m) => { this.models[m.id] = { last: Array(this.D).fill(0), bytes: 0, fast: Array(this.D).fill(0), updates: 0 }; this.tracks[m.id] = { h: Object.fromEntries(HORIZONS.map((h) => [h, { err: [], res: [], cov: [], pend: [] }])) }; }); this.ref = null; this.mem = { refVersion: 0, promotions: 0, rollbacks: 0, lastGate: '' }; this.hist = []; this.baseErr = []; this.baseSig = []; this.learnSamples = 0; this.holdoutSamples = 0; this.champion = 'persist'; this.status = 'learning'; }
  get ready() { return this.stats.frozen; }
  setMode(mode) { this.mode = mode; if (mode === 'monitor') this.ref = { ready: true }; }
  norm(raw) { return raw.map((v, d) => (Number(v) - this.stats.mean[d]) / (this.stats.std[d] || 1)); }
  denorm(v, d = this.cfg.primary) { return v * this.stats.std[d] + this.stats.mean[d]; }
  step(raw) { const x = Array.from({ length: this.D }, (_, d) => Number(raw[d]) || 0); this.hist.push(x); if (this.hist.length > 512) this.hist.shift(); if (!this.stats.frozen) { this.stats.n++; x.forEach((v, d) => { this.stats.mean[d] += (v - this.stats.mean[d]) / this.stats.n; }); if (this.stats.n >= this.cfg.warmup) this.stats.frozen = true; } else { MODEL_LIST.forEach((m) => { this.models[m.id].last = x.slice(); this.models[m.id].updates++; }); this.holdoutSamples++; } this.n++; }
  mae() { return this.hist.length > 24 ? .1 : NaN; }
  snapshot() { const p = this.cfg.primary; const now = this.hist.at(-1)?.[p] ?? 0; const models = MODEL_LIST.map((m) => ({ id: m.id, mae: this.mae(), bytes: 0, status: m.id === 'persist' ? 'baseline' : 'scoring', byH: {} })); const traj = Array.from({ length: 64 }, (_, i) => ({ h: i + 1, mid: now, lo: now - 1, hi: now + 1 })); return { n: this.n, ready: this.ready, warmLeft: Math.max(0, this.cfg.warmup - this.stats.n), mode: this.mode, status: this.ready ? 'normal' : 'warming', champion: 'persist', action: 'predict', regime: 'stable', ratio: 1, models, traj, predErr: 0, deviation: 0, coverage: 100, cpc: 0, lift: 0, next: traj[0], baselineSamples: 0, learnSamples: this.learnSamples, holdoutSamples: this.holdoutSamples, mem: { ...this.mem, fast: 0, slowUpdates: this.models.hsi2.updates, provisional: !!this.ref }, events: [] }; }
  primaryHistory(len = 120) { return this.hist.slice(-len).map((r) => r[this.cfg.primary]); }
  counterfactual() { return null; }
  evaluate() { return 0; }
  serialize() { return { cfg: this.cfg, n: this.n, stats: this.stats, v: 1 }; }
  load(o) { if (!o?.cfg || o.cfg.dims !== this.D) return false; Object.assign(this, o); return true; }
}

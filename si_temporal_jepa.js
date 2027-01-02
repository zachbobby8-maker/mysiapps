// Standalone Temporal JEPA runtime for SI Player.
// Kept local so mysiplayer.com can load the runtime without relying on a
// relative import that resolves to a missing file on the deployment.
export const JEPA_HORIZONS = [1, 4, 16, 64];
const LATENT = 8;
const clamp = (v, lo = -4, hi = 4) => Math.max(lo, Math.min(hi, Number.isFinite(v) ? v : 0));
const mean = (a) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : 0);
const clone = (v) => v.map((r) => (Array.isArray(r) ? r.slice() : r));
const zeros = (n) => Array(n).fill(0);
const dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
const norm = (a) => Math.sqrt(dot(a, a) + 1e-9);
const cosine = (a, b) => 1 - dot(a, b) / (norm(a) * norm(b));
const matVec = (m, v) => m.map((row) => dot(row, v));
const makeMatrix = (r, c, fn = () => 0) => Array.from({ length: r }, (_, i) => Array.from({ length: c }, (_, j) => fn(i, j)));
const add = (a, b) => a.map((v, i) => v + b[i]);
const accuracyOf = (pred, target) => Math.max(0, Math.min(1, 1 - Math.sqrt(mean(pred.map((v, i) => (v - target[i]) ** 2))) / 2));
const pause = () => new Promise((resolve) => setTimeout(resolve, 0));

function features(x, prev, tick) {
  const vals = x.map((v) => Number.isFinite(+v) ? +v : 0);
  const d = prev ? vals.map((v, i) => v - prev[i]) : zeros(vals.length);
  const abs = vals.map(Math.abs);
  const lo = Math.min(...vals), hi = Math.max(...vals);
  const energy = mean(vals.map((v) => v * v));
  return [
    clamp(mean(vals)), clamp(Math.sqrt(energy)), clamp(mean(d)), clamp(mean(abs)),
    clamp((hi - lo) / 2), Math.sin(tick * 0.131), Math.cos(tick * 0.131), clamp(vals[0] || 0),
  ];
}

function identityish(seed = 7) {
  return makeMatrix(LATENT, LATENT, (i, j) => {
    const n = ((seed + i * 17 + j * 31) % 23) / 23 - 0.5;
    return i === j ? 0.82 : n * 0.08;
  });
}

export class TemporalJEPA {
  constructor({ dims = 1, threshold = 0.18, ema = 0.992, learningRate = 0.018 } = {}) {
    this.cfg = { dims, threshold, ema, learningRate };
    this.reset();
  }

  reset() {
    this.stepCount = 0;
    this.prevX = null;
    this.contextEncoder = identityish(11);
    this.targetEncoder = clone(this.contextEncoder);
    this.predictors = Object.fromEntries(JEPA_HORIZONS.map((h) => [h, { A: identityish(h + 19), b: zeros(LATENT) }]));
    this.pending = [];
    this.lastZ = null;
    this.lastTarget = null;
    this.lastPred = null;
    this.lastResidual = 0;
    this.lastGate = false;
    this.loss = [];
    this.accuracy = [];
    this.accuracyByHorizon = Object.fromEntries(JEPA_HORIZONS.map((h) => [h, []]));
    this.residuals = [];
    this.variance = [];
    this.samples = 0;
    this.maskedSamples = 0;
    this.fallbacks = 0;
  }

  encode(x, target = false) {
    const f = features(x, this.prevX, this.stepCount);
    return matVec(target ? this.targetEncoder : this.contextEncoder, f);
  }

  predict(z, horizon) {
    const p = this.predictors[horizon];
    return add(matVec(p.A, z), p.b).map((v) => clamp(v));
  }

  updatePredictor(item, target) {
    const p = this.predictors[item.horizon], lr = this.cfg.learningRate / Math.sqrt(1 + this.samples / 400);
    const err = item.pred.map((v, i) => clamp(v - target[i], -2, 2));
    for (let r = 0; r < LATENT; r += 1) {
      for (let c = 0; c < LATENT; c += 1) p.A[r][c] -= lr * err[r] * item.z[c];
      p.b[r] -= lr * err[r];
    }
    return err;
  }

  updateContext(target, f) {
    const lr = 0.0008;
    for (let r = 0; r < LATENT; r += 1) {
      const e = clamp(target[r] - this.lastZ[r], -1, 1);
      for (let c = 0; c < LATENT; c += 1) this.contextEncoder[r][c] += lr * e * f[c];
    }
    const a = this.cfg.ema;
    for (let r = 0; r < LATENT; r += 1) for (let c = 0; c < LATENT; c += 1) {
      this.targetEncoder[r][c] = a * this.targetEncoder[r][c] + (1 - a) * this.contextEncoder[r][c];
    }
  }

  observe(x, { train = true } = {}) {
    const input = Array.from({ length: this.cfg.dims }, (_, i) => Number(x?.[i]) || 0);
    const f = features(input, this.prevX, this.stepCount);
    const z = matVec(this.contextEncoder, f);
    const target = matVec(this.targetEncoder, f);
    let currentLoss = 0;
    for (const item of this.pending.filter((p) => p.due <= this.stepCount)) {
      const latentLoss = 0.5 * mean(item.pred.map((v, i) => (v - target[i]) ** 2)) + 0.5 * Math.max(0, cosine(item.pred, target));
      const err = train ? this.updatePredictor(item, target) : item.pred.map((v, i) => v - target[i]);
      const score = accuracyOf(item.pred, target);
      currentLoss += latentLoss + 0.01 * mean(err.map((v) => v * v));
      this.accuracy.push(score);
      this.accuracyByHorizon[item.horizon].push(score);
      if (this.accuracy.length > 240) this.accuracy.shift();
      if (this.accuracyByHorizon[item.horizon].length > 240) this.accuracyByHorizon[item.horizon].shift();
      this.maskedSamples += 1;
    }
    this.pending = this.pending.filter((p) => p.due > this.stepCount);
    for (const horizon of JEPA_HORIZONS) this.pending.push({ due: this.stepCount + horizon, horizon, z: z.slice(), pred: this.predict(z, horizon) });
    const variance = mean(target.map((v) => (v - mean(target)) ** 2));
    const variancePenalty = Math.max(0, 0.04 - variance);
    if (currentLoss > 0) { this.loss.push(currentLoss + variancePenalty); if (this.loss.length > 240) this.loss.shift(); }
    this.variance.push(variance); if (this.variance.length > 240) this.variance.shift();
    this.lastZ = z; this.lastTarget = target; this.lastPred = this.predict(z, 1);
    const residual = this.lastPred ? 0.7 * Math.max(0, cosine(this.lastPred, target)) + 0.3 * Math.min(1, mean(this.lastPred.map((v, i) => Math.abs(v - target[i]))) / 2) : 0;
    const disagreement = mean(JEPA_HORIZONS.map((h) => cosine(this.predict(z, h), this.predict(z, 1))));
    this.lastResidual = Math.max(0, Math.min(1, residual + 0.15 * Math.max(0, disagreement)));
    this.lastGate = this.lastResidual >= this.cfg.threshold;
    if (this.lastGate) this.fallbacks += 1;
    if (train) this.updateContext(target, f);
    this.prevX = input.slice(); this.stepCount += 1; this.samples += 1;
    return this.snapshot();
  }

  trainWindow(rows, epochs = 1) {
    const list = Array.isArray(rows) ? rows.filter(Array.isArray) : [];
    if (list.length < 8) return this.snapshot();
    for (let epoch = 0; epoch < Math.max(1, epochs); epoch += 1) for (const row of list) this.observe(row, { train: true });
    return this.snapshot();
  }

  async trainWindowAsync(rows, epochs = 1, onProgress = () => {}) {
    const list = Array.isArray(rows) ? rows.filter(Array.isArray) : [];
    const total = list.length * Math.max(1, epochs);
    if (list.length < 8) { onProgress({ done: 0, total, percent: 0 }); return this.snapshot(); }
    let done = 0;
    onProgress({ done, total, percent: 0 });
    for (let epoch = 0; epoch < Math.max(1, epochs); epoch += 1) {
      for (let i = 0; i < list.length; i += 1) {
        this.observe(list[i], { train: true });
        done += 1;
        if (done === total || done % 12 === 0) {
          onProgress({ done, total, epoch: epoch + 1, epochs: Math.max(1, epochs), percent: Math.round((done / total) * 100) });
          await pause();
        }
      }
    }
    return this.snapshot();
  }

  forecast() {
    if (!this.lastZ) return [];
    return JEPA_HORIZONS.map((h) => ({ horizon: h, latent: this.predict(this.lastZ, h), fallback: this.lastGate }));
  }

  exportBundle(meta = {}) {
    return {
      format: 'BMSI-JEPA/1', runtime: 'TemporalJEPA', createdAt: new Date().toISOString(),
      ...meta, config: { ...this.cfg }, horizons: JEPA_HORIZONS.slice(), latent: LATENT,
      weights: { contextEncoder: clone(this.contextEncoder), targetEncoder: clone(this.targetEncoder), predictors: JSON.parse(JSON.stringify(this.predictors)) },
      training: { samples: this.samples, maskedSamples: this.maskedSamples, loss: this.loss.slice(-120), accuracy: this.accuracy.slice(-120), accuracyByHorizon: JSON.parse(JSON.stringify(this.accuracyByHorizon)), fallbacks: this.fallbacks },
      architecture: this.architecture(),
    };
  }

  loadBundle(bundle) {
    if (!bundle || bundle.format !== 'BMSI-JEPA/1' || bundle.runtime !== 'TemporalJEPA') throw new Error('Invalid JEPA bundle');
    const w = bundle.weights || {};
    if (!Array.isArray(w.contextEncoder) || !Array.isArray(w.targetEncoder) || !w.predictors) throw new Error('Incomplete JEPA bundle');
    this.cfg = { ...this.cfg, ...(bundle.config || {}) };
    this.contextEncoder = clone(w.contextEncoder); this.targetEncoder = clone(w.targetEncoder);
    this.predictors = JSON.parse(JSON.stringify(w.predictors));
    this.loss = Array.isArray(bundle.training?.loss) ? bundle.training.loss.slice(-240) : [];
    this.accuracy = Array.isArray(bundle.training?.accuracy) ? bundle.training.accuracy.slice(-240) : [];
    this.accuracyByHorizon = { ...this.accuracyByHorizon, ...(bundle.training?.accuracyByHorizon || {}) };
    this.samples = Number(bundle.training?.samples) || 0; this.maskedSamples = Number(bundle.training?.maskedSamples) || 0;
    this.fallbacks = Number(bundle.training?.fallbacks) || 0;
    return this;
  }

  snapshot() {
    const recent = this.loss.slice(-32), recentAcc = this.accuracy.slice(-32);
    return {
      samples: this.samples, maskedSamples: this.maskedSamples, loss: recent.length ? mean(recent) : NaN,
      accuracy: recentAcc.length ? mean(recentAcc) : NaN, residual: this.lastResidual, threshold: this.cfg.threshold, gate: this.lastGate,
      action: this.lastGate ? 'fallback' : 'jepa', fallbacks: this.fallbacks,
      variance: this.variance.length ? this.variance.at(-1) : NaN,
      targetLag: this.lastZ && this.lastTarget ? mean(this.lastZ.map((v, i) => Math.abs(v - this.lastTarget[i]))) : NaN,
      horizon: this.forecast(), lossHistory: this.loss.slice(-120), accuracyHistory: this.accuracy.slice(-120), architecture: this.architecture(),
    };
  }

  architecture() {
    return { context: 'learned feature encoder', target: 'EMA target encoder', predictor: 'linear latent predictor', objective: 'masked future latent loss', regularizer: 'variance anti-collapse', gate: 'latent residual ≥ 0.180 → persistence' };
  }
}

export function fromJEPABundle(bundle) {
  const model = new TemporalJEPA(bundle?.config || {});
  return model.loadBundle(bundle);
}


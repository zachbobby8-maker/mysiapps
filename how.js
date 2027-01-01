// "How this app predicts": plain facts about the engine behind the open app.
// Every number comes from that app's own readings; nothing here is a fixed claim.
import { t } from './words.js';
import { fmtMetric } from '../player_runtime.js?v=5';

const NEEDED = 73; // 48 readings to learn the scale, then 24 scored predictions (see si_core.js)
const $ = (id) => document.getElementById(id);

function methodText(v, brain) {
  if (v.waiting) return t('msp.how.waiting');
  if (v.engine !== 'full' || !brain) return t('msp.how.simple');
  if (brain.action === 'fallback') return t('msp.how.fallback');
  return t(`msp.how.method.${brain.champion}`);
}

function accuracyText(app, v, brain) {
  const p = v.engine === 'full' ? brain?.traj?.[0] : null;
  const miss = p ? p.hi - p.mid : NaN; // 9 in 10 recent misses were no bigger than this
  if (!Number.isFinite(miss)) return t('msp.how.early');
  // A difference in degrees must not get the +32 of a Fahrenheit reading, so it stays metric.
  return t('msp.how.within', { value: fmtMetric({ ...app, units: 'metric' }, v.primary, miss) });
}

function comparedText(v, brain) {
  if (v.engine !== 'full' || !Number.isFinite(brain?.lift)) return t('msp.how.early');
  const n = brain.action === 'fallback' ? 0 : Math.round(brain.lift);
  return n > 0 ? t('msp.how.closer', { n }) : t('msp.how.same');
}

export function renderHow(app, v) {
  const brain = v.brain || null;
  const seen = brain?.n || 0;
  $('howMethod').textContent = methodText(v, brain);
  $('howMiss').textContent = accuracyText(app, v, brain);
  $('howCompare').textContent = comparedText(v, brain);
  $('howSeen').textContent = v.engine === 'full' || v.waiting ? String(seen) : t('msp.how.progress', { n: Math.min(seen, NEEDED), total: NEEDED });
  $('howData').textContent = t(v.source === 'demo' ? 'msp.how.sample' : 'msp.how.own');
}

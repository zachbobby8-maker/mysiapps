// Page wording with a small local fallback for standalone SI Player deployments.
import { initTranslations, t as rootT } from '../i18n.js';

const localFallback = {
  'msp.learning.policyPrivate': 'Private mode: readings and learning stay on this device.',
  'msp.learning.policyStats': 'Opted in to anonymous metrics. Raw readings are still kept here.',
  'msp.learning.policyUpdates': 'Opted in to future encrypted updates. Nothing uploads until that service exists.',
  'msp.learning.saved': 'Learning preference saved on this device.',
  'msp.learning.passport': 'Download signed model passport',
  'msp.learning.passportLatest': 'Export latest model passport',
  'msp.learning.packet': 'Export learning packet',
  'msp.learning.preparing': 'Preparing a signed file…',
  'msp.learning.passportDone': 'Signed model passport downloaded.',
  'msp.learning.packetDone': 'Learning packet downloaded. It contains no raw readings.',
  'msp.learning.needConsent': 'Choose a learning contribution option first.',
  'msp.learning.noApp': 'Add an app before exporting a model file.',
  'msp.learning.exportFail': "Couldn't create that file on this device. Try again.",
};

function replaceValues(text, values = {}) {
  return Object.entries(values || {}).reduce(
    (value, [name, replacement]) => value.replaceAll(`{${name}}`, String(replacement ?? '')),
    text,
  );
}

export function t(key, values = {}) {
  let text = key;
  try { text = rootT(key, values); } catch { /* use the local fallback */ }
  if (text === key && localFallback[key]) text = localFallback[key];
  return replaceValues(String(text ?? key), values);
}

export async function loadWords(root = document) {
  try { await initTranslations(); } catch { /* keep the English in the page */ }
  root.querySelectorAll('[data-i18n]').forEach((el) => {
    const text = t(el.dataset.i18n);
    if (text !== el.dataset.i18n) el.textContent = text;
  });
  [['placeholder', 'data-i18n-placeholder'], ['aria-label', 'data-i18n-aria-label']].forEach(([attr, mark]) => {
    root.querySelectorAll(`[${mark}]`).forEach((el) => {
      const key = el.getAttribute(mark);
      const text = t(key);
      if (text !== key) el.setAttribute(attr, text);
    });
  });
}

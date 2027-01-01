// Page wording with a small local fallback for standalone SI Player deployments.
import { initTranslations, t as rootT } from '../i18n.js';

const localFallback = {
  'msp.learning.policyPrivate': 'Private mode: readings and learning stay on this device.',
  'msp.learning.policyStats': 'Opted in to anonymous metrics. Raw readings are still kept here.',
  'msp.learning.localText': 'Raw readings stay on this device. With consent, SI Player sends aggregate metrics only; no raw readings go to BraidMesh.',
  'msp.learning.updates': 'Allow opted-in aggregate model metrics for shared-model research',
  'msp.learning.policyUpdates': 'Opted in to aggregate model metrics. Raw readings still stay here.',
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
  'msp.nav.devices': 'Devices',
  'msp.devices.title': 'Devices and shared learning',
  'msp.devices.lede': 'This is the device doing the local learning. Link another device for sealed messages, and send summary reports only when you opt in.',
  'msp.devices.thisDevice': 'This device',
  'msp.devices.deviceId': 'Device ID',
  'msp.devices.browser': 'Browser storage',
  'msp.devices.connectTitle': 'Link another device',
  'msp.devices.connectText': 'Use Braid Link to pair your own devices. Raw readings stay here; the link carries sealed messages and signed passports.',
  'msp.devices.connect': 'Connect another device',
  'msp.devices.reportTitle': 'Shared learning contribution',
  'msp.devices.reportText': 'With consent, SI Player sends model metrics and aggregate statistics to BraidMesh. It never sends raw readings.',
  'msp.devices.send': 'Send an opted-in report now',
  'msp.devices.sending': 'Sending report…',
  'msp.devices.sent': 'Report sent. Raw readings stayed on this device.',
  'msp.devices.noData': 'There are no customer readings to report yet.',
  'msp.devices.private': 'Private mode is on. Nothing will be sent.',
  'msp.devices.offline': 'No signal. The report will wait until you are online.',
  'msp.devices.latestTitle': 'Latest approved model',
  'msp.devices.latestEmpty': 'No shared model has been promoted for this app yet.',
  'msp.devices.latestLine': '{name} · version {version}',
  'msp.devices.refresh': 'Check for latest models',
  'msp.devices.refreshed': 'Model list checked.',
  'msp.devices.fail': "Couldn't reach the learning service. Your local app still works.",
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

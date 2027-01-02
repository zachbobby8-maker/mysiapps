// Page wording with a small local fallback for standalone SI Player deployments.
import { initTranslations, t as rootT } from './i18n.js?v=2-standalone-i18n';

const localFallback = {
  'msp.nav.today': 'Today',
  'msp.nav.shelf': 'My apps',
  'msp.nav.plan': 'Plan',
  'msp.today.eyebrow': 'YOUR INTELLIGENCE / TODAY',
  'msp.today.title': 'Today',
  'msp.today.lede': 'A quick read on what is happening, what is fresh and what deserves your attention.',
  'msp.today.readoutsLabel': 'Today readouts',
  'msp.today.statusLabel': 'Right now',
  'msp.today.calm': 'All quiet',
  'msp.today.attention': 'Needs attention',
  'msp.today.noAppsShort': 'Start here',
  'msp.today.statusCalmDetail': '{n} app(s) are within their usual pattern.',
  'msp.today.statusAttentionDetail': '{n} app(s) look unusual or close to a limit.',
  'msp.today.noAppsDetail': 'Choose an app from the Store to start watching.',
  'msp.today.attentionLabel': 'Needs attention',
  'msp.today.attentionHint': 'Unusual or close to a limit',
  'msp.today.watchingLabel': 'Watching',
  'msp.today.watchingHint': 'Apps on your shelf',
  'msp.today.freshLabel': 'Data freshness',
  'msp.today.freshNow': 'Up to date',
  'msp.today.freshWaiting': 'Waiting',
  'msp.today.lastReading': 'Last reading {time}',
  'msp.today.sampleSource': 'Sample readings are running',
  'msp.today.localSource': 'Your readings are running locally',
  'msp.today.setupEyebrow': 'FIRST RUN',
  'msp.today.setupTitle': 'Make SI Player yours',
  'msp.today.setupText': 'Start with one app, add a reading, then connect a device when you are ready.',
  'msp.today.stepOne': 'Open an app',
  'msp.today.stepOneText': 'See a live example and its normal pattern.',
  'msp.today.stepTwo': 'Type a real reading',
  'msp.today.stepTwoText': 'Your first number makes the app personal.',
  'msp.today.stepThree': 'Connect a device',
  'msp.today.stepThreeText': 'Use a sensor or a secure web feed when you have one.',
  'msp.today.openApp': 'Open an app',
  'msp.today.typeReading': 'Type a reading',
  'msp.today.connectDevice': 'Connect a device',
  'msp.today.dismiss': 'Hide setup guide',
  'msp.today.appsEyebrow': 'YOUR APPS',
  'msp.today.appsTitle': 'What your apps see',
  'msp.today.seeAll': 'See all apps',
  'msp.today.noApps': 'No apps yet',
  'msp.today.noAppsText': 'Choose a ready-made app and it will appear here.',
  'msp.today.openStore': 'Open the Store',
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
  'msp.learning.validationTitle': 'Validation and package',
  'msp.learning.validationText': 'Inspect local model scores, export a package for this Player, or validate one before importing it.',
  'msp.learning.validationChart': 'Model validation chart',
  'msp.learning.chartWaiting': 'Waiting for validation readings',
  'msp.learning.chartWaitingDetail': 'The chart fills after the local model has seen enough data.',
  'msp.learning.chartModel': 'MODEL / HOLDOUT',
  'msp.learning.chartAccuracy': 'ACCURACY',
  'msp.learning.chartHorizon': 'HORIZON',
  'msp.learning.summaryReport': '{train} train · {holdout} holdout · {accuracy}% JEPA accuracy',
  'msp.learning.summaryLive': '{n} local readings · holdout report not attached',
  'msp.learning.summaryEmpty': 'No validation readings yet',
  'msp.learning.chartControls': 'Chart controls',
  'msp.learning.zoomOut': 'Zoom out',
  'msp.learning.zoomReset': 'Reset chart',
  'msp.learning.zoomIn': 'Zoom in',
  'msp.learning.exportPackage': 'Export SI package',
  'msp.learning.importPackage': 'Import and validate package',
  'msp.learning.packageDone': 'SI package downloaded.',
  'msp.learning.packageNoApp': 'Add an app before exporting a package.',
  'msp.learning.packageChecking': 'Checking package…',
  'msp.learning.packageValid': 'Package valid · {n} channel(s).',
  'msp.learning.packageJson': 'That file is not valid JSON.',
  'msp.learning.packageRejected': 'Package rejected · {reason}.',
  'msp.learning.packageInstalled': 'Installed {name} from the validated package.',
  'msp.learning.packageUpdated': 'Updated {name} from the validated package.',
  'msp.app.wsTitle': 'Live WebSocket feed',
  'msp.app.wsText': 'Use a ws:// or wss:// channel for live readings. Reconnect settings are saved for this app.',
  'msp.app.wsUrl': 'WebSocket address',
  'msp.app.wsConnect': 'Connect live feed',
  'msp.app.wsReconnect': 'Reconnect automatically',
  'msp.app.wsAttempts': 'Retry attempts',
  'msp.app.wsDelay': 'Retry delay (seconds)',
  'msp.app.wsDisconnect': 'Disconnect WebSocket',
  'msp.app.wsConnecting': 'Connecting…',
  'msp.app.wsConnected': 'WebSocket connected.',
  'msp.app.wsReceiving': 'Receiving live readings · {detail}',
  'msp.app.wsReconnecting': 'Reconnecting · attempt {detail}',
  'msp.app.wsClosed': 'WebSocket closed.',
  'msp.app.wsError': 'WebSocket error. Watching the last readings.',
  'msp.app.wsIgnored': 'Message ignored: no usable number.',
  'msp.app.wsDisconnected': 'WebSocket disconnected.',
  'msp.app.wsBad': 'Use a valid ws:// or wss:// address.',
  'msp.app.wsReady': 'WebSocket settings ready.',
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

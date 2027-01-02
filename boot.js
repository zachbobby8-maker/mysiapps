// Starts the app. If a file is missing, says so instead of leaving a blank page.
document.getElementById('bootReload').addEventListener('click', () => window.location.reload());

import('./app.js?v=47-standalone-home').then((app) => app.start()).catch((err) => {
  console.error('SI Player could not start', err);
  document.getElementById('bootFail').hidden = false;
  document.getElementById('bootDetail').textContent = String(err?.message || '').slice(0, 200);
});

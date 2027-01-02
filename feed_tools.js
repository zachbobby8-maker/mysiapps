// WebSocket controls for the newer SI Player. Keeps reconnect policy beside the feed UI.
import { connectWebSocket, disconnectWebSocket } from '../player_runtime.js?v=5';
import { t } from './words.js?v=6';

const number = (id, fallback, min, max) => Math.max(min, Math.min(max, Number(document.getElementById(id)?.value) || fallback));

export function bindFeedTools({ getApp, save, render }) {
  const form = document.getElementById('wsForm');
  if (!form) return;
  const input = document.getElementById('wsInput');
  const reconnect = document.getElementById('wsReconnect');
  const attempts = document.getElementById('wsAttempts');
  const delay = document.getElementById('wsDelay');
  const connect = document.getElementById('wsConnect');
  const disconnect = document.getElementById('wsDisconnect');
  const status = document.getElementById('wsStatus');
  const message = (key, values) => { status.textContent = t(key, values); };

  const paint = (state, detail = '') => {
    const key = {
      connecting: 'msp.app.wsConnecting', connected: 'msp.app.wsConnected', receiving: 'msp.app.wsReceiving',
      reconnecting: 'msp.app.wsReconnecting', closed: 'msp.app.wsClosed', error: 'msp.app.wsError', ignored: 'msp.app.wsIgnored',
    }[state];
    if (key) message(key, { detail });
    if (state === 'receiving') render();
  };

  const stop = () => {
    const app = getApp();
    if (!app) return;
    disconnectWebSocket(app);
    app.wsConnected = false;
    message('msp.app.wsDisconnected');
    save(); render();
  };

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const app = getApp();
    const url = input.value.trim();
    if (!app || !/^wss?:\/\//i.test(url)) { message('msp.app.wsBad'); return; }
    stop();
    app.wsSettings = {
      reconnect: reconnect.checked,
      reconnectAttempts: number('wsAttempts', 6, 0, 20),
      reconnectDelayMs: number('wsDelay', 5, 1, 120) * 1000,
    };
    app.source = 'live'; app.phone = false; app.feedUrl = url; app.wsUrl = url; app.wsConnected = true;
    input.value = url;
    try { connectWebSocket(app, url, paint, app.wsSettings); save(); render(); }
    catch { app.wsConnected = false; message('msp.app.wsBad'); render(); }
  });
  disconnect.addEventListener('click', stop);

  return {
    paint,
    load(app) {
      const settings = app?.wsSettings || { reconnect: true, reconnectAttempts: 6, reconnectDelayMs: 5000 };
      input.value = app?.wsUrl || (app?.feedUrl?.startsWith('ws') ? app.feedUrl : '');
      reconnect.checked = settings.reconnect !== false;
      attempts.value = String(settings.reconnectAttempts ?? 6);
      delay.value = String(Math.round((settings.reconnectDelayMs ?? 5000) / 1000));
      status.textContent = app?.wsConnected ? t('msp.app.wsReady') : '';
      if (app?.wsUrl && app.source === 'live' && !app.wsConnected) {
        try { connectWebSocket(app, app.wsUrl, paint, settings); app.wsConnected = true; }
        catch { message('msp.app.wsError'); }
      }
    },
  };
}

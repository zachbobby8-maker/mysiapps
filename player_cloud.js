import { getRuntimeStorage } from './runtime_storage.js';
const storage = getRuntimeStorage();
const DEVICE_KEY = 'player.device.v1';
let statusPromise = null;
let deviceId = '';
const apiBase = () => String(globalThis.SI_PLAYER_API || '');
async function call(path, { method = 'GET', body, timeoutMs = 15000 } = {}) {
  const ctrl = new AbortController(); const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try { const r = await fetch(apiBase() + path, { method, signal: ctrl.signal, credentials: 'same-origin', headers: body ? { 'Content-Type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined }); const type = r.headers.get('content-type') || ''; const data = type.includes('json') ? await r.json().catch(() => ({})) : {}; if (!r.ok) throw new Error(data.error || (r.status === 404 ? 'nocloud' : 'cloud')); return data; } catch (err) { if (err?.name === 'AbortError' || err instanceof TypeError) throw new Error('nocloud'); throw err; } finally { clearTimeout(timer); }
}
export function cloudStatus() { if (!statusPromise) statusPromise = call('api/player?op=claim&status=1', { timeoutMs: 6000 }).then((s) => ({ cloud: !!s.cloud, pay: !!s.pay, email: !!s.email, alerts: !!s.alerts })).catch(() => ({ cloud: false, pay: false, email: false, alerts: false })); return statusPromise; }
export async function getDeviceId() { if (deviceId) return deviceId; try { deviceId = (storage && (await storage.getItem(DEVICE_KEY))) || ''; } catch { deviceId = ''; } if (!deviceId) { deviceId = `d${Array.from(crypto.getRandomValues(new Uint8Array(10)), (b) => b.toString(16).padStart(2, '0')).join('')}`; try { await storage?.setItem(DEVICE_KEY, deviceId, { sync: false }); } catch {} } return deviceId; }
export async function cloudPublish(entry) { const { cloud } = await cloudStatus(); if (!cloud) return false; await call('api/player-publish', { method: 'POST', body: { entry } }); return true; }
export async function cloudRevoke(code) { const { cloud } = await cloudStatus(); if (!cloud) return false; await call(`api/player-publish?code=${encodeURIComponent(code)}`, { method: 'DELETE' }); return true; }
export async function cloudClaim(code) { const { cloud } = await cloudStatus(); if (!cloud) throw new Error('unknowncode'); return call(`api/player?op=claim&code=${encodeURIComponent(code)}&device=${await getDeviceId()}`); }
export async function cloudLatest(sourceIds) { const { cloud } = await cloudStatus(); if (!cloud || !sourceIds.length) return {}; try { return (await call(`api/player?op=claim&latest=${encodeURIComponent(sourceIds.join(','))}`)).latest || {}; } catch { return {}; } }
export async function cloudInvite(invite) { return call('api/player?op=claim', { method: 'POST', body: { invite }, timeoutMs: 25000 }); }
export async function watchAdd(watch) { return call('api/player-watch', { method: 'POST', body: { action: 'add', watch } }); }
export async function watchRemove(id) { return call('api/player-watch', { method: 'POST', body: { action: 'remove', id } }); }
export async function watchTest(id) { return call('api/player-watch', { method: 'POST', body: { action: 'test', id } }); }
export async function sendRequest(request) { return call('api/player-request', { method: 'POST', body: { request: { ...request, device: await getDeviceId() } }, timeoutMs: 20000 }); }
export async function requestReplies(ids) { if (!ids.length) return {}; const data = await call(`api/player-request?ids=${encodeURIComponent(ids.join(','))}&device=${await getDeviceId()}`, { timeoutMs: 10000 }); return data.replies || {}; }
export async function prices() { try { return await call('api/player-checkout?prices=1', { timeoutMs: 6000 }); } catch { return null; } }
export async function startCheckout(item) { const returnUrl = new URL(globalThis.SI_PLAYER_HOME || 'si_player.html', window.location.href); returnUrl.search = ''; const { url } = await call('api/player-checkout', { method: 'POST', body: { item, returnUrl: returnUrl.href } }); if (!url) throw new Error('stripe'); window.location.href = url; }
export async function verifyCheckout(session) { return call(`api/player-checkout?session=${encodeURIComponent(session)}&device=${await getDeviceId()}`); }

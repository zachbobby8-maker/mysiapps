// Local-first storage for the standalone SI Player.
let storageDisabled = false;
const PREFIX = 'braidmesh:';
function isAuthorizationError(error) {
  const source = error && typeof error === 'object' ? error : {};
  const status = Number(source.status ?? source.statusCode ?? source.code);
  const message = `${source.message || ''} ${source.error || ''}`.toLowerCase();
  return status === 401 || status === 403 || message.includes('not authorized') || message.includes('forbidden');
}
function deviceStore() { try { const s = window.localStorage; const probe = `${PREFIX}__probe`; s.setItem(probe, '1'); s.removeItem(probe); return s; } catch { return null; } }
function sessionStore() { try { return window.sessionStorage; } catch { return null; } }
function localFor(options) { return options?.area === 'session' ? sessionStore() : deviceStore(); }
function localGet(key) { try { return deviceStore()?.getItem(PREFIX + key) ?? sessionStore()?.getItem(PREFIX + key) ?? null; } catch { return null; } }
function localSet(key, value, options) { try { const s = localFor(options); if (!s) return false; s.setItem(PREFIX + key, String(value)); return true; } catch { return false; } }
function localRemove(key) { let ok = false; try { deviceStore()?.removeItem(PREFIX + key); ok = true; } catch {} try { sessionStore()?.removeItem(PREFIX + key); ok = true; } catch {} return ok; }
export function getRuntimeStorage() {
  if (typeof window === 'undefined') return null;
  const platform = () => (storageDisabled ? null : window.miniappsAI?.storage || null);
  if (!platform() && !deviceStore() && !sessionStore()) return null;
  return {
    async getItem(key) { const sdk = platform(); if (sdk) { try { const value = await sdk.getItem(key); if (value != null) return value; } catch (error) { if (isAuthorizationError(error)) storageDisabled = true; } } return localGet(key); },
    async setItem(key, value, options) { const savedLocally = localSet(key, value, options); const sdk = platform(); if (!sdk) return savedLocally; try { await sdk.setItem(key, value, options); return true; } catch (error) { if (isAuthorizationError(error)) storageDisabled = true; return savedLocally; } },
    async removeItem(key) { const removedLocally = localRemove(key); const sdk = platform(); if (!sdk) return removedLocally; try { await sdk.removeItem(key); return true; } catch (error) { if (isAuthorizationError(error)) storageDisabled = true; return removedLocally; } },
  };
}


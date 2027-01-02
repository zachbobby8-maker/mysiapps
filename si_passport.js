// Standalone SI Player passport signer.
// Kept inside this deployment so exports do not depend on a BraidMesh-root rewrite.
const encoder = new TextEncoder();
let keyCache = null;

const storage = () => window.miniappsAI?.storage;
const canonical = (value) => Array.isArray(value)
  ? `[${value.map(canonical).join(',')}]`
  : value && typeof value === 'object'
    ? `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonical(value[key])}`).join(',')}}`
    : JSON.stringify(value);

const base64 = (buffer) => btoa(String.fromCharCode(...new Uint8Array(buffer)));
const hex = (buffer) => [...new Uint8Array(buffer)].map((byte) => byte.toString(16).padStart(2, '0')).join('');

async function digest(text) {
  return hex(await crypto.subtle.digest('SHA-256', encoder.encode(text)));
}

async function getKeys() {
  if (keyCache) return keyCache;
  if (!window.crypto?.subtle) throw new Error('secure-signing-unavailable');
  try {
    const saved = await storage()?.getItem('si-player:signing-key');
    if (saved) {
      const record = JSON.parse(saved);
      const params = record.alg === 'Ed25519'
        ? { name: 'Ed25519' }
        : { name: 'ECDSA', namedCurve: 'P-256' };
      const privateKey = await crypto.subtle.importKey('jwk', record.priv, params, false, ['sign']);
      keyCache = { alg: record.alg, privateKey, publicJwk: record.pub, keyId: record.keyId };
      return keyCache;
    }
  } catch (error) {
    console.warn('SI Player signing key could not be restored:', error);
  }

  let alg = 'Ed25519';
  let pair;
  try {
    pair = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
  } catch (error) {
    alg = 'ECDSA-P256';
    pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  }
  const publicJwk = await crypto.subtle.exportKey('jwk', pair.publicKey);
  const privateJwk = await crypto.subtle.exportKey('jwk', pair.privateKey);
  const keyId = `BM-${(await digest(canonical(publicJwk))).slice(0, 12).toUpperCase()}`;
  const record = { alg, pub: publicJwk, priv: privateJwk, keyId };
  try {
    await storage()?.setItem('si-player:signing-key', JSON.stringify(record), { sync: false });
  } catch (error) {
    console.warn('SI Player signing key stays in memory:', error);
  }
  keyCache = { alg, privateKey: pair.privateKey, publicJwk, keyId };
  return keyCache;
}

export async function signDoc(body) {
  const keys = await getKeys();
  const params = keys.alg === 'Ed25519'
    ? { name: 'Ed25519' }
    : { name: 'ECDSA', hash: 'SHA-256' };
  const signature = await crypto.subtle.sign(params, keys.privateKey, encoder.encode(canonical(body)));
  return {
    body,
    signature: {
      alg: keys.alg,
      keyId: keys.keyId,
      publicJwk: keys.publicJwk,
      value: base64(signature),
    },
  };
}

export function download(name, data) {
  const blob = data instanceof Blob
    ? data
    : new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}


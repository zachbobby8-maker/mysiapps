// Standalone package validation for the deployed SI Player.
// This module intentionally has no parent-directory imports, so /mysiplayer
// can be deployed as its own site without depending on the BraidMesh root.

const canonical = (value) => (
  Array.isArray(value)
    ? `[${value.map(canonical).join(',')}]`
    : value && typeof value === 'object'
      ? `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonical(value[key])}`).join(',')}}`
      : JSON.stringify(value)
);

const algorithm = (name) => name === 'Ed25519'
  ? { import: { name: 'Ed25519' }, verify: { name: 'Ed25519' } }
  : { import: { name: 'ECDSA', namedCurve: 'P-256' }, verify: { name: 'ECDSA', hash: 'SHA-256' } };

const decodeBase64 = (value) => Uint8Array.from(atob(value), (char) => char.charCodeAt(0));

// Keep the standalone deployment compatible with the root SI Player runtime.
// Feed objects may use a channel id, key, label, or positional index.
export function mapChannels(values, mapping, dims) {
  const rows = Array.isArray(mapping) ? mapping : [];
  return Array.from({ length: dims || rows.length || 1 }, (_, index) => {
    const row = rows[index] || {};
    const candidates = [row.id, row.key, row.label, String(index)];
    for (const key of candidates) {
      if (values && Object.prototype.hasOwnProperty.call(values, key) && Number.isFinite(Number(values[key]))) {
        return Number(values[key]);
      }
    }
    return 0;
  });
}

async function verifySignature(document) {
  try {
    const signature = document?.signature;
    if (!signature?.publicJwk || !signature.value || !document?.body || !crypto?.subtle) return false;
    const params = algorithm(signature.alg);
    const key = await crypto.subtle.importKey('jwk', signature.publicJwk, params.import, false, ['verify']);
    return await crypto.subtle.verify(
      params.verify,
      key,
      decodeBase64(signature.value),
      new TextEncoder().encode(canonical(document.body)),
    );
  } catch {
    return false;
  }
}

export async function validatePlayerPackage(input, { verifySignature: shouldVerify = true } = {}) {
  const envelope = input?.body && input?.signature ? input : null;
  const pkg = envelope ? input.body : input;
  const checks = [];
  const add = (key, ok) => checks.push({ key, ok: Boolean(ok) });

  add('format', pkg?.format === 'braidmesh.si-package' && Number(pkg?.version) === 1);

  const mapping = pkg?.si?.channelMap;
  const dimensions = pkg?.si?.jepa?.bundle?.config?.dims;
  const ids = Array.isArray(mapping) ? mapping.map((row) => row?.id).filter(Boolean) : [];
  add('channels', Array.isArray(mapping) && mapping.length > 0
    && ids.length === new Set(ids).size
    && (!dimensions || mapping.length === dimensions));

  const bundle = pkg?.si?.jepa?.bundle;
  const hasWeights = bundle?.format === 'BMSI-JEPA/1'
    && bundle?.runtime === 'TemporalJEPA'
    && Array.isArray(bundle?.weights?.contextEncoder)
    && Array.isArray(bundle?.weights?.targetEncoder)
    && bundle?.weights?.predictors
    && Array.isArray(bundle?.horizons)
    && bundle.horizons.length > 0;
  add('weights', !pkg?.si?.jepa || hasWeights);

  const mean = pkg?.si?.jepa?.normalisation?.mean;
  const std = pkg?.si?.jepa?.normalisation?.std;
  add('normalisation', !pkg?.si?.jepa || !mean
    || (Array.isArray(mean) && Array.isArray(std)
      && (!dimensions || mean.length === dimensions) && std.length === mean.length));

  const signed = envelope && shouldVerify ? await verifySignature(envelope) : !pkg?.si?.jepa;
  add('signature', Boolean(signed));

  const ok = checks.every((check) => check.ok);
  return {
    ok,
    pkg,
    envelope,
    checks,
    signature: { signature: Boolean(signed) },
    reason: ok ? '' : checks.find((check) => !check.ok)?.key || 'invalid',
  };
}


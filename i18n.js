let fallbackCatalog = {};
export async function initTranslations() {
  try { const response = await fetch(new URL('../locales/en.json', import.meta.url), { cache: 'no-store' }); if (response.ok) fallbackCatalog = await response.json(); } catch (err) { console.warn('Translation catalog fetch skipped:', err); }
}
export function t(key, values = {}) {
  if (!key) return '';
  const fallbackValue = key.split('.').reduce((current, part) => (current && typeof current === 'object') ? current[part] : undefined, fallbackCatalog);
  const platformValue = window.miniappI18n?.t(key, values);
  const rawValue = platformValue && platformValue !== key ? platformValue : (fallbackValue ?? key);
  const value = typeof rawValue === 'string' ? rawValue : String(rawValue ?? key);
  return Object.entries(values || {}).reduce((text, [name, replacement]) => text.replaceAll(`{${name}}`, String(replacement ?? '')), value);
}

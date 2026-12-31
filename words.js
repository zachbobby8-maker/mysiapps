// Page wording. The English in the HTML stays in place if the wording file can't load.
import { initTranslations, t } from '../i18n.js';

export { t };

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

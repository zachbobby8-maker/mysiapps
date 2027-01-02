// Small pages: fills in the wording, and on icons.html makes the PNG icons app stores ask for.
import { loadWords, t } from './words.js';

const SIZES = [180, 192, 512, 1024];

async function iconButtons(list) {
  const img = new Image();
  img.src = 'icon.svg';
  await img.decode();
  SIZES.forEach((size) => {
    const file = `icon-${size}.png`;
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn';
    b.textContent = t('msp.icons.get', { file });
    b.addEventListener('click', () => {
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      canvas.getContext('2d').drawImage(img, 0, 0, size, size);
      canvas.toBlob((blob) => {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = file;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      }, 'image/png');
    });
    list.append(b);
  });
}

await loadWords();
const icons = document.getElementById('iconList');
if (icons) iconButtons(icons).catch((err) => { icons.textContent = String(err?.message || err); });


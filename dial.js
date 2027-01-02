// The groove: an app's recent readings drawn as a record groove. One turn is one day
// (or week, or month). The newest reading sits under the needle at the top, and
// readings past the limit are drawn thicker.
const NS = 'http://www.w3.org/2000/svg';
const EDGE = 84;
const GAP = 20;
const SWING = 13;
const TURNS = 3;
const calm = window.matchMedia('(prefers-reduced-motion: reduce)');

function el(tag, attrs) {
  const n = document.createElementNS(NS, tag);
  Object.entries(attrs).forEach(([k, v]) => n.setAttribute(k, v));
  return n;
}

export function createDial() {
  const svg = el('svg', { viewBox: '-100 -100 200 200', class: 'dial', 'aria-hidden': 'true' });
  const disc = el('g', { class: 'dial-disc' });
  const groove = el('path', { class: 'dial-groove' });
  const hot = el('path', { class: 'dial-hot' });
  disc.append(groove, hot, el('circle', { class: 'dial-hub', r: 11 }), el('circle', { class: 'dial-hole', r: 2.4 }));
  const needle = el('path', { class: 'dial-needle' });
  const tip = el('circle', { class: 'dial-tip', r: 4.6 });
  const mark = el('circle', { class: 'dial-mark', r: 6, visibility: 'hidden' });
  svg.append(disc, needle, tip, mark);
  return { svg, disc, groove, hot, needle, tip, mark, last: null, place: null, turn: 24, count: 0 };
}

export function drawDial(dial, { series, turn, warn, falling }) {
  const list = (series || []).filter(Number.isFinite).slice(-Math.max(8, turn * TURNS));
  dial.turn = turn;
  dial.count = list.length;
  dial.svg.classList.toggle('is-empty', list.length < 2);
  if (list.length < 2) {
    dial.place = null;
    [dial.groove, dial.hot, dial.needle].forEach((p) => p.setAttribute('d', ''));
    return;
  }
  const min = Math.min(...list);
  const span = Math.max(...list) - min || 1;
  const newest = list.length - 1;
  const at = (age, value) => {
    const angle = (age / turn) * Math.PI * 2;
    const r = EDGE - (age / turn) * GAP + ((value - min) / span - 0.5) * SWING;
    return [Math.sin(angle) * r, -Math.cos(angle) * r];
  };
  const bad = (v) => Number.isFinite(warn) && (falling ? v <= warn : v >= warn);
  const parts = Math.max(3, Math.ceil(120 / turn));
  let line = '';
  let thick = '';
  let wasBad = false;
  for (let i = 0; i < newest; i += 1) {
    for (let k = 0; k < parts; k += 1) {
      const f = k / parts;
      const ease = f * f * (3 - 2 * f);
      const v = list[i] + (list[i + 1] - list[i]) * ease;
      const [x, y] = at(newest - i - f, v);
      const p = `${x.toFixed(1)} ${y.toFixed(1)}`;
      line += `${line ? 'L' : 'M'}${p}`;
      const isBad = bad(v);
      if (isBad) thick += `${wasBad ? 'L' : 'M'}${p}`;
      wasBad = isBad;
    }
  }
  const [x, y] = at(0, list[newest]);
  const end = `${x.toFixed(1)} ${y.toFixed(1)}`;
  line += `L${end}`;
  if (bad(list[newest])) thick += `${wasBad ? 'L' : 'M'}${end}`;
  dial.groove.setAttribute('d', line);
  dial.hot.setAttribute('d', thick);
  dial.needle.setAttribute('d', `M0 -99L${end}`);
  dial.tip.setAttribute('cx', x);
  dial.tip.setAttribute('cy', y);
  dial.place = (age) => at(age, list[Math.max(0, newest - age)]);

  // A new reading turns the disc by one step.
  const stamp = `${list[newest]}|${list[newest - 1]}`;
  if (dial.last !== null && dial.last !== stamp && !calm.matches && dial.disc.animate) {
    dial.disc.animate([{ transform: `rotate(${-360 / turn}deg)` }, { transform: 'rotate(0deg)' }], { duration: 900, easing: 'cubic-bezier(.2,.8,.2,1)' });
  }
  dial.last = stamp;
}

export function markDial(dial, age) {
  if (!dial.place || !age) { dial.mark.setAttribute('visibility', 'hidden'); return; }
  const [x, y] = dial.place(age);
  dial.mark.setAttribute('cx', x);
  dial.mark.setAttribute('cy', y);
  dial.mark.setAttribute('visibility', 'visible');
}

// Which reading is under the finger: the angle gives the hour, the distance gives the turn.
export function ageAt(dial, event) {
  const box = dial.svg.getBoundingClientRect();
  const x = ((event.clientX - box.left) / box.width) * 200 - 100;
  const y = ((event.clientY - box.top) / box.height) * 200 - 100;
  const part = ((Math.atan2(x, -y) / (Math.PI * 2)) + 1) % 1;
  const ring = Math.max(0, Math.round((EDGE - Math.hypot(x, y)) / GAP - part));
  return Math.max(0, Math.min(dial.count - 1, Math.round((part + ring) * dial.turn)));
}


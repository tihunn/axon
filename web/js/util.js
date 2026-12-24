export const $ = (s, r = document) => r.querySelector(s);
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, k) => a + (b - a) * k;
export const easeOut = k => 1 - Math.pow(1 - k, 4);
export const easeInOut = k => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
const quiet = matchMedia('(prefers-reduced-motion: reduce)');
export const calm = () => quiet.matches;
export const uid = () => Array.from(crypto.getRandomValues(new Uint8Array(9)), x => 'abcdefghijklmnopqrstuvwxyz0123456789'[x % 36]).join('');
export const typing = (n = document.activeElement) => !!n && (n.tagName === 'TEXTAREA' || (n.tagName === 'INPUT' && !/^(range|checkbox|button)$/.test(n.type)));

/** el('button#имя.card', {onclick, title}, 'текст', узел) — текст всегда текстом, без разметки. */
export function el(sel, props = {}, ...kids) {
  const [name, ...cls] = sel.split('.'), [tag, id] = name.split('#');
  const n = document.createElement(tag || 'div'); if (id) n.id = id;
  if (cls.length) n.className = cls.join(' ');
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else if (k === 'style') for (const [p, x] of Object.entries(v)) p.startsWith('--') ? n.style.setProperty(p, x) : (n.style[p] = x);
    else if (k === 'data') Object.assign(n.dataset, v);
    else if (k in n && k !== 'list' && !k.startsWith('aria')) n[k] = v;
    else n.setAttribute(k, v === true ? '' : v);
  }
  n.append(...kids.flat().filter(x => x != null && x !== false));
  return n;
}
export const plural = (n, one, few, many) => { const a = Math.abs(n) % 100, b = a % 10; return a > 10 && a < 20 ? many : b === 1 ? one : b > 1 && b < 5 ? few : many; };
export function duration(ms) { const m = Math.floor(ms / 60e3); return m < 1 ? '0 мин' : m < 60 ? `${m} мин` : `${Math.floor(m / 60)} ч${m % 60 ? ` ${m % 60} мин` : ''}`; }
/** Одно и то же слово всегда даёт одно и то же число от 0 до 1: нить не меняет рисунок при перерисовке. */
export function hash(text) { let h = 2166136261; for (const c of String(text)) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619); } h ^= h >>> 15; h = Math.imul(h, 2246822507); h ^= h >>> 13; return (h >>> 0) / 4294967296; }

export function rgb(hex) { const n = parseInt(hex.slice(1), 16); return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; }
/** Насколько цвет светлый для глаза: от 0 до 1. */
export const light = hex => { const [r, g, b] = rgb(hex).map(c => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4))); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export const contrast = (a, b) => { const x = light(a), y = light(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
export function hsl(h, s, l) { const f = n => { const k = (n + h / 30) % 12; return l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)); }; return [f(0), f(8), f(4)]; }

/** Пружина с точным шагом: не разваливается, даже если кадр затянулся. */
export function spring(o, key, to, dt, w = 16, damp = 1) {
  const v = 'v' + key, x = o[key] - to;
  if (damp >= 1) { const b = o[v] + w * x, e = Math.exp(-w * dt); o[key] = to + (x + b * dt) * e; o[v] = (o[v] - w * b * dt) * e; }
  else { const d = w * Math.sqrt(1 - damp * damp), e = Math.exp(-damp * w * dt), c = Math.cos(d * dt), s = Math.sin(d * dt), b = (o[v] + damp * w * x) / d; o[key] = to + e * (x * c + b * s); o[v] = e * (o[v] * c - (x * d + b * damp * w) * s); }
  if (Math.abs(o[key] - to) < 0.05 && Math.abs(o[v]) < 0.5) { o[key] = to; o[v] = 0; return false; }
  return true;
}

const handlers = new Map();
export const on = (name, f) => { if (!handlers.has(name)) handlers.set(name, new Set()); handlers.get(name).add(f); return () => handlers.get(name).delete(f); };
export const emit = (name, data) => handlers.get(name)?.forEach(f => f(data));

// Рисует значок: нейрон и сплетённая из трёх прядей нить. node tools/icon.mjs — перезапишет web/icon.svg и картинки.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { browser } from '../test/chrome.mjs';

const web = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'web'), f = v => +v.toFixed(2);
/** Плавная замкнутая линия через точки. */
const smooth = p => { let d = `M${f(p[0][0])} ${f(p[0][1])}`; for (let i = 0; i < p.length; i++) { const a = p[(i - 1 + p.length) % p.length], b = p[i], c = p[(i + 1) % p.length], e = p[(i + 2) % p.length]; d += `C${f(b[0] + (c[0] - a[0]) / 6)} ${f(b[1] + (c[1] - a[1]) / 6)} ${f(c[0] - (e[0] - b[0]) / 6)} ${f(c[1] - (e[1] - b[1]) / 6)} ${f(c[0])} ${f(c[1])}`; } return d + 'Z'; };
/** Тело клетки: круг, из которого вытянуты отростки. arms — [угол, длина, ширина]. */
const cell = (cx, cy, r, arms) => smooth([...Array(180).keys()].map(i => { const t = (i / 180) * Math.PI * 2; let q = r; for (const [a, l, w] of arms) { const d = Math.atan2(Math.sin(t - a), Math.cos(t - a)); q += l / (1 + (d / w) ** 2) ** 1.6; } return [cx + Math.cos(t) * q, cy + Math.sin(t) * q]; }));
const deg = a => (a * Math.PI) / 180;

const A = [172, 336], B = [396, 128], C = [A[0] + 150, A[1] + 14, B[0] - 120, B[1] - 6];                         // кривая нити
const bez = t => { const u = 1 - t, k = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t]; return [k[0] * A[0] + k[1] * C[0] + k[2] * C[2] + k[3] * B[0], k[0] * A[1] + k[1] * C[1] + k[2] * C[3] + k[3] * B[1]]; };
const strand = (phase, from, to, amp) => { const p = []; for (let i = 0; i <= 90; i++) { const t = from + ((to - from) * i) / 90, [x, y] = bez(t), [x2, y2] = bez(t + 0.001), l = Math.hypot(x2 - x, y2 - y), n = [-(y2 - y) / l, (x2 - x) / l], o = Math.sin(t * Math.PI * 5 + phase) * amp; p.push(`${i ? 'L' : 'M'}${f(x + n[0] * o)} ${f(y + n[1] * o)}`); } return p.join(''); };
/** Косичка: каждая прядь по очереди сверху. Тёмная кайма отделяет верхнюю от нижней. */
function braid(w, amp, bg) {
  const cols = ['#f3eee2', '#cfe6d8', '#f3eee2'], out = [];
  for (let i = 0; i < 3; i++) out.push(`<path d="${strand((i * Math.PI * 2) / 3, 0.02, 0.98, amp)}" stroke="${cols[i]}" stroke-width="${w}"/>`);
  for (let s = 0; s < 15; s++) { const t = (s + 0.5) / 15; let best = 0, m = -9; for (let i = 0; i < 3; i++) { const z = Math.cos(t * Math.PI * 5 + (i * Math.PI * 2) / 3 + 0.5); if (z > m) { m = z; best = i; } } const d = strand((best * Math.PI * 2) / 3, Math.max(0.02, t - 0.045), Math.min(0.98, t + 0.045), amp); out.push(`<path d="${d}" stroke="${bg}" stroke-width="${w + 9}" stroke-linecap="butt"/><path d="${strand((best * Math.PI * 2) / 3, Math.max(0.02, t - 0.06), Math.min(0.98, t + 0.06), amp)}" stroke="${cols[best]}" stroke-width="${w}"/>`); }
  return out.join('');
}
function draw(small) {
  const bg = '#262626', soma = cell(A[0], A[1], small ? 84 : 62, small ? [] : [[deg(196), 96, 0.17], [deg(118), 92, 0.18], [deg(250), 88, 0.17], [deg(68), 62, 0.2], [deg(154), 52, 0.15], [deg(318), 34, 0.34]]), end = cell(B[0], B[1], small ? 58 : 40, small ? [] : [[deg(272), 40, 0.2], [deg(338), 44, 0.2], [deg(44), 40, 0.2]]);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#303030"/><stop offset="1" stop-color="#1c1c1c"/></linearGradient><radialGradient id="s" cx=".42" cy=".36" r=".75"><stop offset="0" stop-color="#b8ead0"/><stop offset="1" stop-color="#6fbf8f"/></radialGradient><radialGradient id="e" cx=".42" cy=".36" r=".75"><stop offset="0" stop-color="#ffe2ac"/><stop offset="1" stop-color="#dea954"/></radialGradient></defs>`
    + `<rect width="512" height="512" rx="116" fill="url(#g)"/><g fill="none" stroke-linecap="round" stroke-linejoin="round">${small ? `<path d="M${A}C${C} ${B}" stroke="#f3eee2" stroke-width="52"/>` : braid(19, 17, bg)}</g><path d="${soma}" fill="url(#s)"/><path d="${end}" fill="url(#e)"/>${small ? '' : `<circle cx="${A[0]}" cy="${A[1]}" r="25" fill="#2f5b43" opacity=".55"/>`}</svg>`;
}
fs.writeFileSync(path.join(web, 'icon.svg'), draw(false));
const b = await browser({ w: 512, h: 512 });
for (const size of [16, 32, 48, 192, 512]) {
  const svg = draw(size <= 32), url = await b.js(`(async()=>{const i=new Image();i.src='data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}';await i.decode();const c=document.createElement('canvas');c.width=c.height=${size};const x=c.getContext('2d');x.imageSmoothingQuality='high';x.drawImage(i,0,0,${size},${size});return c.toDataURL('image/png')})()`);
  fs.writeFileSync(path.join(web, `icon-${size}.png`), Buffer.from(url.split(',')[1], 'base64'));
}
await b.close();
// .ico для ярлыка: внутри те же PNG
const list = [16, 32, 48].map(s => [s, fs.readFileSync(path.join(web, `icon-${s}.png`))]); list.push([0, fs.readFileSync(path.join(web, 'icon-192.png'))]);
const head = Buffer.alloc(6 + 16 * list.length); head.writeUInt16LE(1, 2); head.writeUInt16LE(list.length, 4); let at = head.length;
list.forEach(([s, d], i) => { const o = 6 + 16 * i, px = s || 192; head[o] = px; head[o + 1] = px; head.writeUInt16LE(1, o + 4); head.writeUInt16LE(32, o + 6); head.writeUInt32LE(d.length, o + 8); head.writeUInt32LE(at, o + 12); at += d.length; });
fs.writeFileSync(path.join(web, 'icon.ico'), Buffer.concat([head, ...list.map(x => x[1])]));

// Рост, отрыв, полёт и столкновения пузырей. Почему так — в docs/BUBBLES.md, рисунок — в gl.js.
import { clamp, spring } from './util.js';

/** Все числа, которые можно крутить. wave: сила, частота в герцах, за сколько секунд затухает. */
export const KIND = {
  soap: { draw: 0, ring: 17, full: 42, grow: 620, stiff: 0.9, shot: 400, pinch: 110, away: 240, wave: [0.16, 5.5, 0.3], bounce: 0.45, pull: 70, drag: 11 },
  balloon: { draw: 1, ring: 17, full: 44, grow: 760, stiff: 0.8, puffs: [220, 50], leak: 0.012, shot: 560, pinch: 170, away: 330, wave: [0.11, 3.2, 0.24], bounce: 0.7, pull: 85, drag: 11 },
};
const STEP = 4;

/** Насколько плёнка вышла за край, по миллисекундам. Напор постоянный, сопротивление считается из формы. */
function growth(k) {
  const a = k.ring, end = k.full + Math.sqrt(k.full ** 2 - a * a), n = Math.round(k.grow / STEP);
  const resist = h => {
    const R = (a * a + h * h) / (2 * h);
    if (!k.puffs) return a / R;                                        // плёнка: давление больше всего на полукруге
    const x = R / a; return h < a ? 0 : (1 / x - x ** -7) / 0.6197;    // резина: труднее всего, пока радиус не вырос в 1,38 раза
  };
  const blow = t => { if (!k.puffs) return 1; const u = t % (k.puffs[0] + k.puffs[1]); return u < k.puffs[0] ? Math.sin((Math.PI * u) / k.puffs[0]) : 0; };
  const run = p => { const out = [0]; let h = 0.05; for (let i = 0; i < n; i++) { const b = blow(i * STEP); h += STEP * (p * b * Math.sqrt(1 + (k.puffs ? 0.35 : 1) * (h / a) ** 2) * (1 - k.stiff * resist(h)) - (b ? 0 : k.leak * h * 0.12)); if (h > 4000) return null; out.push(h); } return out; };
  let lo = 0, hi = 4;                                                  // напор подбирается так, чтобы к концу срока вышел полный размер
  for (let i = 0; i < 60; i++) { const p = (lo + hi) / 2, r = run(p); if (!r || r[n] > end) hi = p; else lo = p; }
  return run(lo);
}
for (const k of Object.values(KIND)) k.table = growth(k);
export function heightAt(k, ms) { const i = clamp(ms / STEP, 0, k.table.length - 1), j = Math.floor(i); return k.table[j] + ((k.table[j + 1] ?? k.table[j]) - k.table[j]) * (i - j); }

/** Новый пузырь. port() — где сейчас кнопка: блок под ней тоже может двигаться. */
export function start(kind, port, dir) {
  return { k: KIND[kind], port, dir, t: 0, phase: 'grow', c2: 0, vc2: 0, s2: 0, vs2: 0, c3: 0, vc3: 0, s3: 0, vs3: 0, dent: 0, vdent: 0, pd: 0, ix: null, vix: 0, vx: 0, vy: 0, cx: 0, cy: 0, R: 1, tie: -1, neck: 0 };
}
/** Толчок в сторону th: пузырь проминается поперёк удара. power в пикселях размаха. */
export function poke(b, th, power) { const w = Math.PI * 2 * b.k.wave[1]; b.vc2 -= power * w * Math.cos(2 * th); b.vs2 -= power * w * Math.sin(2 * th); b.vc3 += power * 0.35 * w * Math.cos(3 * th); b.vs3 += power * 0.35 * w * Math.sin(3 * th); }

/** Шаг. slot — { x, y } середина его будущего места. Возвращает события: 'shot' | 'off' | 'tie' | 'home'. */
export function step(b, dt, slot) {
  const k = b.k, say = [], was = b.t; b.t += dt * 1000;
  const p = b.port();
  if (b.phase === 'grow') {
    const h = Math.max(1, heightAt(k, b.t)), a = k.ring;
    b.R = (a * a + h * h) / (2 * h); b.h = h; b.cx = p.x + b.dir * (h - b.R); b.cy = p.y;
    if (b.t >= k.grow) { b.phase = 'pinch'; b.R = k.full; b.neck = a * 0.8; }
  } else if (b.phase === 'pinch') {
    const q = clamp((b.t - k.grow) / k.pinch); b.vx = b.dir * k.away * q * q; b.cx += b.vx * dt; b.neck = k.ring * 0.8 * (1 - q) ** 1.3;
    if (q >= 1) { b.phase = 'free'; b.neck = 0; b.vy = clamp((slot.y - b.cy) * 1.2, -140, 140); const A = k.wave[0] * k.full; b.c2 += A; b.vc3 += A * 6; say.push('off'); }
  }
  if (b.phase === 'free') {
    for (let left = dt; left > 1e-5;) {
      const s = Math.min(left, 1 / 240); left -= s;
      b.vx += (k.pull * (slot.x - b.cx) - k.drag * b.vx) * s; b.vy += (k.pull * (slot.y - b.cy) - k.drag * b.vy) * s; b.cx += b.vx * s; b.cy += b.vy * s;
    }
    const far = Math.hypot(slot.x - b.cx, slot.y - b.cy), v = Math.hypot(b.vx, b.vy);
    if (b.tie < 0 && far < 16) { b.tie = 0; say.push('tie'); }
    if (far < 0.4 && v < 5) { b.phase = 'home'; b.cx = slot.x; b.cy = slot.y; b.vx = b.vy = 0; say.push('home'); }
  }
  if (b.tie >= 0) b.tie = Math.min(1, b.tie + dt / 0.26);
  // значок влетает из кнопки, бьёт в дальнюю стенку и отскакивает
  if (was < k.shot && b.t >= k.shot) { b.ix = p.x; b.vix = b.dir * 1050; say.push('shot'); }
  if (b.ix != null) {
    const wall = b.cx + b.dir * (b.R - 12), home = b.home ?? b.cx;
    if (b.t > k.shot + 520) { b.ix = home; b.vix = 0; }                 // успокоился — дальше стоит в начале текста, даже если текст вставили целиком
    else for (let left = dt; left > 1e-5;) {
      const s = Math.min(left, 1 / 240); left -= s;
      b.vix += (420 * (home - b.ix) - 26 * b.vix) * s; b.ix += b.vix * s;
      if ((b.ix - wall) * b.dir > 0 && b.vix * b.dir > 0 && !b.hit) { b.hit = true; b.vix *= -0.5; b.ix = wall; b.pd = b.dir > 0 ? 0 : Math.PI; b.vdent = 420; b.vc2 += 60; }
    }
  }
  // затухающая дрожь
  const [, hz, fade] = k.wave, w = Math.PI * 2 * hz, z = Math.min(0.9, 1 / (fade * w));
  let busy = b.phase !== 'home' || b.tie < 1;
  for (const m of ['c2', 's2']) busy = spring(b, m, 0, dt, w, z) || busy;
  for (const m of ['c3', 's3']) busy = spring(b, m, 0, dt, w * 1.7, z) || busy;
  busy = spring(b, 'dent', 0, dt, 46, 0.32) || busy;
  b.busy = busy;
  return say;
}

/** Расстояние между двумя скруглёнными прямоугольниками и куда их расталкивать. */
export function apart(a, b) {
  const px = b.x - a.x, py = b.y - a.y, r = a.r + b.r, hx = a.hw - a.r + b.hw - b.r, hy = a.hh - a.r + b.hh - b.r;
  const qx = Math.abs(px) - hx, qy = Math.abs(py) - hy, ox = Math.max(qx, 0), oy = Math.max(qy, 0), out = Math.hypot(ox, oy);
  let nx, ny; if (out > 1e-6) { nx = ox / out; ny = oy / out; } else if (qx > qy) { nx = 1; ny = 0; } else { nx = 0; ny = 1; }
  return { d: out + Math.min(Math.max(qx, qy), 0) - r, nx: nx * (Math.sign(px) || 1), ny: ny * (Math.sign(py) || 1) };
}

// Камера: куда смотрим и насколько близко. Все движения на пружине, рука человека их прерывает.
import { calm, clamp, spring } from './util.js';

export const Z = { min: 0.06, max: 2.2 };
export const cam = { x: 0, y: 0, z: 1, q: 0, vx: 0, vy: 0, vq: 0 };      // q = 1000·ln(z): так пружина чувствует приближение ровно
export const win = { w: innerWidth, h: innerHeight };
let goal = null;

export const toScreen = (x, y) => [(x - cam.x) * cam.z + win.w / 2, (y - cam.y) * cam.z + win.h / 2];
export const toWorld = (x, y) => [(x - win.w / 2) / cam.z + cam.x, (y - win.h / 2) / cam.z + cam.y];
export const aimed = () => (goal && !goal.at ? { x: goal.x, y: goal.y, z: Math.exp(goal.q / 1000) } : { x: cam.x, y: cam.y, z: goal ? Math.exp(goal.q / 1000) : cam.z });

export function aim(x, y, z = cam.z, now = false) {
  goal = { x, y, q: 1000 * Math.log(clamp(z, Z.min, Z.max)) };
  if (now || calm()) { Object.assign(cam, { x, y, q: goal.q, z: Math.exp(goal.q / 1000), vx: 0, vy: 0, vq: 0 }); goal = null; }
}
export const pan = (dx, dy) => { goal = null; cam.x -= dx / cam.z; cam.y -= dy / cam.z; cam.vx = cam.vy = cam.vq = 0; };
/** Приблизить так, чтобы точка под мышью осталась под мышью. */
export function zoomAt(sx, sy, f) {
  const from = goal ? goal.q : cam.q, [wx, wy] = toWorld(sx, sy);
  goal = { q: clamp(from + 1000 * Math.log(f), 1000 * Math.log(Z.min), 1000 * Math.log(Z.max)), at: [sx, sy, wx, wy] }; cam.vx = cam.vy = 0;
}
export const stop = () => { goal = null; cam.vx = cam.vy = cam.vq = 0; };
/** Показать прямоугольник целиком. */
export function fit({ l, t, r, b }, pad = 70, max = 1, now = false) { aim((l + r) / 2, (t + b) / 2, Math.min(max, (win.w - pad * 2) / Math.max(1, r - l), (win.h - pad * 2) / Math.max(1, b - t)), now); }

export function step(dt) {
  if (!goal) return false;
  let busy = spring(cam, 'q', goal.q, dt, goal.at ? 22 : 9.5); cam.z = Math.exp(cam.q / 1000);
  if (goal.at) { const [sx, sy, wx, wy] = goal.at; cam.x = wx - (sx - win.w / 2) / cam.z; cam.y = wy - (sy - win.h / 2) / cam.z; }
  else { busy = spring(cam, 'x', goal.x, dt, 9.5) || busy; busy = spring(cam, 'y', goal.y, dt, 9.5) || busy; }
  if (!busy) goal = null;
  return true;
}

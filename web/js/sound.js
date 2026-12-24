// Звуки: короткие записи, по нескольку вариантов на каждое событие, чтобы не приедались.
import { S } from './state.js';

/** Событие → сколько записей лежит в папке sounds и насколько оно громкое рядом с другими. */
export const SOUNDS = {
  done: [3, 0.9, 'Готово'], bad: [3, 0.7, 'Криво'], stuck: [3, 0.75, 'Застрял'], wrong: [3, 0.6, 'Не туда'],
  growsoap: [3, 0.28], growballoon: [3, 0.3], shot: [3, 0.42], offsoap: [3, 0.5, 'Пузырь оторвался'], offballoon: [3, 0.5, 'Шар оторвался'], bump: [3, 0.6, 'Столкнулись'], knot: [3, 0.45, 'Узел'],
  new: [3, 0.6, 'Новая задача'], take: [3, 0.6, 'Взял вариант'], roll: [3, 0.5, 'Кубик'], link: [3, 0.45, 'Связь'], unlink: [3, 0.5, 'Связь порвана'], drop: [3, 0.45, 'Картинка'],
  badge: [3, 0.6, 'Ачивка'], rise: [2, 0.4], spin: [2, 0.3], land: [3, 0.85, 'Большая ачивка'], sparks: [3, 0.35], rest: [3, 0.4, 'Перерыв'],
};
let ctx = null, out = null; const cache = new Map(), last = new Map();
function wake() {
  if (!ctx) { ctx = new AudioContext({ latencyHint: 'interactive' }); out = ctx.createGain(); out.connect(ctx.destination); for (const n of ['done', 'bad', 'stuck', 'wrong', 'shot', 'growsoap', 'growballoon', 'offsoap', 'offballoon', 'bump', 'knot', 'new', 'take', 'roll']) for (let k = 1; k <= SOUNDS[n][0]; k++) fetchSound(n + k); }
  if (ctx.state === 'suspended') ctx.resume();
}
// браузер разрешает звук только после первого щелчка или клавиши
for (const e of ['pointerdown', 'keydown']) addEventListener(e, () => { if (S.settings?.sound.on) wake(); }, { capture: true, passive: true });
function fetchSound(f) { if (!cache.has(f)) cache.set(f, fetch(`sounds/${f}.ogg`).then(r => r.arrayBuffer()).then(b => ctx.decodeAudioData(b)).catch(() => null)); return cache.get(f); }

/** Какой вариант звучит: закреплённый в настройках или любой, кроме прошлого. */
function choose(name) {
  const n = SOUNDS[name][0], pin = S.settings.pick?.[name];
  if (pin > 0 && pin <= n) return pin;
  let k = 1 + Math.floor(Math.random() * n); if (n > 1 && k === last.get(name)) k = (k % n) + 1;
  last.set(name, k); return k;
}
/** vol — громкость этого случая, pan — слева или справа от -1 до 1, force — послушать из настроек при выключенном звуке. */
export async function play(name, { vol = 1, pan = 0, rate = 1, which = 0, force = false } = {}) {
  const s = S.settings?.sound; if (!s || (!s.on && !force) || !SOUNDS[name] || (document.hidden && name !== 'rest')) return () => {};
  wake(); out.gain.value = Math.pow(s.volume / 100, 1.6) * 1.6;
  const t0 = performance.now(), buf = await fetchSound(name + (which || choose(name)));
  if (!buf || performance.now() - t0 > 400) return () => {};            // опоздавший звук хуже тишины
  const src = ctx.createBufferSource(), g = ctx.createGain(), p = ctx.createStereoPanner();
  src.buffer = buf; src.playbackRate.value = rate * (0.97 + Math.random() * 0.06); g.gain.value = SOUNDS[name][1] * vol; p.pan.value = Math.max(-0.7, Math.min(0.7, pan));
  src.connect(g).connect(p).connect(out); src.start();
  return (ms = 80) => { try { g.gain.setTargetAtTime(0, ctx.currentTime, ms / 3000); src.stop(ctx.currentTime + ms / 1000); } catch { /* уже кончился */ } };
}

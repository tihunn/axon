// Ачивки. Простые — в углу, трудные — посреди экрана: монета вылетает снизу, крутится, сыплет искрами и встаёт в отпечаток.
import { S, api } from './state.js';
import { $, calm, clamp, easeInOut, easeOut, el, emit, lerp, on, typing } from './util.js';
import { icon } from './icons.js';
import { play } from './sound.js';
import { FRAMES, Medal, strip } from './medal.js';
import { moving } from './scene.js';

/** Все сроки и размеры большой ачивки, миллисекунды и точки. Описание — в docs/ACHIEVEMENTS.md. */
export const SCENE = { slab: [80, 420], rise: 900, fall: 1220, turns: 3, big: 96, coin: 47, from: 250, rate: 120, burst: 90, gravity: 620, drag: 1.1, hold: 9000, grace: 350 };
const queue = []; let now = null, typed = 0;
addEventListener('keydown', () => { typed = Date.now(); }, true);
on('got', a => { if (!S.settings) return; const big = a.tier === 3 && S.settings.award.center; if (!big && !S.settings.award.corner) return; queue.push(a); pump(); });
/** Человек пишет, занят другим окном или на карте что-то летит: большой ачивке не время. */
const busy = () => Date.now() - typed < 1500 || document.hidden || document.querySelector('dialog[open]') || moving();
/** По одной за раз. */
function pump() {
  if (now || !queue.length) return; const a = queue[0], big = a.tier === 3 && S.settings.award.center;
  if (big && busy()) { setTimeout(pump, 300); return; }
  queue.shift(); now = a; (big ? centre : corner)(a, () => { now = null; setTimeout(pump, 180); });
}
export const show = a => { queue.push(a); pump(); };
export const escape = () => { if (!now?.click) return false; now.click(); return true; };

// ---------------------------------------------------------------- в углу
function corner(a, done) {
  const box = el('button.mini', { 'aria-label': `Ачивка: ${a.title}. Нажми, чтобы убрать`, onclick: () => off() }, el('i.coin.spin', { style: { backgroundImage: `url(${strip(a.icon)})`, '--n': FRAMES } }), el('span', {}, el('b', {}, a.title), el('small', {}, a.text)));
  let t; const off = () => { clearTimeout(t); if (box.classList.contains('gone')) return; box.classList.add('gone'); setTimeout(() => { box.remove(); done(); }, 220); };
  document.body.append(box); play('badge'); t = setTimeout(off, queue.length ? 2600 : 4600); box.onpointerenter = () => clearTimeout(t); box.onpointerleave = () => { t = setTimeout(off, 1800); };
}

// ---------------------------------------------------------------- посреди экрана
const frames = n => new Promise(r => { const f = () => (n-- > 0 ? requestAnimationFrame(f) : r()); f(); });
async function centre(a, done) {
  const cv = el('canvas'), m = new Medal(cv), size = () => { m.size(innerWidth, innerHeight, Math.min(1.5, devicePixelRatio || 1)); }; await m.ready();
  const press = el('div.press', {}, icon(a.icon, 58)), title = el('b', {}, a.title), text = el('span', {}, a.text), slab = el('div.slab', {}, press, el('div', {}, title, text));
  const box = el('div.award.prep', { role: 'dialog', 'aria-label': `Ачивка: ${a.title}. ${a.text}`, onpointerdown: e => { e.preventDefault(); click(); } }, slab, cv); document.body.append(box); addEventListener('resize', size); size(); m.icon(a.icon);
  await m.warm(async () => { for (const on of [0.1, 0.5, 1]) { slab.style.setProperty('--on', on); await frames(2); } slab.style.setProperty('--on', 0); });
  do await new Promise(r => setTimeout(r, 60)); while (busy()); box.classList.remove('prep');                       // всё нарисовано один раз невидимым, теперь сцена пойдёт без заминок
  const sparks = [], quiet = calm(), t0 = performance.now(), stops = []; let last = t0, shift = 0, landed = false, over = false, raf = 0, hold = 0, soft = 0;
  const S0 = SCENE, target = () => { const r = press.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
  let home = target(); const mid = [innerWidth / 2, innerHeight / 2];
  const spark = (x, y, v, up, n) => { for (let i = 0; i < n; i++) { const th = Math.random() * Math.PI * 2, s = v * (0.35 + Math.random()); sparks.push({ x, y, vx: Math.cos(th) * s, vy: Math.sin(th) * s - up, age: 0, life: 0.55 + Math.random() * 0.95, r: 4.5 + Math.random() ** 2 * 8, seed: Math.random() }); } };
  const land = () => { if (landed) return; landed = true; slab.style.setProperty('--on', 1); home = target(); stops.splice(0).forEach(f => f(60)); play('land'); play('sparks', { vol: 0.8 }); if (!quiet) { spark(home[0], home[1], 330, 130, S0.burst); slab.classList.add('hit'); } slab.classList.add('told'); hold = setTimeout(close, S0.hold); };
  const close = () => { if (over) return; over = true; clearTimeout(hold); stops.forEach(f => f(80)); box.classList.add('gone'); setTimeout(() => { cancelAnimationFrame(raf); removeEventListener('resize', size); m.end(); box.remove(); done(); }, 260); };
  const click = () => { const t = performance.now() - t0 + shift; if (!landed) { shift += S0.fall - t; land(); } else if (performance.now() - soft < S0.grace) soft = 0; else close(); };            // первый щелчок досматривает за тебя, второй убирает; щелчок сразу после посадки хотел досмотреть, а не убрать
  now.click = click;
  if (quiet) { shift = S0.fall; land(); } else { play('rise').then(f => stops.push(f)); setTimeout(() => !landed && play('spin').then(f => (landed ? f(1) : stops.push(f))), 140); }
  const frame = t => {
    const dt = Math.min(0.04, (t - last) / 1000), ms = t - t0 + shift; last = t;
    slab.style.setProperty('--on', easeOut(clamp((ms - S0.slab[0]) / (S0.slab[1] - S0.slab[0]))));
    if (!landed && ms >= S0.fall) { land(); soft = performance.now(); }
    const up = easeOut(clamp(ms / S0.rise)), fall = clamp((ms - S0.rise) / (S0.fall - S0.rise)), f2 = fall * fall, x = lerp(mid[0], home[0], easeInOut(fall)), y = lerp(lerp(mid[1] + S0.from, mid[1] - 26, up), home[1], f2), r = lerp(lerp(8, S0.big, easeOut(clamp(ms / 520))), S0.coin, f2);
    const spin = clamp(ms / S0.fall), turn = landed ? 0 : (1 - (1 - spin) ** 2.1) * S0.turns * Math.PI * 2, tilt = landed ? 0 : 0.28 * (1 - f2), since = (ms - S0.fall) / 1000;
    m.clear();
    if (!landed) { const n = S0.rate * dt; for (let i = Math.floor(n + Math.random()); i > 0; i--) { const th = Math.random() * Math.PI * 2; spark(x + Math.cos(th) * r * Math.abs(Math.cos(turn)), y + Math.sin(th) * r, 70, 40, 1); } }
    m.coin(x, y, r, turn, tilt, landed ? ((since * 0.9) % 4.2) - 1.3 : 9, landed ? 0.5 * Math.exp(-since * 9) : 0);
    for (let i = sparks.length - 1; i >= 0; i--) { const s = sparks[i]; s.age += dt; if (s.age >= s.life) { sparks.splice(i, 1); continue; } const k = Math.exp(-S0.drag * dt); s.vx *= k; s.vy = s.vy * k + S0.gravity * dt; s.x += s.vx * dt; s.y += s.vy * dt; }
    m.sparks(sparks); raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);
}

// ---------------------------------------------------------------- полка со всеми
on('awards', async () => {
  const r = await api('awards').catch(e => { emit('note', { text: e.message, bad: true }); return null; }); if (!r) return;
  const got = r.list.filter(a => a.at).length, d = el('dialog#board', { 'aria-label': 'Ачивки', onclick: e => e.target === d && d.close(), onclose: () => d.remove() },
    el('header', {}, el('h2', {}, 'Ачивки'), el('span.dim', {}, `${got} из ${r.list.length}`), el('button.ib', { title: 'Закрыть', 'aria-label': 'Закрыть', onclick: () => d.close() }, icon('x', 18))),
    el('div.shelf', {}, ...r.list.map(a => el('div.cell' + (a.at ? '.got' : ''), { title: a.at ? new Date(a.at).toLocaleDateString('ru') : '' }, a.at ? el('i.coin', { style: { backgroundImage: `url(${strip(a.icon)})`, '--n': FRAMES } }) : el('i.hole', {}, icon(a.icon, 24)), el('span', {}, el('b', {}, a.title), el('small', {}, a.text), !a.at && a.need > 1 && el('i.bar', { style: { '--p': a.n / a.need } }))))));
  document.body.append(d); d.showModal();
});
export { $, typing };

// Подсказки: по одной, рядом с тем, о чём речь. Сделал — исчезла. Не мешают и не требуют нажатий.
import { S, get, setting } from './state.js';
import { el, emit, on } from './util.js';
import { icon } from './icons.js';
import { nodes, rect } from './scene.js';
import { cam, toScreen, win } from './camera.js';
import { dir, view } from './view.js';

const box = el('div#guide', { role: 'note', hidden: true }), head = el('div#hello', { hidden: true }, el('h1', {}, 'Что сделать первым?'), el('p', {}, 'Одна фраза: что сделать и как понять, что готово. Потом Enter.')),
  why = el('p#why', { hidden: true }, 'Сделанное останется на карте, и от него вырастет следующая задача.');
document.body.append(head, why, box);
const own = () => view.open && nodes.get('own:' + view.open), kids = () => S.tree.childrenOf(view.open);
/** where — рядом с чем показать, when — пора ли. Порядок важен: показывается первая подходящая. */
const STEPS = {
  marks: { when: () => view.open && !get(view.open)?.mark && !view.drafts.size && kids().length === 0 && nodes.get(view.open)?.open > 90, text: 'Поделал — отметь, чем кончилось. Вылетит пузырь: напиши в нём пару слов.', where: () => { const r = rect(nodes.get(view.open)), d = dir(); return { x: d > 0 ? r.r + 17 : r.l - 17, y: r.b + 14, right: d > 0, over: r.t - 14 }; } },
  next: { when: () => own() && !view.drafts.size && kids().some(b => b.mark && b.text) && !own().f?.value, text: 'Что дальше? Напиши сам или нажми кубик: будет три задачи на выбор. Слова в поле подскажут ему, о чём.', where: () => { const r = rect(own()), d = dir(); return { x: d > 0 ? r.l : r.r, y: r.b + 12, right: d < 0, side: { x: d > 0 ? r.l - 26 : r.r + 26, y: r.t, right: d > 0 } }; } },
  wheel: { when: () => S.tree.size >= 4 && cam.z > 0.9 && !view.drafts.size, text: 'Колесо мыши отдаляет: видно всю карту. Щелчок по блоку открывает его, щелчок по пустому месту закрывает.', where: () => null },
};
const done = () => S.settings.guide.done, finish = k => { if (S.settings && !done().includes(k)) setting({ guide: { done: [...done(), k] } }); };
let now = null, timer = 0;
function update() {
  if (!S.settings) return;
  const blank = !S.tree.size && nodes.get('own:'); head.hidden = why.hidden = !blank;
  if (blank) { const r = rect(blank), [x, y] = toScreen(r.cx, r.t); head.style.transform = `translate(${x}px, ${y - 22}px) translate(-50%, -100%)`; const [x2, y2] = toScreen(r.cx, r.b); why.style.transform = `translate(${x2}px, ${y2 + 18}px) translate(-50%, 0)`; }
  const k = S.settings.guide.on && !view.mode ? Object.keys(STEPS).find(s => !done().includes(s) && STEPS[s].when()) : null;
  if (k !== now) { now = k; box.hidden = true; clearTimeout(timer); if (k) timer = setTimeout(() => { if (now !== k) return; box.replaceChildren(el('span', {}, STEPS[k].text), el('button.ib', { title: 'Понятно', 'aria-label': 'Понятно', onclick: () => { finish(k); update(); } }, icon('x', 14))); box.hidden = false; put(); }, k === 'wheel' ? 1500 : 700); }
  if (now && !box.hidden) put();
}
function put() {
  const w = STEPS[now].where(); box.classList.toggle('low', !w); if (!w) { box.style.transform = ''; return; }
  const b = box.getBoundingClientRect(); let [x, y] = toScreen(w.x, w.y), right = w.right;
  if (y + b.height > win.h - 56) {                                     // снизу не помещается: поле и кнопки закрывать нельзя, встаём над блоком или сбоку от поля
    if (w.side) { [x, y] = toScreen(w.side.x, w.side.y); right = w.side.right; } else y = toScreen(w.x, w.over)[1] - b.height;
  }
  const l = Math.max(10, Math.min(win.w - b.width - 10, right ? x - b.width : x)), t = Math.max(56, Math.min(win.h - b.height - 60, y));
  box.style.transform = `translate(${l.toFixed(1)}px, ${t.toFixed(1)}px)`;
}
for (const e of ['still', 'camera', 'opened', 'closed', 'blocks', 'mode', 'settings', 'map', 'guide-again', 'committed']) on(e, update);
on('marked', () => { finish('marks'); }); on('added', d => { if (!d.root) finish('next'); }); on('rolled', () => finish('next')); on('camera', () => { if (now === 'wheel' && cam.z < 0.8) finish('wheel'); });
export { get, emit };

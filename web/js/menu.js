// Меню блока и палитра. Открываются рядом с кнопкой, закрываются щелчком мимо.
import { MARK, S, api, edit, flush, get } from './state.js';
import { condOf, findCond } from '../shared/text.js';
import { el, emit, on } from './util.js';
import { icon } from './icons.js';
import { sync } from './scene.js';
import { paint } from './cards.js';
import { nodes } from './scene.js';
import { remove } from './acts.js';
import { play } from './sound.js';

let box = null;
export function close() { box?.remove(); box = null; }
addEventListener('pointerdown', e => { if (box && !box.contains(e.target)) close(); }, true); addEventListener('wheel', () => close(), { passive: true, capture: true }); addEventListener('resize', close);
export const escape = () => { if (!box) return false; close(); return true; };
export function pop(at, ...kids) {
  close(); box = el('div.pop', { role: 'menu' }, ...kids); document.body.append(box);
  const r = at.getBoundingClientRect(), b = box.getBoundingClientRect(); box.style.left = Math.max(8, Math.min(innerWidth - b.width - 8, r.left)) + 'px'; box.style.top = (r.bottom + b.height + 12 > innerHeight ? Math.max(8, r.top - b.height - 6) : r.bottom + 6) + 'px';
  return box;
}
const item = (icn, name, on_, cls = '') => el('button.item' + cls, { role: 'menuitem', onclick: () => { close(); on_(); } }, icon(icn, 16), name);

on('menu', ({ id, at }) => {
  const b = get(id); if (!b) return;
  const marks = el('div.marks', { role: 'group', 'aria-label': 'Метка' }, ...Object.entries(MARK).map(([k, m]) => el('button', { title: m.name, 'aria-pressed': String(b.mark === k), style: { '--c': m.color }, onclick: () => setMark(b, b.mark === k ? null : k) }, icon(m.icon, 17))));
  pop(at, b.parent && marks, item('link', 'Связать с другим', () => emit('link', id)), item('palette', 'Цвет', () => colors(id, at)),
    (b.more || b.text.length > 90) && item('spark', 'Сложить в задачу', () => emit('form', { id })),
    b.cut && item('refresh', 'Вернуть из опыта', async () => { await api('uncut', { id }).catch(e => emit('note', { text: e.message, bad: true })); }),
    S.settings.view.asPrompt && item('copy', 'Как промпт', () => prompt(id)), item('trash', 'Удалить', () => remove(id), '.danger'));
});
function setMark(b, m) { close(); edit(b.id, { mark: m }); if (m) play(m); sync(); }
/** Блок со всей цепочкой в буфер обмена: вставить в чат агенту как задание. */
async function prompt(id) { await flush(); try { const { text } = await api('prompt', { id }); await navigator.clipboard.writeText(text); play('take'); emit('note', { text: 'Скопировано: задача и вся цепочка до неё. Вставь в чат агенту' }); } catch (e) { emit('note', { text: e.message, bad: true }); } }

// ---------------------------------------------------------------- цвет
const BG = ['#2c3b33', '#3d3626', '#363049', '#29394a', '#46302d', '#403040', '#e9e3d5', '#101010'], FG = ['#efefef', '#a8d5b9', '#ecc98d', '#cabff5', '#a9d0ec', '#f5b5a8', '#8d8d8d', '#161616'];
function colors(id, at) {
  const b = get(id); if (!b) return;
  const set = v => { edit(id, v); const n = nodes.get(id); if (n) paint(n.el, b); sync(); draw(); };
  const row = (name, key, list) => el('div.pal', {}, el('span', {}, name), el('div', {}, ...list.map(c => el('button.sw', { style: { '--c': c }, 'aria-label': c, 'aria-pressed': String(b[key] === c), onclick: () => set({ [key]: b[key] === c ? null : c }) })),
    el('label.sw.any', { title: 'Любой цвет' }, icon('plus', 13), el('input', { type: 'color', value: b[key] || (key === 'bg' ? '#2c3b33' : '#efefef'), oninput: e => set2(key, e.target.value) }))));
  const set2 = (key, v) => { edit(id, { [key]: v }); const n = nodes.get(id); if (n) paint(n.el, b); };
  const box = pop(at); const draw = () => box.replaceChildren(row('Блок', 'bg', BG), row('Текст', 'fg', FG), el('button.item', { disabled: !b.bg && !b.fg, onclick: () => set({ bg: null, fg: null }) }, icon('refresh', 16), 'Как у всех'));
  draw();
}

// ---------------------------------------------------------------- условие руками: выдели слова в тексте задачи
let tip = null;
const dropTip = () => { tip?.remove(); tip = null; };
document.addEventListener('selectionchange', () => {
  const ta = document.activeElement, n = ta?.tagName === 'TEXTAREA' && nodes.get(ta.closest('.node')?.dataset.key);
  if (!n || n.kind !== 'open' || n.f?.ta !== ta || ta.selectionStart === ta.selectionEnd) return dropTip();
  const b = get(n.id), from = ta.selectionStart, to = ta.selectionEnd, part = ta.value.slice(from, to).trim(); if (part.length < 2) return dropTip();
  const cur = condOf({ ...b, text: ta.value }), off = cur && ta.value.slice(...cur).trim() === part;
  import('./fields.js').then(({ rectOf }) => {
    if (document.activeElement !== ta || ta.selectionStart !== from || ta.selectionEnd !== to) return; dropTip(); const r = rectOf(n.f, from, to);
    tip = el('button.tip', { style: { left: r.left + r.width / 2 + 'px', top: r.top - 6 + 'px' }, onpointerdown: e => { e.preventDefault(); emit('write', { id: b.id, own: true, cond: off ? '' : part }); n.f.paint(); flush(); dropTip(); } }, off ? 'не условие' : 'условие'); document.body.append(tip);
  });
});
on('camera', () => { dropTip(); }); addEventListener('focusout', dropTip);
export { findCond };

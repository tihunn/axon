// Что сейчас открыто и чем человек занят. Это не хранится: только вид.
import { S, get } from './state.js';
import { hash } from './util.js';

export const view = {
  open: null,           // открытый блок
  more: false,          // раскрыты ли подробности
  root: false,          // показано поле новой ветки
  drafts: new Map(),    // пузыри, в которых пишут: id → { raw, from }
  spawn: new Map(),     // откуда появиться новому блоку: id → { x, y, w, h } или { port }
  forming: new Set(),   // записи, которые агент складывает в задачу
  mode: null,           // { kind: 'link', id } — ищем, с чем связать; { kind: 'cut', id, over } — выбираем, откуда начать заново
};
export const dir = () => (S.settings.view.side === 'left' ? -1 : 1);
/** Пустая метка остаётся пузырём, пока в неё не написали. */
export const isBubble = b => !!b.mark && !b.text && !b.more && !b.pics.length && !b.cut && !S.tree.childrenOf(b.id).length;
export const filmOf = id => { const k = S.settings.bubble.kind; return k === 'mix' ? (hash(id) < 0.5 ? 'soap' : 'balloon') : k; };
/** Цвет блока на нитях: у каждого свой оттенок, одинаковый при каждом запуске. */
export const hueOf = id => Math.floor(hash('цвет' + id) * 360);
/** Варианты видно у открытого блока, у пузыря, в котором пишут, и у его соседей по столбику. */
export const showsGhosts = id => { const b = get(id); return !!b && (view.open === id || view.drafts.has(id) || (!!b.mark && b.parent === view.open && view.open !== null)); };

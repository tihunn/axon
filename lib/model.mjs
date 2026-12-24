// Что можно сделать с картой. Чистые правила: без диска, сети и окна.
import { alike, stems } from '../web/shared/text.js';
import { treeOf } from '../web/shared/tree.js';

export const MARKS = { done: 'Готово', bad: 'Криво', stuck: 'Застрял', wrong: 'Не туда' };
const ID = /^[a-z0-9]{4,14}$/, COLOR = /^#[0-9a-f]{6}$/i, PIC = /^[0-9a-f]{16}\.(png|jpg|webp|gif)$/;
export const uid = () => Math.random().toString(36).slice(2, 10).padEnd(8, '0');
const bad = (text, status = 400) => Object.assign(new Error(text), { status });

export const newMap = (name, now = Date.now()) => ({ v: 2, id: 'm' + now.toString(36) + uid().slice(0, 3), name: String(name).slice(0, 60), born: now, seen: now, last: null, project: '', blocks: {}, links: {} });
export const valid = m => !!m && m.v === 2 && typeof m.id === 'string' && typeof m.name === 'string' && !!m.blocks && typeof m.blocks === 'object' && !!m.links && typeof m.links === 'object';
export const upgrade = m => m;                                        // место для будущих версий файла

const str = (v, n) => String(v ?? '').replace(/\r/g, '').slice(0, n);
const FIELDS = {
  text: v => str(v, 600), cond: v => str(v, 400), own: v => !!v, more: v => str(v, 40000),
  pics: v => (Array.isArray(v) ? [...new Set(v.filter(x => PIC.test(x)))].slice(0, 24) : []),
  bg: v => (COLOR.test(v) ? v.toLowerCase() : null), fg: v => (COLOR.test(v) ? v.toLowerCase() : null),
};
export function clean(set) {
  const out = {};
  for (const k of Object.keys(FIELDS)) if (Object.hasOwn(set || {}, k)) out[k] = FIELDS[k](set[k]);
  return out;
}

export function add(map, d, now = Date.now()) {
  const id = d.id || uid();
  if (!ID.test(id)) throw bad('Странное имя блока');
  if (map.blocks[id]) return map.blocks[id];                           // повтор той же просьбы
  const p = d.parent ? map.blocks[d.parent] : null;
  if (d.parent && (!p || p.gone)) throw bad('Блока, от которого тянется нить, уже нет', 404);
  if (d.mark && !Object.hasOwn(MARKS, d.mark)) throw bad('Нет такой метки');
  const b = { id, parent: p ? p.id : null, born: Math.max(now, ...Object.values(map.blocks).filter(x => x.parent === (p ? p.id : null)).map(x => x.born + 1), 0), mark: d.mark || null, text: '', cond: '', own: false, more: '', pics: [], bg: null, fg: null, ms: 0, by: ['agent', 'move'].includes(d.by) ? d.by : 'me', ...clean(d) };
  return map.blocks[id] = b;
}
export function edit(map, id, set) {
  const b = need(map, id);
  Object.assign(b, clean(set));
  if (Object.hasOwn(set, 'mark') && (set.mark === null || Object.hasOwn(MARKS, set.mark))) b.mark = set.mark;
  return b;
}
export const need = (map, id) => { const b = map.blocks[id]; if (!b || b.gone) throw bad('Этого блока уже нет', 404); return b; };
export const alive = map => Object.values(map.blocks).filter(b => !b.gone);
export const tree = map => treeOf(Object.values(map.blocks));

export function link(map, a, b, now = Date.now()) {
  need(map, a); need(map, b);
  if (a === b) throw bad('Блок уже связан сам с собой');
  if (map.blocks[a].parent === b || map.blocks[b].parent === a) throw bad('Между ними уже есть нить');
  let l = Object.values(map.links).find(x => (x.a === a && x.b === b) || (x.a === b && x.b === a));
  if (l) delete l.gone; else { l = { id: 'l' + uid(), a, b, born: now }; map.links[l.id] = l; }
  return l;
}
export function unlink(map, id, now = Date.now()) { const l = map.links[id]; if (l && !l.gone) l.gone = now; return l; }

export function remove(map, id, now = Date.now()) {
  need(map, id);
  const ids = [id, ...tree(map).below(id).map(b => b.id)];
  for (const x of ids) map.blocks[x].gone = now;
  if (ids.includes(map.last)) map.last = map.blocks[id].parent;
  return ids;
}
/** «Не туда»: от блока from начинаем заново, всё, что шло от него в сторону to, становится опытом. */
export function cut(map, from, to, now = Date.now()) {
  const t = tree(map), way = t.chain(to).map(b => b.id), i = way.indexOf(from);
  if (i < 0) throw bad('Этот блок не из той цепочки');
  if (i === way.length - 1) return [];
  const ids = [way[i + 1], ...t.below(way[i + 1]).map(b => b.id)].filter(x => !map.blocks[x].cut);
  for (const x of ids) map.blocks[x].cut = now;
  return ids;
}

/** Вернуть из опыта: блок, всё, что из него выросло, и цепочка до него. */
export function uncut(map, id) {
  need(map, id);
  const t = tree(map), ids = [...t.chain(id), ...t.below(id)].filter(b => b.cut).map(b => b.id);
  for (const x of ids) delete map.blocks[x].cut;
  return ids;
}

/** На что похож блок: подсказки для ручной связи. Уже связанные не повторяются. */
export function similar(map, id, limit = 5) {
  const me = need(map, id), near = new Set([id, me.parent]);
  for (const b of alive(map)) if (b.parent === id) near.add(b.id);
  for (const l of Object.values(map.links)) if (!l.gone) { if (l.a === id) near.add(l.b); if (l.b === id) near.add(l.a); }
  const bag = b => stems(b.text + ' ' + b.more.slice(0, 400)), mine = bag(me);
  return alive(map).filter(b => !near.has(b.id)).map(b => ({ id: b.id, p: Math.round(alike(mine, bag(b)) * 100) / 100 })).filter(x => x.p >= 0.18).sort((a, b) => b.p - a.p).slice(0, limit);
}

/** Числа одной карты: из них складываются ачивки. */
export function sums(map) {
  const t = tree(map), all = [...t.by.values()], links = Object.values(map.links).filter(l => !l.gone && t.by.has(l.a) && t.by.has(l.b)).length;
  const n = m => all.filter(b => b.mark === m).length, solved = m => all.filter(b => b.mark === m && !b.cut && t.closed(b.id)).length;
  return {
    blocks: all.length, threads: all.filter(b => t.by.has(b.parent)).length + links, links, done: n('done'), bad: n('bad'), stuck: n('stuck'), wrong: n('wrong'),
    fixed: solved('bad'), freed: solved('stuck'), pics: all.reduce((s, b) => s + b.pics.length, 0), painted: all.filter(b => b.bg || b.fg).length,
    deep: all.reduce((s, b) => Math.max(s, t.childrenOf(b.id).length ? 0 : t.chain(b.id).length), 0), wide: all.reduce((s, b) => Math.max(s, t.childrenOf(b.id).length), 0),
    ms: all.reduce((s, b) => s + (b.ms || 0), 0),
  };
}

const said = b => `${b.text}${b.more ? `\n${b.more}` : ''}`;
/** Блок со всей цепочкой: вставить в чат агенту как задание. */
export function promptOf(map, id) {
  const way = tree(map).chain(id), me = way.pop();
  return [way.length && 'Откуда это взялось:\n' + way.map((b, i) => `${i + 1}. ${b.mark ? MARKS[b.mark] + ': ' : ''}${b.text}`).join('\n'), `Задача${me.mark ? ` (${MARKS[me.mark].toLowerCase()})` : ''}: ${said(me)}`].filter(Boolean).join('\n\n');
}

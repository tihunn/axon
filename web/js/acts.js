// Что происходит, когда человек что-то делает: открыл, отметил, дописал, взял вариант.
import * as D from './state.js';
import { MARK, S, get, tell } from './state.js';
import { fold } from '../shared/text.js';
import { calm, emit, on, rgb, typing, uid } from './util.js';
import { nodes, sync, measure, rect, reveal, whole, bounds, flash, redraw, kick } from './scene.js';
import { GAP } from './layout.js';
import { W } from './cards.js';
import { aim, aimed, win } from './camera.js';
import { dir, isBubble, view } from './view.js';
import { play } from './sound.js';

const body = document.body, focus = f => f?.ta.focus({ preventScroll: true });
const node = id => nodes.get(id);
const settle = ms => new Promise(r => setTimeout(r, calm() ? 0 : ms));

// ---------------------------------------------------------------- открыть и закрыть
/** Открытый блок и столбик после него должны помещаться. Если уже видно — камера стоит. */
export function show(id, extra = true) {
  const n = node(id); if (!n) return;
  const r = rect(n, true), d = dir(), room = extra ? GAP.x + W.closed + 20 : 0;
  if (extra && win.w > 640) d > 0 ? (r.r += room) : (r.l -= room);
  const o = extra && node('own:' + id), q = o && rect(o, true), t = o && Math.min(r.t, q.t), b = o && Math.max(r.b, q.b);
  if (o && (b - t) * Math.min(1, aimed().z) < win.h - 150) { r.t = t; r.b = b; }              // поле «дальше» тоже должно быть видно, если влезает
  reveal(r, { zoom: true });
}
export function open(id, { more = false } = {}) {
  const b = get(id); if (!b) return;
  if (view.mode) return emit('pick', id);
  commitAll();
  view.root = false;
  if (isBubble(b)) return write(id);
  if (view.open === id) { if (more && !view.more) toggleMore(); return; }
  view.open = id; view.more = more; S.map.last = id; tell('open', { id }); sync(); show(id); emit('opened', id);
}
export function close() { if (!view.open) return; commitAll(); D.flush(); S.map.last = view.open; view.open = null; view.more = false; tell('open', { id: null }); sync(); emit('closed'); }
function toggleMore() { view.more = !view.more; sync(); const n = node(view.open); if (view.more && n?.fm) { focus(n.fm); n.fm.ta.setSelectionRange(1e6, 1e6); } }
/** Вернуться к пустому пузырю и дописать. */
function write(id) { const b = get(id); if (b.parent && view.open !== b.parent) { view.open = b.parent; view.more = false; S.map.last = b.parent; tell('open', { id: b.parent }); } view.drafts.set(id, { raw: '' }); sync(); show(id, false); focus(node(id)?.f); }

// ---------------------------------------------------------------- метки и пузыри
const portOf = (id, mark) => node(id)?.ports?.querySelector(`[data-mark="${mark}"]`);
export function mark(id, m) {
  if (view.mode || view.open !== id) return;
  if (m === 'wrong' && S.tree.chain(id).length > 1) return emit('cut', id);
  grow(id, m);
}
/** Кнопка уходит в блок, из её места растёт пузырь, а кнопку запускают внутрь. */
export function grow(id, m) {
  const port = portOf(id, m); if (port?.classList.contains('used')) return;
  commitAll();
  const nid = uid(); view.drafts.set(nid, { raw: '' }); if (port) view.spawn.set(nid, { port: m });
  play(m); port?.classList.add('used');
  D.add({ id: nid, parent: id, mark: m });
  const n = node(nid); if (!n) return;
  focus(n.f); if (!n.body) port?.classList.remove('used');
  const r = rect(n, true), d = dir(); if (d > 0) r.r += 210; else r.l -= 210; r.t -= 30; r.b += 60; reveal(r);       // с текстом пузырь вырастет до трёхсот точек
  emit('marked', { id: nid, mark: m });
}
on('regrow', n => { const p = portOf(n.up, get(n.id)?.mark); if (!p) return; p.classList.remove('used'); p.classList.add('regrow'); p.addEventListener('animationend', () => p.classList.remove('regrow'), { once: true }); });

/** Чьих вариантов ждёт человек: когда они вырастут, карта подвинется к ним. Сам взялся за карту — больше не двигаем. */
let asked = null;
export const free = () => { asked = null; };
function meet(m) {
  if (!m || m.id !== asked || !m.list?.length) return; if (!m.busy) asked = null;
  if (m.id === view.open) return show(m.id);
  const all = [...nodes.values()].filter(n => n.type === 'ghost' && n.of === m.id).map(n => rect(n, true)), n = node(m.id); if (!all.length || !n) return; const a = rect(n, true);
  reveal({ l: Math.min(a.l, ...all.map(r => r.l)), r: Math.max(a.r, ...all.map(r => r.r)), t: Math.min(a.t, ...all.map(r => r.t)), b: Math.max(a.b, ...all.map(r => r.b)) });
}

/** Запись закончена: короткое остаётся фразой, длинное прячется под «подробнее». */
export function commit(id, { quiet = false } = {}) {
  const d = view.drafts.get(id); if (!d) return;
  view.drafts.delete(id); D.flush();
  const b = get(id); if (!b) return;
  sync();
  if (d.raw.trim() && !quiet) { flash('t:' + id, rgb(MARK[b.mark].color), 0.9); if (b.mark === 'stuck') { asked = id; tell('ways', { id }); } }
  if (view.open && !quiet) show(view.open);
  emit('committed', { id, raw: d.raw });
}
/** Курсор в поле «Следующая задача», где бы оно ни было. */
export function next() { const o = node('own:' + view.open); if (!o) return; const r = rect(o, true); r.t -= 40; r.b += 40; reveal(r); focus(o.f); }
export function commitAll() { for (const id of [...view.drafts.keys()]) commit(id); }
async function form(id) {
  if (view.forming.has(id)) return;
  await D.flush(); view.forming.add(id); if (view.drafts.has(id)) commit(id, { quiet: true }); else sync();
  const r = await tell('form', { id }); view.forming.delete(id);
  const n = node(id); if (n) n.sign = ''; sync();
  if (r) { play('new'); if (r.extra) emit('note', { text: 'Остальное из записи лежит рядом прозрачными блоками' }); }
}

// ---------------------------------------------------------------- следующая задача
const at = n => ({ x: n.x, y: n.y, w: n.w, h: n.h });
function dropNode(n) { nodes.delete(n.key); n.f?.ta.blur(); n.el.remove(); }
function own({ id, n }, pics = []) {
  const raw = n.f.value.trim(); if (!raw && !pics.length) return;
  const f = fold(raw), nid = uid(); view.spawn.set(nid, { ...at(n), o: 100 });
  dropNode(n); if (!id) view.root = false;
  play('new'); D.add({ id: nid, parent: id || null, text: f.text, more: f.more, pics });
  if (id) { focus(node('own:' + id)?.f); const o = node('own:' + id); if (o) { const r = rect(o, true); r.t -= 30; r.b += 30; reveal(r); } } else open(nid);
  emit('added', { id: nid, root: !id });
}
/** Поле новой ветки: под всеми остальными. */
export function branch(now = false) {
  if (view.mode) return; commitAll();
  if (view.open) { view.open = null; tell('open', { id: null }); }
  view.root = true; sync(); const n = node('own:'); if (!n) return;
  const r = rect(n, true); aim(r.cx, r.cy, Math.max(1, Math.min(1.2, aimed().z)), now === true); kick(); focus(n.f);
}
function take(n) {
  if (view.mode) return; const t = D.take(n.of, n.g); view.spawn.set(t.id, { ...at(n), o: 60 }); dropNode(n);
  play('take'); t.send(); emit('added', { id: t.id, root: false });
}
let rolled = 0;
export function dice(id, hint = '') { if (Date.now() - rolled < 250) return; rolled = Date.now(); asked = id; play('roll'); tell('ways', { id, hint }); emit('rolled', id); }

export function remove(id) {
  const b = get(id); if (!b) return; const up = b.parent; commitAll();
  if (view.open === id || S.tree.below(id).some(x => x.id === view.open)) { view.open = null; tell('open', { id: null }); }
  const n = D.remove(id); play('unlink'); if (S.map.last === id) S.map.last = up; sync();
  emit('note', { text: n > 1 ? `Удалено вместе с тем, что выросло: ${n}` : 'Удалено', undo: true });
}
export async function undo() { commitAll(); if (await D.undo()) play('unlink'); else emit('note', { text: 'Возвращать больше нечего' }); }

// ---------------------------------------------------------------- события
on('open', d => open(d.id, d)); on('mark', d => mark(d.id, d.mark)); on('commit', d => commit(d.id)); on('form', d => form(d.id)); on('own', d => own(d)); on('dice', d => dice(d.id, d.hint)); on('hide', d => tell('hide', d)); on('more', toggleMore); on('size', measure);
on('own-pics', d => own(d, d.ids)); on('own-escape', () => { if (view.root && S.tree.size) { view.root = false; sync(); } });
on('own-blur', ({ n }) => { if (view.root && S.tree.size && nodes.get('own:') === n && !n.f?.value.trim() && document.hasFocus()) { view.root = false; sync(); } });
on('write', ({ id, ...set }) => { const b = get(id); if (!b) return; if (b.own && b.cond && set.text !== undefined && !set.text.includes(b.cond)) set = { ...set, own: false, cond: '' }; D.edit(id, set); });
on('wrote', () => D.flush());
on('pics', ({ id, add = [], del }) => { const b = get(id); if (!b) return; D.edit(id, { pics: [...new Set([...b.pics, ...add])].filter(p => p !== del) }); sync(); });
on('blocks', d => { if (view.open && !get(view.open)) view.open = null; for (const id of view.drafts.keys()) if (!get(id)) view.drafts.delete(id); refresh(d); sync(); });
on('ghosts', m => { sync(); meet(m); }); for (const e of ['opened', 'closed', 'marked']) on(e, free); on('links', d => { if (d?.rename) emit('renamed', d.rename); sync(); }); on('time', () => { if (S.settings.view.counters) sync(); });
/** Текст пришёл с сервера, а поле открыто: обновить, если в нём сейчас не пишут. */
function refresh(d) {
  if (!d?.server) return;
  for (const id of d.changed || []) { const n = node(id), b = get(id); if (!n || !b || n.kind !== 'open') continue; if (n.f && document.activeElement !== n.f.ta) n.f.value = b.text; if (n.fm && document.activeElement !== n.fm.ta) n.fm.value = b.more; const s = n.in.offsetHeight; if (s !== n.th) requestAnimationFrame(() => nodes.get(id) && measure(n)); }
}

export function click(n) {
  if (n.type === 'ghost') return performance.now() - n.born > 400 && take(n);        // вариант вырос прямо под мышью — это не выбор
  if (n.type === 'own' || n.kind === 'draft') return focus(n.f);
  if (n.type === 'block' && n.kind !== 'open' && n.kind !== 'draft') return open(n.id);
}
/** Ближайший блок в сторону стрелки. */
export function step(dx, dy) {
  const from = view.open || S.map.last, n = from && node(from); if (!n) { const r = S.tree.roots[0]; return r && open(r.id); }
  const a = rect(n, true); let best = null, m = 1e9;
  if (dx) { const side = dx * dir(); if (side < 0) best = get(from).parent; else { const k = S.tree.childrenOf(from); best = k.length ? [...k].sort((x, y) => Math.abs(rect(node(x.id), true).cy - a.cy) - Math.abs(rect(node(y.id), true).cy - a.cy))[0].id : null; } }
  else for (const x of nodes.values()) { if (x.type !== 'block' || x === n) continue; const r = rect(x, true), v = (r.cy - a.cy) * dy; if (v < 4) continue; const s = v + Math.abs((dir() > 0 ? r.l - a.l : r.r - a.r)) * 2.5; if (s < m) { m = s; best = x.id; } }
  if (best && get(best)) { if (isBubble(get(best))) { S.map.last = best; view.open = null; sync(); show(best, false); } else open(best); }
}
export { typing, bounds, whole, redraw, body };

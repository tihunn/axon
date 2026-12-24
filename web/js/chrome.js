// Края окна: цепочка, кнопки, часы перерыва, сообщения. Их мало, и они тихие.
import { S, get } from './state.js';
import { shortName, taskOf } from '../shared/text.js';
import { $, duration, el, emit, on, plural } from './util.js';
import { icon } from './icons.js';
import { MARK } from './state.js';
import { cam, win, zoomAt } from './camera.js';
import { kick, whole } from './scene.js';
import { view } from './view.js';

const ib = (icn, title, onclick, cls = '') => el('button.ib' + (cls ? '.' + cls : ''), { title, 'aria-label': title, onclick }, icon(icn, 18));
let clockEl, sumEl;
export function init() {
  $('#corner').append(ib('medal', 'Ачивки', () => emit('awards')), ib('gear', 'Настройки', () => emit('settings-open')));
  clockEl = el('button.clock', { hidden: true, onclick: () => emit('rest-toggle') }, icon('eye', 15), el('span'));
  $('#bar').append(el('button.new', { title: 'Новая ветка — клавиша N', onclick: () => emit('branch') }, icon('plus', 17), 'Новая ветка'), sumEl = el('span.sum', { hidden: true }), el('span.gap'), clockEl, ib('minus', 'Дальше', () => { zoomAt(win.w / 2, win.h / 2, 1 / 1.35); kick(); }), ib('plus', 'Ближе', () => { zoomAt(win.w / 2, win.h / 2, 1.35); kick(); }), ib('fit', 'Вся карта — клавиша 0', () => whole()));
  for (const e of ['blocks', 'map', 'opened', 'closed', 'settings', 'edited', 'mode', 'added', 'committed']) on(e, way);
  for (const e of ['blocks', 'map', 'settings', 'time']) on(e, sums);
  on('rest', clock); on('settings', clock); on('note', note);
  on('offline', () => { offline ||= note({ text: 'Карта не отвечает. Ничего не потеряно, жду…', keep: true }); }); on('online', () => { offline?.(); offline = null; });
}
let offline = null;

/** Цепочка от корня: нужна, когда блоков в ней уже много. */
function way() {
  const nav = $('#way'), v = S.settings?.view.chain, id = view.open || S.map.last, chain = id && !view.mode ? S.tree.chain(id) : [];
  document.body.classList.toggle('hasopen', !!view.open); document.body.classList.toggle('blank', !S.tree.size);
  if (!S.settings || v === 'never' || !view.open || chain.length < (v === 'always' ? 2 : 4)) { if (nav.childElementCount) nav.replaceChildren(); return; }
  const cut = chain.length > 6 ? [chain[0], null, ...chain.slice(-4)] : chain;
  nav.replaceChildren(...cut.flatMap((b, i) => [i > 0 && icon('next', 12), b ? el('button', { title: b.text, disabled: b.id === view.open, onclick: () => emit('open', { id: b.id }) }, b.mark && el('span.mk', { style: { '--c': MARK[b.mark].color } }, icon(MARK[b.mark].icon, 13)), b.text ? shortName(taskOf(b) || b.text, 22) : MARK[b.mark]?.name || '…') : el('span', {}, '…')]).filter(Boolean));
}
/** Счётчики. По умолчанию их нет нигде. */
function sums() {
  sumEl.hidden = !S.settings?.view.counters || !S.tree.size; if (sumEl.hidden) return;
  const all = [...S.tree.by.values()], done = all.filter(b => b.mark === 'done').length, ms = all.reduce((s, b) => s + (b.ms || 0), 0);
  sumEl.textContent = `${all.length} ${plural(all.length, 'блок', 'блока', 'блоков')}, готово ${done}, ${duration(ms)}`;
}
function clock() {
  const r = S.rest, c = S.settings?.rest; if (!clockEl) return;
  clockEl.hidden = !r || !c?.on || !c.clock; if (clockEl.hidden) return;
  const min = Math.max(1, Math.ceil(r.left / 60)), move = r.kind === 'move';
  clockEl.classList.toggle('off', !!r.paused);
  clockEl.firstChild.replaceWith(icon(r.paused ? 'pause' : move ? 'walk' : 'eye', 15)); clockEl.lastChild.textContent = r.paused ? 'пауза' : r.due ? 'пора' : `${min} мин`;
  clockEl.title = r.paused ? 'Перерывы на паузе. Нажми, чтобы продолжить' : `${move ? 'Встать и пройтись' : 'Посмотреть вдаль'} через ${min} мин. Считает, только пока окно открыто. Нажми для паузы`;
}

/** Сообщение внизу слева. Щелчок по нему убирает. */
export function note({ text, bad, undo, keep, act, ms }) {
  const box = $('#notes'); for (const o of box.children) if (o.dataset.text === text) o.remove();
  let t; const off = () => { clearTimeout(t); n.classList.add('gone'); setTimeout(() => n.remove(), 200); };
  const n = el('div.note' + (bad ? '.bad' : ''), { data: { text }, onclick: off }, el('span', {}, text), (undo || act) && el('button', { onclick: e => { e.stopPropagation(); off(); act ? act.run() : emit('undo'); } }, act ? act.name : 'Вернуть'));
  box.append(n); while (box.childElementCount > 3) box.firstChild.remove();
  if (!keep) { t = setTimeout(off, ms || (bad ? 9000 : undo ? 8000 : 4500)); n.onpointerenter = () => clearTimeout(t); n.onpointerleave = () => { t = setTimeout(off, 2500); }; }
  return off;
}
export const zoom = () => cam.z;
export { get };

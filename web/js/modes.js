// Два коротких занятия поверх карты: связать блок с другим и выбрать, откуда начать заново. Плюс поиск.
import { S, get, link, linksOf, tell, unlink } from './state.js';
import { alike, norm, stems } from '../shared/text.js';
import { $, el, emit, on } from './util.js';
import { icon } from './icons.js';
import { MARK } from './state.js';
import { nodes, rect, reveal, sync, bounds, kick } from './scene.js';
import { aim, fit } from './camera.js';
import { view } from './view.js';
import { grow, open } from './acts.js';
import { play } from './sound.js';
import { calm } from './util.js';

const hint = (...kids) => { const h = $('#hint'); h.replaceChildren(...kids); h.classList.toggle('on', kids.length > 0); };
const say = s => { document.body.dataset.mode = s || ''; };
let finder = null;

function begin(mode) { view.mode = mode; mode.was = view.open; view.open = null; say(mode.kind); sync(); dress(); emit('mode'); }
function end(back = true) { const m = view.mode; if (!m) return; view.mode = null; say(); hint(); closeFinder(); for (const n of nodes.values()) n.el.classList.remove('pick', 'tocut', 'from', 'linked'); if (back && m.was && get(m.was)) open(m.was); else sync(); emit('mode'); }
/** Подсветить, что можно выбрать. */
function dress() {
  const m = view.mode; if (!m) return;
  const way = m.kind === 'cut' ? new Set(S.tree.chain(m.id).map(b => b.id)) : null, linked = m.kind === 'link' ? new Set(linksOf(m.id).map(l => (l.a === m.id ? l.b : l.a))) : null;
  for (const n of nodes.values()) { const c = n.el.classList; c.toggle('pick', way ? way.has(n.id) : n.type === 'block'); c.toggle('from', !way && n.id === m.id); c.toggle('linked', !!linked?.has(n.id)); }
}
on('links', () => dress()); on('blocks', () => dress());

// ---------------------------------------------------------------- «Не туда»: откуда начать заново
on('cut', id => {
  begin({ kind: 'cut', id }); play('wrong', { vol: 0.7 });
  hint(el('b', {}, 'Откуда начать заново?'), el('span', {}, 'Выбери блок в цепочке. Всё после него станет опытом.'), el('button', { onclick: () => end() }, 'Отмена'));
  const r = bounds(S.tree.chain(id).slice(-5).map(b => b.id)); reveal(r, { pad: [110, 60, 90, 60] });
});
addEventListener('pointerover', e => {
  const m = view.mode; if (m?.kind !== 'cut') return;
  const n = nodes.get(e.target.closest?.('.node')?.dataset.key), way = S.tree.chain(m.id), i = n ? way.findIndex(b => b.id === n.id) : -1, off = i >= 0 && way[i + 1] ? new Set([way[i + 1].id, ...S.tree.below(way[i + 1].id).map(b => b.id)]) : new Set();
  for (const x of nodes.values()) x.el.classList.toggle('tocut', off.has(x.id));
});
async function restart(from) {
  const id = view.mode.id; if (!S.tree.chain(id).some(b => b.id === from)) return;
  if (from !== id) { const r = await tell('cut', { from, to: id }); if (!r) return end(); for (const x of r.ids) { const b = get(x); if (b) b.cut = Date.now(); } }
  end(false); open(from); if (!calm()) await new Promise(r => setTimeout(r, 340)); if (view.open === from) grow(from, 'wrong');
}

// ---------------------------------------------------------------- ручные связи
on('link', id => {
  begin({ kind: 'link', id }); const n = nodes.get(id), r = rect(n, true); aim(r.cx, r.cy, 0.72); kick();
  hint(el('b', {}, 'С чем связать?'), el('span', {}, 'Нажми на блок рядом или найди дальний по слову.'), el('button', { onclick: () => end() }, 'Готово'));
  openFinder({ near: get(id), skip: b => b.id === id || b.parent === id || get(id).parent === b.id, linked: b => linksOf(id).some(l => l.a === b.id || l.b === b.id), pick: b => toggle(b.id), quiet: true });
});
function toggle(other) {
  const id = view.mode.id, l = linksOf(id).find(x => x.a === other || x.b === other); if (other === id) return;
  if (get(other).parent === id || get(id).parent === other) return emit('note', { text: 'Между ними уже есть нить' });
  if (l) { play('unlink'); unlink(l.id); } else { play('link'); link(id, other); emit('linked'); }
  dress(); finder?.paint();
}
on('unlink', id => { const l = S.links.get(id); if (!l) return; play('unlink'); unlink(id); emit('note', { text: 'Связь убрана', act: { name: 'Вернуть', run: () => { play('link'); link(l.a, l.b); } } }); });
on('pick', id => { const m = view.mode; if (!m) return; if (!id) { if (m.kind === 'link') end(); return; } if (m.kind === 'cut') restart(id); else toggle(id); });

// ---------------------------------------------------------------- поиск
function openFinder({ near, skip = () => false, linked = () => false, pick, title = 'Найти блок', once = false, quiet = false }) {
  closeFinder(); let at = 0, list = [];
  const bag = near && stems(near.text + ' ' + near.more.slice(0, 300));
  const input = el('input', { type: 'text', placeholder: title, 'aria-label': title, spellcheck: false, oninput: () => { at = 0; paint(); }, onkeydown: e => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); at = Math.max(0, Math.min(list.length - 1, at + (e.key === 'ArrowDown' ? 1 : -1))); paint(); }
    else if (e.key === 'Enter' && list[at]) { e.preventDefault(); choose(list[at]); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (view.mode) end(); else closeFinder(); } } });
  const rows = el('div.rows'), box = el('div#finder', { role: 'search' }, el('label', {}, icon('search', 16), input), rows);
  const choose = b => { pick(b); if (once) closeFinder(); else input.select(); };
  const paint = () => {
    const q = norm(input.value), words = q.split(' ').filter(Boolean), qs = stems(q), all = [...S.tree.by.values()].filter(b => b.text && !skip(b));
    const score = b => { if (q) { const t = norm(b.text + ' ' + b.more); return words.every(w => t.includes(w)) ? 2 + (norm(b.text).startsWith(q) ? 1 : 0) : alike(qs, stems(b.text)); } return (linked(b) ? 3 : 0) + (bag ? alike(bag, stems(b.text + ' ' + b.more.slice(0, 300))) : 0) + b.born / 1e15; };
    list = all.map(b => [score(b), b]).filter(x => !q || x[0] > 0.2).sort((x, y) => y[0] - x[0]).slice(0, 7).map(x => x[1]);
    rows.hidden = quiet && !q;                                          // пока ничего не набрано, список не заслоняет карту
    rows.replaceChildren(...list.map((b, i) => el('button' + (i === at ? '.at' : ''), { onpointerdown: e => e.preventDefault(), onclick: () => choose(b) }, b.mark && el('span.mk', { style: { '--c': MARK[b.mark].color } }, icon(MARK[b.mark].icon, 15)), el('span', {}, b.text), linked(b) && icon('link', 14))), ...(list.length ? [] : [el('p', {}, q ? 'Ничего похожего' : 'Пока не с чем')]));
  };
  document.body.append(box); finder = { box, paint }; paint(); input.focus({ preventScroll: true });
}
function closeFinder() { finder?.box.remove(); finder = null; }
on('search', () => { if (view.mode || !S.tree.size) return; openFinder({ pick: b => { open(b.id); const n = nodes.get(b.id); if (n) kick(); }, once: true }); });
addEventListener('pointerdown', e => { if (finder && !view.mode && !e.target.closest('#finder')) closeFinder(); });
export const escape = () => { if (view.mode) { end(); return true; } if (finder) { closeFinder(); return true; } return false; };
export { fit };

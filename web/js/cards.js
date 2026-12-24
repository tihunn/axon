// Что внутри блоков: закрытый, открытый, пузырь, возможный, поле «своё». Рисуется заново, только когда изменилось.
import { condOf, fold, shortName, taskOf, findCond } from '../shared/text.js';
import { MARK, S, get } from './state.js';
import { clamp, contrast, duration, el, emit, lerp } from './util.js';
import { choose, field, phrase, thumbs } from './fields.js';
import { icon } from './icons.js';
import { dir, isBubble, view } from './view.js';

export const W = { closed: 232, open: 456, own: 232, root: 380, draft: 250 };
export const PORT = { size: 34, step: 41, order: ['done', 'bad', 'stuck', 'wrong'] };
export const portY = mark => (PORT.order.indexOf(mark) - 1.5) * PORT.step;

const act = (name, icn, label, on, extra = {}) => el('button.ib', { title: label, 'aria-label': label, onclick: e => { e.stopPropagation(); on(e); }, ...extra }, icon(icn, 17));
const mk = (mark, size = 18) => el('span.mk', { style: { '--c': MARK[mark].color }, title: MARK[mark].name }, icon(MARK[mark].icon, size));

/** Свой цвет блока. Выбран только фон — цвет текста подбирается сам, чтобы читалось. */
export function paint(node, b) {
  const s = node.style, set = (k, v) => (v ? s.setProperty(k, v) : s.removeProperty(k));
  const fg = b.fg || (b.bg ? (contrast(b.bg, '#f4f4f4') >= contrast(b.bg, '#161616') ? '#f4f4f4' : '#161616') : '');
  set('--bg', b.bg); set('--fg', fg); set('--fg2', fg && `color-mix(in srgb, ${fg} 74%, ${b.bg || '#252525'})`); set('--edge', b.bg && `color-mix(in srgb, ${b.bg} 78%, #fff)`);
}

// ---------------------------------------------------------------- виды
function closed(n, b) {
  const name = taskOf(b) || b.text, empty = !b.text;
  n.w0 = empty ? 0 : W.closed;
  return [
    el('div.row', {}, b.mark && mk(b.mark), el('div.t0', {}, ...(empty ? [el('span.cond', {}, b.mark ? MARK[b.mark].name : 'Без текста')] : phrase(b.text, condOf(b)))), el('div.t1', {}, name || '…'), el('div.t2', {}, name ? shortName(name) : '…')),
    (b.more || b.pics.length > 0) && el('div.foot', {}, ...thumbs(b.pics.slice(0, 3)), b.pics.length > 3 && el('span.dim', {}, `+${b.pics.length - 3}`), b.more && el('button.morebtn', { onclick: e => { e.stopPropagation(); emit('open', { id: b.id, more: true }); } }, 'подробнее')),
  ].filter(Boolean);
}
function bubble(n, b) { n.w0 = 0; return [el('div.lone', {}, mk(b.mark, 22)), el('div.t2', {}, MARK[b.mark].name)]; }

function opened(n, b) {
  n.w0 = W.open;
  n.f = field({ value: b.text, cond: s => condOf({ ...get(b.id), text: s }), placeholder: b.mark ? MARK[b.mark].ask : 'Что сделать?', label: 'Задача', cls: 'main',
    input: v => { emit('write', { id: b.id, text: v }); emit('size', n); }, enter: e => { if (e.shiftKey) return false; n.f.ta.blur(); return true; }, blur: () => emit('wrote', { id: b.id }), pics: ids => emit('pics', { id: b.id, add: ids }) });
  n.fm = view.more ? field({ value: b.more, placeholder: 'Подробности: как, где, что важно', label: 'Подробности', cls: 'long',
    input: v => { emit('write', { id: b.id, more: v }); emit('size', n); }, pics: ids => emit('pics', { id: b.id, add: ids }) }) : null;
  return [
    el('div.body', {},
      el('div.row', {}, b.mark && mk(b.mark, 20), n.f.el),
      n.fm?.el, b.pics.length > 0 && el('div.pics', {}, ...thumbs(b.pics, id => emit('pics', { id: b.id, del: id }))),
      el('div.tools', {}, el('button.morebtn', { 'aria-expanded': String(view.more), onclick: () => emit('more') }, 'Подробнее', icon('down', 14)),
        act('photo', 'photo', 'Картинка', () => choose(ids => emit('pics', { id: b.id, add: ids }))), act('dots', 'dots', 'Ещё', e => emit('menu', { id: b.id, at: e.currentTarget })),
        S.settings.view.counters && el('span.time', { title: 'Сколько блок был открыт' }, duration(b.ms || 0)))),
    el('div.names', { 'aria-hidden': 'true' }, ...PORT.order.map(m => el('span', { data: { mark: m } }, MARK[m].name))),
  ];
}
/** Четыре кнопки на краю открытого блока: из них вылетают пузыри. */
function ports(n, b) {
  return PORT.order.map((m, i) => el('button.port', { data: { mark: m }, style: { '--c': MARK[m].color, '--y': `${portY(m)}px` }, title: `${MARK[m].name} — клавиша ${i + 1}`, 'aria-label': MARK[m].name,
    onpointerdown: e => e.preventDefault(), onclick: e => { e.stopPropagation(); emit('mark', { id: b.id, mark: m }); }, onpointerenter: () => n.el.dataset.near = m, onpointerleave: () => delete n.el.dataset.near }, icon(MARK[m].icon, 18)));
}

function draft(n, b) {
  const d = view.drafts.get(b.id); n.w0 = 0;
  n.f = field({ value: d.raw, cond: s => (s.length > 170 ? null : findCond(s)), placeholder: '', label: MARK[b.mark].ask, cls: 'air',
    input: v => { d.raw = v; const f = fold(v); emit('write', { id: b.id, text: f.text, more: f.more, own: false, cond: '' }); tools(); emit('size', n); },
    enter: e => (e.ctrlKey || e.metaKey ? (n.f.ta.blur(), true) : false), pics: ids => emit('pics', { id: b.id, add: ids }),
    blur: () => setTimeout(() => { if (!n.el.contains(document.activeElement) && document.hasFocus() && !n.keep) emit('commit', { id: b.id }); }, 0) });
  const keep = { onpointerdown: e => e.preventDefault() };
  const bar = el('div.dtools', {}, el('button.do', { ...keep, title: 'Сложить запись в короткую задачу с условием, запись останется под «подробнее»', onclick: () => emit('form', { id: b.id }) }, 'В задачу'), act('dice', 'dice', 'Как исправить: 3 варианта', () => emit('dice', { id: b.id }), keep));
  const tools = () => { bar.hidden = b.mark === 'done' || d.raw.trim().length < 8; };
  tools();
  return [el('div.dr', {}, mk(b.mark, 20), n.f.el, b.pics.length > 0 && el('div.pics', {}, ...thumbs(b.pics, id => emit('pics', { id: b.id, del: id })))), bar];
}

function ghost(n, g) {
  n.w0 = W.closed;
  return [el('div.row', {}, g.mark && mk(g.mark), el('div.t0', {}, ...phrase(g.text, g.cond ? condOf(g) : null)), el('div.t1', {}, g.text), el('div.t2', {}, shortName(g.text)))];
}
function own(n, id) {
  const root = !id; n.w0 = root ? W.root : W.own;
  const g = id && S.ghosts.get(id), some = g && (g.list.length > 0 || g.busy);
  n.f = field({ value: n.keepText || '', cond: findCond, placeholder: root ? (S.tree.size ? 'Новая ветка: что сделать?' : 'Повесить полку, чтобы книги не лежали на полу') : 'Следующая задача…', label: root ? 'Новая ветка' : 'Следующая задача', cls: root ? 'main' : '',
    input: v => { n.keepText = v; emit('size', n); emit('own-input', { id, v }); }, enter: e => { if (e.shiftKey) return false; emit('own', { id, n }); return true; }, escape: () => { n.f.ta.blur(); emit('own-escape', { id, n }); },
    pics: ids => emit('own-pics', { id, n, ids }), blur: () => root && setTimeout(() => emit('own-blur', { n }), 0) });
  return [el('div.row', {}, n.f.el, id && act('dice', 'dice', some ? 'Другие 3 варианта' : '3 варианта', () => emit('dice', { id, hint: n.f.value.trim() }), { onpointerdown: e => e.preventDefault(), data: { spin: g?.busy ? '1' : '' } }),
    some && !g.busy && act('x', 'x', 'Убрать варианты', () => emit('hide', { id }))), g?.err && el('div.err', {}, g.err)].filter(Boolean);
}

// ---------------------------------------------------------------- подпись вида: изменилась — рисуем заново
export function kindOf(n) {
  if (n.type !== 'block') return n.type;
  const b = get(n.id);
  return view.drafts.has(n.id) ? 'draft' : view.open === n.id ? 'open' : isBubble(b) ? 'bubble' : 'closed';
}
export function signOf(n, kind) {
  if (n.type === 'bone') return 'bone';
  if (n.type === 'ghost') return n.g.text + n.g.mark;
  if (n.type === 'own') { const g = n.id && S.ghosts.get(n.id); return `own${g ? (g.list.length > 0) + '|' + g.busy + g.err : ''}${S.tree.size > 0}`; }
  const b = get(n.id), look = [kind, b.mark, b.pics, b.bg, b.fg, dir()];
  if (kind === 'open') return JSON.stringify([...look, view.more, S.settings.view.counters && Math.floor((b.ms || 0) / 60e3)]);
  if (kind === 'draft') return JSON.stringify(look);
  return JSON.stringify([...look, b.text, b.own ? b.cond : b.cond || '', !!b.more]);
}
export function fill(n, kind) {
  const was = document.activeElement, spot = was && n.in.contains(was) && was.tagName === 'TEXTAREA' ? [n.fm?.ta === was ? 'fm' : 'f', was.selectionStart, was.selectionEnd] : null;
  n.f = n.fm = null; n.ports?.remove(); n.ports = null;
  const b = n.type === 'block' ? get(n.id) : null;
  const kids = n.type === 'bone' ? [el('span.sk'), el('span.sk')] : n.type === 'ghost' ? ghost(n, n.g) : n.type === 'own' ? own(n, n.id) : { closed, bubble, open: opened, draft }[kind](n, b);
  if (n.type === 'bone') n.w0 = W.closed;
  n.in.replaceChildren(...kids.filter(Boolean)); n.in.className = 'in ' + kind; n.el.dataset.kind = kind;
  if (b) paint(n.el, b);
  if (kind === 'open') { n.ports = el('div.ports', {}, ...ports(n, b)); n.el.append(n.ports); }
  n.in.style.width = n.w0 ? n.w0 + 'px' : 'max-content';
  const back = spot && n[spot[0]]; if (back) { back.ta.focus({ preventScroll: true }); back.ta.setSelectionRange(spot[1], spot[2]); }      // вставили картинку посреди фразы — курсор остаётся на месте
}
/** Какой размер хочет блок. Читает разметку, поэтому зовётся пачкой, после всех изменений. */
export function sizeOf(n, kind) {
  const w = n.in.offsetWidth, h = n.in.offsetHeight;
  if (kind === 'bubble') { n.sqTo = 0; return { w: 54, h: 54 }; }
  if (kind === 'draft') {
    const d = view.drafts.get(n.id), b = get(n.id), q = b.pics.length ? 1 : clamp(d.raw.length / 40); n.sqTo = q * 100;
    return { w: Math.max(84, w + lerp(46, 30, q)), h: Math.max(lerp(84, 44, q), h + lerp(40, 24, q)) };
  }
  n.sqTo = 100;
  if (kind === 'open') return { w, h: Math.max(h, PORT.step * 3 + PORT.size + 26) };
  return { w, h };
}
